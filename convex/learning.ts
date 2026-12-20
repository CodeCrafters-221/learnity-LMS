import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { getOptionalAuthUser, requireAuthUser } from './lib/rbac';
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

    if (!course) {
      throwAppError('NOT_FOUND', 'Formation introuvable.');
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
