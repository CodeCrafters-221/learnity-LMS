import test from 'node:test';
import assert from 'node:assert/strict';
import { getAccess } from './access';
import { awardXpEvent, calculateCourseProgress } from './xp';
import { computeRenewalEndsAt, getSubscriptionStatus } from './subscription';
import { canAccessQuizForCourse, gradeQuiz, sanitizeQuizForClient } from './quiz';
import { COURSES, QUIZZES, RENFORCEMENT_COURSES } from '../data/seed';
import { processPaymentWebhook, resolveCheckoutPrice } from './payment';
import {
  buildPaymentsCsv,
  escapeCsvCell,
  recomputeCourseCounts,
  slugifyCourseTitle,
  validateHttpUrl,
} from './admin';
import type { Course, Entitlement, PaymentRecord, Plan, Quiz, User } from './types';

const now = new Date('2026-11-20T12:00:00.000Z');

const sampleUser: User = {
  id: 'u1',
  name: 'Aminata Diallo',
  initials: 'AD',
  email: 'aminata.diallo@unchk.edu.sn',
  emailVerified: true,
  role: 'learner',
  goal: 'Devenir développeur front-end',
  level: 'Intermédiaire',
  technologies: ['React', 'JavaScript'],
  academic: {
    isStudent: true,
    university: 'UNCHK',
    filiere: "Informatique, Développement d'Applications (IDA)",
    level: 'L3',
    semester: 'S5',
  },
  streakDays: 5,
  notifications: {
    emailReminders: true,
    liveSessionAlerts: true,
    weeklyTip: true,
    questionReplies: true,
  },
};

const trainingCourse: Pick<Course, 'id' | 'kind'> = { id: 'c1', kind: 'training' };
const renfoCourse: Pick<Course, 'id' | 'kind'> = { id: 'ue1', kind: 'reinforcement' };

test('getAccess enforces BR-01/BR-02 for visitor, free user, lifetime, premium, and renforcement', () => {
  const visitorAccess = getAccess(null, [], trainingCourse, now);
  assert.equal(visitorAccess.canAccessLesson({ id: 'l1', previewRank: 1 }), true);
  assert.equal(visitorAccess.canAccessLesson({ id: 'l2', previewRank: 2 }), false);
  assert.equal(visitorAccess.canAccessQuiz, false);

  const freeAccess = getAccess(sampleUser, [], trainingCourse, now);
  assert.equal(freeAccess.canAccessLesson({ id: 'l1', previewRank: 1 }), true);
  assert.equal(freeAccess.canAccessLesson({ id: 'l2', previewRank: 2 }), true);
  assert.equal(freeAccess.canAccessLesson({ id: 'l3', previewRank: 3 }), true);
  assert.equal(freeAccess.canAccessLesson({ id: 'l4', previewRank: null }), false);
  assert.equal(freeAccess.canDownloadResources, false);

  const lifetimeEnt: Entitlement = {
    id: 'e1',
    userId: 'u1',
    scope: 'course',
    courseId: 'c1',
    startsAt: '2026-10-01T00:00:00.000Z',
    endsAt: null,
    source: 'payment',
    active: true,
  };
  const lifetimeAccess = getAccess(sampleUser, [lifetimeEnt], trainingCourse, now);
  assert.equal(lifetimeAccess.canAccessLesson({ id: 'l4', previewRank: null }), true);
  assert.equal(lifetimeAccess.canDownloadResources, true);
  assert.equal(lifetimeAccess.canEarnXp, true);

  // Premium all_courses does NOT unlock reinforcement (BR-02 / REN-17)
  const premiumEnt: Entitlement = {
    id: 'e2',
    userId: 'u1',
    scope: 'all_courses',
    startsAt: '2026-11-01T00:00:00.000Z',
    endsAt: '2026-12-01T00:00:00.000Z',
    source: 'payment',
    active: true,
  };
  const renfoWithoutPass = getAccess(sampleUser, [premiumEnt], renfoCourse, now);
  assert.equal(renfoWithoutPass.canAccessLesson({ id: 'l1', previewRank: 1 }), false);
  assert.equal(renfoWithoutPass.canAccessQuiz, false);

  const renfoEnt: Entitlement = {
    id: 'e3',
    userId: 'u1',
    scope: 'reinforcement',
    startsAt: '2026-11-01T00:00:00.000Z',
    endsAt: '2026-12-01T00:00:00.000Z',
    source: 'payment',
    active: true,
  };
  const renfoWithPass = getAccess(sampleUser, [renfoEnt], renfoCourse, now);
  assert.equal(renfoWithPass.canAccessLesson({ id: 'l1', previewRank: null }), true);
  assert.equal(renfoWithPass.canDownloadResources, true);
});

test('awardXpEvent guarantees uniqueness per (user, reason, targetId) and paid requirement (BR-07/08)', () => {
  const unpaid = awardXpEvent([], {
    userId: 'u1',
    reason: 'lesson_complete',
    targetId: 'l1',
    courseId: 'c1',
    hasPaidEntitlement: false,
    now,
  });
  assert.equal(unpaid.added, false);
  assert.equal(unpaid.totalXp, 0);

  const first = awardXpEvent([], {
    userId: 'u1',
    reason: 'quiz_pass',
    targetId: 'q1',
    courseId: 'c1',
    hasPaidEntitlement: true,
    now,
  });
  assert.equal(first.added, true);
  assert.equal(first.totalXp, 50);

  const replay = awardXpEvent([first.event!], {
    userId: 'u1',
    reason: 'quiz_pass',
    targetId: 'q1',
    courseId: 'c1',
    hasPaidEntitlement: true,
    now,
  });
  assert.equal(replay.added, false);
  assert.equal(replay.totalXp, 50);
});

test('subscription status detects J-3 reminder, 5-day grace period, and renewal extension (BR-06)', () => {
  const entJ3: Entitlement = {
    id: 'e_j3',
    userId: 'u1',
    scope: 'all_courses',
    startsAt: '2026-10-24T12:00:00.000Z',
    endsAt: '2026-11-23T12:00:00.000Z',
    source: 'payment',
    active: true,
  };
  const statusJ3 = getSubscriptionStatus(entJ3, now);
  assert.equal(statusJ3.status, 'active');
  assert.equal(statusJ3.daysRemaining, 3);
  assert.equal(statusJ3.needsReminderJ3, true);

  const entGrace: Entitlement = {
    ...entJ3,
    endsAt: '2026-11-18T12:00:00.000Z', // 2 days overdue -> within 5-day grace
  };
  const statusGrace = getSubscriptionStatus(entGrace, now);
  assert.equal(statusGrace.status, 'grace');
  assert.equal(statusGrace.graceDaysRemaining, 3);
  assert.equal(statusGrace.inGraceBanner, true);

  // Renewing during grace extends from old endsAt (Nov 18 + 30 days = Dec 18)
  const renewedEnd = computeRenewalEndsAt(entGrace.endsAt, 30, now);
  assert.equal(renewedEnd, '2026-12-18T12:00:00.000Z');
});

test('quiz grading computes score, pass status, weak chapters, and strips secrets (BR-10 / QZ-02)', () => {
  const quiz: Quiz = {
    id: 'q_react',
    courseId: 'c1',
    title: 'Quiz · État et hooks',
    courseLabel: 'React',
    durationSeconds: 600,
    passScorePercent: 60,
    xpReward: 50,
    questions: [
      {
        id: 'qq1',
        prompt: 'Que renvoie typeof null ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: '"null"' },
          { id: 'b', label: 'B', text: '"object"' },
        ],
        correctChoiceIds: ['b'],
        explanation: 'Bug historique.',
        chapterTitle: 'Bases JS',
      },
      {
        id: 'qq2',
        prompt: 'Hook pour état local ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'useState' },
          { id: 'b', label: 'B', text: 'useFetch' },
        ],
        correctChoiceIds: ['a'],
        explanation: 'useState gère l’état.',
        chapterTitle: 'État et hooks',
      },
    ],
  };

  const clientQuiz = sanitizeQuizForClient(quiz);
  assert.equal('correctChoiceIds' in clientQuiz.questions[0], false);

  const result = gradeQuiz(quiz, { qq1: ['b'], qq2: ['b'] });
  assert.equal(result.scorePercent, 50);
  assert.equal(result.passed, false);
  assert.deepEqual(result.weakChapters, ['État et hooks']);
});

test('payment webhook processing is idempotent and calculates integer FCFA price (BR-04/05 / PAY-04)', () => {
  const plan: Plan = {
    id: 'premium_annual',
    name: 'Premium annuel',
    priceFcfa: 29000,
    durationDays: 365,
    periodLabel: '/ an',
    description: '12 mois',
    features: [],
    scopes: ['all_courses'],
    displayOn: 'public',
  };

  const price = resolveCheckoutPrice({ plan });
  assert.equal(price.amountFcfa, 29000);

  const pendingPayment: PaymentRecord = {
    id: 'pay_1',
    reference: 'LRN-2026-001',
    userId: 'u1',
    userName: 'Aminata Diallo',
    planId: 'premium_annual',
    label: 'Premium annuel',
    method: 'wave',
    amountFcfa: 29000,
    status: 'pending',
    date: '20 nov. 2026',
  };

  const firstCall = processPaymentWebhook({
    payment: pendingPayment,
    existingEntitlements: [],
    plan,
    now,
  });
  assert.equal(firstCall.alreadyProcessed, false);
  assert.equal(firstCall.updatedPayment.status, 'paid');
  assert.equal(firstCall.createdOrExtendedEntitlements.length, 1);

  const duplicateCall = processPaymentWebhook({
    payment: firstCall.updatedPayment,
    existingEntitlements: firstCall.createdOrExtendedEntitlements,
    plan,
    now,
  });
  assert.equal(duplicateCall.alreadyProcessed, true);
  assert.equal(duplicateCall.createdOrExtendedEntitlements.length, 0);
});

test('calculateCourseProgress calculates exact integer percentages', () => {
  assert.equal(calculateCourseProgress(['l1', 'l2'], ['l1', 'l2', 'l3', 'l4']), 50);
  assert.equal(calculateCourseProgress([], []), 0);
});

test('admin helpers recompute lesson/quiz counts, validate URLs, and sanitize CSV cells', () => {
  assert.equal(slugifyCourseTitle('Développement E-commerce & Paiement!'), 'developpement-e-commerce-paiement');
  assert.equal(validateHttpUrl('https://meet.google.com/abc-defg-hij'), 'https://meet.google.com/abc-defg-hij');
  assert.equal(validateHttpUrl('javascript:alert(1)'), null);
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), `"'=SUM(A1:A2)"`);

  const counts = recomputeCourseCounts({
    id: 'c_test',
    slug: 'test',
    kind: 'training',
    title: 'Test',
    subtitle: '',
    domain: 'IA',
    technology: 'IA',
    level: 'Débutant',
    format: 'Texte',
    status: 'Publié',
    lessonCount: 0,
    quizCount: 0,
    totalDuration: '1h',
    lifetimePriceFcfa: 10000,
    accentVariant: 'dark',
    iconText: 'AI',
    prerequisites: '',
    objectives: [],
    tags: [],
    ownerId: 'admin',
    chapters: [
      {
        id: 'ch1',
        courseId: 'c_test',
        order: 1,
        title: 'Intro',
        lessons: [
          { id: 'l1', chapterId: 'ch1', title: 'L1', type: 'Vidéo', duration: '10:00', previewRank: 1, xpReward: 10, summary: '' },
          { id: 'l2', chapterId: 'ch1', title: 'Test final · IA', type: 'Quiz', duration: '5 q.', previewRank: null, xpReward: 50, summary: '' },
        ],
      },
    ],
  });
  assert.deepEqual(counts, { lessonCount: 1, quizCount: 1, hasFinalTest: true });

  const csv = buildPaymentsCsv([
    {
      id: 'p1',
      reference: 'LRN-01',
      userId: 'u1',
      userName: '=Malicious',
      label: 'Premium',
      method: 'wave',
      amountFcfa: 3500,
      status: 'paid',
      date: '29 nov. 2026',
    },
  ]);
  assert.equal(csv.includes(`"'=Malicious"`), true);
  assert.equal(csv.includes('"Wave"'), true);
});

test('quizzes stay strictly bound to their owning course and access gating respects preview vs paid', () => {
  const allSeedCourses = [...COURSES, ...RENFORCEMENT_COURSES];

  // Every Quiz lesson in seed data must point to a quiz owned by the exact same courseId
  for (const c of allSeedCourses) {
    for (const ch of c.chapters) {
      for (const l of ch.lessons) {
        if (l.type === 'Quiz' && l.quizId) {
          const linkedQuiz = QUIZZES.find((q) => q.id === l.quizId);
          assert.ok(linkedQuiz, `Missing quiz ${l.quizId} for course ${c.id}`);
          assert.equal(
            linkedQuiz.courseId,
            c.id,
            `Quiz ${linkedQuiz.id} should belong to ${c.id}, got ${linkedQuiz.courseId}`
          );
        }
      }
    }
  }

  // Access gating: HTML quiz lesson (previewRank 3) is unlocked for signed-in free learner, locked for anonymous visitor
  const htmlCourse = COURSES.find((c) => c.id === 'course_html_css');
  const htmlQuiz = QUIZZES.find((q) => q.id === 'quiz_html_bases');
  assert.ok(htmlCourse && htmlQuiz);
  assert.equal(canAccessQuizForCourse(null, [], htmlCourse, htmlQuiz, now), false);
  assert.equal(canAccessQuizForCourse(sampleUser, [], htmlCourse, htmlQuiz, now), true);

  // Paid-only React quiz requires entitlement or admin
  const reactCourse = COURSES.find((c) => c.id === 'course_react');
  const reactQuiz = QUIZZES.find((q) => q.id === 'quiz_react_hooks');
  assert.ok(reactCourse && reactQuiz);
  assert.equal(canAccessQuizForCourse(sampleUser, [], reactCourse, reactQuiz, now), false);

  const sanitized = sanitizeQuizForClient(reactQuiz);
  assert.equal(sanitized.chapterId, 'react_ch2');
  assert.equal(sanitized.chapterTitle, 'État et hooks');
  assert.equal(sanitized.questions[0].hasHint, true);
});

