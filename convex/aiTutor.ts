import { v } from 'convex/values';
import { query } from './_generated/server';
import { throwAppError } from './lib/errors';
import {
  canViewLessonWithAccess,
  evaluateCourseAccess,
  requireAuthUser,
} from './lib/rbac';
import { AI_TIER_LIMITS, getTodayDateKey } from '../lib/core/ai-quota';

export const prepareTutorContext = query({
  args: {
    courseId: v.optional(v.id('courses')),
    lessonId: v.optional(v.id('lessons')),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const dateKey = getTodayDateKey();

    const pref = await ctx.db
      .query('aiPreferences')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .unique();

    const subs = await ctx.db
      .query('subscriptions')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .collect();
    const hasActiveSub = subs.some(
      (s) => s.status === 'active' || s.status === 'grace'
    );
    const tier: 'free' | 'premium' | 'staff' =
      auth.role !== 'Student' ? 'staff' : hasActiveSub ? 'premium' : 'free';

    const quotaRow = await ctx.db
      .query('aiUsageQuotas')
      .withIndex('by_user_date', (q) =>
        q.eq('userId', auth.appUser._id).eq('dateKey', dateKey)
      )
      .unique();
    const limits = AI_TIER_LIMITS[tier];
    const remainingRequests = Math.max(
      0,
      limits.requestsPerDay - (quotaRow?.requestsUsed ?? 0)
    );

    if (!args.courseId) {
      return {
        tier,
        remainingRequests,
        tutorTone: pref?.tutorTone ?? ('bienveillant' as const),
        neverRevealFullSolutionFirst: pref?.neverRevealFullSolutionFirst ?? true,
        courseTitle: null,
        lessonTitle: null,
        lessonSummary: null,
        codeSnippet: null,
      };
    }

    const course = await ctx.db.get(args.courseId);
    if (!course) {
      throwAppError('NOT_FOUND', 'Formation introuvable.');
    }

    const access = await evaluateCourseAccess(ctx, auth, course);
    const lesson = args.lessonId ? await ctx.db.get(args.lessonId) : null;
    if (lesson) {
      if (lesson.courseId !== course._id) {
        throwAppError('FORBIDDEN', 'Cette leçon n’appartient pas à cette formation.');
      }
      const allowed = canViewLessonWithAccess({
        course,
        lesson,
        hasFullAccess: access.hasFullAccess,
        isAuthenticated: true,
      });
      if (!allowed) {
        throwAppError(
          'FORBIDDEN',
          'Contenu verrouillé : débloquez cette formation pour interroger le Tuteur IA sur cette leçon.'
        );
      }
    } else if (!access.hasFullAccess && course.kind === 'reinforcement') {
      throwAppError(
        'FORBIDDEN',
        'Pass Renforcement UNCHK requis pour le tutorat IA sur cette UE.'
      );
    }

    return {
      tier,
      remainingRequests,
      tutorTone: pref?.tutorTone ?? ('bienveillant' as const),
      neverRevealFullSolutionFirst: pref?.neverRevealFullSolutionFirst ?? true,
      courseTitle: course.title,
      lessonTitle: lesson?.title ?? null,
      lessonSummary: lesson?.summary ?? course.subtitle,
      codeSnippet: lesson?.codeSnippet ?? null,
    };
  },
});
