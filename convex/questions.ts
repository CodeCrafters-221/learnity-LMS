import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { questionTypeValidator } from './schema';
import {
  canAuthAccessUnchk,
  evaluateCourseAccess,
  getOptionalAuthUser,
  requireCourseManager,
} from './lib/rbac';
import { throwAppError } from './lib/errors';

export const listForStaff = query({
  args: { quizId: v.id('quizzes') },
  handler: async (ctx, args) => {
    const quiz = await ctx.db.get(args.quizId);
    if (!quiz) throwAppError('NOT_FOUND', 'Quiz introuvable.');
    await requireCourseManager(ctx, quiz.courseId, 'question:manage');
    return await ctx.db
      .query('questions')
      .withIndex('by_quiz_order', (q) => q.eq('quizId', quiz._id))
      .collect();
  },
});

export const getHint = query({
  args: { questionId: v.id('questions') },
  handler: async (ctx, args) => {
    const question = await ctx.db.get(args.questionId);
    if (!question) throwAppError('NOT_FOUND', 'Question introuvable.');
    const quiz = await ctx.db.get(question.quizId);
    const course = await ctx.db.get(question.courseId);
    if (!quiz || !course) throwAppError('NOT_FOUND', 'Quiz introuvable.');

    const auth = await getOptionalAuthUser(ctx);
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
      throwAppError('FORBIDDEN', 'Accès au quiz requis pour consulter l’indice.');
    }

    return {
      questionId: question._id,
      hint: question.hint ?? 'Relis attentivement la notion clé du chapitre correspondant.',
    };
  },
});

export const add = mutation({
  args: {
    quizId: v.id('quizzes'),
    prompt: v.string(),
    code: v.optional(v.string()),
    type: questionTypeValidator,
    choices: v.array(
      v.object({
        id: v.string(),
        label: v.string(),
        text: v.string(),
      })
    ),
    correctChoiceIds: v.array(v.string()),
    explanation: v.string(),
    hint: v.optional(v.string()),
    chapterTitle: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const quiz = await ctx.db.get(args.quizId);
    if (!quiz) {
      throwAppError('NOT_FOUND', 'Quiz cible introuvable.');
    }
    await requireCourseManager(ctx, quiz.courseId, 'question:manage');

    if (!args.prompt.trim() || args.choices.length < 2 || args.correctChoiceIds.length === 0) {
      throwAppError(
        'VALIDATION_ERROR',
        'Énoncé, au moins 2 choix et au moins 1 bonne réponse requis.'
      );
    }

    const existing = await ctx.db
      .query('questions')
      .withIndex('by_quiz_order', (q) => q.eq('quizId', quiz._id))
      .collect();

    const now = Date.now();
    return await ctx.db.insert('questions', {
      quizId: quiz._id,
      courseId: quiz.courseId,
      order: existing.length + 1,
      prompt: args.prompt.trim(),
      code: args.code?.trim() || undefined,
      type: args.type,
      choices: args.choices,
      correctChoiceIds: args.correctChoiceIds,
      explanation: args.explanation.trim() || 'Réponse validée par Learnity.',
      hint: args.hint?.trim() || undefined,
      chapterTitle: args.chapterTitle?.trim() || quiz.chapterTitle,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    questionId: v.id('questions'),
    prompt: v.optional(v.string()),
    code: v.optional(v.string()),
    type: v.optional(questionTypeValidator),
    choices: v.optional(
      v.array(
        v.object({
          id: v.string(),
          label: v.string(),
          text: v.string(),
        })
      )
    ),
    correctChoiceIds: v.optional(v.array(v.string())),
    explanation: v.optional(v.string()),
    hint: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const question = await ctx.db.get(args.questionId);
    if (!question) {
      throwAppError('NOT_FOUND', 'Question introuvable.');
    }
    await requireCourseManager(ctx, question.courseId, 'question:manage');
    await ctx.db.patch(question._id, {
      ...(args.prompt?.trim() ? { prompt: args.prompt.trim() } : {}),
      ...(args.code !== undefined ? { code: args.code.trim() || undefined } : {}),
      ...(args.type !== undefined ? { type: args.type } : {}),
      ...(args.choices !== undefined ? { choices: args.choices } : {}),
      ...(args.correctChoiceIds !== undefined ? { correctChoiceIds: args.correctChoiceIds } : {}),
      ...(args.explanation !== undefined ? { explanation: args.explanation.trim() } : {}),
      ...(args.hint !== undefined ? { hint: args.hint.trim() || undefined } : {}),
      updatedAt: Date.now(),
    });
    return question._id;
  },
});

export const remove = mutation({
  args: { questionId: v.id('questions') },
  handler: async (ctx, args) => {
    const question = await ctx.db.get(args.questionId);
    if (!question) {
      throwAppError('NOT_FOUND', 'Question introuvable.');
    }
    await requireCourseManager(ctx, question.courseId, 'question:manage');
    await ctx.db.delete(question._id);
    return { deleted: true };
  },
});
