import { isAdminRole, normalizeRole } from './rbac';
import { canAccessUnchk } from './unchk-access';
import type { AccessResult, Course, Entitlement, Lesson, User } from './types';

export function isEntitlementActive(entitlement: Entitlement, now: Date = new Date()): boolean {
  if (!entitlement.active) return false;
  if (entitlement.endsAt === null) return true;
  const endsAtTime = new Date(entitlement.endsAt).getTime();
  // Active if within subscription window OR within 5-day grace period (BR-06 / BR-02)
  const graceWindowMs = 5 * 24 * 60 * 60 * 1000;
  return now.getTime() <= endsAtTime + graceWindowMs;
}

/**
 * BR-01 / BR-02: Single source of truth for access control, run server-side.
 * - Admin / SuperAdmin (and course-owning Instructor) get full authoring/preview access.
 * - Free training courses (lifetimePriceFcfa === 0) unlock all lessons for signed-in users.
 * - Paid training courses: previewRank=1 is public, previewRank 2..3 require free account, full access requires 'all_courses' or 'course' entitlement.
 * - Reinforcement (UNCHK): strictly confidential to verified `@unchk.edu.sn` students and staff; ALL lessons/resources/quizzes require 'reinforcement' entitlement (no free preview).
 */
export function getAccess(
  user: User | null,
  entitlements: Entitlement[],
  course: Pick<Course, 'id' | 'kind'> & { lifetimePriceFcfa?: number; ownerId?: string },
  now: Date = new Date()
): AccessResult {
  const userEntitlements = user
    ? entitlements.filter((e) => e.userId === user.id && isEntitlementActive(e, now))
    : [];

  const isAdmin = Boolean(user && isAdminRole(user.role));
  const isCourseOwnerInstructor = Boolean(
    user &&
      normalizeRole(user.role) === 'Instructor' &&
      course.ownerId &&
      course.ownerId === user.id
  );
  const hasStaffBypass = isAdmin || isCourseOwnerInstructor;

  if (course.kind === 'reinforcement') {
    if (!canAccessUnchk(user)) {
      return {
        canViewMeta: false,
        canAccessLesson: () => false,
        canAccessQuiz: false,
        canDownloadResources: false,
        canEarnXp: false,
        canAskQuestion: false,
        hasPaidEntitlement: false,
        reason: 'locked_auth',
      };
    }

    const hasRenfo =
      hasStaffBypass || userEntitlements.some((e) => e.scope === 'reinforcement');

    return {
      canViewMeta: true,
      canAccessLesson: () => hasRenfo,
      canAccessQuiz: hasRenfo,
      canDownloadResources: hasRenfo,
      canEarnXp: hasRenfo,
      canAskQuestion: hasRenfo,
      hasPaidEntitlement: hasRenfo,
      reason: hasRenfo ? 'paid' : 'locked_paywall',
    };
  }

  const isFreeCourse =
    typeof course.lifetimePriceFcfa === 'number' && course.lifetimePriceFcfa === 0;

  // Training course
  const hasPaid =
    hasStaffBypass ||
    userEntitlements.some(
      (e) => e.scope === 'all_courses' || (e.scope === 'course' && e.courseId === course.id)
    );

  const canAccessLesson = (lesson: Pick<Lesson, 'id' | 'previewRank'>): boolean => {
    if (hasPaid) return true;
    if (user && isFreeCourse) return true;
    if (lesson.previewRank === 1) return true;
    if (user && (lesson.previewRank === 2 || lesson.previewRank === 3)) return true;
    return false;
  };

  return {
    canViewMeta: true,
    canAccessLesson,
    canAccessQuiz: hasPaid || (Boolean(user) && isFreeCourse),
    canDownloadResources: hasPaid,
    canEarnXp: hasPaid,
    canAskQuestion: Boolean(user),
    hasPaidEntitlement: hasPaid,
    reason: hasPaid ? 'paid' : user ? 'free_preview' : 'public_preview',
  };
}
