import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { internal } from './_generated/api';
import { authComponent } from './auth';
import { courseLevelValidator, roleNameValidator } from './schema';
import {
  getOptionalAuthUser,
  isStaffRole,
  requireAuthUser,
  requirePermission,
  ROLE_DEFINITIONS,
} from './lib/rbac';
import { isUnchkEmail } from '../lib/core/unchk-access';
import { throwAppError } from './lib/errors';
import { cascadeDeleteUserAccount } from './lib/accountDeletion';

const SUPER_ADMIN_EMAILS = new Set<string>(['code.crafters221@gmail.com']);
const MAX_NAME_LEN = 80;
const MAX_GOAL_LEN = 160;
const MAX_TECH_LEN = 40;
const MAX_ACADEMIC_FIELD_LEN = 120;

function sanitizeTechnologies(list: string[], maxItems: number): string[] {
  return Array.from(
    new Set(
      list
        .map((t) => t.trim().slice(0, MAX_TECH_LEN))
        .filter(Boolean)
    )
  ).slice(0, maxItems);
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

function isAllowlistedSuperAdminEmail(email: string, emailVerified: boolean): boolean {
  if (!emailVerified) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  if (SUPER_ADMIN_EMAILS.has(normalized)) return true;
  const envList = process.env.SUPER_ADMIN_EMAILS?.trim();
  if (!envList) return false;
  return envList
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .includes(normalized);
}

function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (name.trim().slice(0, 2) || 'LN').toUpperCase();
}

/**
 * Ensures the authenticated Better Auth user has a corresponding `users` record.
 * Always assigns least-privilege `Student` role on self-registration (unless bootstrapping the very first user if explicitly promoted server-side).
 */
export const ensureProfile = mutation({
  args: {
    goal: v.optional(v.string()),
    isStudent: v.optional(v.boolean()),
    university: v.optional(v.string()),
    filiere: v.optional(v.string()),
    academicLevel: v.optional(v.union(v.literal('L1'), v.literal('L2'), v.literal('L3'))),
    semester: v.optional(
      v.union(
        v.literal('S1'),
        v.literal('S2'),
        v.literal('S3'),
        v.literal('S4'),
        v.literal('S5')
      )
    ),
  },
  handler: async (ctx, args) => {
    const authUser = await authComponent.safeGetAuthUser(ctx);
    if (!authUser) {
      return null;
    }

    const authUserId = String(authUser._id);
    const email = String(authUser.email ?? '').trim().toLowerCase();
    const displayName = String(authUser.name ?? email.split('@')[0] ?? 'Apprenant').trim();
    const avatarUrl =
      'image' in authUser && typeof authUser.image === 'string' && authUser.image.trim()
        ? authUser.image.trim()
        : undefined;

    const existing = await ctx.db
      .query('users')
      .withIndex('by_auth_user_id', (q) => q.eq('authUserId', authUserId))
      .unique();

    const now = Date.now();
    const emailVerified = Boolean(authUser.emailVerified);
    const shouldBeSuperAdmin = isAllowlistedSuperAdminEmail(email, emailVerified);
    const targetRoleName = shouldBeSuperAdmin ? 'SuperAdmin' : 'Student';

    const ensureRoleDoc = async (roleName: 'Student' | 'SuperAdmin') => {
      let roleDoc = await ctx.db
        .query('roles')
        .withIndex('by_name', (q) => q.eq('name', roleName))
        .unique();
      if (!roleDoc) {
        const def = ROLE_DEFINITIONS[roleName];
        const roleId = await ctx.db.insert('roles', {
          name: def.name,
          label: def.label,
          description: def.description,
          permissions: def.permissions,
          rank: def.rank,
          isSystem: true,
          updatedAt: now,
        });
        roleDoc = await ctx.db.get(roleId);
      }
      return roleDoc;
    };

    if (existing) {
      const promoteToSuperAdmin =
        shouldBeSuperAdmin && existing.roleName !== 'SuperAdmin';
      const superAdminRole = promoteToSuperAdmin
        ? await ensureRoleDoc('SuperAdmin')
        : null;
      await ctx.db.patch(existing._id, {
        emailVerified,
        ...(avatarUrl ? { avatarUrl } : {}),
        ...(promoteToSuperAdmin
          ? { roleName: 'SuperAdmin' as const, roleId: superAdminRole?._id }
          : {}),
        updatedAt: now,
      });
      return existing._id;
    }

    // Bind SuperAdmin role for verified allowlisted admin email, otherwise least-privilege Student role.
    const assignedRole = await ensureRoleDoc(targetRoleName);
    const unchkEmail = isUnchkEmail(email);

    const userId = await ctx.db.insert('users', {
      authUserId,
      email,
      name: displayName,
      initials: computeInitials(displayName),
      avatarColor: '#141413',
      ...(avatarUrl ? { avatarUrl } : {}),
      roleName: targetRoleName,
      roleId: assignedRole?._id,
      emailVerified,
      goal: args.goal?.trim() || 'Découvrir la tech',
      level: 'Débutant',
      technologies: [],
      onboardingCompleted: shouldBeSuperAdmin ? true : false,
      ...(shouldBeSuperAdmin ? { onboardingCompletedAt: now } : {}),
      academic: {
        isStudent: unchkEmail,
        university: unchkEmail
          ? 'UNCHK — Université numérique Cheikh Hamidou Kane'
          : '',
        filiere: unchkEmail
          ? args.filiere?.trim() || "Informatique, Développement d'Applications (IDA)"
          : '',
        level: args.academicLevel ?? 'L1',
        semester: args.semester ?? 'S1',
      },
      streakDays: 1,
      notifications: {
        emailReminders: true,
        liveSessionAlerts: true,
        weeklyTip: false,
        questionReplies: true,
      },
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.db.insert('notifications', {
      userId,
      type: 'system',
      title: 'Bienvenue sur Learnity',
      message:
        'Ton compte est prêt. Explore les leçons gratuites ou passe Premium pour débloquer tous les cours.',
      linkUrl: '/formations',
      read: false,
      createdAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.actions.emails.sendWelcome, {
      toEmail: email,
      toName: displayName,
    });

    return userId;
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;
    let avatarUrl = auth.appUser.avatarUrl;
    if (!avatarUrl && auth.authUserId) {
      try {
        const baUser = await authComponent.getAnyUserById(ctx, auth.authUserId);
        if (baUser && typeof baUser.image === 'string' && baUser.image.trim()) {
          avatarUrl = baUser.image.trim();
        }
      } catch {
        // ignore missing Better Auth record
      }
    }
    return {
      ...auth.appUser,
      emailVerified: auth.emailVerified,
      storedEmailVerified: Boolean(auth.appUser.emailVerified),
      ...(avatarUrl ? { avatarUrl } : {}),
      permissions: ROLE_DEFINITIONS[auth.role].permissions,
    };
  },
});

export const updateMyProfile = mutation({
  args: {
    name: v.optional(v.string()),
    avatarColor: v.optional(v.string()),
    goal: v.optional(v.string()),
    level: v.optional(courseLevelValidator),
    technologies: v.optional(v.array(v.string())),
    academic: v.optional(
      v.object({
        isStudent: v.boolean(),
        university: v.string(),
        filiere: v.string(),
        level: v.union(v.literal('L1'), v.literal('L2'), v.literal('L3')),
        semester: v.union(
          v.literal('S1'),
          v.literal('S2'),
          v.literal('S3'),
          v.literal('S4'),
          v.literal('S5')
        ),
      })
    ),
    notifications: v.optional(
      v.object({
        emailReminders: v.boolean(),
        liveSessionAlerts: v.boolean(),
        weeklyTip: v.boolean(),
        questionReplies: v.boolean(),
      })
    ),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const trimmedName = args.name?.trim();
    if (
      args.name !== undefined &&
      (!trimmedName || trimmedName.length < 2 || trimmedName.length > MAX_NAME_LEN)
    ) {
      throwAppError(
        'VALIDATION_ERROR',
        `Le nom doit contenir entre 2 et ${MAX_NAME_LEN} caractères.`
      );
    }

    const trimmedColor = args.avatarColor?.trim();
    const isValidHex =
      trimmedColor !== undefined && /^#[0-9a-fA-F]{6}$/.test(trimmedColor);
    if (trimmedColor !== undefined && !isValidHex) {
      throwAppError('VALIDATION_ERROR', "Couleur d'avatar invalide.");
    }

    const canEditAcademic = isUnchkEmail(auth.email) || isStaffRole(auth.role);
    const sanitizedGoal =
      args.goal !== undefined ? args.goal.trim().slice(0, MAX_GOAL_LEN) : undefined;
    const sanitizedTechnologies =
      args.technologies !== undefined
        ? sanitizeTechnologies(args.technologies, 12)
        : undefined;
    const sanitizedAcademic =
      canEditAcademic && args.academic !== undefined
        ? {
            ...args.academic,
            university: args.academic.university.trim().slice(0, MAX_ACADEMIC_FIELD_LEN),
            filiere: args.academic.filiere.trim().slice(0, MAX_ACADEMIC_FIELD_LEN),
          }
        : undefined;

    await ctx.db.patch('users', auth.appUser._id, {
      ...(trimmedName
        ? { name: trimmedName, initials: computeInitials(trimmedName) }
        : {}),
      ...(isValidHex ? { avatarColor: trimmedColor } : {}),
      ...(sanitizedGoal !== undefined ? { goal: sanitizedGoal } : {}),
      ...(args.level !== undefined ? { level: args.level } : {}),
      ...(sanitizedTechnologies !== undefined
        ? { technologies: sanitizedTechnologies }
        : {}),
      ...(sanitizedAcademic !== undefined ? { academic: sanitizedAcademic } : {}),
      ...(args.notifications !== undefined ? { notifications: args.notifications } : {}),
      updatedAt: Date.now(),
    });
    return auth.appUser._id;
  },
});

export const completeOnboarding = mutation({
  args: {
    technologies: v.array(v.string()),
    level: courseLevelValidator,
    goal: v.string(),
    academic: v.optional(
      v.object({
        filiere: v.string(),
        level: v.union(v.literal('L1'), v.literal('L2'), v.literal('L3')),
        semester: v.union(
          v.literal('S1'),
          v.literal('S2'),
          v.literal('S3'),
          v.literal('S4'),
          v.literal('S5')
        ),
      })
    ),
    /**
     * Set when the learner clicked « Je ne sais pas encore — passer » : onboarding
     * completes with an empty technology list (same state as a fresh profile) and the
     * adaptive engine recommends beginner-friendly content until they pick some.
     */
    skipTechnologies: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const cleanedTechs = args.skipTechnologies
      ? []
      : sanitizeTechnologies(args.technologies, 8);
    if (cleanedTechs.length === 0 && !args.skipTechnologies) {
      throwAppError(
        'VALIDATION_ERROR',
        'Choisis au moins une technologie pour personnaliser ton parcours.'
      );
    }
    const cleanedGoal = args.goal.trim().slice(0, MAX_GOAL_LEN);
    if (cleanedGoal.length < 2) {
      throwAppError('VALIDATION_ERROR', 'Choisis ton objectif principal.');
    }

    const unchkAllowed = isUnchkEmail(auth.email) || isStaffRole(auth.role);
    const now = Date.now();

    await ctx.db.patch('users', auth.appUser._id, {
      technologies: cleanedTechs,
      level: args.level,
      goal: cleanedGoal,
      onboardingCompleted: true,
      onboardingCompletedAt: auth.appUser.onboardingCompletedAt ?? now,
      ...(unchkAllowed && args.academic
        ? {
            academic: {
              isStudent: true,
              university: 'UNCHK — Université numérique Cheikh Hamidou Kane',
              filiere: args.academic.filiere.trim().slice(0, MAX_ACADEMIC_FIELD_LEN),
              level: args.academic.level,
              semester: args.academic.semester,
            },
          }
        : {}),
      updatedAt: now,
    });

    return await ctx.db.get('users', auth.appUser._id);
  },
});

/**
 * Admin / SuperAdmin directory — strips raw authUserId tokens and checks `user:read_all`.
 */
export const listForAdmin = query({
  args: {
    roleFilter: v.optional(roleNameValidator),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'user:read_all');
    const users = args.roleFilter
      ? await ctx.db
          .query('users')
          .withIndex('by_role', (q) => q.eq('roleName', args.roleFilter!))
          .collect()
      : await ctx.db.query('users').collect();

    return await Promise.all(
      users.map(async (u) => {
        let avatarUrl = u.avatarUrl;
        let emailVerified = Boolean(u.emailVerified);
        if ((!avatarUrl || !emailVerified) && u.authUserId) {
          try {
            const baUser = await authComponent.getAnyUserById(ctx, u.authUserId);
            if (baUser) {
              if (!avatarUrl && typeof baUser.image === 'string' && baUser.image.trim()) {
                avatarUrl = baUser.image.trim();
              }
              if (!emailVerified && Boolean(baUser.emailVerified)) {
                emailVerified = true;
              }
            }
          } catch {
            // ignore missing Better Auth record
          }
        }
        return {
          _id: u._id,
          name: u.name,
          initials: u.initials,
          avatarColor: u.avatarColor,
          avatarUrl,
          email: u.email,
          emailVerified,
          roleName: u.roleName,
          goal: u.goal,
          level: u.level,
          academic: u.academic,
          streakDays: u.streakDays,
          isActive: u.isActive,
          createdAt: u.createdAt,
        };
      })
    );
  },
});

/**
 * Strict SuperAdmin-only role assignment. Prevents privilege escalation.
 */
export const assignRole = mutation({
  args: {
    targetUserId: v.id('users'),
    roleName: roleNameValidator,
  },
  handler: async (ctx, args) => {
    const actor = await requirePermission(
      ctx,
      'role:manage',
      'Seul un SuperAdmin peut modifier le rôle d’un utilisateur.'
    );
    const target = await ctx.db.get(args.targetUserId);
    if (!target) {
      throwAppError('NOT_FOUND', 'Utilisateur introuvable.');
    }
    if (target._id === actor.appUser._id && args.roleName !== 'SuperAdmin') {
      throwAppError(
        'VALIDATION_ERROR',
        'Un SuperAdmin ne peut pas révoquer son propre rôle SuperAdmin.'
      );
    }

    const roleDoc = await ctx.db
      .query('roles')
      .withIndex('by_name', (q) => q.eq('name', args.roleName))
      .unique();

    await ctx.db.patch(target._id, {
      roleName: args.roleName,
      roleId: roleDoc?._id,
      updatedAt: Date.now(),
    });

    await ctx.db.insert('notifications', {
      userId: target._id,
      type: 'system',
      title: 'Rôle mis à jour',
      message: `Ton rôle Learnity est désormais : ${ROLE_DEFINITIONS[args.roleName].label}.`,
      linkUrl: '/tableau-de-bord',
      read: false,
      createdAt: Date.now(),
    });

    return { userId: target._id, roleName: args.roleName };
  },
});

/**
 * Checks whether at least one real Better Auth SuperAdmin exists (excluding the seed placeholder).
 */
export const hasRealSuperAdmin = query({
  args: {},
  handler: async (ctx) => {
    const superAdmins = await ctx.db
      .query('users')
      .withIndex('by_role', (q) => q.eq('roleName', 'SuperAdmin'))
      .collect();
    return superAdmins.some(
      (u) => u.isActive && u.authUserId !== 'seed_superadmin_learnity'
    );
  },
});

/**
 * Promotes the currently signed-in Better Auth user to `SuperAdmin` in Convex `users`
 * when either:
 * 1. No real SuperAdmin exists yet (initial bootstrap), OR
 * 2. A valid server `ADMIN_ACCESS_PASSCODE` is provided.
 */
export const bootstrapSuperAdmin = mutation({
  args: {
    passcode: v.optional(v.string()),
    name: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const authUser = await authComponent.safeGetAuthUser(ctx);
    if (!authUser) {
      throwAppError('UNAUTHENTICATED', 'Connexion email/mot de passe requise.');
    }
    if (!authUser.emailVerified) {
      throwAppError(
        'FORBIDDEN',
        'Vérification de ton adresse e-mail requise avant toute promotion administrateur.'
      );
    }

    const authUserId = String(authUser._id);
    const email = String(authUser.email ?? '').trim().toLowerCase();
    const displayName = String(
      args.name?.trim() || authUser.name || email.split('@')[0] || 'SuperAdmin'
    )
      .trim()
      .slice(0, MAX_NAME_LEN);

    const superAdmins = await ctx.db
      .query('users')
      .withIndex('by_role', (q) => q.eq('roleName', 'SuperAdmin'))
      .collect();
    const realSuperAdminExists = superAdmins.some(
      (u) => u.isActive && u.authUserId !== 'seed_superadmin_learnity'
    );

    const existing = await ctx.db
      .query('users')
      .withIndex('by_auth_user_id', (q) => q.eq('authUserId', authUserId))
      .unique();

    if (existing && (existing.roleName === 'SuperAdmin' || existing.roleName === 'Admin')) {
      return { userId: existing._id, roleName: existing.roleName };
    }

    const envPasscode = process.env.ADMIN_ACCESS_PASSCODE?.trim();
    const providedPasscode = args.passcode?.trim();
    const passcodeValid = Boolean(
      envPasscode &&
        providedPasscode &&
        timingSafeEqualStrings(providedPasscode, envPasscode)
    );

    if (realSuperAdminExists && !passcodeValid) {
      throwAppError(
        'FORBIDDEN',
        'Un compte SuperAdmin existe déjà. Connecte-toi avec ce compte ou fournis le code d’accès administrateur.'
      );
    }

    const now = Date.now();
    let superAdminRole = await ctx.db
      .query('roles')
      .withIndex('by_name', (q) => q.eq('name', 'SuperAdmin'))
      .unique();

    if (!superAdminRole) {
      const def = ROLE_DEFINITIONS.SuperAdmin;
      const roleId = await ctx.db.insert('roles', {
        name: def.name,
        label: def.label,
        description: def.description,
        permissions: def.permissions,
        rank: def.rank,
        isSystem: true,
        updatedAt: now,
      });
      superAdminRole = await ctx.db.get(roleId);
    }

    if (existing) {
      await ctx.db.patch('users', existing._id, {
        roleName: 'SuperAdmin',
        roleId: superAdminRole?._id,
        emailVerified: true,
        onboardingCompleted: true,
        onboardingCompletedAt: existing.onboardingCompletedAt ?? now,
        updatedAt: now,
      });
      return { userId: existing._id, roleName: 'SuperAdmin' as const };
    }

    const userId = await ctx.db.insert('users', {
      authUserId,
      email,
      name: displayName,
      initials: computeInitials(displayName),
      avatarColor: '#141413',
      roleName: 'SuperAdmin',
      roleId: superAdminRole?._id,
      emailVerified: true,
      goal: 'Administrer la plateforme Learnity',
      level: 'Avancé',
      technologies: ['React', 'Next.js', 'TypeScript'],
      onboardingCompleted: true,
      onboardingCompletedAt: now,
      academic: {
        isStudent: false,
        university: 'Learnity',
        filiere: 'Administration',
        level: 'L3',
        semester: 'S5',
      },
      streakDays: 1,
      notifications: {
        emailReminders: true,
        liveSessionAlerts: true,
        weeklyTip: true,
        questionReplies: true,
      },
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });

    return { userId, roleName: 'SuperAdmin' as const };
  },
});

/**
 * Self-service account deletion (Loi CDP 2008-12 / RGPD).
 * Deletes personal records, anonymizes public/accounting records, revokes active
 * subscriptions, deletes Better Auth records, and removes the `users` document.
 */
export const deleteMyAccount = mutation({
  args: {
    confirmation: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    if (args.confirmation.trim().toUpperCase() !== 'SUPPRIMER') {
      throwAppError(
        'VALIDATION_ERROR',
        'Tape exactement « SUPPRIMER » pour confirmer la suppression définitive.'
      );
    }

    if (auth.appUser.roleName === 'SuperAdmin') {
      const superAdmins = await ctx.db
        .query('users')
        .withIndex('by_role', (q) => q.eq('roleName', 'SuperAdmin'))
        .collect();
      const otherActive = superAdmins.some(
        (u) =>
          u._id !== auth.appUser._id &&
          u.isActive &&
          u.authUserId !== 'seed_superadmin_learnity'
      );
      if (!otherActive) {
        throwAppError(
          'VALIDATION_ERROR',
          'Impossible de supprimer le dernier compte SuperAdmin actif.'
        );
      }
    }

    const summary = await cascadeDeleteUserAccount(
      ctx,
      auth.appUser._id,
      auth.appUser.authUserId,
      auth.appUser.email
    );

    return {
      deleted: true,
      ...summary,
    };
  },
});

/**
 * SuperAdmin-only cascade deletion for another user's account.
 */
export const deleteUserAccount = mutation({
  args: {
    targetUserId: v.id('users'),
  },
  handler: async (ctx, args) => {
    const actor = await requirePermission(
      ctx,
      'role:manage',
      'Seul un SuperAdmin peut supprimer le compte d’un autre utilisateur.'
    );

    if (args.targetUserId === actor.appUser._id) {
      throwAppError(
        'VALIDATION_ERROR',
        'Utilise la suppression personnelle depuis ton profil pour supprimer ton propre compte.'
      );
    }

    const target = await ctx.db.get('users', args.targetUserId);
    if (!target) {
      throwAppError('NOT_FOUND', 'Utilisateur introuvable.');
    }

    if (target.roleName === 'SuperAdmin') {
      const superAdmins = await ctx.db
        .query('users')
        .withIndex('by_role', (q) => q.eq('roleName', 'SuperAdmin'))
        .collect();
      const otherActive = superAdmins.some(
        (u) =>
          u._id !== target._id &&
          u.isActive &&
          u.authUserId !== 'seed_superadmin_learnity'
      );
      if (!otherActive) {
        throwAppError(
          'VALIDATION_ERROR',
          'Impossible de supprimer le dernier compte SuperAdmin actif.'
        );
      }
    }

    const summary = await cascadeDeleteUserAccount(
      ctx,
      target._id,
      target.authUserId,
      target.email
    );

    return {
      deleted: true,
      targetUserId: args.targetUserId,
      ...summary,
    };
  },
});
