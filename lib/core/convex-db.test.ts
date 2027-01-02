import test from 'node:test';
import assert from 'node:assert/strict';
import { convexTest } from 'convex-test';
import schema from '../../convex/schema';
import { api, components, internal } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import betterAuthSchema from '../../node_modules/@convex-dev/better-auth/dist/component/schema.js';

const rootModules: Record<string, () => Promise<any>> = {
  '../../convex/_generated/api.js': () => import('../../convex/_generated/api.js'),
  '../../convex/_generated/server.js': () => import('../../convex/_generated/server.js'),
  '../../convex/aiCodeAssistant.ts': () => import('../../convex/aiCodeAssistant'),
  '../../convex/aiConversations.ts': () => import('../../convex/aiConversations'),
  '../../convex/aiLearningPaths.ts': () => import('../../convex/aiLearningPaths'),
  '../../convex/aiQuizGenerator.ts': () => import('../../convex/aiQuizGenerator'),
  '../../convex/aiRecommendations.ts': () => import('../../convex/aiRecommendations'),
  '../../convex/aiStudentAnalysis.ts': () => import('../../convex/aiStudentAnalysis'),
  '../../convex/aiTutor.ts': () => import('../../convex/aiTutor'),
  '../../convex/courses.ts': () => import('../../convex/courses'),
  '../../convex/enrollments.ts': () => import('../../convex/enrollments'),
  '../../convex/exerciseSubmissions.ts': () => import('../../convex/exerciseSubmissions'),
  '../../convex/payments.ts': () => import('../../convex/payments'),
  '../../convex/projects.ts': () => import('../../convex/projects'),
  '../../convex/quizzes.ts': () => import('../../convex/quizzes'),
  '../../convex/studentPortfolios.ts': () => import('../../convex/studentPortfolios'),
  '../../convex/subscriptions.ts': () => import('../../convex/subscriptions'),
  '../../convex/users.ts': () => import('../../convex/users'),
};

const betterAuthModules: Record<string, () => Promise<any>> = {
  '../../node_modules/@convex-dev/better-auth/dist/component/_generated/api.js': () =>
    import('../../node_modules/@convex-dev/better-auth/dist/component/_generated/api.js'),
  '../../node_modules/@convex-dev/better-auth/dist/component/_generated/server.js': () =>
    import('../../node_modules/@convex-dev/better-auth/dist/component/_generated/server.js'),
  '../../node_modules/@convex-dev/better-auth/dist/component/adapter.js': () =>
    import('../../node_modules/@convex-dev/better-auth/dist/component/adapter.js'),
  '../../node_modules/@convex-dev/better-auth/dist/component/schema.js': () =>
    import('../../node_modules/@convex-dev/better-auth/dist/component/schema.js'),
};

function createTestBackend() {
  const t = convexTest(schema, rootModules);
  t.registerComponent('betterAuth', betterAuthSchema, betterAuthModules);
  return t;
}

async function seedAuthenticatedUser(
  t: ReturnType<typeof createTestBackend>,
  params: {
    email: string;
    name: string;
    initials: string;
    roleName: 'Student' | 'Instructor' | 'Admin' | 'SuperAdmin';
    streakDays?: number;
  }
) {
  const now = Date.now();
  const baUser = await t.mutation(components.betterAuth.adapter.create, {
    input: {
      model: 'user',
      data: {
        name: params.name,
        email: params.email,
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      },
    },
  });

  const baSession = await t.mutation(components.betterAuth.adapter.create, {
    input: {
      model: 'session',
      data: {
        userId: String(baUser._id),
        token: `tok_${params.email}`,
        expiresAt: now + 7 * 24 * 60 * 60 * 1000,
        createdAt: now,
        updatedAt: now,
      },
    },
  });

  const appUserId = await t.run(async (ctx) => {
    return await ctx.db.insert('users', {
      authUserId: String(baUser._id),
      email: params.email,
      name: params.name,
      initials: params.initials,
      avatarColor: '#F26B24',
      roleName: params.roleName,
      emailVerified: true,
      goal: 'Développer des applications modernes',
      level: 'Intermédiaire',
      technologies: ['TypeScript', 'React'],
      academic: {
        isStudent: true,
        university: 'UNCHK',
        filiere: 'IDA',
        level: 'L2',
        semester: 'S3',
      },
      streakDays: params.streakDays ?? 2,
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
  });

  const client = t.withIdentity({
    subject: String(baUser._id),
    sessionId: String(baSession._id),
    email: params.email,
    name: params.name,
  });

  return { appUserId, baUserId: String(baUser._id), client };
}

test('Convex Phase 1: enforces RBAC, Freemium content gating, and idempotent payment confirmation', async () => {
  const t = createTestBackend();

  const student = await seedAuthenticatedUser(t, {
    email: 'awa@learnity.sn',
    name: 'Awa Diop',
    initials: 'AD',
    roleName: 'Student',
  });
  const instructor = await seedAuthenticatedUser(t, {
    email: 'prof@learnity.sn',
    name: 'Ibrahima Fall',
    initials: 'IF',
    roleName: 'Instructor',
  });

  // Student cannot create courses
  await assert.rejects(
    () =>
      student.client.mutation(api.courses.create, {
        title: 'Cours interdit',
        subtitle: 'Test RBAC',
        domain: 'Dev Web',
        technology: 'React',
        level: 'Débutant',
        format: 'Texte',
        lifetimePriceFcfa: 15000,
      }),
    /FORBIDDEN|permission/i
  );

  // Instructor creates and publishes a premium course with locked lesson content
  const created = await instructor.client.mutation(api.courses.create, {
    title: 'React Avancé',
    subtitle: 'Architecture moderne',
    domain: 'Dev Web',
    technology: 'React',
    level: 'Intermédiaire',
    format: 'Texte',
    accessType: 'freemium',
    lifetimePriceFcfa: 15000,
  });
  await instructor.client.mutation(api.courses.setPublishStatus, {
    courseId: created.courseId,
    status: 'Publié',
  });

  await t.run(async (ctx) => {
    const chId = await ctx.db.insert('chapters', {
      courseId: created.courseId,
      order: 1,
      title: 'Chapitre 1',
      isPublished: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    await ctx.db.insert('lessons', {
      courseId: created.courseId,
      chapterId: chId,
      order: 1,
      title: 'Aperçu gratuit',
      type: 'Texte',
      duration: '10:00',
      previewRank: 1,
      isFreePreview: true,
      xpReward: 15,
      summary: 'Contenu aperçu public.',
      contentMarkdown: '# Intro',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    await ctx.db.insert('lessons', {
      courseId: created.courseId,
      chapterId: chId,
      order: 2,
      title: 'Leçon Premium Verrouillée',
      type: 'Texte',
      duration: '20:00',
      previewRank: null,
      isFreePreview: false,
      xpReward: 25,
      summary: 'Secret premium',
      contentMarkdown: '# Secret code premium',
      codeSnippet: 'const secret = true;',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });

  // Before paying, lesson 2 has content stripped
  const beforePay = await student.client.query(api.courses.getBySlugWithCurriculum, {
    slug: created.slug,
  });
  assert.ok(beforePay);
  assert.equal(beforePay.chapters[0].lessons[0].unlocked, true);
  assert.equal(beforePay.chapters[0].lessons[1].unlocked, false);
  assert.equal(beforePay.chapters[0].lessons[1].contentMarkdown, undefined);
  assert.equal(beforePay.chapters[0].lessons[1].codeSnippet, undefined);

  // Confirm server payment idempotently -> unlocks course + lesson 2
  const ref = 'LRN-TEST-001';
  await t.mutation(internal.payments.createPendingInternal, {
    reference: ref,
    userId: student.appUserId,
    userName: 'Awa Diop',
    courseId: created.courseId,
    label: 'React Avancé (à vie)',
    provider: 'wave',
    amountFcfa: 15000,
    phoneOrLast4: '770001122',
  });

  const firstConfirm = await t.mutation(internal.payments.confirmVerifiedPaymentInternal, {
    reference: ref,
    provider: 'wave',
    verifiedAmountFcfa: 15000,
  });
  assert.equal(firstConfirm.alreadyProcessed, false);

  const replayConfirm = await t.mutation(internal.payments.confirmVerifiedPaymentInternal, {
    reference: ref,
    provider: 'wave',
    verifiedAmountFcfa: 15000,
  });
  assert.equal(replayConfirm.alreadyProcessed, true);

  const afterPay = await student.client.query(api.courses.getBySlugWithCurriculum, {
    slug: created.slug,
  });
  assert.equal(afterPay?.chapters[0].lessons[1].unlocked, true);
  assert.equal(afterPay?.chapters[0].lessons[1].codeSnippet, 'const secret = true;');
});

test('Convex Phase 2: persists portfolio profile and coding exercise submissions', async () => {
  const t = createTestBackend();
  const student = await seedAuthenticatedUser(t, {
    email: 'cheikh@learnity.sn',
    name: 'Cheikh Sarr',
    initials: 'CS',
    roleName: 'Student',
  });

  await student.client.mutation(api.studentPortfolios.updateMyPortfolio, {
    headline: 'Développeur Full-Stack Next.js & TypeScript',
    bio: 'Étudiant UNCHK passionné par les architectures web propres.',
    location: 'Dakar, Sénégal',
    githubUrl: 'https://github.com/cheikh-sarr',
    linkedinUrl: '',
    websiteUrl: '',
    availableForWork: true,
    customSkills: ['TypeScript', 'Next.js', 'Convex'],
  });

  const portfolio = await student.client.query(api.studentPortfolios.getMyPortfolio, {});
  assert.ok(portfolio);
  assert.equal(portfolio.profile?.headline, 'Développeur Full-Stack Next.js & TypeScript');
  assert.deepEqual(portfolio.profile?.customSkills, ['TypeScript', 'Next.js', 'Convex']);

  await student.client.mutation(api.exerciseSubmissions.saveWorkspaceDraft, {
    targetType: 'exercise',
    targetId: 'ex_panier',
    targetSlug: 'js-calcul-total-panier-fcfa',
    language: 'javascript',
    files: {
      html: '',
      css: '',
      js: 'export function total() { return 12500; }',
      ts: '',
    },
  });

  const subs = await student.client.query(api.exerciseSubmissions.listMySubmissions, {
    targetSlug: 'js-calcul-total-panier-fcfa',
  });
  assert.equal(subs.length, 1);
  assert.equal(subs[0].isDraft, true);
});

test('Convex Phase 3: protects AI conversation ownership, enforces human quiz verification, and computes student risk analysis', async () => {
  const t = createTestBackend();

  const alice = await seedAuthenticatedUser(t, {
    email: 'alice@learnity.sn',
    name: 'Alice Faye',
    initials: 'AF',
    roleName: 'Student',
    streakDays: 0,
  });
  const bob = await seedAuthenticatedUser(t, {
    email: 'bob@learnity.sn',
    name: 'Bob Diagne',
    initials: 'BD',
    roleName: 'Student',
  });
  const admin = await seedAuthenticatedUser(t, {
    email: 'admin@learnity.sn',
    name: 'Admin Learnity',
    initials: 'AL',
    roleName: 'Admin',
  });

  // 1. Conversation ownership protection
  const conv = await alice.client.mutation(api.aiConversations.createConversation, {
    module: 'aiTutor',
    title: 'Aide sur les boucles JS',
    mode: 'socratic',
  });
  assert.ok(conv);

  await assert.rejects(
    () =>
      bob.client.query(api.aiConversations.getConversationWithMessages, {
        conversationId: conv._id,
      }),
    /FORBIDDEN|autre apprenant/i
  );

  await assert.rejects(
    () =>
      bob.client.mutation(api.aiConversations.archiveConversation, {
        conversationId: conv._id,
      }),
    /FORBIDDEN|autre utilisateur/i
  );

  // 2. Mandatory human verification before AI quiz publication
  const course = await admin.client.mutation(api.courses.create, {
    title: 'Algorithmique TypeScript',
    subtitle: 'Structures de données',
    domain: 'Dev Web',
    technology: 'TypeScript',
    level: 'Débutant',
    format: 'Texte',
    accessType: 'free',
    lifetimePriceFcfa: 0,
  });

  const draft = await admin.client.mutation(api.aiQuizGenerator.createQuizDraft, {
    courseId: course.courseId,
    title: 'Quiz IA · Types TS',
    questions: [
      {
        id: 'q1',
        prompt: 'Quel type représente une chaîne de caractères ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'string' },
          { id: 'b', label: 'B', text: 'number' },
        ],
        correctChoiceIds: ['a'],
        explanation: 'string désigne le type chaîne en TypeScript.',
      },
    ],
  });
  assert.ok(draft);
  assert.equal(draft.status, 'pending_review');

  // Publishing before human verification must be rejected
  await assert.rejects(
    () =>
      admin.client.mutation(api.aiQuizGenerator.approveAndPublishDraft, {
        draftId: draft._id,
      }),
    /Vérification obligatoire|VALIDATION_ERROR/i
  );

  // Verify question manually, then publish succeeds
  const verifiedDraft = await admin.client.mutation(api.aiQuizGenerator.verifyDraftQuestion, {
    draftId: draft._id,
    questionId: 'q1',
    verified: true,
    reviewNote: 'Validé par le formateur.',
  });
  assert.equal(verifiedDraft?.status, 'verified');

  const published = await admin.client.mutation(api.aiQuizGenerator.approveAndPublishDraft, {
    draftId: draft._id,
  });
  assert.equal(published.alreadyPublished, false);
  assert.ok(published.publishedQuizId);

  // Create another pending AI draft on the same course, then delete the parent course:
  // quizzes, questions, and AI drafts linked to the deleted course must be cleaned up.
  await admin.client.mutation(api.aiQuizGenerator.createQuizDraft, {
    courseId: course.courseId,
    title: 'Quiz IA · Orphelin test',
    questions: [
      {
        id: 'q2',
        prompt: 'Quel mot-clé déclare une interface ?',
        type: 'single',
        choices: [
          { id: 'a', label: 'A', text: 'interface' },
          { id: 'b', label: 'B', text: 'class' },
        ],
        correctChoiceIds: ['a'],
        explanation: 'interface déclare un contrat structurel.',
      },
    ],
  });

  await admin.client.mutation(api.courses.remove, {
    courseId: course.courseId,
  });

  const remainingDrafts = await admin.client.query(api.aiQuizGenerator.listQuizDrafts, {});
  assert.equal(
    remainingDrafts.filter((d: { courseId: Id<'courses'> }) => d.courseId === course.courseId).length,
    0
  );
  const remainingQuizzes = await admin.client.query(api.quizzes.listByCourse, {
    courseId: course.courseId,
  });
  assert.equal(remainingQuizzes.length, 0);

  // 3. Student analysis computation & staff-only risk view RBAC
  const aliceAnalysis = await alice.client.mutation(
    api.aiStudentAnalysis.computeAndStoreMyAnalysis,
    {}
  );
  assert.ok(aliceAnalysis);
  assert.ok(aliceAnalysis.dropoutRiskLevel === 'medium' || aliceAnalysis.dropoutRiskLevel === 'high');

  await assert.rejects(
    () => alice.client.query(api.aiStudentAnalysis.listAtRiskStudentsForStaff, {}),
    /FORBIDDEN|permission/i
  );

  const staffAtRisk = await admin.client.query(
    api.aiStudentAnalysis.listAtRiskStudentsForStaff,
    {}
  );
  assert.ok(staffAtRisk.some((item: { userId: Id<'users'> }) => item.userId === alice.appUserId));
});
