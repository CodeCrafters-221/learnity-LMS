import { v } from 'convex/values';
import { internalMutation, mutation, query } from './_generated/server';
import {
  canAuthAccessUnchk,
  getOptionalAuthUser,
  requireAuthUser,
  requirePermission,
} from './lib/rbac';

export const getMyAnalysis = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;
    const existing = await ctx.db
      .query('aiStudentAnalyses')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .unique();
    return existing ?? null;
  },
});

export const computeAndStoreMyAnalysis = mutation({
  args: { pedagogicalSummary: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const user = auth.appUser;
    const now = Date.now();

    const progressRows = await ctx.db
      .query('progress')
      .withIndex('by_user_course', (q) => q.eq('userId', user._id))
      .collect();
    const completedProgress = progressRows.filter((p) => p.completed);

    const quizAttempts = await ctx.db
      .query('quizAttempts')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .collect();

    const codingSubmissions = await ctx.db
      .query('exerciseSubmissions')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .collect();

    const allowUnchk = canAuthAccessUnchk(auth);
    const allPublishedCourses = await ctx.db
      .query('courses')
      .withIndex('by_status', (q) => q.eq('status', 'Publié'))
      .collect();
    const publishedCourses = allowUnchk
      ? allPublishedCourses
      : allPublishedCourses.filter((c) => c.kind !== 'reinforcement');

    let totalPublishedLessons = 0;
    const masteredSkills = new Set<string>();
    const uncomprehendedLessons: {
      courseId: string;
      courseTitle: string;
      lessonId: string;
      lessonTitle: string;
      reason: string;
      href: string;
    }[] = [];

    const completedLessonSet = new Set(completedProgress.map((p) => p.lessonId));

    for (const course of publishedCourses) {
      const lessons = await ctx.db
        .query('lessons')
        .withIndex('by_course', (q) => q.eq('courseId', course._id))
        .collect();
      totalPublishedLessons += lessons.length;
      const doneInCourse = lessons.filter((l) => completedLessonSet.has(l._id)).length;
      if (lessons.length > 0 && doneInCourse / lessons.length >= 0.6) {
        masteredSkills.add(course.technology);
      }
    }

    const passedQuizzes = quizAttempts.filter((q) => q.passed).length;
    const failedQuizzes = quizAttempts.filter((q) => !q.passed);
    const averageQuizScore =
      quizAttempts.length > 0
        ? Math.round(
            quizAttempts.reduce((acc, q) => acc + q.scorePercent, 0) /
              quizAttempts.length
          )
        : 0;

    for (const attempt of quizAttempts) {
      if (attempt.passed && attempt.scorePercent >= 75) {
        const course = await ctx.db.get(attempt.courseId);
        if (course && (allowUnchk || course.kind !== 'reinforcement')) {
          masteredSkills.add(course.technology);
        }
      }
    }

    const recurringDifficulties: {
      topic: string;
      evidence: string;
      severity: 'moderate' | 'high';
    }[] = failedQuizzes.slice(0, 5).map((attempt) => ({
      topic: attempt.quizTitle,
      evidence: `Score de ${attempt.scorePercent}% sur « ${attempt.courseTitle} »`,
      severity: attempt.scorePercent < 45 ? 'high' : 'moderate',
    }));

    for (const failed of failedQuizzes.slice(0, 4)) {
      const course = await ctx.db.get(failed.courseId);
      if (!course) continue;
      if (course.kind === 'reinforcement' && !allowUnchk) continue;
      const lessons = await ctx.db
        .query('lessons')
        .withIndex('by_course', (q) => q.eq('courseId', course._id))
        .collect();
      const candidate = lessons.find((l) => l.type !== 'Quiz') ?? lessons[0];
      if (candidate) {
        uncomprehendedLessons.push({
          courseId: String(course._id),
          courseTitle: course.title,
          lessonId: String(candidate._id),
          lessonTitle: candidate.title,
          reason: `Quiz « ${failed.quizTitle} » non validé (${failed.scorePercent}%)`,
          href: `/cours/${course.slug}/lecons/${candidate._id}`,
        });
      }
    }

    const passedExercises = new Set(
      codingSubmissions.filter((s) => s.passed).map((s) => s.targetSlug)
    ).size;

    let riskScore = 15;
    const dropoutSignals: string[] = [];

    if (user.streakDays <= 1) {
      riskScore += 25;
      dropoutSignals.push('Série quotidienne <= 1 jour');
    }
    if (completedProgress.length === 0) {
      riskScore += 25;
      dropoutSignals.push('Aucune leçon encore validée');
    }
    if (failedQuizzes.length > passedQuizzes) {
      riskScore += 22;
      dropoutSignals.push('Plusieurs quiz échoués nécessitant une remédiation');
    }
    if (passedExercises === 0 && codingSubmissions.length > 0) {
      riskScore += 12;
      dropoutSignals.push('Exercices de code commencés sans validation');
    }

    const clampedScore = Math.max(5, Math.min(95, riskScore));
    const dropoutRiskLevel: 'low' | 'medium' | 'high' =
      clampedScore >= 60 ? 'high' : clampedScore >= 35 ? 'medium' : 'low';

    if (dropoutSignals.length === 0) {
      dropoutSignals.push('Progression régulière et bonne assimilation des quiz.');
    }

    const nextRecommendedSteps: string[] = [];
    if (uncomprehendedLessons[0]) {
      nextRecommendedSteps.push(
        `Reprendre la leçon « ${uncomprehendedLessons[0].lessonTitle} ».`
      );
    }
    if (passedExercises === 0) {
      nextRecommendedSteps.push(
        'Valider un premier exercice pratique dans l’éditeur Monaco.'
      );
    }
    if (nextRecommendedSteps.length === 0) {
      nextRecommendedSteps.push(
        'Continuer votre parcours personnalisé et solliciter le Tuteur IA.'
      );
    }

    const payload = {
      userId: user._id,
      masteredSkills: Array.from(masteredSkills),
      recurringDifficulties,
      uncomprehendedLessons,
      dropoutRiskLevel,
      dropoutRiskScore: clampedScore,
      dropoutSignals,
      nextRecommendedSteps,
      metrics: {
        completedLessons: completedProgress.length,
        totalPublishedLessons,
        passedQuizzes,
        averageQuizScore,
        passedExercises,
        streakDays: user.streakDays,
      },
      pedagogicalSummary: args.pedagogicalSummary,
      computedAt: now,
    };

    const existing = await ctx.db
      .query('aiStudentAnalyses')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, payload);
      return await ctx.db.get(existing._id);
    }

    const id = await ctx.db.insert('aiStudentAnalyses', payload);
    return await ctx.db.get(id);
  },
});

export const patchPedagogicalSummaryInternal = internalMutation({
  args: {
    userId: v.id('users'),
    pedagogicalSummary: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('aiStudentAnalyses')
      .withIndex('by_user', (q) => q.eq('userId', args.userId))
      .unique();
    if (!existing) return null;
    await ctx.db.patch(existing._id, {
      pedagogicalSummary: args.pedagogicalSummary,
      computedAt: Date.now(),
    });
    return await ctx.db.get(existing._id);
  },
});

export const listAtRiskStudentsForStaff = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, 'user:read_all', 'Accès réservé à l’équipe pédagogique.');
    const [highRisk, mediumRisk] = await Promise.all([
      ctx.db
        .query('aiStudentAnalyses')
        .withIndex('by_risk', (q) => q.eq('dropoutRiskLevel', 'high'))
        .take(200),
      ctx.db
        .query('aiStudentAnalyses')
        .withIndex('by_risk', (q) => q.eq('dropoutRiskLevel', 'medium'))
        .take(200),
    ]);
    const atRisk = [...highRisk, ...mediumRisk];
    const users = await Promise.all(
      atRisk.map((item) => ctx.db.get('users', item.userId))
    );
    const results = atRisk.map((item, idx) => ({
      analysisId: item._id,
      userId: item.userId,
      userName: users[idx]?.name ?? 'Apprenant',
      dropoutRiskLevel: item.dropoutRiskLevel,
      dropoutRiskScore: item.dropoutRiskScore,
      dropoutSignals: item.dropoutSignals,
      computedAt: item.computedAt,
    }));
    return results.sort((a, b) => b.dropoutRiskScore - a.dropoutRiskScore);
  },
});

/**
 * Persist the AI-generated pedagogical summary from the Next.js API route.
 * Called via fetchAuthMutation.
 */
export const syncSummaryFromServer = mutation({
  args: { pedagogicalSummary: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();
    const existing = await ctx.db
      .query('aiStudentAnalyses')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        pedagogicalSummary: args.pedagogicalSummary,
        computedAt: now,
      });
    } else {
      await ctx.db.insert('aiStudentAnalyses', {
        userId: auth.appUser._id,
        masteredSkills: [],
        recurringDifficulties: [],
        uncomprehendedLessons: [],
        nextRecommendedSteps: [],
        dropoutRiskLevel: 'low',
        dropoutRiskScore: 0,
        dropoutSignals: [],
        metrics: {
          completedLessons: 0,
          totalPublishedLessons: 0,
          passedQuizzes: 0,
          averageQuizScore: 0,
          passedExercises: 0,
          streakDays: 0,
        },
        pedagogicalSummary: args.pedagogicalSummary,
        computedAt: now,
      });
    }
    return null;
  },
});
