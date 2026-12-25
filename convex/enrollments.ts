import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import {
  evaluateCourseAccess,
  getOptionalAuthUser,
  requireAuthUser,
  requireCourseManager,
  requirePermission,
} from './lib/rbac';
import { throwAppError } from './lib/errors';

/**
 * Enrolls the signed-in student in a published course if free, preview-enabled, or covered by subscription.
 * Paid courses without active subscription or lifetime purchase reject full enrollment unless explicitly using freemium preview.
 */
export const enroll = mutation({
  args: {
    courseId: v.id('courses'),
  },
  handler: async (ctx, args) => {
    const auth = await requirePermission(ctx, 'learn:enroll');
    const course = await ctx.db.get(args.courseId);
    if (!course || course.status !== 'Publié') {
      throwAppError('NOT_FOUND', 'Formation introuvable ou non publiée.');
    }

    const existing = await ctx.db
      .query('enrollments')
      .withIndex('by_user_course', (q) =>
        q.eq('userId', auth.appUser._id).eq('courseId', course._id)
      )
      .unique();

    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, {
        status: existing.status === 'revoked' ? 'active' : existing.status,
        lastAccessedAt: now,
      });
      return existing._id;
    }

    const access = await evaluateCourseAccess(ctx, auth, course, now);
    if (!access.hasFullAccess && course.accessType === 'premium') {
      throwAppError(
        'PAYMENT_REQUIRED',
        'Cette formation Premium nécessite un abonnement actif ou un achat à vie.'
      );
    }

    // Determine the real access source:
    // - 'free'             → course is freely accessible
    // - 'lifetime_purchase'→ a paid (source: 'payment') course-scoped subscription exists
    // - 'subscription'     → an active all_courses or admin-granted sub covers access
    // - 'free'             → freemium course, partial access only (no payment on file)
    const paidCourseSub = access.activeSubscriptions.find(
      (s) =>
        s.scope === 'course' &&
        s.courseId === course._id &&
        s.source === 'payment' &&
        s.status !== 'revoked'
    );
    const accessSource = access.isFreeCourse
      ? 'free'
      : paidCourseSub
        ? 'lifetime_purchase'
        : access.hasFullAccess
          ? 'subscription'
          : 'free';

    const firstChapter = (
      await ctx.db
        .query('chapters')
        .withIndex('by_course_order', (q) => q.eq('courseId', course._id))
        .collect()
    )[0];

    const firstLesson = firstChapter
      ? (
          await ctx.db
            .query('lessons')
            .withIndex('by_chapter_order', (q) => q.eq('chapterId', firstChapter._id))
            .collect()
        )[0]
      : undefined;

    const enrollmentId = await ctx.db.insert('enrollments', {
      userId: auth.appUser._id,
      courseId: course._id,
      status: 'active',
      accessSource,
      lastLessonId: firstLesson?._id,
      enrolledAt: now,
      lastAccessedAt: now,
    });

    await ctx.db.insert('notifications', {
      userId: auth.appUser._id,
      type: 'enrollment',
      title: `Inscription confirmée : ${course.title}`,
      message:
        accessSource === 'free' && !access.hasFullAccess
          ? 'Tu peux démarrer les leçons de prévisualisation gratuites dès maintenant.'
          : 'Tous les chapitres et quiz de cette formation sont débloqués.',
      linkUrl: `/cours/${course.slug}`,
      read: false,
      createdAt: now,
    });

    return enrollmentId;
  },
});

export const myEnrollments = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return [];
    const rows = await ctx.db
      .query('enrollments')
      .withIndex('by_user_last_accessed', (q) => q.eq('userId', auth.appUser._id))
      .order('desc')
      .collect();

    return await Promise.all(
      rows
        .filter((e) => e.status !== 'revoked')
        .map(async (e) => {
          const course = await ctx.db.get(e.courseId);
          const lastLesson = e.lastLessonId ? await ctx.db.get(e.lastLessonId) : null;
          return {
            ...e,
            courseTitle: course?.title ?? '',
            courseSlug: course?.slug ?? '',
            lastLessonTitle: lastLesson?.title ?? null,
          };
        })
    );
  },
});

export const getResumeLearning = query({
  args: {},
  handler: async (ctx) => {
    const auth = await requireAuthUser(ctx);
    const latest = await ctx.db
      .query('enrollments')
      .withIndex('by_user_last_accessed', (q) => q.eq('userId', auth.appUser._id))
      .order('desc')
      .first();

    if (!latest || latest.status === 'revoked') return null;

    const course = await ctx.db.get(latest.courseId);
    if (!course) return null;

    const progressRows = await ctx.db
      .query('progress')
      .withIndex('by_user_course', (q) =>
        q.eq('userId', auth.appUser._id).eq('courseId', course._id)
      )
      .collect();
    const completedSet = new Set(
      progressRows.filter((p) => p.completed).map((p) => String(p.lessonId))
    );

    const lessons = await ctx.db
      .query('lessons')
      .withIndex('by_course', (q) => q.eq('courseId', course._id))
      .collect();
    const sorted = [...lessons].sort((a, b) => a.order - b.order);
    const resumeLesson =
      (latest.lastLessonId ? sorted.find((l) => l._id === latest.lastLessonId) : undefined) ??
      sorted.find((l) => !completedSet.has(String(l._id))) ??
      sorted[0] ??
      null;

    const total = sorted.length;
    const completedCount = sorted.filter((l) => completedSet.has(String(l._id))).length;
    const progressPercent = total > 0 ? Math.round((completedCount / total) * 100) : 0;

    return {
      courseId: course._id,
      courseSlug: course.slug,
      courseTitle: course.title,
      resumeLessonId: resumeLesson?._id ?? null,
      resumeLessonTitle: resumeLesson?.title ?? null,
      progressPercent,
      completedCount,
      totalLessons: total,
    };
  },
});

export const listByCourseForStaff = query({
  args: { courseId: v.id('courses') },
  handler: async (ctx, args) => {
    await requireCourseManager(ctx, args.courseId, 'enrollment:read_all');
    const enrollments = await ctx.db
      .query('enrollments')
      .withIndex('by_course', (q) => q.eq('courseId', args.courseId))
      .collect();

    return await Promise.all(
      enrollments.map(async (e) => {
        const user = await ctx.db.get(e.userId);
        return {
          _id: e._id,
          userId: e.userId,
          userName: user?.name ?? 'Apprenant',
          status: e.status,
          accessSource: e.accessSource,
          enrolledAt: e.enrolledAt,
          lastAccessedAt: e.lastAccessedAt,
        };
      })
    );
  },
});
