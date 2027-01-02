import { v } from 'convex/values';
import { query } from './_generated/server';
import { throwAppError } from './lib/errors';
import {
  canViewLessonWithAccess,
  evaluateCourseAccess,
  requireAuthUser,
} from './lib/rbac';
import { getTodayDateKey } from '../lib/core/ai-quota';
import { loadEffectiveAiQuotaConfig, resolveUserQuotaTier } from './aiQuotas';

export const prepareTutorContext = query({
  args: {
    courseId: v.optional(v.id('courses')),
    lessonId: v.optional(v.id('lessons')),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();
    const dateKey = getTodayDateKey(new Date(now));

    const [pref, config, tier, dailyLedger, legacyQuotaRow] = await Promise.all([
      ctx.db
        .query('aiPreferences')
        .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
        .unique(),
      loadEffectiveAiQuotaConfig(ctx),
      resolveUserQuotaTier(ctx, auth.appUser._id, auth.role, now),
      ctx.db
        .query('aiQuotaLedgers')
        .withIndex('by_user_period', (q) =>
          q.eq('userId', auth.appUser._id).eq('periodType', 'daily').eq('periodKey', dateKey)
        )
        .unique(),
      ctx.db
        .query('aiUsageQuotas')
        .withIndex('by_user_date', (q) =>
          q.eq('userId', auth.appUser._id).eq('dateKey', dateKey)
        )
        .unique(),
    ]);

    const limits = config.tiers[tier];
    const usedRequests = dailyLedger
      ? dailyLedger.requestsUsed + dailyLedger.requestsReserved
      : (legacyQuotaRow?.requestsUsed ?? 0);
    const remainingRequests = Math.max(0, limits.requestsPerDay - usedRequests);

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
