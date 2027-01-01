import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { mutation, query } from './_generated/server';
import {
  courseFormatValidator,
  courseKindValidator,
  courseLevelValidator,
  courseStatusValidator,
  lessonTypeValidator,
  questionTypeValidator,
} from './schema';
import {
  canAuthAccessUnchk,
  getOptionalAuthUser,
  isAdminRole,
  requireCourseManager,
  requirePermission,
} from './lib/rbac';
import { throwAppError } from './lib/errors';
import { isStaffRole } from '../lib/core/rbac';

/**
 * Returns all native Convex quizzes with their ordered questions for /api/state hydration.
 * Staff receives all quizzes (with answer keys); public/students receive published quizzes
 * without correctChoiceIds or explanations to prevent answer-key leakage.
 */
export const listQuizzesForState = query({
  args: { isStaff: v.optional(v.boolean()) },
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    const effectiveIsStaff = Boolean(auth && isStaffRole(auth.role));
    const allowUnchk = canAuthAccessUnchk(auth);

    const [quizzes, courses] = await Promise.all([
      ctx.db.query('quizzes').collect(),
      ctx.db.query('courses').collect(),
    ]);

    const courseById = new Map(courses.map((c) => [c._id.toString(), c]));
    const visible = quizzes.filter((q) => {
      const course = courseById.get(q.courseId.toString());
      if (!course) return false;
      if (course.kind === 'reinforcement' && !allowUnchk) return false;
      if (effectiveIsStaff) return true;
      return q.isPublished && course.status === 'Publié';
    });

    return Promise.all(
      visible.map(async (quiz) => {
        const questions = await ctx.db
          .query('questions')
          .withIndex('by_quiz_order', (q) => q.eq('quizId', quiz._id))
          .collect();

        return {
          id: quiz._id.toString(),
          courseId: quiz.courseId.toString(),
          chapterId: quiz.chapterId?.toString(),
          chapterTitle: quiz.chapterTitle,
          title: quiz.title,
          courseLabel: quiz.courseLabel,
          durationSeconds: quiz.durationSeconds,
          passScorePercent: quiz.passScorePercent,
          xpReward: quiz.xpReward,
          isFinalTest: quiz.isFinalTest,
          questions: questions.map((qn) => ({
            id: qn._id.toString(),
            prompt: qn.prompt,
            code: qn.code,
            type: qn.type,
            choices: qn.choices,
            correctChoiceIds: effectiveIsStaff ? qn.correctChoiceIds : [],
            explanation: effectiveIsStaff ? qn.explanation : '',
            hint: qn.hint,
            chapterTitle: qn.chapterTitle,
          })),
        };
      })
    );
  },
});

export const listCategoriesForState = query({
  args: {},
  handler: async (ctx) => {
    const categories = await ctx.db
      .query('categories')
      .withIndex('by_order')
      .collect();
    return categories
      .filter((c) => c.isActive)
      .map((c) => ({
        id: c._id.toString(),
        domain: c.domain,
        slug: c.slug,
        description: c.description,
        technologies: c.technologies,
      }));
  },
});

export const upsertCourseFull = mutation({
  args: {
    courseId: v.optional(v.string()),
    slug: v.string(),
    kind: courseKindValidator,
    title: v.string(),
    subtitle: v.string(),
    domain: v.string(),
    technology: v.string(),
    level: courseLevelValidator,
    format: courseFormatValidator,
    status: courseStatusValidator,
    isAvailable: v.optional(v.boolean()),
    showOnLanding: v.optional(v.boolean()),
    isNew: v.optional(v.boolean()),
    lifetimePriceFcfa: v.number(),
    accentVariant: v.union(
      v.literal('dark'),
      v.literal('orange'),
      v.literal('cream'),
      v.literal('yellow'),
      v.literal('peach')
    ),
    iconText: v.string(),
    coverColor: v.optional(v.union(v.string(), v.null())),
    coverImageUrl: v.optional(v.union(v.string(), v.null())),
    coverImageStorageId: v.optional(v.union(v.id('_storage'), v.null())),
    prerequisites: v.string(),
    prerequisiteCourseSlug: v.optional(v.string()),
    objectives: v.array(v.string()),
    tags: v.array(v.string()),
    ueCode: v.optional(v.string()),
    semester: v.optional(v.string()),
    credits: v.optional(v.number()),
    examPrepReady: v.optional(v.boolean()),
    totalDuration: v.string(),
    chapters: v.optional(
      v.array(
        v.object({
          id: v.optional(v.string()),
          order: v.number(),
          title: v.string(),
          description: v.optional(v.string()),
          lessons: v.array(
            v.object({
              id: v.optional(v.string()),
              order: v.number(),
              title: v.string(),
              type: lessonTypeValidator,
              duration: v.string(),
              previewRank: v.union(v.number(), v.null()),
              xpReward: v.number(),
              summary: v.string(),
              contentMarkdown: v.optional(v.string()),
              contentBlocksJson: v.optional(v.string()),
              videoFileName: v.optional(v.string()),
              videoUrl: v.optional(v.string()),
              videoSourceType: v.optional(
                v.union(v.literal('upload'), v.literal('url'))
              ),
              codeLanguage: v.optional(v.string()),
              codeSnippet: v.optional(v.string()),
              sandboxUrl: v.optional(v.string()),
              keyTakeaway: v.optional(v.string()),
              exercise: v.optional(
                v.object({
                  prompt: v.string(),
                  hint: v.string(),
                  solutionCode: v.string(),
                })
              ),
              resources: v.optional(
                v.array(
                  v.object({
                    id: v.string(),
                    title: v.string(),
                    fileName: v.string(),
                    type: v.union(
                      v.literal('pdf'),
                      v.literal('zip'),
                      v.literal('code')
                    ),
                    size: v.string(),
                    fileUrl: v.optional(v.string()),
                    storageId: v.optional(v.id('_storage')),
                    sourceType: v.optional(
                      v.union(v.literal('upload'), v.literal('url'))
                    ),
                  })
                )
              ),
              quizId: v.optional(v.string()),
            })
          ),
        })
      )
    ),
  },
  handler: async (ctx, args) => {
    const auth = await requirePermission(
      ctx,
      'course:create',
      'Accès réservé à l’équipe pédagogique et aux administrateurs.'
    );
    const now = Date.now();
    const category = await ctx.db
      .query('categories')
      .withIndex('by_domain', (q) => q.eq('domain', args.domain.trim()))
      .first();

    const normalizedUe = args.ueCode?.trim().toUpperCase();
    const ueDoc = normalizedUe
      ? await ctx.db
          .query('ues')
          .withIndex('by_code', (q) => q.eq('code', normalizedUe))
          .unique()
      : null;

    let courseId: Id<'courses'> | null = args.courseId
      ? ctx.db.normalizeId('courses', args.courseId)
      : null;

    if (!courseId && args.slug.trim()) {
      const bySlug = await ctx.db
        .query('courses')
        .withIndex('by_slug', (q) => q.eq('slug', args.slug.trim()))
        .unique();
      if (bySlug) courseId = bySlug._id;
    }

    const accessType =
      args.kind === 'reinforcement'
        ? ('premium' as const)
        : args.lifetimePriceFcfa === 0
          ? ('free' as const)
          : ('freemium' as const);

    if (courseId) {
      const existing = await ctx.db.get('courses', courseId);
      if (!existing) throwAppError('NOT_FOUND', 'Formation introuvable.');
      if (!isAdminRole(auth.role) && existing.ownerId !== auth.appUser._id) {
        throwAppError(
          'FORBIDDEN',
          "Un formateur ne peut modifier que les formations dont il est propriétaire."
        );
      }
      await ctx.db.patch('courses', courseId, {
        slug: args.slug.trim() || existing.slug,
        kind: args.kind,
        title: args.title.trim(),
        subtitle: args.subtitle.trim(),
        categoryId: category?._id ?? existing.categoryId,
        domain: args.domain.trim(),
        technology: args.technology.trim(),
        level: args.level,
        format: args.format,
        status: args.status,
        isAvailable: args.isAvailable ?? existing.isAvailable,
        showOnLanding: args.showOnLanding ?? existing.showOnLanding,
        accessType,
        isNew: args.isNew ?? existing.isNew,
        lifetimePriceFcfa: args.lifetimePriceFcfa,
        accentVariant: args.accentVariant,
        iconText: args.iconText,
        ...(args.coverColor !== undefined
          ? { coverColor: args.coverColor || undefined }
          : {}),
        ...(args.coverImageUrl !== undefined
          ? { coverImageUrl: args.coverImageUrl || undefined }
          : {}),
        ...(args.coverImageStorageId !== undefined
          ? { coverImageStorageId: args.coverImageStorageId ?? undefined }
          : {}),
        prerequisites: args.prerequisites,
        prerequisiteCourseSlug: args.prerequisiteCourseSlug,
        objectives: args.objectives,
        tags: args.tags,
        ueId: ueDoc?._id ?? existing.ueId,
        ueCode: normalizedUe ?? existing.ueCode,
        semester: args.semester ?? existing.semester,
        credits: args.credits ?? existing.credits,
        examPrepReady: args.examPrepReady ?? existing.examPrepReady,
        totalDuration: args.totalDuration,
        publishedAt:
          args.status === 'Publié' && !existing.publishedAt
            ? now
            : existing.publishedAt,
        updatedAt: now,
      });
    } else {
      courseId = await ctx.db.insert('courses', {
        slug: args.slug.trim(),
        kind: args.kind,
        title: args.title.trim(),
        subtitle: args.subtitle.trim(),
        categoryId: category?._id,
        domain: args.domain.trim(),
        technology: args.technology.trim(),
        level: args.level,
        format: args.format,
        status: args.status,
        isAvailable: args.isAvailable ?? true,
        showOnLanding: args.showOnLanding ?? false,
        accessType,
        isNew: args.isNew ?? true,
        lifetimePriceFcfa: args.lifetimePriceFcfa,
        accentVariant: args.accentVariant,
        iconText: args.iconText,
        coverColor: args.coverColor || undefined,
        coverImageUrl: args.coverImageUrl || undefined,
        coverImageStorageId: args.coverImageStorageId ?? undefined,
        prerequisites: args.prerequisites,
        prerequisiteCourseSlug: args.prerequisiteCourseSlug,
        objectives: args.objectives,
        tags: args.tags,
        ownerId: auth.appUser._id,
        ueId: ueDoc?._id,
        ueCode: normalizedUe,
        semester: args.semester,
        credits: args.credits,
        examPrepReady: args.examPrepReady,
        lessonCount: 0,
        quizCount: 0,
        hasFinalTest: false,
        totalDuration: args.totalDuration,
        publishedAt: args.status === 'Publié' ? now : undefined,
        createdAt: now,
        updatedAt: now,
      });
    }

    if (args.chapters) {
      const oldChapters = await ctx.db
        .query('chapters')
        .withIndex('by_course', (q) => q.eq('courseId', courseId!))
        .collect();
      const oldLessons = await ctx.db
        .query('lessons')
        .withIndex('by_course', (q) => q.eq('courseId', courseId!))
        .collect();

      const existingChapterIds = new Set(oldChapters.map((ch) => ch._id));
      const existingLessonIds = new Set(oldLessons.map((l) => l._id));
      const keptChapterIds = new Set<Id<'chapters'>>();
      const keptLessonIds = new Set<Id<'lessons'>>();

      let totalLessons = 0;
      for (const ch of args.chapters) {
        const normalizedChId = ch.id
          ? ctx.db.normalizeId('chapters', ch.id)
          : null;
        let chId: Id<'chapters'>;

        if (normalizedChId && existingChapterIds.has(normalizedChId)) {
          chId = normalizedChId;
          await ctx.db.patch('chapters', chId, {
            order: ch.order,
            title: ch.title.trim(),
            description: ch.description?.trim(),
            updatedAt: now,
          });
        } else {
          chId = await ctx.db.insert('chapters', {
            courseId: courseId!,
            order: ch.order,
            title: ch.title.trim(),
            description: ch.description?.trim(),
            isPublished: true,
            createdAt: now,
            updatedAt: now,
          });
        }
        keptChapterIds.add(chId);

        for (const l of ch.lessons) {
          const normalizedQuizId = l.quizId
            ? ctx.db.normalizeId('quizzes', l.quizId) ?? undefined
            : undefined;
          const normalizedLessonId = l.id
            ? ctx.db.normalizeId('lessons', l.id)
            : null;

          const lessonData = {
            chapterId: chId,
            order: l.order,
            title: l.title.trim(),
            type: l.type,
            duration: l.duration,
            previewRank: l.previewRank,
            isFreePreview: l.previewRank === 1,
            xpReward: l.xpReward,
            summary: l.summary,
            contentMarkdown: l.contentMarkdown,
            contentBlocksJson: l.contentBlocksJson,
            videoFileName: l.videoFileName,
            videoUrl: l.videoUrl,
            videoSourceType: l.videoSourceType,
            codeLanguage: l.codeLanguage,
            codeSnippet: l.codeSnippet,
            sandboxUrl: l.sandboxUrl,
            keyTakeaway: l.keyTakeaway,
            exercise: l.exercise,
            resources: l.resources,
            quizId: normalizedQuizId,
            updatedAt: now,
          };

          if (normalizedLessonId && existingLessonIds.has(normalizedLessonId)) {
            await ctx.db.patch('lessons', normalizedLessonId, lessonData);
            keptLessonIds.add(normalizedLessonId);
          } else {
            const newLessonId = await ctx.db.insert('lessons', {
              courseId: courseId!,
              ...lessonData,
              createdAt: now,
            });
            keptLessonIds.add(newLessonId);
          }
          totalLessons += 1;
        }
      }

      for (const l of oldLessons) {
        if (!keptLessonIds.has(l._id)) {
          await ctx.db.delete('lessons', l._id);
        }
      }
      for (const ch of oldChapters) {
        if (!keptChapterIds.has(ch._id)) {
          await ctx.db.delete('chapters', ch._id);
        }
      }

      const courseQuizzes = await ctx.db
        .query('quizzes')
        .withIndex('by_course', (q) => q.eq('courseId', courseId!))
        .collect();

      await ctx.db.patch('courses', courseId!, {
        lessonCount: totalLessons,
        quizCount: courseQuizzes.length,
        hasFinalTest: courseQuizzes.some((q) => q.isFinalTest),
        updatedAt: now,
      });
    }

    return { courseId: courseId!.toString(), slug: args.slug.trim() };
  },
});

export const deleteCourseFull = mutation({
  args: { courseId: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:delete',
      'Seul un administrateur peut supprimer une formation.'
    );
    const normalized = ctx.db.normalizeId('courses', args.courseId);
    if (!normalized) return { deleted: false };
    const course = await ctx.db.get('courses', normalized);
    if (!course) return { deleted: false };

    const [chapters, lessons, quizzes, questions] = await Promise.all([
      ctx.db
        .query('chapters')
        .withIndex('by_course', (q) => q.eq('courseId', course._id))
        .collect(),
      ctx.db
        .query('lessons')
        .withIndex('by_course', (q) => q.eq('courseId', course._id))
        .collect(),
      ctx.db
        .query('quizzes')
        .withIndex('by_course', (q) => q.eq('courseId', course._id))
        .collect(),
      ctx.db
        .query('questions')
        .withIndex('by_course', (q) => q.eq('courseId', course._id))
        .collect(),
    ]);

    for (const qn of questions) await ctx.db.delete('questions', qn._id);
    for (const qz of quizzes) await ctx.db.delete('quizzes', qz._id);
    for (const ls of lessons) await ctx.db.delete('lessons', ls._id);
    for (const ch of chapters) await ctx.db.delete('chapters', ch._id);
    await ctx.db.delete('courses', course._id);

    return { deleted: true };
  },
});

export const upsertQuizFull = mutation({
  args: {
    quizId: v.optional(v.string()),
    courseId: v.string(),
    chapterId: v.optional(v.string()),
    chapterTitle: v.optional(v.string()),
    title: v.string(),
    courseLabel: v.string(),
    durationSeconds: v.number(),
    passScorePercent: v.number(),
    xpReward: v.number(),
    isFinalTest: v.boolean(),
    questions: v.array(
      v.object({
        prompt: v.string(),
        code: v.optional(v.string()),
        type: questionTypeValidator,
        choices: v.array(
          v.object({
            id: v.string(),
            label: v.string(),
            text: v.string(),
          })
        ),
        correctChoiceIds: v.array(v.string()),
        explanation: v.string(),
        hint: v.optional(v.string()),
        chapterTitle: v.optional(v.string()),
      })
    ),
  },
  handler: async (ctx, args) => {
    const courseId = ctx.db.normalizeId('courses', args.courseId);
    if (!courseId) {
      throwAppError('NOT_FOUND', 'Formation associée introuvable dans Convex.');
    }
    const { auth, course } = await requireCourseManager(ctx, courseId, 'quiz:manage');

    const chapterId = args.chapterId
      ? ctx.db.normalizeId('chapters', args.chapterId) ?? undefined
      : undefined;

    const now = Date.now();
    let quizId = args.quizId ? ctx.db.normalizeId('quizzes', args.quizId) : null;

    if (quizId) {
      const existing = await ctx.db.get('quizzes', quizId);
      if (!existing) throwAppError('NOT_FOUND', 'Quiz introuvable.');
      if (existing.courseId !== courseId) {
        await requireCourseManager(ctx, existing.courseId, 'quiz:manage');
      }
      await ctx.db.patch('quizzes', quizId, {
        courseId,
        chapterId: args.isFinalTest ? undefined : chapterId,
        chapterTitle: args.chapterTitle,
        title: args.title.trim(),
        courseLabel: args.courseLabel,
        durationSeconds: Math.max(60, args.durationSeconds),
        passScorePercent: Math.min(100, Math.max(10, args.passScorePercent)),
        xpReward: Math.max(10, args.xpReward),
        isFinalTest: args.isFinalTest,
        ...(course.kind === 'reinforcement' ? { isFreePreview: false } : {}),
        updatedAt: now,
      });

      const oldQuestions = await ctx.db
        .query('questions')
        .withIndex('by_quiz', (q) => q.eq('quizId', quizId!))
        .collect();
      for (const qn of oldQuestions) {
        await ctx.db.delete('questions', qn._id);
      }
    } else {
      quizId = await ctx.db.insert('quizzes', {
        courseId,
        chapterId: args.isFinalTest ? undefined : chapterId,
        chapterTitle: args.chapterTitle,
        title: args.title.trim(),
        courseLabel: args.courseLabel,
        durationSeconds: Math.max(60, args.durationSeconds),
        passScorePercent: Math.min(100, Math.max(10, args.passScorePercent)),
        xpReward: Math.max(10, args.xpReward),
        isFinalTest: args.isFinalTest,
        isFreePreview: course.kind !== 'reinforcement' && course.accessType === 'free',
        isPublished: true,
        createdBy: auth.appUser._id,
        createdAt: now,
        updatedAt: now,
      });
    }

    let order = 1;
    for (const qn of args.questions) {
      await ctx.db.insert('questions', {
        quizId: quizId!,
        courseId,
        order: order++,
        prompt: qn.prompt.trim(),
        code: qn.code,
        type: qn.type,
        choices: qn.choices,
        correctChoiceIds: qn.correctChoiceIds,
        explanation: qn.explanation,
        hint: qn.hint,
        chapterTitle: qn.chapterTitle ?? args.chapterTitle,
        createdAt: now,
        updatedAt: now,
      });
    }

    const allQuizzes = await ctx.db
      .query('quizzes')
      .withIndex('by_course', (q) => q.eq('courseId', courseId))
      .collect();
    await ctx.db.patch('courses', courseId, {
      quizCount: allQuizzes.length,
      hasFinalTest: allQuizzes.some((q) => q.isFinalTest),
      updatedAt: now,
    });

    return { quizId: quizId!.toString() };
  },
});

export const deleteQuizFull = mutation({
  args: { quizId: v.string() },
  handler: async (ctx, args) => {
    const quizId = ctx.db.normalizeId('quizzes', args.quizId);
    if (!quizId) {
      await requirePermission(ctx, 'quiz:manage');
      return { deleted: false };
    }
    const quiz = await ctx.db.get('quizzes', quizId);
    if (!quiz) {
      await requirePermission(ctx, 'quiz:manage');
      return { deleted: false };
    }
    await requireCourseManager(ctx, quiz.courseId, 'quiz:manage');

    const questions = await ctx.db
      .query('questions')
      .withIndex('by_quiz', (q) => q.eq('quizId', quizId))
      .collect();
    for (const qn of questions) {
      await ctx.db.delete('questions', qn._id);
    }
    await ctx.db.delete('quizzes', quizId);

    const remaining = await ctx.db
      .query('quizzes')
      .withIndex('by_course', (q) => q.eq('courseId', quiz.courseId))
      .collect();
    await ctx.db.patch('courses', quiz.courseId, {
      quizCount: remaining.length,
      hasFinalTest: remaining.some((q) => q.isFinalTest),
      updatedAt: Date.now(),
    });

    return { deleted: true };
  },
});
