import { XP_REWARD_AMOUNTS } from './gamification-engine';
import type { XpEvent } from './types';

export const XP_REWARDS = {
  lesson_complete: XP_REWARD_AMOUNTS.lesson_complete,
  quiz_pass: XP_REWARD_AMOUNTS.quiz_pass,
  quiz_perfect: XP_REWARD_AMOUNTS.quiz_perfect,
  final_test: 100,
  exercise_done: XP_REWARD_AMOUNTS.exercise_done,
  course_complete: 200,
  mock_exam: 50,
} as const;

/**
 * BR-07 & BR-08:
 * - An XP gain is unique per (userId, reason, targetId) — replaying never adds XP.
 * - Only learners with a paid entitlement on the course earn XP.
 */
export function awardXpEvent(
  existingEvents: XpEvent[],
  params: {
    userId: string;
    reason: XpEvent['reason'];
    targetId: string;
    courseId: string;
    hasPaidEntitlement: boolean;
    customAmount?: number;
    now?: Date;
  }
): { added: boolean; event?: XpEvent; totalXp: number } {
  const currentTotal = computeTotalXp(existingEvents, params.userId);

  if (!params.hasPaidEntitlement) {
    return { added: false, totalXp: currentTotal };
  }

  const alreadyExists = existingEvents.some(
    (e) =>
      e.userId === params.userId &&
      e.reason === params.reason &&
      e.targetId === params.targetId
  );

  if (alreadyExists) {
    return { added: false, totalXp: currentTotal };
  }

  const amount = params.customAmount ?? XP_REWARDS[params.reason];
  const event: XpEvent = {
    id: `xp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    userId: params.userId,
    reason: params.reason,
    targetId: params.targetId,
    courseId: params.courseId,
    amount,
    createdAt: (params.now ?? new Date()).toISOString(),
  };

  return {
    added: true,
    event,
    totalXp: currentTotal + amount,
  };
}

export function computeTotalXp(events: XpEvent[], userId: string): number {
  return events
    .filter((e) => e.userId === userId)
    .reduce((sum, e) => sum + e.amount, 0);
}

export function calculateCourseProgress(
  completedLessonIds: string[],
  totalLessonIds: string[]
): number {
  if (totalLessonIds.length === 0) return 0;
  const completedSet = new Set(completedLessonIds);
  const doneCount = totalLessonIds.filter((id) => completedSet.has(id)).length;
  return Math.round((doneCount / totalLessonIds.length) * 100);
}

export type { LeaderboardEntry } from './gamification-types';
import type { LeaderboardEntry } from './gamification-types';

export function computeLeaderboard(
  peers: { userId?: string; userName?: string; name?: string; initials?: string; avatarColor?: string; xp: number; streakDays?: number; completedCoursesCount?: number; badgeCount?: number; isCurrentUser?: boolean }[]
): LeaderboardEntry[] {
  const sorted = [...peers].sort((a, b) => b.xp - a.xp);
  return sorted.map((entry, idx) => {
    const un = entry.userName ?? entry.name ?? `Apprenant ${idx + 1}`;
    return {
      userId: entry.userId ?? `peer_${idx}`,
      userName: un,
      name: entry.name ?? un,
      initials: entry.initials ?? un.slice(0, 2).toUpperCase(),
      avatarColor: entry.avatarColor ?? '#FF5218',
      xp: entry.xp,
      rank: idx + 1,
      streakDays: entry.streakDays ?? 3,
      completedCoursesCount: entry.completedCoursesCount ?? 1,
      badgeCount: entry.badgeCount ?? 2,
      isCurrentUser: entry.isCurrentUser,
    };
  });
}


