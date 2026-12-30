import assert from 'node:assert/strict';
import {
  buildLast7DaysCalendar,
  computeLevelFromXp,
  computeNextStreakState,
  evaluateDailyQuests,
  makeDailyQuestKey,
  MAX_STREAK_SHIELDS,
} from './gamification-levels';

function runTests() {
  // 1. Level progression
  const lvl1 = computeLevelFromXp(0);
  assert.equal(lvl1.level, 1);
  assert.equal(lvl1.title, 'Explorateur');
  assert.equal(lvl1.progressPercent, 0);
  assert.equal(lvl1.xpNeededForNext, 100);

  const lvl2 = computeLevelFromXp(150);
  assert.equal(lvl2.level, 2);
  assert.equal(lvl2.xpIntoLevel, 50);
  assert.equal(lvl2.xpNeededForNext, 100);

  const lvlMax = computeLevelFromXp(99999);
  assert.equal(lvlMax.level, 10);
  assert.equal(lvlMax.isMaxLevel, true);
  assert.equal(lvlMax.progressPercent, 100);

  // 2. Benevolent streak: consecutive days & shield earned on day 7
  const day6 = computeNextStreakState(
    {
      currentStreak: 6,
      longestStreak: 6,
      lastActiveDate: '2026-12-29',
      activeDates: ['2026-12-29'],
      shieldedDates: [],
      streakShields: 1,
    },
    '2026-12-30'
  );
  assert.equal(day6.currentStreak, 7);
  assert.equal(day6.streakShields, MAX_STREAK_SHIELDS);
  assert.equal(day6.shieldEarned, true);

  // 3. Benevolent streak: missed 1 day auto-activates shield
  const shielded = computeNextStreakState(
    {
      currentStreak: 5,
      longestStreak: 5,
      lastActiveDate: '2026-12-28',
      activeDates: ['2026-12-28'],
      shieldedDates: [],
      streakShields: 1,
    },
    '2026-12-30'
  );
  assert.equal(shielded.currentStreak, 6);
  assert.equal(shielded.streakShields, 0);
  assert.equal(shielded.shieldUsedForDate, '2026-12-29');
  assert.ok(shielded.shieldedDates.includes('2026-12-29'));

  // 4. Calendar of last 7 days
  const calendar = buildLast7DaysCalendar(
    '2026-12-30',
    ['2026-12-28', '2026-12-30'],
    ['2026-12-29']
  );
  assert.equal(calendar.length, 7);
  assert.equal(calendar[6].dateKey, '2026-12-30');
  assert.equal(calendar[6].state, 'active');
  assert.equal(calendar[5].state, 'shielded');

  // 5. Daily quests evaluation
  const quests = evaluateDailyQuests({
    todayKey: '2026-12-30',
    lessonsCompletedToday: 1,
    practiceCompletedToday: 0,
    xpEarnedToday: 60,
    claimedQuestKeys: [makeDailyQuestKey('2026-12-30', 'daily_lesson')],
  });
  assert.equal(quests.length, 3);
  assert.equal(quests[0].completed, true);
  assert.equal(quests[0].claimed, true);
  assert.equal(quests[1].completed, false);
  assert.equal(quests[2].completed, true);
  assert.equal(quests[2].claimed, false);

  console.log('gamification-levels.test.ts: all assertions passed');
}

runTests();
