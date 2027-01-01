import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { reviewStatusValidator } from './schema';
import {
  canAuthAccessUnchk,
  getOptionalAuthUser,
  isAdminRole,
  requireAuthUser,
  requirePermission,
} from './lib/rbac';
import { throwAppError } from './lib/errors';

export const listPublishedByCourse = query({
  args: { courseId: v.id('courses') },
  handler: async (ctx, args) => {
    const course = await ctx.db.get(args.courseId);
    if (!course) return [];

    const auth = await getOptionalAuthUser(ctx);
    if (course.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
      return [];
    }
    if (
      course.status !== 'Publié' &&
      !(auth && (isAdminRole(auth.role) || course.ownerId === auth.appUser._id))
    ) {
      return [];
    }

    const reviews = await ctx.db
      .query('reviews')
      .withIndex('by_course_status', (q) =>
        q.eq('courseId', args.courseId).eq('status', 'Publié')
      )
      .collect();
    return reviews.sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const listAllForAdmin = query({
  args: { status: v.optional(reviewStatusValidator) },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'review:moderate');
    const rows = args.status
      ? await ctx.db
          .query('reviews')
          .withIndex('by_status', (q) => q.eq('status', args.status!))
          .collect()
      : await ctx.db.query('reviews').collect();

    return rows.sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const submit = mutation({
  args: {
    courseId: v.id('courses'),
    rating: v.number(),
    comment: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const course = await ctx.db.get(args.courseId);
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

    // Require either an enrollment or completed lesson on this course to avoid spam
    const enrollment = await ctx.db
      .query('enrollments')
      .withIndex('by_user_course', (q) =>
        q.eq('userId', auth.appUser._id).eq('courseId', args.courseId)
      )
      .unique();

    const now = Date.now();
    const existingReviews = await ctx.db
      .query('reviews')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .collect();
    const existingForCourse = existingReviews.find(
      (r) => r.courseId === args.courseId
    );

    if (existingForCourse) {
      await ctx.db.patch(existingForCourse._id, {
        rating,
        comment,
        status: enrollment ? 'Publié' : 'En attente',
        updatedAt: now,
      });
      return existingForCourse._id;
    }

    return await ctx.db.insert('reviews', {
      courseId: args.courseId,
      userId: auth.appUser._id,
      authorName: auth.appUser.name,
      rating,
      comment,
      status: enrollment ? 'Publié' : 'En attente',
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const moderate = mutation({
  args: {
    reviewId: v.id('reviews'),
    status: reviewStatusValidator,
  },
  handler: async (ctx, args) => {
    const moderator = await requirePermission(ctx, 'review:moderate');
    const review = await ctx.db.get(args.reviewId);
    if (!review) {
      throwAppError('NOT_FOUND', 'Avis introuvable.');
    }
    const now = Date.now();
    await ctx.db.patch(review._id, {
      status: args.status,
      moderatedBy: moderator.appUser._id,
      moderatedAt: now,
      updatedAt: now,
    });
    return { reviewId: review._id, status: args.status };
  },
});

export const myReviewForCourse = query({
  args: { courseId: v.id('courses') },
  handler: async (ctx, args) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;
    const course = await ctx.db.get(args.courseId);
    if (!course || (course.kind === 'reinforcement' && !canAuthAccessUnchk(auth))) {
      return null;
    }
    const mine = await ctx.db
      .query('reviews')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .collect();
    return mine.find((r) => r.courseId === args.courseId) ?? null;
  },
});
