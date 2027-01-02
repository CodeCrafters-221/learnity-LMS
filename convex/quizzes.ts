import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import {
  canAuthAccessUnchk,
  evaluateCourseAccess,
  getOptionalAuthUser,
  isAdminRole,
  requireCourseManager,
} from './lib/rbac';
import { throwAppError } from './lib/errors';

export const listByCourse = query({
  args: { courseId: v.id('courses') },
  handler: async (ctx, args) => {
    const course = await ctx.db.get(args.courseId);
    if (!course) return [];

    const auth = await getOptionalAuthUser(ctx);
    const isStaff = Boolean(
      auth && (isAdminRole(auth.role) || course.ownerId === auth.appUser._id)
    );
    if (course.status !== 'Publié' && !isStaff) {
      return [];
    }
    if (course.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
      return [];
    }

    const quizzes = await ctx.db
      .query('quizzes')
      .withIndex('by_course', (q) => q.eq('courseId', args.courseId))
      .collect();

    return quizzes.filter((q) => q.isPublished || isStaff);
  },
});

/**
 * Fetches a quiz for the student runner.
 * SECURITY: Always strips `correctChoiceIds` and `explanation` before submission.
 */
export const getForPlayer = query({
  args: { quizId: v.id('quizzes') },
  handler: async (ctx, args) => {
    const quiz = await ctx.db.get(args.quizId);
    if (!quiz) return null;

    const course = await ctx.db.get(quiz.courseId);
    if (!course) return null;

    const auth = await getOptionalAuthUser(ctx);
    const isStaff = Boolean(
      auth && (isAdminRole(auth.role) || course.ownerId === auth.appUser._id)
    );
    if ((course.status !== 'Publié' || !quiz.isPublished) && !isStaff) {
      return null;
    }
    if (course.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
      return null;
    }

    const access = await evaluateCourseAccess(ctx, auth, course);

    const canAccess =
      access.canAccessQuiz ||
      (course.kind !== 'reinforcement' &&
        quiz.isFreePreview &&
        (Boolean(auth) || course.accessType === 'free'));

    if (!canAccess) {
      return {
        locked: true as const,
        quiz: {
          _id: quiz._id,
          courseId: quiz.courseId,
          title: quiz.title,
          courseLabel: quiz.courseLabel,
          durationSeconds: quiz.durationSeconds,
          passScorePercent: quiz.passScorePercent,
          xpReward: quiz.xpReward,
          isFinalTest: quiz.isFinalTest,
          isFreePreview: quiz.isFreePreview,
        },
        questions: [],
      };
    }

    const questions = await ctx.db
      .query('questions')
      .withIndex('by_quiz_order', (q) => q.eq('quizId', quiz._id))
      .collect();

    return {
      locked: false as const,
      quiz,
      questions: questions.map((q) => ({
        _id: q._id,
        order: q.order,
        prompt: q.prompt,
        code: q.code,
        type: q.type,
        choices: q.choices,
        chapterTitle: q.chapterTitle,
        hasHint: Boolean(q.hint),
      })),
    };
  },
});

export const create = mutation({
  args: {
    courseId: v.id('courses'),
    chapterId: v.optional(v.id('chapters')),
    title: v.string(),
    durationSeconds: v.optional(v.number()),
    passScorePercent: v.optional(v.number()),
    xpReward: v.optional(v.number()),
    isFinalTest: v.optional(v.boolean()),
    isFreePreview: v.optional(v.boolean()),
    isPublished: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { auth, course } = await requireCourseManager(ctx, args.courseId, 'quiz:manage');
    const title = args.title.trim();
    if (!title) {
      throwAppError('VALIDATION_ERROR', 'Le titre du quiz est requis.');
    }
    const chapter = args.chapterId ? await ctx.db.get(args.chapterId) : null;
    if (args.chapterId && (!chapter || chapter.courseId !== course._id)) {
      throwAppError('VALIDATION_ERROR', 'Chapitre invalide pour cette formation.');
    }

    const now = Date.now();
    const isFinalTest = Boolean(args.isFinalTest);
    return await ctx.db.insert('quizzes', {
      courseId: course._id,
      chapterId: isFinalTest ? undefined : chapter?._id,
      chapterTitle: isFinalTest ? 'Tous les chapitres' : chapter?.title,
      title,
      courseLabel: course.ueCode ? `${course.ueCode} · ${course.title}` : course.title,
      durationSeconds: Math.max(60, args.durationSeconds ?? 600),
      passScorePercent: Math.min(100, Math.max(10, args.passScorePercent ?? 60)),
      xpReward: Math.max(10, args.xpReward ?? 50),
      isFinalTest,
      isFreePreview:
        course.kind === 'reinforcement' ? false : (args.isFreePreview ?? false),
      isPublished: args.isPublished ?? true,
      createdBy: auth.appUser._id,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    quizId: v.id('quizzes'),
    title: v.optional(v.string()),
    chapterId: v.optional(v.id('chapters')),
    durationSeconds: v.optional(v.number()),
    passScorePercent: v.optional(v.number()),
    xpReward: v.optional(v.number()),
    isFinalTest: v.optional(v.boolean()),
    isFreePreview: v.optional(v.boolean()),
    isPublished: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const quiz = await ctx.db.get(args.quizId);
    if (!quiz) {
      throwAppError('NOT_FOUND', 'Quiz introuvable.');
    }
    const { course } = await requireCourseManager(ctx, quiz.courseId, 'quiz:manage');
    const chapter = args.chapterId ? await ctx.db.get(args.chapterId) : null;
    await ctx.db.patch(quiz._id, {
      ...(args.title?.trim() ? { title: args.title.trim() } : {}),
      ...(args.chapterId !== undefined
        ? { chapterId: chapter?._id, chapterTitle: chapter?.title }
        : {}),
      ...(args.durationSeconds !== undefined
        ? { durationSeconds: Math.max(60, args.durationSeconds) }
        : {}),
      ...(args.passScorePercent !== undefined
        ? { passScorePercent: Math.min(100, Math.max(10, args.passScorePercent)) }
        : {}),
      ...(args.xpReward !== undefined ? { xpReward: Math.max(0, args.xpReward) } : {}),
      ...(args.isFinalTest !== undefined ? { isFinalTest: args.isFinalTest } : {}),
      ...(args.isFreePreview !== undefined
        ? {
            isFreePreview:
              course.kind === 'reinforcement' ? false : args.isFreePreview,
          }
        : {}),
      ...(args.isPublished !== undefined ? { isPublished: args.isPublished } : {}),
      updatedAt: Date.now(),
    });
    return quiz._id;
  },
});

export const remove = mutation({
  args: { quizId: v.id('quizzes') },
  handler: async (ctx, args) => {
    const quiz = await ctx.db.get(args.quizId);
    if (!quiz) {
      throwAppError('NOT_FOUND', 'Quiz introuvable.');
    }
    await requireCourseManager(ctx, quiz.courseId, 'quiz:manage');
    const questions = await ctx.db
      .query('questions')
      .withIndex('by_quiz', (q) => q.eq('quizId', quiz._id))
      .collect();
    for (const question of questions) {
      await ctx.db.delete(question._id);
    }
    await ctx.db.delete(quiz._id);
    return { deleted: true };
  },
});
