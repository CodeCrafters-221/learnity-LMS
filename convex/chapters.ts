import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import {
  canAuthAccessUnchk,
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

    if (course.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
      return [];
    }

    // Unpublished/archived courses are only visible to staff and the course owner.
    if (course.status !== 'Publié') {
      const canSeeUnpublished = Boolean(
        auth && (isAdminRole(auth.role) || course.ownerId === auth.appUser._id)
      );
      if (!canSeeUnpublished) return [];
    }

    return await ctx.db
      .query('chapters')
      .withIndex('by_course_order', (q) => q.eq('courseId', args.courseId))
      .collect();
  },
});

export const create = mutation({
  args: {
    courseId: v.id('courses'),
    title: v.string(),
    description: v.optional(v.string()),
    isPublished: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { course } = await requireCourseManager(ctx, args.courseId, 'chapter:manage');
    const title = args.title.trim();
    if (!title) {
      throwAppError('VALIDATION_ERROR', 'Le titre du chapitre est requis.');
    }
    const existing = await ctx.db
      .query('chapters')
      .withIndex('by_course_order', (q) => q.eq('courseId', course._id))
      .collect();
    const now = Date.now();
    return await ctx.db.insert('chapters', {
      courseId: course._id,
      order: existing.length + 1,
      title,
      description: args.description?.trim(),
      isPublished: args.isPublished ?? true,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    chapterId: v.id('chapters'),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    order: v.optional(v.number()),
    isPublished: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter) {
      throwAppError('NOT_FOUND', 'Chapitre introuvable.');
    }
    await requireCourseManager(ctx, chapter.courseId, 'chapter:manage');
    await ctx.db.patch(chapter._id, {
      ...(args.title?.trim() ? { title: args.title.trim() } : {}),
      ...(args.description !== undefined ? { description: args.description.trim() } : {}),
      ...(args.order !== undefined ? { order: Math.max(1, args.order) } : {}),
      ...(args.isPublished !== undefined ? { isPublished: args.isPublished } : {}),
      updatedAt: Date.now(),
    });
    return chapter._id;
  },
});

export const remove = mutation({
  args: { chapterId: v.id('chapters') },
  handler: async (ctx, args) => {
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter) {
      throwAppError('NOT_FOUND', 'Chapitre introuvable.');
    }
    const { course } = await requireCourseManager(ctx, chapter.courseId, 'chapter:manage');
    const lessons = await ctx.db
      .query('lessons')
      .withIndex('by_chapter', (q) => q.eq('chapterId', chapter._id))
      .collect();
    for (const lesson of lessons) {
      await ctx.db.delete(lesson._id);
    }
    await ctx.db.delete(chapter._id);

    const remainingLessons = await ctx.db
      .query('lessons')
      .withIndex('by_course', (q) => q.eq('courseId', course._id))
      .collect();
    await ctx.db.patch(course._id, {
      lessonCount: remainingLessons.length,
      quizCount: remainingLessons.filter((l) => l.type === 'Quiz').length,
      updatedAt: Date.now(),
    });

    return { deleted: true };
  },
});
