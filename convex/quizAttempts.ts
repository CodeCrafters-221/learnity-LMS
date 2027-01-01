import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import {
  canAuthAccessUnchk,
  evaluateCourseAccess,
  getOptionalAuthUser,
  isAdminRole,
  requireAuthUser,
  requirePermission,
} from './lib/rbac';
import { throwAppError } from './lib/errors';
import { recordUserGamificationActivity } from './gamification';

export const checkSingleQuestion = mutation({
  args: {
    quizId: v.id('quizzes'),
    questionId: v.id('questions'),
    selectedChoiceIds: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const auth = await requirePermission(ctx, 'learn:quiz');
    const quiz = await ctx.db.get(args.quizId);
    const question = await ctx.db.get(args.questionId);
    if (!quiz || !question || question.quizId !== quiz._id) {
      throwAppError('NOT_FOUND', 'Question ou quiz introuvable.');
    }

    const course = await ctx.db.get(quiz.courseId);
    if (!course) {
      throwAppError('NOT_FOUND', 'Formation introuvable.');
    }
    if (course.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
      throwAppError(
        'FORBIDDEN',
        'Ce quiz de renforcement UNCHK est réservé aux étudiants UNCHK vérifiés.'
      );
    }
    const access = await evaluateCourseAccess(ctx, auth, course);
    const canAccess =
      access.canAccessQuiz ||
      (course.kind !== 'reinforcement' && quiz.isFreePreview);
    if (!canAccess) {
      throwAppError('PAYMENT_REQUIRED', 'Quiz réservé aux membres disposant d’un accès actif.');
    }

    const selected = [...new Set(args.selectedChoiceIds)].sort();
    const expected = [...new Set(question.correctChoiceIds)].sort();
    const isCorrect =
      selected.length === expected.length &&
      selected.every((id, index) => id === expected[index]);

    return {
      questionId: question._id,
      selectedChoiceIds: selected,
      correctChoiceIds: expected,
      isCorrect,
      explanation: question.explanation,
      chapterTitle: question.chapterTitle,
    };
  },
});

export const submitAttempt = mutation({
  args: {
    quizId: v.id('quizzes'),
    answers: v.array(
      v.object({
        questionId: v.id('questions'),
        selectedChoiceIds: v.array(v.string()),
      })
    ),
  },
  handler: async (ctx, args) => {
    const auth = await requirePermission(ctx, 'learn:quiz');
    const quiz = await ctx.db.get(args.quizId);
    if (!quiz) {
      throwAppError('NOT_FOUND', 'Quiz introuvable.');
    }
    const course = await ctx.db.get(quiz.courseId);
    if (!course) {
      throwAppError('NOT_FOUND', 'Formation associée introuvable.');
    }
    if (course.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
      throwAppError(
        'FORBIDDEN',
        'Ce quiz de renforcement UNCHK est réservé aux étudiants UNCHK vérifiés.'
      );
    }

    const access = await evaluateCourseAccess(ctx, auth, course);
    const canAccess =
      access.canAccessQuiz ||
      (course.kind !== 'reinforcement' && quiz.isFreePreview);
    if (!canAccess) {
      throwAppError(
        'PAYMENT_REQUIRED',
        'Ce quiz nécessite un accès actif à la formation ou un abonnement Premium.'
      );
    }

    const questions = await ctx.db
      .query('questions')
      .withIndex('by_quiz_order', (q) => q.eq('quizId', quiz._id))
      .collect();

    const answerMap = new Map<string, string[]>();
    for (const item of args.answers) {
      answerMap.set(String(item.questionId), item.selectedChoiceIds);
    }

    const evaluations = questions.map((question) => {
      const selected = [...new Set(answerMap.get(String(question._id)) ?? [])].sort();
      const expected = [...new Set(question.correctChoiceIds)].sort();
      const isCorrect =
        selected.length === expected.length &&
        selected.every((id, idx) => id === expected[idx]);
      return {
        questionId: question._id,
        selectedChoiceIds: selected,
        correctChoiceIds: expected,
        isCorrect,
        explanation: question.explanation,
        chapterTitle: question.chapterTitle,
      };
    });

    const totalQuestions = questions.length;
    const correctCount = evaluations.filter((e) => e.isCorrect).length;
    const scorePercent =
      totalQuestions === 0 ? 0 : Math.round((correctCount / totalQuestions) * 100);
    const passed = scorePercent >= quiz.passScorePercent;
    const isPerfect = totalQuestions > 0 && correctCount === totalQuestions;
    const weakChapters = Array.from(
      new Set(
        evaluations
          .filter((e) => !e.isCorrect && e.chapterTitle)
          .map((e) => e.chapterTitle as string)
      )
    );

    // Check if XP for this quiz was already earned previously
    const priorAttempts = await ctx.db
      .query('quizAttempts')
      .withIndex('by_user_quiz', (q) =>
        q.eq('userId', auth.appUser._id).eq('quizId', quiz._id)
      )
      .collect();
    const alreadyPassedBefore = priorAttempts.some((a) => a.passed);

    const xpEarned =
      access.canEarnXp && passed && !alreadyPassedBefore
        ? quiz.xpReward + (isPerfect ? 20 : 0)
        : 0;

    const now = Date.now();
    const isBossQuiz = quiz.isFinalTest;
    const bossBonusXp =
      isBossQuiz && access.canEarnXp && passed && !alreadyPassedBefore ? 50 : 0;

    if (xpEarned > 0) {
      await ctx.db.insert('xpTransactions', {
        userId: auth.appUser._id,
        reason: isPerfect ? 'quiz_perfect' : 'quiz_pass',
        targetId: String(quiz._id),
        courseId: course._id,
        amount: xpEarned,
        createdAt: now,
      });
    }
    if (bossBonusXp > 0) {
      await ctx.db.insert('xpTransactions', {
        userId: auth.appUser._id,
        reason: 'boss_defeated',
        targetId: `boss:${String(quiz._id)}`,
        courseId: course._id,
        amount: bossBonusXp,
        createdAt: now,
      });
    }
    await recordUserGamificationActivity(ctx, {
      userId: auth.appUser._id,
      now,
      defeatedBossQuizId: isBossQuiz && passed ? String(quiz._id) : undefined,
    });
    const attemptId = await ctx.db.insert('quizAttempts', {
      userId: auth.appUser._id,
      quizId: quiz._id,
      courseId: course._id,
      quizTitle: quiz.title,
      courseTitle: quiz.courseLabel,
      scorePercent,
      correctCount,
      totalQuestions,
      passed,
      isPerfect,
      xpEarned,
      weakChapters,
      // Store server-computed evaluations, not raw client input, to prevent payload tampering.
      answersJson: JSON.stringify(
        evaluations.map((e) => ({
          questionId: e.questionId,
          selectedChoiceIds: e.selectedChoiceIds,
          isCorrect: e.isCorrect,
        }))
      ),
      submittedAt: now,
    });

    await ctx.db.insert('notifications', {
      userId: auth.appUser._id,
      type: 'quiz',
      title: passed ? `Quiz réussi : ${quiz.title}` : `Résultat du quiz : ${quiz.title}`,
      message: passed
        ? `Bravo ! Score de ${scorePercent} % (${correctCount}/${totalQuestions})${xpEarned > 0 ? ` · +${xpEarned} XP` : ''}.`
        : `Score de ${scorePercent} %. Révise les chapitres recommandés et réessaie.`,
      linkUrl: `/quiz/${quiz._id}`,
      read: false,
      createdAt: now,
    });

    return {
      attemptId,
      scorePercent,
      correctCount,
      totalQuestions,
      passed,
      isPerfect,
      xpEarned,
      weakChapters,
      evaluations,
    };
  },
});

export const myAttempts = query({
  args: { quizId: v.optional(v.id('quizzes')) },
  handler: async (ctx, args) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return [];
    const rows = args.quizId
      ? await ctx.db
          .query('quizAttempts')
          .withIndex('by_user_quiz', (q) =>
            q.eq('userId', auth.appUser._id).eq('quizId', args.quizId!)
          )
          .collect()
      : await ctx.db
          .query('quizAttempts')
          .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
          .collect();
    return rows.sort((a, b) => b.submittedAt - a.submittedAt);
  },
});

/**
 * Bridge mutation used by Next.js /api/quiz/submit to record a quiz attempt,
 * XP transaction, and notification in Convex when courses/quizzes are keyed
 * by slug/legacy id.
 */
export const syncLegacyAttemptBySlug = mutation({
  args: {
    courseSlug: v.string(),
    legacyQuizId: v.string(),
    quizTitle: v.string(),
    courseTitle: v.string(),
    scorePercent: v.number(),
    correctCount: v.number(),
    totalQuestions: v.number(),
    passed: v.boolean(),
    isPerfect: v.boolean(),
    xpEarned: v.number(),
    weakChapters: v.array(v.string()),
    answersJson: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();
    const course = await ctx.db
      .query('courses')
      .withIndex('by_slug', (q) => q.eq('slug', args.courseSlug))
      .unique();

    if (!course) {
      throwAppError('NOT_FOUND', 'Formation introuvable.');
    }

    const isCourseStaff =
      isAdminRole(auth.role) || course.ownerId === auth.appUser._id;
    if (course.status !== 'Publié' && !isCourseStaff) {
      throwAppError('NOT_FOUND', 'Formation introuvable ou non publiée.');
    }
    if (course.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
      throwAppError(
        'FORBIDDEN',
        'Ce cours de renforcement UNCHK est réservé aux étudiants UNCHK vérifiés.'
      );
    }

    const access = await evaluateCourseAccess(ctx, auth, course, now);

    const normalizedQuizId = ctx.db.normalizeId('quizzes', args.legacyQuizId);
    let matchedQuiz = normalizedQuizId ? await ctx.db.get('quizzes', normalizedQuizId) : null;
    if (matchedQuiz && matchedQuiz.courseId !== course._id) {
      matchedQuiz = null;
    }
    if (!matchedQuiz) {
      const courseQuizzes = await ctx.db
        .query('quizzes')
        .withIndex('by_course', (q) => q.eq('courseId', course._id))
        .collect();
      matchedQuiz =
        courseQuizzes.find(
          (q) => q.title.trim().toLowerCase() === args.quizTitle.trim().toLowerCase()
        ) ?? null;
    }

    if (!matchedQuiz || (!matchedQuiz.isPublished && !isCourseStaff)) {
      throwAppError('NOT_FOUND', 'Quiz introuvable pour cette formation.');
    }

    const canAccessQuiz =
      access.canAccessQuiz ||
      (course.kind !== 'reinforcement' && matchedQuiz.isFreePreview);
    if (!canAccessQuiz) {
      throwAppError(
        'PAYMENT_REQUIRED',
        'Ce quiz nécessite un accès actif à la formation ou un abonnement Premium.'
      );
    }

    // Always re-grade authoritatively server-side from Convex questions to prevent client score/XP spoofing
    const questions = await ctx.db
      .query('questions')
      .withIndex('by_quiz_order', (q) => q.eq('quizId', matchedQuiz._id))
      .collect();
    if (questions.length === 0) {
      throwAppError(
        'VALIDATION_ERROR',
        'Impossible de vérifier ce quiz côté serveur (aucune question enregistrée).'
      );
    }

    let parsedAnswers: Record<string, unknown> = {};
    try {
      const raw = JSON.parse(args.answersJson);
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        parsedAnswers = raw as Record<string, unknown>;
      }
    } catch {
      parsedAnswers = {};
    }

    const evaluations = questions.map((question) => {
      const rawSelection = parsedAnswers[String(question._id)];
      const selected = Array.isArray(rawSelection)
        ? [...new Set(rawSelection.map(String))].sort()
        : [];
      const expected = [...new Set(question.correctChoiceIds)].sort();
      const isCorrect =
        selected.length === expected.length &&
        selected.every((id, idx) => id === expected[idx]);
      return {
        questionId: question._id,
        selectedChoiceIds: selected,
        isCorrect,
        chapterTitle: question.chapterTitle,
      };
    });

    const totalQuestions = questions.length;
    const correctCount = evaluations.filter((e) => e.isCorrect).length;
    const scorePercent =
      totalQuestions === 0 ? 0 : Math.round((correctCount / totalQuestions) * 100);
    const passed = scorePercent >= matchedQuiz.passScorePercent;
    const isPerfect = totalQuestions > 0 && correctCount === totalQuestions;
    const weakChapters = Array.from(
      new Set(
        evaluations
          .filter((e) => !e.isCorrect && e.chapterTitle)
          .map((e) => e.chapterTitle as string)
      )
    );

    // Check prior attempts & XP transactions to prevent duplicate XP farming
    const priorAttempts = await ctx.db
      .query('quizAttempts')
      .withIndex('by_user_quiz', (q) =>
        q.eq('userId', auth.appUser._id).eq('quizId', matchedQuiz._id)
      )
      .collect();
    const alreadyPassedBefore = priorAttempts.some((a) => a.passed);

    let awardedXp = 0;
    if (passed && access.canEarnXp) {
      const canonicalQuizTarget = String(matchedQuiz._id);
      const [passTxs, perfTxs] = await Promise.all([
        ctx.db
          .query('xpTransactions')
          .withIndex('by_user_reason', (q) =>
            q.eq('userId', auth.appUser._id).eq('reason', 'quiz_pass')
          )
          .collect(),
        ctx.db
          .query('xpTransactions')
          .withIndex('by_user_reason', (q) =>
            q.eq('userId', auth.appUser._id).eq('reason', 'quiz_perfect')
          )
          .collect(),
      ]);

      const matchesTarget = (targetId: string) =>
        targetId === canonicalQuizTarget || targetId === args.legacyQuizId;
      const alreadyHadPass =
        alreadyPassedBefore || passTxs.some((tx) => matchesTarget(tx.targetId));
      const alreadyHadPerf = perfTxs.some((tx) => matchesTarget(tx.targetId));

      const baseReward = Math.min(200, Math.max(0, matchedQuiz.xpReward || 50));
      if (!alreadyHadPass && !alreadyHadPerf && baseReward > 0) {
        const amount = baseReward + (isPerfect ? 20 : 0);
        await ctx.db.insert('xpTransactions', {
          userId: auth.appUser._id,
          reason: isPerfect ? 'quiz_perfect' : 'quiz_pass',
          targetId: canonicalQuizTarget,
          courseId: course._id,
          amount,
          createdAt: now,
        });
        awardedXp = amount;
      } else if (isPerfect && !alreadyHadPerf) {
        await ctx.db.insert('xpTransactions', {
          userId: auth.appUser._id,
          reason: 'quiz_perfect',
          targetId: canonicalQuizTarget,
          courseId: course._id,
          amount: 20,
          createdAt: now,
        });
        awardedXp = 20;
      }
    }

    const attemptId = await ctx.db.insert('quizAttempts', {
      userId: auth.appUser._id,
      quizId: matchedQuiz._id,
      courseId: course._id,
      quizTitle: matchedQuiz.title,
      courseTitle: matchedQuiz.courseLabel,
      scorePercent,
      correctCount,
      totalQuestions,
      passed,
      isPerfect,
      xpEarned: awardedXp,
      weakChapters,
      answersJson: JSON.stringify(
        evaluations.map((e) => ({
          questionId: e.questionId,
          selectedChoiceIds: e.selectedChoiceIds,
          isCorrect: e.isCorrect,
        }))
      ),
      submittedAt: now,
    });

    await ctx.db.insert('notifications', {
      userId: auth.appUser._id,
      type: 'quiz',
      title: passed
        ? `Quiz réussi : ${matchedQuiz.title}`
        : `Résultat du quiz : ${matchedQuiz.title}`,
      message: passed
        ? `Bravo ! Score de ${scorePercent} %${awardedXp > 0 ? ` · +${awardedXp} XP` : ''}.`
        : `Score de ${scorePercent} %. Révise les chapitres recommandés et réessaie.`,
      linkUrl: `/quiz/${matchedQuiz._id}`,
      read: false,
      createdAt: now,
    });

    return { synced: true, attemptId, xpAdded: awardedXp };
  },
});
