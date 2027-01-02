import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { subscriptionScopeValidator } from './schema';
import { authComponent } from './auth';
import {
  getOptionalAuthUser,
  isConvexSubscriptionActive,
  requireAuthUser,
  requirePermission,
} from './lib/rbac';
import { canAccessUnchk } from '../lib/core/unchk-access';
import { throwAppError } from './lib/errors';

const DAY_MS = 24 * 60 * 60 * 1000;
const GRACE_DAYS = 5;

export const mySubscriptions = query({
  args: {},
  handler: async (ctx) => {
    const auth = await requireAuthUser(ctx);
    const subs = await ctx.db
      .query('subscriptions')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .collect();
    return subs.sort((a, b) => b.updatedAt - a.updatedAt);
  },
});

export const mySummary = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;
    const now = Date.now();
    const subs = await ctx.db
      .query('subscriptions')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .collect();

    const activeSubs = subs.filter((s) => isConvexSubscriptionActive(s, now));
    const hasAllCourses = activeSubs.some((s) => s.scope === 'all_courses');
    const hasReinforcement = activeSubs.some((s) => s.scope === 'reinforcement');
    const ownedCourseIds = activeSubs
      .filter((s) => s.scope === 'course' && s.courseId)
      .map((s) => s.courseId!);

    const activeSubscriptions = await Promise.all(
      activeSubs.map(async (sub) => {
        let courseSlug: string | undefined;
        if (sub.scope === 'course' && sub.courseId) {
          const course = await ctx.db.get(sub.courseId);
          courseSlug = course?.slug;
        }
        return {
          id: String(sub._id),
          scope: sub.scope,
          planId: sub.planId,
          courseId: sub.courseId ? String(sub.courseId) : undefined,
          courseSlug,
          startsAt: sub.startsAt,
          endsAt: sub.endsAt,
          source: sub.source,
          status: sub.status,
        };
      })
    );

    let inGraceBanner = false;
    let needsReminderJ3 = false;
    let daysRemaining: number | null = null;
    let graceDaysRemaining: number | null = null;

    for (const sub of activeSubs) {
      if (sub.endsAt === null) continue;
      if (now <= sub.endsAt) {
        const days = Math.ceil((sub.endsAt - now) / DAY_MS);
        daysRemaining = daysRemaining === null ? days : Math.max(daysRemaining, days);
        if (days <= 3) {
          needsReminderJ3 = true;
        }
      } else {
        const graceEnd = sub.endsAt + GRACE_DAYS * DAY_MS;
        if (now <= graceEnd) {
          inGraceBanner = true;
          const gDays = Math.max(0, Math.ceil((graceEnd - now) / DAY_MS));
          graceDaysRemaining =
            graceDaysRemaining === null ? gDays : Math.max(graceDaysRemaining, gDays);
        }
      }
    }

    return {
      hasAllCourses,
      hasReinforcement,
      ownedCourseIds,
      activeSubscriptions,
      inGraceBanner,
      needsReminderJ3,
      daysRemaining,
      graceDaysRemaining,
      activeCount: activeSubs.length,
    };
  },
});

export const listAllForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, 'payment:read_all');
    const subs = await ctx.db.query('subscriptions').collect();
    return subs.sort((a, b) => b.updatedAt - a.updatedAt);
  },
});

export const adminGrant = mutation({
  args: {
    userId: v.id('users'),
    scope: subscriptionScopeValidator,
    courseId: v.optional(v.id('courses')),
    durationDays: v.optional(v.number()),
    planId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'subscription:manage');
    const user = await ctx.db.get(args.userId);
    if (!user) {
      throwAppError('NOT_FOUND', 'Utilisateur introuvable.');
    }

    if (args.scope === 'course' && !args.courseId) {
      throwAppError(
        'VALIDATION_ERROR',
        'courseId requis pour un accès à vie sur un cours.'
      );
    }

    let targetEmailVerified = Boolean(user.emailVerified);
    if (!targetEmailVerified && user.authUserId) {
      try {
        const baUser = await authComponent.getAnyUserById(ctx, user.authUserId);
        if (baUser && Boolean(baUser.emailVerified)) {
          targetEmailVerified = true;
        }
      } catch {
        // ignore missing Better Auth record
      }
    }
    const targetEligibleForUnchk = canAccessUnchk({
      email: user.email,
      emailVerified: targetEmailVerified,
      roleName: user.roleName,
    });

    if (args.scope === 'reinforcement' && !targetEligibleForUnchk) {
      throwAppError(
        'FORBIDDEN',
        'Impossible d’attribuer un Pass Renforcement UNCHK à un compte sans adresse @unchk.edu.sn vérifiée.'
      );
    }

    if (args.scope === 'course' && args.courseId) {
      const course = await ctx.db.get(args.courseId);
      if (!course) {
        throwAppError('NOT_FOUND', 'Formation introuvable.');
      }
      if (course.kind === 'reinforcement' && !targetEligibleForUnchk) {
        throwAppError(
          'FORBIDDEN',
          'Impossible d’attribuer un cours UNCHK à un compte sans adresse @unchk.edu.sn vérifiée.'
        );
      }
    }

    const now = Date.now();
    const durationDays =
      args.durationDays !== undefined ? Math.max(1, Math.round(args.durationDays)) : null;

    const existing = await ctx.db
      .query('subscriptions')
      .withIndex('by_user_scope', (q) =>
        q.eq('userId', args.userId).eq('scope', args.scope)
      )
      .collect();

    const matching = existing.find((s) =>
      args.scope === 'course'
        ? s.courseId === args.courseId && s.status !== 'revoked'
        : s.status !== 'revoked'
    );

    const nextEndsAt =
      durationDays === null
        ? null
        : Math.max(now, matching?.endsAt ?? now) + durationDays * DAY_MS;

    let subscriptionId;
    if (matching) {
      await ctx.db.patch(matching._id, {
        status: 'active',
        endsAt: nextEndsAt,
        planId: args.planId ?? matching.planId,
        source: 'admin_grant',
        updatedAt: now,
      });
      subscriptionId = matching._id;
    } else {
      subscriptionId = await ctx.db.insert('subscriptions', {
        userId: args.userId,
        planId: args.planId,
        scope: args.scope,
        courseId: args.courseId,
        status: 'active',
        startsAt: now,
        endsAt: nextEndsAt,
        source: 'admin_grant',
        createdAt: now,
        updatedAt: now,
      });
    }

    await ctx.db.insert('notifications', {
      userId: args.userId,
      type: 'subscription',
      title: 'Accès Premium activé',
      message:
        args.scope === 'reinforcement'
          ? 'Ton accès Pass Renforcement UNCHK a été activé.'
          : args.scope === 'all_courses'
            ? 'Ton abonnement Premium Learnity est désormais actif.'
            : 'Ton accès à vie au cours a été activé.',
      linkUrl: '/tableau-de-bord',
      read: false,
      createdAt: now,
    });

    return { subscriptionId, endsAt: nextEndsAt };
  },
});

export const adminRevoke = mutation({
  args: {
    subscriptionId: v.id('subscriptions'),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'subscription:manage');
    const sub = await ctx.db.get(args.subscriptionId);
    if (!sub) {
      throwAppError('NOT_FOUND', 'Abonnement introuvable.');
    }
    await ctx.db.patch(sub._id, {
      status: 'revoked',
      updatedAt: Date.now(),
    });
    return { subscriptionId: sub._id, status: 'revoked' as const };
  },
});
