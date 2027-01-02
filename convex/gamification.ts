import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { internalMutation, mutation, query, type MutationCtx } from './_generated/server';
import { throwAppError } from './lib/errors';
import {
  canAuthAccessUnchk,
  getOptionalAuthUser,
  isAdminRole,
  requireAuthUser,
} from './lib/rbac';
import { XP_DAILY_CAPS, XP_REWARD_AMOUNTS } from '../lib/core/gamification-engine';
import {
  buildLast7DaysCalendar,
  computeEffectiveStreakDisplay,
  computeLevelFromXp,
  computeNextStreakState,
  DAILY_QUEST_BLUEPRINTS,
  evaluateDailyQuests,
  makeDailyQuestKey,
  MAX_STREAK_SHIELDS,
  parseUtcDateKey,
  toUtcDateKey,
} from '../lib/core/gamification-levels';

const xpReasonValidator = v.union(
  v.literal('lesson_complete'),
  v.literal('quiz_pass'),
  v.literal('quiz_perfect'),
  v.literal('exercise_done'),
  v.literal('project_done'),
  v.literal('challenge_done'),
  v.literal('community_contribution'),
  v.literal('daily_quest'),
  v.literal('boss_defeated'),
  v.literal('admin_bonus')
);

const dailyQuestIdValidator = v.union(
  v.literal('daily_lesson'),
  v.literal('daily_practice'),
  v.literal('daily_xp')
);

/**
 * Plain helper called inside learning mutations (completeLesson, submitAttempt, etc.)
 * to keep the learner's benevolent streak, shields, and defeated boss list in sync atomically.
 */
export async function recordUserGamificationActivity(
  ctx: MutationCtx,
  params: {
    userId: Id<'users'>;
    now: number;
    defeatedBossQuizId?: string;
  }
) {
  const todayKey = toUtcDateKey(params.now);
  const user = await ctx.db.get('users', params.userId);
  if (!user) return null;

  const existing = await ctx.db
    .query('userGamification')
    .withIndex('by_user', (q) => q.eq('userId', params.userId))
    .unique();

  const baseState = existing
    ? {
        currentStreak: existing.currentStreak,
        longestStreak: existing.longestStreak,
        lastActiveDate: existing.lastActiveDate ?? null,
        activeDates: existing.activeDates,
        shieldedDates: existing.shieldedDates,
        streakShields: existing.streakShields,
      }
    : {
        currentStreak: Math.max(0, user.streakDays ?? 0),
        longestStreak: Math.max(0, user.streakDays ?? 0),
        lastActiveDate: null,
        activeDates: [],
        shieldedDates: [],
        streakShields: 1, // 1 welcome shield offered to every learner
      };

  const transition = computeNextStreakState(baseState, todayKey);
  const defeatedBossQuizIds = existing ? [...existing.defeatedBossQuizIds] : [];
  if (
    params.defeatedBossQuizId &&
    !defeatedBossQuizIds.includes(params.defeatedBossQuizId)
  ) {
    defeatedBossQuizIds.push(params.defeatedBossQuizId);
  }

  if (existing) {
    await ctx.db.patch('userGamification', existing._id, {
      currentStreak: transition.currentStreak,
      longestStreak: transition.longestStreak,
      lastActiveDate: transition.lastActiveDate ?? todayKey,
      activeDates: transition.activeDates,
      shieldedDates: transition.shieldedDates,
      streakShields: transition.streakShields,
      defeatedBossQuizIds,
      updatedAt: params.now,
    });
  } else {
    await ctx.db.insert('userGamification', {
      userId: params.userId,
      currentStreak: transition.currentStreak,
      longestStreak: transition.longestStreak,
      lastActiveDate: transition.lastActiveDate ?? todayKey,
      activeDates: transition.activeDates,
      shieldedDates: transition.shieldedDates,
      streakShields: transition.streakShields,
      claimedQuestKeys: [],
      defeatedBossQuizIds,
      updatedAt: params.now,
    });
  }

  // Keep denormalized users.streakDays in sync for leaderboard & profile views
  if (user.streakDays !== transition.currentStreak) {
    await ctx.db.patch('users', user._id, {
      streakDays: transition.currentStreak,
      updatedAt: params.now,
    });
  }

  return transition;
}

export const recordXpTransactionInternal = internalMutation({
  args: {
    userId: v.id('users'),
    reason: xpReasonValidator,
    targetId: v.string(),
    courseId: v.optional(v.id('courses')),
    customAmount: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (!user || !user.isActive) {
      throwAppError('UNAUTHENTICATED', 'Utilisateur introuvable.');
    }

    const baseAmount = args.customAmount ?? XP_REWARD_AMOUNTS[args.reason] ?? 10;
    const now = Date.now();
    const startOfDayMs = new Date().setHours(0, 0, 0, 0);

    // Anti-fraud: check uniqueness per (userId, reason, targetId) in O(1) via compound index
    const alreadyAwarded = await ctx.db
      .query('xpTransactions')
      .withIndex('by_user_reason_target', (q) =>
        q
          .eq('userId', args.userId)
          .eq('reason', args.reason)
          .eq('targetId', args.targetId)
      )
      .first();
    if (alreadyAwarded) {
      return { awarded: false, reason: 'XP déjà attribué pour cette action.' };
    }

    // Anti-fraud: daily cap check bounded to today's transactions for this reason
    const todayTxs = await ctx.db
      .query('xpTransactions')
      .withIndex('by_user_reason_created', (q) =>
        q
          .eq('userId', args.userId)
          .eq('reason', args.reason)
          .gte('createdAt', startOfDayMs)
      )
      .collect();
    const todayTotalForReason = todayTxs.reduce((sum, tx) => sum + tx.amount, 0);
    const dailyCap = XP_DAILY_CAPS[args.reason] ?? 500;

    if (todayTotalForReason + baseAmount > dailyCap) {
      return { awarded: false, reason: 'Plafond journalier de XP atteint pour cette catégorie.' };
    }

    const txId = await ctx.db.insert('xpTransactions', {
      userId: args.userId,
      reason: args.reason,
      targetId: args.targetId,
      courseId: args.courseId,
      amount: baseAmount,
      createdAt: now,
    });

    await addUserDenormalizedXp(ctx, {
      userId: args.userId,
      deltaXp: baseAmount,
      now,
    });

    return { awarded: true, amount: baseAmount, txId };
  },
});

const LEADERBOARD_LIMIT = 50;
const LEADERBOARD_TX_SCAN_CAP = 5000;

/**
 * Increments denormalized `totalXp` on `userGamification` when XP is awarded,
 * enabling O(50) global leaderboard reads via the `by_total_xp` index.
 */
export async function addUserDenormalizedXp(
  ctx: MutationCtx,
  params: { userId: Id<'users'>; deltaXp: number; now: number }
) {
  if (params.deltaXp <= 0) return;
  const existing = await ctx.db
    .query('userGamification')
    .withIndex('by_user', (q) => q.eq('userId', params.userId))
    .unique();
  if (existing) {
    await ctx.db.patch('userGamification', existing._id, {
      totalXp: (existing.totalXp ?? 0) + params.deltaXp,
      updatedAt: params.now,
    });
  }
}

export const getLeaderboard = query({
  args: {
    period: v.union(v.literal('global'), v.literal('weekly'), v.literal('monthly')),
    courseId: v.optional(v.id('courses')),
  },
  handler: async (ctx, args) => {
    if (args.courseId) {
      const course = await ctx.db.get('courses', args.courseId);
      if (!course) return [];
      const auth = await getOptionalAuthUser(ctx);
      if (course.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
        return [];
      }
      if (
        course.status !== 'Publié' &&
        !(auth && (isAdminRole(auth.role) || course.ownerId === auth.appUser._id))
      ) {
        return [];
      }
    }

    const now = Date.now();
    const cutoff =
      args.period === 'weekly'
        ? now - 7 * 24 * 60 * 60 * 1000
        : args.period === 'monthly'
          ? now - 30 * 24 * 60 * 60 * 1000
          : 0;

    // 1. Aggregate XP with a single bounded indexed query (no 1,500-query N+1 loops).
    const xpByUser = new Map<Id<'users'>, number>();

    if (cutoff === 0 && !args.courseId) {
      // Fast path for global leaderboard: read denormalized totalXp via by_total_xp index (O(50)).
      const topGamification = await ctx.db
        .query('userGamification')
        .withIndex('by_total_xp')
        .order('desc')
        .take(LEADERBOARD_LIMIT * 2);

      for (const g of topGamification) {
        if ((g.totalXp ?? 0) > 0) {
          xpByUser.set(g.userId, g.totalXp ?? 0);
        }
      }

      // Fallback for legacy/unbackfilled deployments: single bounded indexed scan.
      if (xpByUser.size < LEADERBOARD_LIMIT) {
        const recentTxs = await ctx.db
          .query('xpTransactions')
          .withIndex('by_created_at')
          .order('desc')
          .take(LEADERBOARD_TX_SCAN_CAP);
        const scannedByUser = new Map<Id<'users'>, number>();
        for (const tx of recentTxs) {
          scannedByUser.set(tx.userId, (scannedByUser.get(tx.userId) ?? 0) + tx.amount);
        }
        for (const [uid, scannedXp] of scannedByUser.entries()) {
          xpByUser.set(uid, Math.max(xpByUser.get(uid) ?? 0, scannedXp));
        }
      }
    } else if (args.courseId) {
      const courseId = args.courseId;
      const txs = await ctx.db
        .query('xpTransactions')
        .withIndex('by_course_created', (q) =>
          cutoff > 0
            ? q.eq('courseId', courseId).gte('createdAt', cutoff)
            : q.eq('courseId', courseId)
        )
        .order('desc')
        .take(LEADERBOARD_TX_SCAN_CAP);
      for (const tx of txs) {
        xpByUser.set(tx.userId, (xpByUser.get(tx.userId) ?? 0) + tx.amount);
      }
    } else {
      const txs = await ctx.db
        .query('xpTransactions')
        .withIndex('by_created_at', (q) => q.gte('createdAt', cutoff))
        .order('desc')
        .take(LEADERBOARD_TX_SCAN_CAP);
      for (const tx of txs) {
        xpByUser.set(tx.userId, (xpByUser.get(tx.userId) ?? 0) + tx.amount);
      }
    }

    // 2. Fetch user profiles ONLY for top candidates (at most 2x LEADERBOARD_LIMIT to account for inactive users).
    const sortedCandidateIds = Array.from(xpByUser.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, LEADERBOARD_LIMIT * 2)
      .map(([uid]) => uid);

    const candidateDocs = await Promise.all(
      sortedCandidateIds.map((uid) => ctx.db.get('users', uid))
    );

    const activeUsers = candidateDocs.filter(
      (u): u is NonNullable<typeof u> => Boolean(u && u.isActive)
    );

    // Pad with top-streak active users if fewer than LEADERBOARD_LIMIT have XP in this window.
    if (activeUsers.length < LEADERBOARD_LIMIT) {
      const seen = new Set<string>(activeUsers.map((u) => String(u._id)));
      const fallbackUsers = await ctx.db
        .query('users')
        .withIndex('by_active_streak', (q) => q.eq('isActive', true))
        .order('desc')
        .take(LEADERBOARD_LIMIT);
      for (const u of fallbackUsers) {
        if (activeUsers.length >= LEADERBOARD_LIMIT) break;
        if (!seen.has(String(u._id))) {
          seen.add(String(u._id));
          activeUsers.push(u);
        }
      }
    }

    // Keep top LEADERBOARD_LIMIT sorted by XP then streak before enriching badges/courses.
    const finalists = activeUsers
      .map((u) => ({ user: u, xp: xpByUser.get(u._id) ?? 0 }))
      .sort((a, b) => b.xp - a.xp || b.user.streakDays - a.user.streakDays)
      .slice(0, LEADERBOARD_LIMIT);

    // 3. Enrich badges & completed courses in parallel ONLY for the <=50 finalists.
    const enriched = await Promise.all(
      finalists.map(async ({ user: u, xp }) => {
        const [achievements, enrollments] = await Promise.all([
          ctx.db
            .query('achievements')
            .withIndex('by_user', (q) => q.eq('userId', u._id))
            .take(200),
          ctx.db
            .query('enrollments')
            .withIndex('by_user', (q) => q.eq('userId', u._id))
            .take(200),
        ]);
        const completedCoursesCount = enrollments.filter(
          (e) => e.status === 'completed'
        ).length;

        return {
          userId: String(u._id),
          userName: u.name,
          initials: u.initials,
          avatarColor: u.avatarColor ?? '#FF5218',
          xp,
          streakDays: u.streakDays,
          completedCoursesCount,
          badgeCount: achievements.length,
        };
      })
    );

    return enriched.map((item, idx) => ({ ...item, rank: idx + 1 }));
  },
});

export const getMyXpSummary = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;

    const txs = await ctx.db
      .query('xpTransactions')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .collect();

    let totalXp = 0;
    const courseXpByCourseId: Record<string, number> = {};
    for (const tx of txs) {
      totalXp += tx.amount;
      if (tx.courseId) {
        const key = String(tx.courseId);
        courseXpByCourseId[key] = (courseXpByCourseId[key] ?? 0) + tx.amount;
      }
    }

    return {
      totalXp,
      courseXpByCourseId,
    };
  },
});

export const listMyBadges = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return [];
    const achievements = await ctx.db
      .query('achievements')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .collect();
    return achievements;
  },
});

export const getMyGamificationHub = query({
  args: {
    todayKey: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;

    const todayKey = /^\d{4}-\d{2}-\d{2}$/.test(args.todayKey)
      ? args.todayKey
      : '2026-01-01';
    const dayStartMs = parseUtcDateKey(todayKey);
    const dayEndMs = dayStartMs + 24 * 60 * 60 * 1000;

    const [txs, gamificationDoc] = await Promise.all([
      ctx.db
        .query('xpTransactions')
        .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
        .collect(),
      ctx.db
        .query('userGamification')
        .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
        .unique(),
    ]);

    let totalXp = 0;
    let lessonsCompletedToday = 0;
    let practiceCompletedToday = 0;
    let xpEarnedToday = 0;

    for (const tx of txs) {
      totalXp += tx.amount;
      if (tx.createdAt >= dayStartMs && tx.createdAt < dayEndMs) {
        if (tx.reason !== 'daily_quest') {
          xpEarnedToday += tx.amount;
        }
        if (tx.reason === 'lesson_complete') {
          lessonsCompletedToday += 1;
        }
        if (
          tx.reason === 'quiz_pass' ||
          tx.reason === 'quiz_perfect' ||
          tx.reason === 'exercise_done' ||
          tx.reason === 'challenge_done' ||
          tx.reason === 'boss_defeated'
        ) {
          practiceCompletedToday += 1;
        }
      }
    }

    const streakState = gamificationDoc
      ? {
          currentStreak: gamificationDoc.currentStreak,
          longestStreak: gamificationDoc.longestStreak,
          lastActiveDate: gamificationDoc.lastActiveDate ?? null,
          activeDates: gamificationDoc.activeDates,
          shieldedDates: gamificationDoc.shieldedDates,
          streakShields: gamificationDoc.streakShields,
        }
      : {
          currentStreak: Math.max(0, auth.appUser.streakDays ?? 0),
          longestStreak: Math.max(0, auth.appUser.streakDays ?? 0),
          lastActiveDate: null,
          activeDates: [],
          shieldedDates: [],
          streakShields: 1,
        };

    const displayStreak = computeEffectiveStreakDisplay(streakState, todayKey);
    const calendar = buildLast7DaysCalendar(
      todayKey,
      streakState.activeDates,
      streakState.shieldedDates
    );
    const dailyQuests = evaluateDailyQuests({
      todayKey,
      lessonsCompletedToday,
      practiceCompletedToday,
      xpEarnedToday,
      claimedQuestKeys: gamificationDoc?.claimedQuestKeys ?? [],
    });

    const lastShieldedDate =
      streakState.shieldedDates.length > 0
        ? streakState.shieldedDates[streakState.shieldedDates.length - 1]
        : null;

    return {
      totalXp,
      level: computeLevelFromXp(totalXp),
      streak: {
        current: displayStreak.effectiveStreak,
        longest: streakState.longestStreak,
        shields: streakState.streakShields,
        maxShields: MAX_STREAK_SHIELDS,
        isActiveToday: displayStreak.isActiveToday,
        lastShieldedDate,
        daysUntilNextShield: displayStreak.daysUntilNextShield,
        calendar,
      },
      dailyQuests,
      defeatedBossQuizIds: gamificationDoc?.defeatedBossQuizIds ?? [],
      todayKey,
    };
  },
});

export const recordDailyActivity = mutation({
  args: {
    defeatedBossQuizId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const transition = await recordUserGamificationActivity(ctx, {
      userId: auth.appUser._id,
      now: Date.now(),
      defeatedBossQuizId: args.defeatedBossQuizId,
    });
    return transition;
  },
});

export const claimDailyQuest = mutation({
  args: {
    questId: dailyQuestIdValidator,
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();
    const todayKey = toUtcDateKey(now);
    const dayStartMs = parseUtcDateKey(todayKey);
    const dayEndMs = dayStartMs + 24 * 60 * 60 * 1000;

    const blueprint = DAILY_QUEST_BLUEPRINTS.find((q) => q.id === args.questId);
    if (!blueprint) {
      throwAppError('NOT_FOUND', 'Quête quotidienne introuvable.');
    }

    const questKey = makeDailyQuestKey(todayKey, args.questId);

    const [txs, existingDoc] = await Promise.all([
      ctx.db
        .query('xpTransactions')
        .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
        .collect(),
      ctx.db
        .query('userGamification')
        .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
        .unique(),
    ]);

    if (existingDoc?.claimedQuestKeys.includes(questKey)) {
      return { claimed: false, alreadyClaimed: true, xpAwarded: 0 };
    }

    let lessonsCompletedToday = 0;
    let practiceCompletedToday = 0;
    let xpEarnedToday = 0;

    for (const tx of txs) {
      if (tx.createdAt >= dayStartMs && tx.createdAt < dayEndMs) {
        if (tx.reason !== 'daily_quest') {
          xpEarnedToday += tx.amount;
        }
        if (tx.reason === 'lesson_complete') {
          lessonsCompletedToday += 1;
        }
        if (
          tx.reason === 'quiz_pass' ||
          tx.reason === 'quiz_perfect' ||
          tx.reason === 'exercise_done' ||
          tx.reason === 'challenge_done' ||
          tx.reason === 'boss_defeated'
        ) {
          practiceCompletedToday += 1;
        }
      }
    }

    const evaluated = evaluateDailyQuests({
      todayKey,
      lessonsCompletedToday,
      practiceCompletedToday,
      xpEarnedToday,
      claimedQuestKeys: existingDoc?.claimedQuestKeys ?? [],
    });

    const targetQuest = evaluated.find((q) => q.id === args.questId);
    if (!targetQuest || !targetQuest.completed) {
      throwAppError(
        'VALIDATION_ERROR',
        "Cette quête n'est pas encore terminée aujourd'hui."
      );
    }

    // Idempotent XP transaction check
    const alreadyHasTx = txs.some(
      (tx) => tx.reason === 'daily_quest' && tx.targetId === questKey
    );
    if (!alreadyHasTx) {
      await ctx.db.insert('xpTransactions', {
        userId: auth.appUser._id,
        reason: 'daily_quest',
        targetId: questKey,
        amount: blueprint.xpReward,
        createdAt: now,
      });
      await addUserDenormalizedXp(ctx, {
        userId: auth.appUser._id,
        deltaXp: blueprint.xpReward,
        now,
      });
    }

    const nextClaimedKeys = Array.from(
      new Set([...(existingDoc?.claimedQuestKeys ?? []), questKey])
    ).slice(-45);

    if (existingDoc) {
      await ctx.db.patch('userGamification', existingDoc._id, {
        claimedQuestKeys: nextClaimedKeys,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert('userGamification', {
        userId: auth.appUser._id,
        currentStreak: Math.max(1, auth.appUser.streakDays ?? 1),
        longestStreak: Math.max(1, auth.appUser.streakDays ?? 1),
        lastActiveDate: todayKey,
        activeDates: [todayKey],
        shieldedDates: [],
        streakShields: 1,
        claimedQuestKeys: nextClaimedKeys,
        defeatedBossQuizIds: [],
        updatedAt: now,
      });
    }

    await recordUserGamificationActivity(ctx, {
      userId: auth.appUser._id,
      now,
    });

    return {
      claimed: true,
      alreadyClaimed: false,
      xpAwarded: blueprint.xpReward,
      questTitle: blueprint.title,
    };
  },
});
