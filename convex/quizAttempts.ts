import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { evaluateCourseAccess, requireAuthUser, requirePermission } from './lib/rbac';
import { throwAppError } from './lib/errors';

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
    const access = await evaluateCourseAccess(ctx, auth, course);
    if (!access.canAccessQuiz && !quiz.isFreePreview) {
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

    const access = await evaluateCourseAccess(ctx, auth, course);
    if (!access.canAccessQuiz && !quiz.isFreePreview) {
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
    const auth = await requireAuthUser(ctx);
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
