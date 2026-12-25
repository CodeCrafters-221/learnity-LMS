import { v } from 'convex/values';
import { internalMutation, mutation, query } from './_generated/server';
import { throwAppError } from './lib/errors';
import { requireAuthUser, requirePermission } from './lib/rbac';
import { getOptionalAuthUser } from './lib/rbac';
import { XP_DAILY_CAPS, XP_REWARD_AMOUNTS } from '../lib/core/gamification-engine';

const xpReasonValidator = v.union(
  v.literal('lesson_complete'),
  v.literal('quiz_pass'),
  v.literal('quiz_perfect'),
  v.literal('exercise_done'),
  v.literal('project_done'),
  v.literal('challenge_done'),
  v.literal('community_contribution'),
  v.literal('admin_bonus')
);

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

    // Anti-fraud: check uniqueness per (userId, reason, targetId)
    const existingTx = await ctx.db
      .query('xpTransactions')
      .withIndex('by_user_reason', (q) =>
        q.eq('userId', args.userId).eq('reason', args.reason)
      )
      .collect();

    const alreadyAwarded = existingTx.some((tx) => tx.targetId === args.targetId);
    if (alreadyAwarded) {
      return { awarded: false, reason: 'XP déjà attribué pour cette action.' };
    }

    // Anti-fraud: daily cap check
    const todayTxs = existingTx.filter((tx) => tx.createdAt >= startOfDayMs);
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

    return { awarded: true, amount: baseAmount, txId };
  },
});

const LEADERBOARD_LIMIT = 50;

export const getLeaderboard = query({
  args: {
    period: v.union(v.literal('global'), v.literal('weekly'), v.literal('monthly')),
    courseId: v.optional(v.id('courses')),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const cutoff =
      args.period === 'weekly'
        ? now - 7 * 24 * 60 * 60 * 1000
        : args.period === 'monthly'
          ? now - 30 * 24 * 60 * 60 * 1000
          : 0;

    // Collect all active users (bounded: limit to prevent runaway scans)
    const allUsers = await ctx.db
      .query('users')
      .filter((q) => q.eq(q.field('isActive'), true))
      .take(500);

    // Per-user XP aggregation using the by_user index — avoids a single global scan
    const userStats = new Map<
      string,
      { xp: number; badgeCount: number; completedCourses: number }
    >();
    for (const u of allUsers) {
      userStats.set(String(u._id), { xp: 0, badgeCount: 0, completedCourses: 0 });
    }

    // XP: iterate per user to stay index-bound when a cutoff or courseId filter is active
    if (cutoff > 0 || args.courseId) {
      for (const u of allUsers) {
        const txs = await ctx.db
          .query('xpTransactions')
          .withIndex('by_user', (q) => q.eq('userId', u._id))
          .collect();
        let xp = 0;
        for (const tx of txs) {
          if (cutoff > 0 && tx.createdAt < cutoff) continue;
          if (args.courseId && tx.courseId !== args.courseId) continue;
          xp += tx.amount;
        }
        userStats.get(String(u._id))!.xp = xp;
      }
    } else {
      // Global period: one pass over xpTransactions table is acceptable
      const allTxs = await ctx.db.query('xpTransactions').collect();
      for (const tx of allTxs) {
        const stats = userStats.get(String(tx.userId));
        if (stats) stats.xp += tx.amount;
      }
    }

    // Badges: per user via by_user index
    for (const u of allUsers) {
      const achievements = await ctx.db
        .query('achievements')
        .withIndex('by_user', (q) => q.eq('userId', u._id))
        .collect();
      userStats.get(String(u._id))!.badgeCount = achievements.length;
    }

    // Completed courses: per user via by_user index
    for (const u of allUsers) {
      const enrollments = await ctx.db
        .query('enrollments')
        .withIndex('by_user', (q) => q.eq('userId', u._id))
        .collect();
      userStats.get(String(u._id))!.completedCourses = enrollments.filter(
        (e) => e.status === 'completed'
      ).length;
    }

    const ranked = allUsers
      .map((u) => {
        const stats = userStats.get(String(u._id)) ?? {
          xp: 0,
          badgeCount: 0,
          completedCourses: 0,
        };
        return {
          userId: String(u._id),
          userName: u.name,
          initials: u.initials,
          avatarColor: u.avatarColor ?? '#FF5218',
          xp: stats.xp,
          streakDays: u.streakDays,
          completedCoursesCount: stats.completedCourses,
          badgeCount: stats.badgeCount,
        };
      })
      .sort((a, b) => b.xp - a.xp || b.streakDays - a.streakDays)
      .slice(0, LEADERBOARD_LIMIT);

    return ranked.map((item, idx) => ({ ...item, rank: idx + 1 }));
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
