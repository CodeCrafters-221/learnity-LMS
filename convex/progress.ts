import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import {
  canAuthAccessUnchk,
  canViewLessonWithAccess,
  evaluateCourseAccess,
  isAdminRole,
  requireAuthUser,
  requirePermission,
} from './lib/rbac';
import { throwAppError } from './lib/errors';
import { recordUserGamificationActivity } from './gamification';

/**
 * Marks a lesson as completed with strict anti-fraud server validation:
 * - Verifies course & lesson exist and match.
 * - Verifies user has access to this exact lesson (`canViewLessonWithAccess`).
 * - Idempotently records completion and awards XP only when authorized and not previously awarded.
 */
export const completeLesson = mutation({
  args: {
    courseId: v.id('courses'),
    lessonId: v.id('lessons'),
    videoPositionSeconds: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const auth = await requirePermission(ctx, 'learn:progress');
    const course = await ctx.db.get(args.courseId);
    const lesson = await ctx.db.get(args.lessonId);

    if (!course || !lesson || lesson.courseId !== course._id) {
      throwAppError('NOT_FOUND', 'Leçon ou formation introuvable.');
    }

    const access = await evaluateCourseAccess(ctx, auth, course);
    const unlocked = canViewLessonWithAccess({
      course,
      lesson,
      hasFullAccess: access.hasFullAccess,
      isAuthenticated: true,
    });

    if (!unlocked) {
      throwAppError(
        'ANTI_FRAUD_BLOCKED',
        "Impossible de valider une leçon verrouillée sans abonnement ou accès autorisé."
      );
    }

    const now = Date.now();
    const existing = await ctx.db
      .query('progress')
      .withIndex('by_user_lesson', (q) =>
        q.eq('userId', auth.appUser._id).eq('lessonId', lesson._id)
      )
      .unique();

    const xpToAward =
      access.canEarnXp && (!existing || !existing.completed) ? lesson.xpReward : 0;

    if (existing) {
      await ctx.db.patch(existing._id, {
        completed: true,
        videoPositionSeconds: args.videoPositionSeconds ?? existing.videoPositionSeconds,
        xpAwarded: existing.xpAwarded + xpToAward,
        completedAt: existing.completedAt ?? now,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert('progress', {
        userId: auth.appUser._id,
        courseId: course._id,
        lessonId: lesson._id,
        completed: true,
        exerciseCompleted: false,
        videoPositionSeconds: args.videoPositionSeconds,
        xpAwarded: xpToAward,
        completedAt: now,
        updatedAt: now,
      });
    }

    if (xpToAward > 0) {
      const existingTx = await ctx.db
        .query('xpTransactions')
        .withIndex('by_user_reason', (q) =>
          q.eq('userId', auth.appUser._id).eq('reason', 'lesson_complete')
        )
        .collect();
      const targetId = String(lesson._id);
      if (!existingTx.some((tx) => tx.targetId === targetId)) {
        await ctx.db.insert('xpTransactions', {
          userId: auth.appUser._id,
          reason: 'lesson_complete',
          targetId,
          courseId: course._id,
          amount: xpToAward,
          createdAt: now,
        });
      }
    }

    // Update or create enrollment resume pointer
    const enrollment = await ctx.db
      .query('enrollments')
      .withIndex('by_user_course', (q) =>
        q.eq('userId', auth.appUser._id).eq('courseId', course._id)
      )
      .unique();

    const courseLessons = await ctx.db
      .query('lessons')
      .withIndex('by_course', (q) => q.eq('courseId', course._id))
      .collect();
    const userCourseProgress = await ctx.db
      .query('progress')
      .withIndex('by_user_course', (q) =>
        q.eq('userId', auth.appUser._id).eq('courseId', course._id)
      )
      .collect();

    const completedCount = userCourseProgress.filter((p) => p.completed).length;
    const isCourseCompleted =
      courseLessons.length > 0 && completedCount >= courseLessons.length;

    if (enrollment) {
      await ctx.db.patch(enrollment._id, {
        lastLessonId: lesson._id,
        lastAccessedAt: now,
        status: isCourseCompleted ? 'completed' : 'active',
        completedAt: isCourseCompleted ? (enrollment.completedAt ?? now) : undefined,
      });
    } else {
      await ctx.db.insert('enrollments', {
        userId: auth.appUser._id,
        courseId: course._id,
        status: isCourseCompleted ? 'completed' : 'active',
        accessSource: access.isFreeCourse
          ? 'free'
          : access.hasFullAccess
            ? 'subscription'
            : 'free',
        lastLessonId: lesson._id,
        enrolledAt: now,
        lastAccessedAt: now,
        completedAt: isCourseCompleted ? now : undefined,
      });
    }

    // Update benevolent streak & daily gamification state
    await recordUserGamificationActivity(ctx, {
      userId: auth.appUser._id,
      now,
    });

    return {
      completed: true,
      xpAdded: xpToAward,
      completedCount,
      totalLessons: courseLessons.length,
      progressPercent:
        courseLessons.length > 0
          ? Math.round((completedCount / courseLessons.length) * 100)
          : 0,
    };
  },
});

export const trackLessonPosition = mutation({
  args: {
    courseId: v.id('courses'),
    lessonId: v.id('lessons'),
    videoPositionSeconds: v.number(),
  },
  handler: async (ctx, args) => {
    const auth = await requirePermission(ctx, 'learn:progress');
    const course = await ctx.db.get(args.courseId);
    const lesson = await ctx.db.get(args.lessonId);
    if (!course || !lesson || lesson.courseId !== course._id) {
      throwAppError('NOT_FOUND', 'Leçon introuvable.');
    }
    const access = await evaluateCourseAccess(ctx, auth, course);
    if (
      !canViewLessonWithAccess({
        course,
        lesson,
        hasFullAccess: access.hasFullAccess,
        isAuthenticated: true,
      })
    ) {
      throwAppError('FORBIDDEN', 'Leçon verrouillée.');
    }

    const now = Date.now();
    const safeSeconds = Math.max(0, Math.min(86400, Math.round(args.videoPositionSeconds)));
    const existing = await ctx.db
      .query('progress')
      .withIndex('by_user_lesson', (q) =>
        q.eq('userId', auth.appUser._id).eq('lessonId', lesson._id)
      )
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        videoPositionSeconds: safeSeconds,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert('progress', {
        userId: auth.appUser._id,
        courseId: course._id,
        lessonId: lesson._id,
        completed: false,
        exerciseCompleted: false,
        videoPositionSeconds: safeSeconds,
        xpAwarded: 0,
        updatedAt: now,
      });
    }

    const enrollment = await ctx.db
      .query('enrollments')
      .withIndex('by_user_course', (q) =>
        q.eq('userId', auth.appUser._id).eq('courseId', course._id)
      )
      .unique();
    if (enrollment) {
      await ctx.db.patch(enrollment._id, {
        lastLessonId: lesson._id,
        lastAccessedAt: now,
      });
    }
    return { saved: true };
  },
});

export const getCourseProgress = query({
  args: { courseId: v.id('courses') },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const course = await ctx.db.get(args.courseId);
    const isCourseStaff = Boolean(
      course && (isAdminRole(auth.role) || course.ownerId === auth.appUser._id)
    );
    if (
      !course ||
      (course.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) ||
      (course.status !== 'Publié' && !isCourseStaff)
    ) {
      return {
        completedLessonIds: [],
        completedCount: 0,
        totalLessons: 0,
        progressPercent: 0,
        totalXp: 0,
      };
    }

    const rows = await ctx.db
      .query('progress')
      .withIndex('by_user_course', (q) =>
        q.eq('userId', auth.appUser._id).eq('courseId', args.courseId)
      )
      .collect();
    const lessons = await ctx.db
      .query('lessons')
      .withIndex('by_course', (q) => q.eq('courseId', args.courseId))
      .collect();

    const completedLessonIds = rows.filter((r) => r.completed).map((r) => r.lessonId);
    const totalXp = rows.reduce((sum, r) => sum + r.xpAwarded, 0);
    return {
      completedLessonIds,
      completedCount: completedLessonIds.length,
      totalLessons: lessons.length,
      progressPercent:
        lessons.length > 0 ? Math.round((completedLessonIds.length / lessons.length) * 100) : 0,
      totalXp,
    };
  },
});
