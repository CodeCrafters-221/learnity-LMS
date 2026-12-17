import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_TIER_LIMITS,
  buildAiQuotaSummary,
  checkAiQuotaAllowance,
  consumeAiQuotaUsage,
  FREE_GEMINI_MODEL,
  resolveAiSubscriptionTier,
  type StoredAiUsageEntry,
} from './ai-quota';
import {
  buildAdaptiveLearningPath,
  computeRecommendations,
  computeStudentAnalysis,
} from './ai-analysis';
import { COURSES, QUIZZES } from '../data/seed';
import { CODING_CHALLENGES, CODING_EXERCISES, GUIDED_PROJECTS } from '../data/lab-seed';
import type { Entitlement, QuizAttempt, User } from './types';

const now = new Date('2026-12-10T10:00:00.000Z');

const freeStudent: User = {
  id: 'u_student_1',
  name: 'Moussa Ndiaye',
  initials: 'MN',
  email: 'moussa@exemple.com',
  emailVerified: true,
  role: 'learner',
  goal: 'Maîtriser JavaScript et React',
  level: 'Débutant',
  technologies: ['HTML', 'CSS', 'JavaScript'],
  academic: {
    isStudent: true,
    university: 'UNCHK',
    filiere: "Informatique, Développement d'Applications (IDA)",
    level: 'L2',
    semester: 'S3',
  },
  streakDays: 1,
  notifications: {
    emailReminders: true,
    liveSessionAlerts: true,
    weeklyTip: true,
    questionReplies: true,
  },
};

const staffUser: User = {
  ...freeStudent,
  id: 'u_instructor_1',
  role: 'Instructor',
};

const activePremiumEnt: Entitlement = {
  id: 'ent_prem',
  userId: freeStudent.id,
  scope: 'all_courses',
  startsAt: '2026-12-01T00:00:00.000Z',
  endsAt: '2027-01-01T00:00:00.000Z',
  source: 'payment',
  active: true,
};

test('AI quota resolves subscription tiers, enforces daily limits, and tracks token usage on free model', () => {
  assert.equal(FREE_GEMINI_MODEL, 'gemini-4-hydrogen');
  assert.equal(resolveAiSubscriptionTier(null, [], now), 'free');
  assert.equal(resolveAiSubscriptionTier(freeStudent, [], now), 'free');
  assert.equal(resolveAiSubscriptionTier(freeStudent, [activePremiumEnt], now), 'premium');
  assert.equal(resolveAiSubscriptionTier(staffUser, [], now), 'staff');

  const entries: StoredAiUsageEntry[] = [];
  const freeSummary = buildAiQuotaSummary({
    user: freeStudent,
    entitlements: [],
    usageEntries: entries,
    now,
  });
  assert.equal(freeSummary.tier, 'free');
  assert.equal(freeSummary.requestsLimitToday, AI_TIER_LIMITS.free.requestsPerDay);
  assert.equal(freeSummary.model, 'gemini-4-hydrogen');

  const tooLong = checkAiQuotaAllowance({
    summary: freeSummary,
    promptChars: AI_TIER_LIMITS.free.maxPromptChars + 1,
  });
  assert.equal(tooLong.allowed, false);
  if (!tooLong.allowed) {
    assert.equal(tooLong.code, 'PROMPT_TOO_LONG');
    assert.equal(tooLong.status, 400);
  }

  for (let i = 0; i < AI_TIER_LIMITS.free.requestsPerDay; i += 1) {
    consumeAiQuotaUsage(entries, {
      userId: freeStudent.id,
      tokensUsed: 120,
      now,
    });
  }

  const exhaustedSummary = buildAiQuotaSummary({
    user: freeStudent,
    entitlements: [],
    usageEntries: entries,
    now,
  });
  assert.equal(exhaustedSummary.remainingRequests, 0);

  const blockedByReq = checkAiQuotaAllowance({
    summary: exhaustedSummary,
    promptChars: 120,
  });
  assert.equal(blockedByReq.allowed, false);
  if (!blockedByReq.allowed) {
    assert.equal(blockedByReq.code, 'DAILY_REQUEST_QUOTA_EXCEEDED');
    assert.equal(blockedByReq.status, 429);
  }

  // Premium upgrade increases daily quota immediately
  const premiumSummary = buildAiQuotaSummary({
    user: freeStudent,
    entitlements: [activePremiumEnt],
    usageEntries: entries,
    now,
  });
  assert.equal(premiumSummary.tier, 'premium');
  assert.ok(premiumSummary.remainingRequests > 0);
  assert.equal(
    checkAiQuotaAllowance({ summary: premiumSummary, promptChars: 120 }).allowed,
    true
  );

  // Token exhaustion is also blocked cleanly
  const tokenExhaustedEntries: StoredAiUsageEntry[] = [
    {
      userId: freeStudent.id,
      dateKey: '2026-12-10',
      requestsUsed: 1,
      tokensUsed: AI_TIER_LIMITS.free.tokensPerDay + 50,
      updatedAt: now.toISOString(),
    },
  ];
  const tokenSummary = buildAiQuotaSummary({
    user: freeStudent,
    entitlements: [],
    usageEntries: tokenExhaustedEntries,
    now,
  });
  const blockedByTokens = checkAiQuotaAllowance({
    summary: tokenSummary,
    promptChars: 80,
  });
  assert.equal(blockedByTokens.allowed, false);
  if (!blockedByTokens.allowed) {
    assert.equal(blockedByTokens.code, 'DAILY_TOKEN_QUOTA_EXCEEDED');
    assert.equal(blockedByTokens.status, 429);
  }
});

test('computeStudentAnalysis detects mastered skills, recurring difficulties, uncomprehended lessons, and dropout risk', () => {
  const htmlCourse = COURSES.find((c) => c.id === 'course_html_css')!;
  const htmlLessons = htmlCourse.chapters.flatMap((ch) => ch.lessons);
  const completedIds = htmlLessons.slice(0, Math.ceil(htmlLessons.length * 0.7)).map((l) => l.id);

  const failedQuiz = QUIZZES.find((q) => q.id === 'quiz_html_bases')!;
  const attempts: QuizAttempt[] = [
    {
      id: 'att_fail',
      userId: freeStudent.id,
      quizId: failedQuiz.id,
      quizTitle: failedQuiz.title,
      courseTitle: htmlCourse.title,
      scorePercent: 35,
      passed: false,
      xpEarned: 0,
      date: now.toISOString(),
    },
  ];

  const analysis = computeStudentAnalysis({
    user: freeStudent,
    entitlements: [],
    courses: COURSES,
    quizzes: QUIZZES,
    quizAttempts: attempts,
    completedLessonIds: completedIds,
    favoriteCourseIds: [],
    codingExercises: CODING_EXERCISES,
    codingChallenges: CODING_CHALLENGES,
    guidedProjects: GUIDED_PROJECTS,
    exerciseSubmissions: [],
    projectSubmissions: [],
    now,
  });

  assert.ok(analysis.masteredSkills.includes(htmlCourse.technology));
  assert.ok(
    analysis.recurringDifficulties.some(
      (d) => d.topic === failedQuiz.title && d.severity === 'high'
    )
  );
  assert.ok(analysis.uncomprehendedLessons.length >= 1);
  assert.equal(analysis.dropoutRisk.level, 'high');
  assert.ok(analysis.dropoutRisk.score >= 60);
  assert.ok(analysis.nextRecommendedSteps.length >= 1);
});

test('computeRecommendations respects Freemium subscription gates and buildAdaptiveLearningPath orders steps', () => {
  const freeRecs = computeRecommendations({
    user: freeStudent,
    entitlements: [],
    courses: COURSES,
    quizzes: QUIZZES,
    quizAttempts: [],
    completedLessonIds: [],
    favoriteCourseIds: [],
    codingExercises: CODING_EXERCISES,
    codingChallenges: CODING_CHALLENGES,
    guidedProjects: GUIDED_PROJECTS,
    exerciseSubmissions: [],
    projectSubmissions: [],
    now,
  });

  // Paid-only quizzes (such as quiz_react_hooks) must NOT be recommended to a free student
  assert.equal(
    freeRecs.some((r) => r.href === '/quiz/quiz_react_hooks'),
    false
  );
  assert.ok(freeRecs.length > 0);
  assert.ok(
    freeRecs.every((r, idx) => idx === 0 || freeRecs[idx - 1].priorityScore >= r.priorityScore)
  );

  const path = buildAdaptiveLearningPath({
    user: freeStudent,
    entitlements: [activePremiumEnt],
    courses: COURSES,
    quizzes: QUIZZES,
    quizAttempts: [],
    completedLessonIds: [],
    favoriteCourseIds: [],
    codingExercises: CODING_EXERCISES,
    codingChallenges: CODING_CHALLENGES,
    guidedProjects: GUIDED_PROJECTS,
    exerciseSubmissions: [],
    projectSubmissions: [],
    now,
  });

  assert.equal(path.userId, freeStudent.id);
  assert.equal(path.generatedBy, 'adaptive_engine');
  assert.ok(path.steps.length >= 1);
  assert.equal(path.steps[0].order, 1);
  assert.equal(path.steps[0].priority, 'critique');
});
