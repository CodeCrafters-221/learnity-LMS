import type {
  DailyQuestId,
  DailyQuestItem,
  LevelInfo,
  StreakCalendarDay,
  StreakDayState,
} from './gamification-types';

export interface LevelTier {
  level: number;
  title: string;
  minXp: number;
  iconName: string;
}

export const MAX_STREAK_SHIELDS = 2;
export const STREAK_SHIELD_EARN_INTERVAL = 7;

export const LEVEL_TIERS: readonly LevelTier[] = [
  { level: 1, title: 'Explorateur', minXp: 0, iconName: 'Compass' },
  { level: 2, title: 'Apprenti Curieux', minXp: 100, iconName: 'Sparkles' },
  { level: 3, title: 'Bâtisseur', minXp: 250, iconName: 'Code2' },
  { level: 4, title: 'Artisan du Code', minXp: 500, iconName: 'Layers' },
  { level: 5, title: 'Navigateur', minXp: 900, iconName: 'Flame' },
  { level: 6, title: 'Stratège', minXp: 1450, iconName: 'Shield' },
  { level: 7, title: 'Spécialiste', minXp: 2200, iconName: 'Cpu' },
  { level: 8, title: 'Mentor Junior', minXp: 3200, iconName: 'Rocket' },
  { level: 9, title: 'Maître Praticien', minXp: 4500, iconName: 'Trophy' },
  { level: 10, title: 'Architecte Learnity', minXp: 6200, iconName: 'Crown' },
] as const;

export function computeLevelFromXp(rawTotalXp: number): LevelInfo {
  const totalXp = Math.max(0, Math.floor(rawTotalXp));
  let currentIndex = 0;

  for (let i = 0; i < LEVEL_TIERS.length; i += 1) {
    if (totalXp >= LEVEL_TIERS[i].minXp) {
      currentIndex = i;
    } else {
      break;
    }
  }

  const currentTier = LEVEL_TIERS[currentIndex];
  const nextTier = LEVEL_TIERS[currentIndex + 1] ?? null;

  if (!nextTier) {
    return {
      level: currentTier.level,
      title: currentTier.title,
      iconName: currentTier.iconName,
      totalXp,
      currentLevelMinXp: currentTier.minXp,
      nextLevelMinXp: null,
      xpIntoLevel: totalXp - currentTier.minXp,
      xpNeededForNext: 0,
      progressPercent: 100,
      isMaxLevel: true,
    };
  }

  const span = Math.max(1, nextTier.minXp - currentTier.minXp);
  const xpIntoLevel = totalXp - currentTier.minXp;
  const xpNeededForNext = Math.max(0, nextTier.minXp - totalXp);
  const progressPercent = Math.min(100, Math.max(0, Math.round((xpIntoLevel / span) * 100)));

  return {
    level: currentTier.level,
    title: currentTier.title,
    iconName: currentTier.iconName,
    totalXp,
    currentLevelMinXp: currentTier.minXp,
    nextLevelMinXp: nextTier.minXp,
    xpIntoLevel,
    xpNeededForNext,
    progressPercent,
    isMaxLevel: false,
  };
}

export function toUtcDateKey(timestampMs: number): string {
  const d = new Date(timestampMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseUtcDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

export function addDaysUtc(dateKey: string, deltaDays: number): string {
  const ms = parseUtcDateKey(dateKey) + deltaDays * 24 * 60 * 60 * 1000;
  return toUtcDateKey(ms);
}

export function diffDaysUtc(fromKey: string, toKey: string): number {
  const diffMs = parseUtcDateKey(toKey) - parseUtcDateKey(fromKey);
  return Math.round(diffMs / (24 * 60 * 60 * 1000));
}

export interface StreakStateInput {
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string | null;
  activeDates: string[];
  shieldedDates: string[];
  streakShields: number;
}

export interface StreakTransitionResult extends StreakStateInput {
  didIncrement: boolean;
  shieldUsedForDate: string | null;
  shieldEarned: boolean;
}

const MAX_STORED_DATES = 21;

function keepRecentUniqueDates(dates: string[]): string[] {
  const unique = Array.from(new Set(dates)).sort();
  return unique.slice(-MAX_STORED_DATES);
}

/**
 * Benevolent streak transition:
 * - Same day: idempotent (no change).
 * - Consecutive day (diff === 1): increments streak; earns a shield every 7 days (up to MAX_STREAK_SHIELDS).
 * - Missed exactly 1 day (diff === 2) with at least 1 shield: automatically activates a shield
 *   for the missed day, preserves and increments the streak.
 * - Otherwise: gently restarts at 1 without touching longestStreak.
 */
export function computeNextStreakState(
  current: StreakStateInput,
  todayKey: string
): StreakTransitionResult {
  if (current.lastActiveDate === todayKey) {
    return {
      ...current,
      activeDates: keepRecentUniqueDates([...current.activeDates, todayKey]),
      didIncrement: false,
      shieldUsedForDate: null,
      shieldEarned: false,
    };
  }

  let nextStreak = 1;
  let nextShields = Math.min(MAX_STREAK_SHIELDS, Math.max(0, current.streakShields));
  let shieldUsedForDate: string | null = null;
  let nextShieldedDates = [...current.shieldedDates];

  if (current.lastActiveDate) {
    const gap = diffDaysUtc(current.lastActiveDate, todayKey);
    if (gap === 1) {
      nextStreak = Math.max(1, current.currentStreak) + 1;
    } else if (gap === 2 && nextShields > 0 && current.currentStreak > 0) {
      const missedDate = addDaysUtc(todayKey, -1);
      nextShields -= 1;
      shieldUsedForDate = missedDate;
      nextShieldedDates.push(missedDate);
      nextStreak = current.currentStreak + 1;
    } else if (gap <= 0) {
      // Clock skew guard: keep existing streak
      return {
        ...current,
        didIncrement: false,
        shieldUsedForDate: null,
        shieldEarned: false,
      };
    } else {
      nextStreak = 1;
    }
  }

  let shieldEarned = false;
  if (
    nextStreak >= STREAK_SHIELD_EARN_INTERVAL &&
    nextStreak % STREAK_SHIELD_EARN_INTERVAL === 0 &&
    nextShields < MAX_STREAK_SHIELDS
  ) {
    nextShields += 1;
    shieldEarned = true;
  }

  const nextLongest = Math.max(current.longestStreak, nextStreak);
  const nextActiveDates = keepRecentUniqueDates([...current.activeDates, todayKey]);
  nextShieldedDates = keepRecentUniqueDates(nextShieldedDates);

  return {
    currentStreak: nextStreak,
    longestStreak: nextLongest,
    lastActiveDate: todayKey,
    activeDates: nextActiveDates,
    shieldedDates: nextShieldedDates,
    streakShields: nextShields,
    didIncrement: true,
    shieldUsedForDate,
    shieldEarned,
  };
}

/**
 * Computes effective streak displayed to the learner right now (before today's activity).
 * If they missed yesterday but have a shield, their streak is still shown as preservable.
 */
export function computeEffectiveStreakDisplay(
  current: StreakStateInput,
  todayKey: string
): { effectiveStreak: number; isActiveToday: boolean; daysUntilNextShield: number } {
  const isActiveToday = current.lastActiveDate === todayKey;
  let effectiveStreak = current.currentStreak;

  if (current.lastActiveDate && !isActiveToday) {
    const gap = diffDaysUtc(current.lastActiveDate, todayKey);
    if (gap === 1) {
      effectiveStreak = current.currentStreak;
    } else if (gap === 2 && current.streakShields > 0) {
      effectiveStreak = current.currentStreak;
    } else if (gap > 1) {
      effectiveStreak = 0;
    }
  }

  const remainder = effectiveStreak % STREAK_SHIELD_EARN_INTERVAL;
  const daysUntilNextShield =
    current.streakShields >= MAX_STREAK_SHIELDS
      ? 0
      : remainder === 0
        ? STREAK_SHIELD_EARN_INTERVAL
        : STREAK_SHIELD_EARN_INTERVAL - remainder;

  return { effectiveStreak, isActiveToday, daysUntilNextShield };
}

const FR_WEEKDAYS_SHORT = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'] as const;

export function buildLast7DaysCalendar(
  todayKey: string,
  activeDates: string[],
  shieldedDates: string[]
): StreakCalendarDay[] {
  const activeSet = new Set(activeDates);
  const shieldedSet = new Set(shieldedDates);
  const days: StreakCalendarDay[] = [];

  for (let offset = -6; offset <= 0; offset += 1) {
    const dateKey = addDaysUtc(todayKey, offset);
    const weekdayIdx = new Date(parseUtcDateKey(dateKey)).getUTCDay();
    const isToday = offset === 0;
    let state: StreakDayState = 'missed';

    if (activeSet.has(dateKey)) {
      state = 'active';
    } else if (shieldedSet.has(dateKey)) {
      state = 'shielded';
    } else if (isToday) {
      state = 'today_pending';
    }

    days.push({
      dateKey,
      dayLabel: FR_WEEKDAYS_SHORT[weekdayIdx],
      isToday,
      state,
    });
  }

  return days;
}

export interface DailyQuestBlueprint {
  id: DailyQuestId;
  title: string;
  description: string;
  iconName: 'BookOpen' | 'Target' | 'Sparkles';
  target: number;
  xpReward: number;
  href: string;
}

export const DAILY_QUEST_BLUEPRINTS: readonly DailyQuestBlueprint[] = [
  {
    id: 'daily_lesson',
    title: 'Terminer 1 leçon',
    description: 'Valide au moins une leçon dans l’une de tes formations.',
    iconName: 'BookOpen',
    target: 1,
    xpReward: 25,
    href: '/mes-cours',
  },
  {
    id: 'daily_practice',
    title: 'Réussir 1 quiz ou exercice',
    description: 'Passe un quiz ou valide un exercice pratique aujourd’hui.',
    iconName: 'Target',
    target: 1,
    xpReward: 40,
    href: '/pratique',
  },
  {
    id: 'daily_xp',
    title: 'Gagner 50 XP aujourd’hui',
    description: 'Cumule 50 XP sur la journée via leçons, quiz ou exercices.',
    iconName: 'Sparkles',
    target: 50,
    xpReward: 35,
    href: '/formations',
  },
] as const;

export function makeDailyQuestKey(todayKey: string, questId: DailyQuestId): string {
  return `${todayKey}:${questId}`;
}

export function evaluateDailyQuests(params: {
  todayKey: string;
  lessonsCompletedToday: number;
  practiceCompletedToday: number;
  xpEarnedToday: number;
  claimedQuestKeys: string[];
}): DailyQuestItem[] {
  const claimedSet = new Set(params.claimedQuestKeys);

  return DAILY_QUEST_BLUEPRINTS.map((bp) => {
    const rawCurrent =
      bp.id === 'daily_lesson'
        ? params.lessonsCompletedToday
        : bp.id === 'daily_practice'
          ? params.practiceCompletedToday
          : params.xpEarnedToday;

    const current = Math.min(bp.target, Math.max(0, rawCurrent));
    const completed = current >= bp.target;
    const questKey = makeDailyQuestKey(params.todayKey, bp.id);
    const claimed = claimedSet.has(questKey);
    const progressPercent = Math.min(100, Math.round((current / bp.target) * 100));

    return {
      id: bp.id,
      questKey,
      title: bp.title,
      description: bp.description,
      iconName: bp.iconName,
      current,
      target: bp.target,
      progressPercent,
      xpReward: bp.xpReward,
      completed,
      claimed,
      href: bp.href,
    };
  });
}
