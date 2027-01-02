import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import {
  canAuthAccessUnchk,
  getOptionalAuthUser,
  isAdminRole,
  requireAuthUser,
  requirePermission,
} from './lib/rbac';
import { throwAppError } from './lib/errors';

/**
 * Returns whether the current authenticated user has favorited a course.
 * Returns null if unauthenticated so the UI can fall back to SSR props.
 */
export const getCourseFavorite = query({
  args: { courseKey: v.string() },
  handler: async (ctx, args) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;

    const existing = await ctx.db
      .query('courseFavorites')
      .withIndex('by_user_course', (q) =>
        q.eq('userId', auth.appUser._id).eq('courseKey', args.courseKey)
      )
      .unique();

    return Boolean(existing);
  },
});

/**
 * Returns all course keys favorited by the current authenticated user.
 */
export const listMyFavorites = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return [];

    const rows = await ctx.db
      .query('courseFavorites')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .collect();

    return rows.map((r) => r.courseKey);
  },
});

/**
 * Toggles a course in the authenticated user's favorites.
 */
export const toggleFavorite = mutation({
  args: { courseKey: v.string() },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const courseKey = args.courseKey.trim();
    if (!courseKey) {
      throwAppError('VALIDATION_ERROR', 'Identifiant du cours invalide.');
    }

    const existing = await ctx.db
      .query('courseFavorites')
      .withIndex('by_user_course', (q) =>
        q.eq('userId', auth.appUser._id).eq('courseKey', courseKey)
      )
      .unique();

    if (existing) {
      await ctx.db.delete(existing._id);
      return { courseKey, isFavorite: false };
    }

    await ctx.db.insert('courseFavorites', {
      userId: auth.appUser._id,
      courseKey,
      createdAt: Date.now(),
    });
    return { courseKey, isFavorite: true };
  },
});

/**
 * Submits or updates a review for a course identified by its slug.
 * Reuses the existing `reviews` table and enforces the same validation rules
 * as `convex/reviews.ts`.
 */
export const submitCourseReviewBySlug = mutation({
  args: {
    courseSlug: v.string(),
    rating: v.number(),
    comment: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);

    const course = await ctx.db
      .query('courses')
      .withIndex('by_slug', (q) => q.eq('slug', args.courseSlug))
      .unique();

    if (!course || course.status !== 'Publié') {
      throwAppError('NOT_FOUND', 'Formation introuvable.');
    }
    if (course.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
      throwAppError(
        'FORBIDDEN',
        'Cette formation UNCHK est réservée aux étudiants UNCHK vérifiés.'
      );
    }

    const rating = Math.round(args.rating);
    if (rating < 1 || rating > 5) {
      throwAppError('VALIDATION_ERROR', 'La note doit être comprise entre 1 et 5.');
    }

    const comment = args.comment.trim();
    if (comment.length < 10 || comment.length > 1000) {
      throwAppError(
        'VALIDATION_ERROR',
        'Le commentaire doit contenir entre 10 et 1000 caractères.'
      );
    }

    const enrollment = await ctx.db
      .query('enrollments')
      .withIndex('by_user_course', (q) =>
        q.eq('userId', auth.appUser._id).eq('courseId', course._id)
      )
      .unique();

    const now = Date.now();
    const existingReviews = await ctx.db
      .query('reviews')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .collect();
    const existingForCourse = existingReviews.find(
      (r) => r.courseId === course._id
    );

    if (existingForCourse) {
      await ctx.db.patch(existingForCourse._id, {
        rating,
        comment,
        status: enrollment ? 'Publié' : 'En attente',
        updatedAt: now,
      });
      return {
        reviewId: existingForCourse._id,
        status: enrollment ? 'Publié' : 'En attente',
        author: auth.appUser.name,
        rating,
        comment,
      };
    }

    const reviewId = await ctx.db.insert('reviews', {
      courseId: course._id,
      userId: auth.appUser._id,
      authorName: auth.appUser.name,
      rating,
      comment,
      status: enrollment ? 'Publié' : 'En attente',
      createdAt: now,
      updatedAt: now,
    });

    return {
      reviewId,
      status: enrollment ? 'Publié' : 'En attente',
      author: auth.appUser.name,
      rating,
      comment,
    };
  },
});

/**
 * Lists published reviews for a course identified by its slug.
 */
export const listPublishedReviewsBySlug = query({
  args: { courseSlug: v.string() },
  handler: async (ctx, args) => {
    const course = await ctx.db
      .query('courses')
      .withIndex('by_slug', (q) => q.eq('slug', args.courseSlug))
      .unique();
    if (!course) return null;

    const auth = await getOptionalAuthUser(ctx);
    if (course.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
      return null;
    }
    if (
      course.status !== 'Publié' &&
      !(auth && (isAdminRole(auth.role) || course.ownerId === auth.appUser._id))
    ) {
      return null;
    }

    const reviews = await ctx.db
      .query('reviews')
      .withIndex('by_course_status', (q) =>
        q.eq('courseId', course._id).eq('status', 'Publié')
      )
      .collect();

    return reviews
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => ({
        id: String(r._id),
        courseId: args.courseSlug,
        author: r.authorName,
        rating: r.rating,
        comment: r.comment,
        date: new Date(r.createdAt).toLocaleDateString('fr-FR'),
        status: r.status,
      }));
  },
});

async function getOrCreateLearningState(
  ctx: Parameters<typeof requireAuthUser>[0] & { db: any },
  userId: any
) {
  const existing = await ctx.db
    .query('userLearningState')
    .withIndex('by_user', (q: any) => q.eq('userId', userId))
    .unique();
  if (existing) return existing;

  const id = await ctx.db.insert('userLearningState', {
    userId,
    completedLessonKeys: [],
    completedExerciseKeys: [],
    knownQuestionKeys: [],
    reviewQuestionKeys: [],
    prepaChecklistKeys: [],
    updatedAt: Date.now(),
  });
  return await ctx.db.get(id);
}

/**
 * Returns the authenticated user's learning state (completed lessons/exercises,
 * exam prep checklist and probable question markers).
 */
export const getMyLearningState = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;

    const state = await ctx.db
      .query('userLearningState')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .unique();

    if (!state) {
      return {
        completedLessonKeys: [] as string[],
        completedExerciseKeys: [] as string[],
        knownQuestionKeys: [] as string[],
        reviewQuestionKeys: [] as string[],
        knownFlashcardKeys: [] as string[],
        reviewFlashcardKeys: [] as string[],
        prepaChecklistKeys: [] as string[],
        lastLessonsByCourse: {} as Record<
          string,
          {
            lessonKey: string;
            updatedAt: number;
            scrollPercent?: number;
            videoTimeSec?: number;
          }
        >,
      };
    }

    const lastLessonsByCourse: Record<
      string,
      {
        lessonKey: string;
        updatedAt: number;
        scrollPercent?: number;
        videoTimeSec?: number;
      }
    > = {};
    for (const entry of state.lastLessons ?? []) {
      lastLessonsByCourse[entry.courseSlug] = {
        lessonKey: entry.lessonKey,
        updatedAt: entry.updatedAt,
        scrollPercent: entry.scrollPercent,
        videoTimeSec: entry.videoTimeSec,
      };
    }

    return {
      completedLessonKeys: state.completedLessonKeys,
      completedExerciseKeys: state.completedExerciseKeys,
      knownQuestionKeys: state.knownQuestionKeys,
      reviewQuestionKeys: state.reviewQuestionKeys,
      knownFlashcardKeys: state.knownFlashcardKeys ?? [],
      reviewFlashcardKeys: state.reviewFlashcardKeys ?? [],
      prepaChecklistKeys: state.prepaChecklistKeys,
      lastLessonsByCourse,
    };
  },
});

export const markLessonComplete = mutation({
  args: {
    lessonKey: v.string(),
    courseSlug: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const lessonKey = args.lessonKey.trim();
    if (!lessonKey) {
      throwAppError('VALIDATION_ERROR', 'Identifiant de leçon invalide.');
    }

    if (args.courseSlug) {
      const course = await ctx.db
        .query('courses')
        .withIndex('by_slug', (q) => q.eq('slug', args.courseSlug!.trim()))
        .unique();
      if (course?.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
        throwAppError(
          'FORBIDDEN',
          'Cette formation UNCHK est réservée aux étudiants UNCHK vérifiés.'
        );
      }
    }

    const now = Date.now();
    const state = await getOrCreateLearningState(ctx, auth.appUser._id);
    const alreadyDone = state.completedLessonKeys.includes(lessonKey);
    if (!alreadyDone) {
      await ctx.db.patch(state._id, {
        completedLessonKeys: [...state.completedLessonKeys, lessonKey],
        updatedAt: now,
      });
    }

    const xpAmount = 15;
    let xpAdded = 0;
    const existingTx = await ctx.db
      .query('xpTransactions')
      .withIndex('by_user_reason', (q) =>
        q.eq('userId', auth.appUser._id).eq('reason', 'lesson_complete')
      )
      .collect();
    const alreadyAwarded = existingTx.some((tx) => tx.targetId === lessonKey);

    if (!alreadyAwarded) {
      let courseId = undefined;
      if (args.courseSlug) {
        const course = await ctx.db
          .query('courses')
          .withIndex('by_slug', (q) => q.eq('slug', args.courseSlug!.trim()))
          .unique();
        courseId = course?._id;
      }
      await ctx.db.insert('xpTransactions', {
        userId: auth.appUser._id,
        reason: 'lesson_complete',
        targetId: lessonKey,
        courseId,
        amount: xpAmount,
        createdAt: now,
      });
      xpAdded = xpAmount;
    }

    return {
      lessonKey,
      alreadyCompleted: alreadyDone,
      xpAdded,
    };
  },
});

export const unmarkLessonComplete = mutation({
  args: {
    lessonKey: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const lessonKey = args.lessonKey.trim();
    if (!lessonKey) {
      throwAppError('VALIDATION_ERROR', 'Identifiant de leçon invalide.');
    }

    const state = await getOrCreateLearningState(ctx, auth.appUser._id);
    const exists = state.completedLessonKeys.includes(lessonKey);
    if (exists) {
      await ctx.db.patch(state._id, {
        completedLessonKeys: state.completedLessonKeys.filter(
          (k: string) => k !== lessonKey
        ),
        updatedAt: Date.now(),
      });
    }

    return {
      lessonKey,
      removed: exists,
    };
  },
});

export const recordLessonVisit = mutation({
  args: {
    courseSlug: v.string(),
    lessonKey: v.string(),
    scrollPercent: v.optional(v.number()),
    videoTimeSec: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const courseSlug = args.courseSlug.trim();
    const lessonKey = args.lessonKey.trim();
    if (!courseSlug || !lessonKey) {
      throwAppError('VALIDATION_ERROR', 'Paramètres de suivi de leçon invalides.');
    }

    const now = Date.now();
    const state = await getOrCreateLearningState(ctx, auth.appUser._id);
    const currentList: Array<{
      courseSlug: string;
      lessonKey: string;
      updatedAt: number;
      scrollPercent?: number;
      videoTimeSec?: number;
    }> = state.lastLessons ?? [];

    const existing = currentList.find((item) => item.courseSlug === courseSlug);
    const sameLesson = existing?.lessonKey === lessonKey;
    const clampedScroll =
      args.scrollPercent !== undefined
        ? Math.max(0, Math.min(100, Math.round(args.scrollPercent)))
        : sameLesson
          ? existing?.scrollPercent
          : 0;
    const clampedVideo =
      args.videoTimeSec !== undefined
        ? Math.max(0, Math.min(86400, Math.round(args.videoTimeSec)))
        : sameLesson
          ? existing?.videoTimeSec
          : undefined;

    const nextEntry = {
      courseSlug,
      lessonKey,
      updatedAt: now,
      ...(clampedScroll !== undefined ? { scrollPercent: clampedScroll } : {}),
      ...(clampedVideo !== undefined ? { videoTimeSec: clampedVideo } : {}),
    };

    const nextList = [
      ...currentList.filter((item) => item.courseSlug !== courseSlug),
      nextEntry,
    ];

    await ctx.db.patch(state._id, {
      lastLessons: nextList,
      updatedAt: now,
    });

    return nextEntry;
  },
});

export const markExerciseComplete = mutation({
  args: {
    lessonKey: v.string(),
    courseSlug: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const lessonKey = args.lessonKey.trim();
    if (!lessonKey) {
      throwAppError('VALIDATION_ERROR', 'Identifiant de leçon invalide.');
    }

    if (args.courseSlug) {
      const course = await ctx.db
        .query('courses')
        .withIndex('by_slug', (q) => q.eq('slug', args.courseSlug!.trim()))
        .unique();
      if (course?.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
        throwAppError(
          'FORBIDDEN',
          'Cette formation UNCHK est réservée aux étudiants UNCHK vérifiés.'
        );
      }
    }

    const now = Date.now();
    const state = await getOrCreateLearningState(ctx, auth.appUser._id);
    const alreadyDone = state.completedExerciseKeys.includes(lessonKey);
    if (!alreadyDone) {
      await ctx.db.patch(state._id, {
        completedExerciseKeys: [...state.completedExerciseKeys, lessonKey],
        updatedAt: now,
      });
    }

    const xpAmount = 20;
    let xpAdded = 0;
    const existingTx = await ctx.db
      .query('xpTransactions')
      .withIndex('by_user_reason', (q) =>
        q.eq('userId', auth.appUser._id).eq('reason', 'exercise_done')
      )
      .collect();
    const alreadyAwarded = existingTx.some((tx) => tx.targetId === lessonKey);

    if (!alreadyAwarded) {
      let courseId = undefined;
      if (args.courseSlug) {
        const course = await ctx.db
          .query('courses')
          .withIndex('by_slug', (q) => q.eq('slug', args.courseSlug!.trim()))
          .unique();
        courseId = course?._id;
      }
      await ctx.db.insert('xpTransactions', {
        userId: auth.appUser._id,
        reason: 'exercise_done',
        targetId: lessonKey,
        courseId,
        amount: xpAmount,
        createdAt: now,
      });
      xpAdded = xpAmount;
    }

    return {
      lessonKey,
      alreadyCompleted: alreadyDone,
      xpAdded,
    };
  },
});

export const markProbableQuestion = mutation({
  args: {
    questionKey: v.string(),
    status: v.union(v.literal('known'), v.literal('review')),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const qKey = args.questionKey.trim();
    if (!qKey) {
      throwAppError('VALIDATION_ERROR', 'Identifiant de question invalide.');
    }

    const state = await getOrCreateLearningState(ctx, auth.appUser._id);
    const known = new Set<string>(state.knownQuestionKeys);
    const review = new Set<string>(state.reviewQuestionKeys);

    if (args.status === 'known') {
      known.add(qKey);
      review.delete(qKey);
    } else {
      review.add(qKey);
      known.delete(qKey);
    }

    await ctx.db.patch(state._id, {
      knownQuestionKeys: Array.from(known),
      reviewQuestionKeys: Array.from(review),
      updatedAt: Date.now(),
    });

    return { questionKey: qKey, status: args.status };
  },
});

export const markFlashcard = mutation({
  args: {
    flashcardId: v.string(),
    status: v.union(v.literal('known'), v.literal('review'), v.literal('none')),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const fcId = args.flashcardId.trim();
    if (!fcId) {
      throwAppError('VALIDATION_ERROR', 'Identifiant de flashcard invalide.');
    }

    const state = await getOrCreateLearningState(ctx, auth.appUser._id);
    const known = new Set<string>(state.knownFlashcardKeys ?? []);
    const review = new Set<string>(state.reviewFlashcardKeys ?? []);

    if (args.status === 'known') {
      known.add(fcId);
      review.delete(fcId);
    } else if (args.status === 'review') {
      review.add(fcId);
      known.delete(fcId);
    } else {
      known.delete(fcId);
      review.delete(fcId);
    }

    await ctx.db.patch(state._id, {
      knownFlashcardKeys: Array.from(known),
      reviewFlashcardKeys: Array.from(review),
      updatedAt: Date.now(),
    });

    return { flashcardId: fcId, status: args.status };
  },
});

export const resetFlashcards = mutation({
  args: {
    flashcardIds: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const targetIds = new Set(args.flashcardIds.map((id) => id.trim()).filter(Boolean));
    if (targetIds.size === 0) return { cleared: 0 };

    const state = await getOrCreateLearningState(ctx, auth.appUser._id);
    const known = (state.knownFlashcardKeys ?? []).filter((id: string) => !targetIds.has(id));
    const review = (state.reviewFlashcardKeys ?? []).filter((id: string) => !targetIds.has(id));

    await ctx.db.patch(state._id, {
      knownFlashcardKeys: known,
      reviewFlashcardKeys: review,
      updatedAt: Date.now(),
    });

    return { cleared: targetIds.size };
  },
});

export const togglePrepaChecklist = mutation({
  args: {
    ueCode: v.string(),
    itemId: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const ueCode = args.ueCode.trim().toUpperCase();
    const itemId = args.itemId.trim();
    if (!ueCode || !itemId) {
      throwAppError('VALIDATION_ERROR', 'Paramètres de check-list invalides.');
    }

    const key = `${ueCode}:${itemId}`;
    const state = await getOrCreateLearningState(ctx, auth.appUser._id);
    const exists = state.prepaChecklistKeys.includes(key);
    const next = exists
      ? state.prepaChecklistKeys.filter((k: string) => k !== key)
      : [...state.prepaChecklistKeys, key];

    await ctx.db.patch(state._id, {
      prepaChecklistKeys: next,
      updatedAt: Date.now(),
    });

    return { key, checked: !exists };
  },
});

export const markPrepaChecklistChecked = mutation({
  args: {
    ueCode: v.string(),
    itemId: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const ueCode = args.ueCode.trim().toUpperCase();
    const itemId = args.itemId.trim();
    if (!ueCode || !itemId) {
      throwAppError('VALIDATION_ERROR', 'Paramètres de check-list invalides.');
    }

    const key = `${ueCode}:${itemId}`;
    const state = await getOrCreateLearningState(ctx, auth.appUser._id);
    if (!state.prepaChecklistKeys.includes(key)) {
      await ctx.db.patch(state._id, {
        prepaChecklistKeys: [...state.prepaChecklistKeys, key],
        updatedAt: Date.now(),
      });
    }

    return { key, checked: true };
  },
});

export const askLessonQuestion = mutation({
  args: {
    lessonKey: v.string(),
    content: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const lessonKey = args.lessonKey.trim();
    const content = args.content.trim();
    if (!lessonKey || !content) {
      throwAppError('VALIDATION_ERROR', 'Merci d’écrire ta question.');
    }

    const id = await ctx.db.insert('lessonQuestions', {
      lessonKey,
      userId: auth.appUser._id,
      authorName: auth.appUser.name,
      content,
      status: 'En attente',
      createdAt: Date.now(),
    });

    return { id: String(id), status: 'En attente' as const };
  },
});

export const answerLessonQuestion = mutation({
  args: {
    questionId: v.id('lessonQuestions'),
    reply: v.string(),
    authorName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const auth = await requirePermission(ctx, 'course:create');
    const content = args.reply.trim();
    if (!content) {
      throwAppError('VALIDATION_ERROR', 'La réponse ne peut pas être vide.');
    }
    const question = await ctx.db.get(args.questionId);
    if (!question) {
      throwAppError('NOT_FOUND', 'Question introuvable.');
    }
    const now = Date.now();
    const replies = [...(question.replies ?? [])];
    replies.push({
      id: `lqr_${now}`,
      author: args.authorName?.trim() || auth.appUser.name || 'Équipe Learnity',
      role: 'team',
      content,
      createdAt: now,
    });
    await ctx.db.patch(question._id, {
      status: 'Répondu',
      replies,
    });
    return { id: String(question._id), status: 'Répondu' as const };
  },
});
