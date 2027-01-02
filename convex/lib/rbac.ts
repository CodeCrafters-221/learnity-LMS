import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { authComponent } from '../auth';
import {
  hasPermission,
  isAdminRole,
  isStaffRole,
  normalizeRole,
  ROLE_DEFINITIONS,
  type Permission,
  type PlatformRole,
} from '../../lib/core/rbac';
import { canAccessUnchk } from '../../lib/core/unchk-access';
import { throwAppError } from './errors';

export { hasPermission, isAdminRole, isStaffRole, normalizeRole, ROLE_DEFINITIONS };
export type { Permission, PlatformRole };

export type AuthUserContext = {
  authUserId: string;
  email: string;
  emailVerified: boolean;
  name: string;
  appUser: Doc<'users'>;
  role: PlatformRole;
};

/**
 * Resolves the authenticated Better Auth user and their corresponding Learnity `users` document.
 * Returns null if unauthenticated or if the user profile has not been provisioned yet.
 */
export async function getOptionalAuthUser(
  ctx: QueryCtx | MutationCtx
): Promise<AuthUserContext | null> {
  const authUser = await authComponent.safeGetAuthUser(ctx);
  if (!authUser) {
    return null;
  }

  const authUserId = String(authUser._id);
  const appUser = await ctx.db
    .query('users')
    .withIndex('by_auth_user_id', (q) => q.eq('authUserId', authUserId))
    .unique();

  if (!appUser || !appUser.isActive) {
    return null;
  }

  const emailVerified = appUser.emailVerified || Boolean(authUser.emailVerified);

  return {
    authUserId,
    email: appUser.email,
    emailVerified,
    name: appUser.name,
    appUser,
    role: normalizeRole(appUser.roleName),
  };
}

/**
 * Enforces authentication in any Convex query or mutation.
 */
export async function requireAuthUser(
  ctx: QueryCtx | MutationCtx
): Promise<AuthUserContext> {
  const auth = await getOptionalAuthUser(ctx);
  if (!auth) {
    throwAppError(
      'UNAUTHENTICATED',
      'Authentification requise pour effectuer cette action.'
    );
  }
  return auth;
}

/**
 * Enforces an explicit RBAC permission on the authenticated user.
 */
export async function requirePermission(
  ctx: QueryCtx | MutationCtx,
  permission: Permission,
  customMessage?: string
): Promise<AuthUserContext> {
  const auth = await requireAuthUser(ctx);
  if (!hasPermission(auth.role, permission)) {
    throwAppError(
      'FORBIDDEN',
      customMessage ??
        `Accès refusé : le rôle ${auth.role} ne dispose pas de la permission ${permission}.`
    );
  }
  return auth;
}

/**
 * Enforces course management authorization:
 * - Admin & SuperAdmin can manage any course.
 * - Instructor can manage only courses they own (`course.ownerId === appUser._id`).
 */
export async function requireCourseManager(
  ctx: QueryCtx | MutationCtx,
  courseId: Id<'courses'>,
  permission: Permission = 'course:update'
): Promise<{ auth: AuthUserContext; course: Doc<'courses'> }> {
  const auth = await requirePermission(ctx, permission);
  const course = await ctx.db.get(courseId);
  if (!course) {
    throwAppError('NOT_FOUND', 'Formation introuvable.');
  }
  if (!isAdminRole(auth.role) && course.ownerId !== auth.appUser._id) {
    throwAppError(
      'FORBIDDEN',
      "Un formateur ne peut modifier que les formations dont il est propriétaire."
    );
  }
  return { auth, course };
}

/**
 * Evaluates whether a subscription document grants active access (including 5-day grace period).
 */
export function isConvexSubscriptionActive(
  sub: Doc<'subscriptions'>,
  nowMs: number = Date.now()
): boolean {
  if (sub.status === 'revoked' || sub.status === 'expired') {
    return false;
  }
  if (sub.endsAt === null) {
    return true;
  }
  const graceWindowMs = 5 * 24 * 60 * 60 * 1000;
  return nowMs <= sub.endsAt + graceWindowMs;
}

export async function getUserActiveSubscriptions(
  ctx: QueryCtx | MutationCtx,
  userId: Id<'users'>,
  nowMs: number = Date.now()
): Promise<Doc<'subscriptions'>[]> {
  const subs = await ctx.db
    .query('subscriptions')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .collect();
  return subs.filter((s) => isConvexSubscriptionActive(s, nowMs));
}

export function canAuthAccessUnchk(auth: AuthUserContext | null): boolean {
  if (!auth) return false;
  return canAccessUnchk({
    email: auth.email,
    emailVerified: auth.emailVerified,
    roleName: auth.role,
  });
}

export async function evaluateCourseAccess(
  ctx: QueryCtx | MutationCtx,
  auth: AuthUserContext | null,
  course: Doc<'courses'>,
  nowMs: number = Date.now()
): Promise<{
  hasFullAccess: boolean;
  canAccessQuiz: boolean;
  canDownloadResources: boolean;
  canEarnXp: boolean;
  isStaffBypass: boolean;
  isFreeCourse: boolean;
  activeSubscriptions: Doc<'subscriptions'>[];
}> {
  const isStaffBypass = Boolean(
    auth && (isAdminRole(auth.role) || (auth.role === 'Instructor' && course.ownerId === auth.appUser._id))
  );
  const activeSubscriptions = auth
    ? await getUserActiveSubscriptions(ctx, auth.appUser._id, nowMs)
    : [];

  if (course.kind === 'reinforcement') {
    if (!canAuthAccessUnchk(auth)) {
      return {
        hasFullAccess: false,
        canAccessQuiz: false,
        canDownloadResources: false,
        canEarnXp: false,
        isStaffBypass: false,
        isFreeCourse: false,
        activeSubscriptions,
      };
    }
    const hasRenfo =
      isStaffBypass || activeSubscriptions.some((s) => s.scope === 'reinforcement');
    return {
      hasFullAccess: hasRenfo,
      canAccessQuiz: hasRenfo,
      canDownloadResources: hasRenfo,
      canEarnXp: hasRenfo,
      isStaffBypass,
      isFreeCourse: false,
      activeSubscriptions,
    };
  }

  const isFreeCourse = course.accessType === 'free' || course.lifetimePriceFcfa === 0;
  const hasPaidEntitlement =
    isStaffBypass ||
    activeSubscriptions.some(
      (s) =>
        s.scope === 'all_courses' ||
        (s.scope === 'course' && s.courseId === course._id)
    );

  return {
    hasFullAccess: hasPaidEntitlement || Boolean(auth && isFreeCourse),
    canAccessQuiz: hasPaidEntitlement || Boolean(auth && isFreeCourse),
    canDownloadResources: hasPaidEntitlement || Boolean(auth && isFreeCourse),
    canEarnXp: hasPaidEntitlement || Boolean(auth && isFreeCourse),
    isStaffBypass,
    isFreeCourse,
    activeSubscriptions,
  };
}

export function canViewLessonWithAccess(params: {
  course: Doc<'courses'>;
  lesson: Pick<Doc<'lessons'>, 'previewRank' | 'isFreePreview'>;
  hasFullAccess: boolean;
  isAuthenticated: boolean;
}): boolean {
  if (params.hasFullAccess) return true;
  if (params.course.kind === 'reinforcement') {
    return false;
  }
  if (params.lesson.isFreePreview || params.lesson.previewRank === 1) {
    return true;
  }
  if (
    params.isAuthenticated &&
    (params.lesson.previewRank === 2 || params.lesson.previewRank === 3)
  ) {
    return true;
  }
  return false;
}
