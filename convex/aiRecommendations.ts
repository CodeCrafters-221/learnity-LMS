import { mutation, query } from './_generated/server';
import {
  canViewLessonWithAccess,
  evaluateCourseAccess,
  getOptionalAuthUser,
  requireAuthUser,
} from './lib/rbac';

export const getMyRecommendations = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return [];
    const saved = await ctx.db
      .query('aiRecommendations')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .unique();
    return saved?.items ?? [];
  },
});

export const refreshMyRecommendations = mutation({
  args: {},
  handler: async (ctx) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();

    const progressRows = await ctx.db
      .query('progress')
      .withIndex('by_user_course', (q) => q.eq('userId', auth.appUser._id))
      .collect();
    const completedIds = new Set(
      progressRows.filter((p) => p.completed).map((p) => p.lessonId)
    );

    const quizAttempts = await ctx.db
      .query('quizAttempts')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .collect();
    const passedQuizIds = new Set(
      quizAttempts.filter((a) => a.passed).map((a) => a.quizId)
    );

    const publishedCourses = await ctx.db
      .query('courses')
      .withIndex('by_status', (q) => q.eq('status', 'Publié'))
      .collect();

    const items: {
      id: string;
      kind: 'course' | 'lesson' | 'quiz' | 'exercise' | 'challenge' | 'project';
      title: string;
      subtitle: string;
      reason: string;
      impactXp: number;
      priorityScore: number;
      href: string;
    }[] = [];

    for (const course of publishedCourses) {
      const access = await evaluateCourseAccess(ctx, auth, course, now);
      const lessons = await ctx.db
        .query('lessons')
        .withIndex('by_course', (q) => q.eq('courseId', course._id))
        .collect();
      const nextLesson = lessons.find(
        (l) =>
          !completedIds.has(l._id) &&
          canViewLessonWithAccess({
            course,
            lesson: l,
            hasFullAccess: access.hasFullAccess,
            isAuthenticated: true,
          })
      );
      if (nextLesson) {
        items.push({
          id: `rec_lesson_${nextLesson._id}`,
          kind: 'lesson',
          title: nextLesson.title,
          subtitle: course.title,
          reason: 'Prochaine leçon accessible selon vos droits actuels.',
          impactXp: nextLesson.xpReward,
          priorityScore: 90,
          href: `/cours/${course.slug}/lecons/${nextLesson._id}`,
        });
      }

      if (access.canAccessQuiz) {
        const quizzes = await ctx.db
          .query('quizzes')
          .withIndex('by_course_published', (q) =>
            q.eq('courseId', course._id).eq('isPublished', true)
          )
          .collect();
        const nextQuiz = quizzes.find((q) => !passedQuizIds.has(q._id));
        if (nextQuiz) {
          items.push({
            id: `rec_quiz_${nextQuiz._id}`,
            kind: 'quiz',
            title: nextQuiz.title,
            subtitle: course.title,
            reason: 'Valider vos compétences sur ce chapitre.',
            impactXp: nextQuiz.xpReward,
            priorityScore: 84,
            href: `/quiz/${nextQuiz._id}`,
          });
        }
      }
      if (items.length >= 6) break;
    }

    const sorted = items.sort((a, b) => b.priorityScore - a.priorityScore).slice(0, 6);
    const existing = await ctx.db
      .query('aiRecommendations')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, { items: sorted, computedAt: now });
      return sorted;
    }

    await ctx.db.insert('aiRecommendations', {
      userId: auth.appUser._id,
      items: sorted,
      computedAt: now,
    });
    return sorted;
  },
});
