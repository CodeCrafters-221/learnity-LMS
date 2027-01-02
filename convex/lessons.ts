import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { lessonTypeValidator } from './schema';
import {
  canAuthAccessUnchk,
  canViewLessonWithAccess,
  evaluateCourseAccess,
  getOptionalAuthUser,
  isAdminRole,
  requireCourseManager,
  requirePermission,
} from './lib/rbac';
import { throwAppError } from './lib/errors';

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const get = query({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, args) => {
    const lesson = await ctx.db.get(args.lessonId);
    if (!lesson) return null;

    const course = await ctx.db.get(lesson.courseId);
    if (!course) return null;

    const auth = await getOptionalAuthUser(ctx);
    if (course.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
      return null;
    }
    const canSeeUnpublished = Boolean(
      auth && (isAdminRole(auth.role) || course.ownerId === auth.appUser._id)
    );
    if (course.status !== 'Publié' && !canSeeUnpublished) {
      return null;
    }

    const access = await evaluateCourseAccess(ctx, auth, course);
    const unlocked = canViewLessonWithAccess({
      course,
      lesson,
      hasFullAccess: access.hasFullAccess,
      isAuthenticated: Boolean(auth),
    });

    const resolvedStorageVideoUrl =
      unlocked && lesson.videoStorageId
        ? await ctx.storage.getUrl(lesson.videoStorageId)
        : null;

    const resources = lesson.resources
      ? await Promise.all(
          lesson.resources.map(async (r) => {
            if (!access.canDownloadResources) {
              return {
                id: r.id,
                title: r.title,
                fileName: r.fileName,
                type: r.type,
                size: r.size,
                locked: true,
              };
            }
            const signedUrl = r.storageId ? await ctx.storage.getUrl(r.storageId) : r.fileUrl;
            return {
              ...r,
              fileUrl: signedUrl ?? r.fileUrl,
              locked: false,
            };
          })
        )
      : undefined;

    return {
      _id: lesson._id,
      courseId: lesson.courseId,
      chapterId: lesson.chapterId,
      order: lesson.order,
      title: lesson.title,
      type: lesson.type,
      duration: lesson.duration,
      previewRank: lesson.previewRank,
      isFreePreview: lesson.isFreePreview,
      xpReward: lesson.xpReward,
      quizId: lesson.quizId,
      unlocked,
      summary: unlocked
        ? lesson.summary
        : 'Contenu réservé aux membres disposant d’un accès Premium ou d’une inscription valide.',
      contentMarkdown: unlocked ? lesson.contentMarkdown : undefined,
      videoFileName: unlocked ? lesson.videoFileName : undefined,
      videoUrl: unlocked ? (resolvedStorageVideoUrl ?? lesson.videoUrl) : undefined,
      videoSourceType: unlocked ? lesson.videoSourceType : undefined,
      codeLanguage: unlocked ? lesson.codeLanguage : undefined,
      codeSnippet: unlocked ? lesson.codeSnippet : undefined,
      sandboxUrl: unlocked ? lesson.sandboxUrl : undefined,
      keyTakeaway: unlocked ? lesson.keyTakeaway : undefined,
      exercise: unlocked ? lesson.exercise : undefined,
      resources,
    };
  },
});

export const generateMediaUploadUrl = mutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    await requirePermission(ctx, 'lesson:manage');
    return await ctx.storage.generateUploadUrl();
  },
});

export const getMediaFileUrl = query({
  args: { storageId: v.id('_storage') },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const auth = await requirePermission(ctx, 'lesson:manage');
    if (!isAdminRole(auth.role)) {
      const meta = await ctx.db
        .query('storedFiles')
        .withIndex('by_storage_id', (q) => q.eq('storageId', args.storageId))
        .first();
      if (!meta || meta.uploadedBy !== auth.appUser._id) {
        throwAppError('FORBIDDEN', 'Accès refusé à ce fichier média.');
      }
    }
    return await ctx.storage.getUrl(args.storageId);
  },
});

export const resolveUploadedMediaUrl = mutation({
  args: { storageId: v.id('_storage') },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const auth = await requirePermission(ctx, 'lesson:manage');
    if (!isAdminRole(auth.role)) {
      const meta = await ctx.db
        .query('storedFiles')
        .withIndex('by_storage_id', (q) => q.eq('storageId', args.storageId))
        .first();
      if (!meta || meta.uploadedBy !== auth.appUser._id) {
        throwAppError('FORBIDDEN', 'Accès refusé à ce fichier média.');
      }
    }
    return await ctx.storage.getUrl(args.storageId);
  },
});

/**
 * Called after the client POSTs a file to the Convex upload URL.
 * Saves the returned storageId to the lesson's videoStorageId field.
 */
export const confirmVideoUpload = mutation({
  args: {
    lessonId: v.id('lessons'),
    storageId: v.id('_storage'),
    fileName: v.optional(v.string()),
    detectedDuration: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const lesson = await ctx.db.get(args.lessonId);
    if (!lesson) throwAppError('NOT_FOUND', 'Leçon introuvable.');
    await requireCourseManager(ctx, lesson.courseId, 'lesson:manage');
    await ctx.db.patch(lesson._id, {
      videoStorageId: args.storageId,
      videoSourceType: 'upload',
      ...(args.fileName ? { videoFileName: args.fileName.trim() } : {}),
      ...(args.detectedDuration ? { duration: args.detectedDuration } : {}),
      updatedAt: Date.now(),
    });
    return null;
  },
});

/**
 * Called after the client POSTs a resource file to the Convex upload URL.
 * Patches the matching resource entry in lesson.resources with its storageId.
 */
export const confirmResourceUpload = mutation({
  args: {
    lessonId: v.id('lessons'),
    resourceId: v.string(),
    storageId: v.id('_storage'),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const lesson = await ctx.db.get(args.lessonId);
    if (!lesson) throwAppError('NOT_FOUND', 'Leçon introuvable.');
    await requireCourseManager(ctx, lesson.courseId, 'lesson:manage');
    const resources = lesson.resources ?? [];
    const updated = resources.map((r) =>
      r.id === args.resourceId
        ? { ...r, storageId: args.storageId, sourceType: 'upload' as const }
        : r
    );
    await ctx.db.patch(lesson._id, { resources: updated, updatedAt: Date.now() });
    return null;
  },
});

export const create = mutation({
  args: {
    courseId: v.id('courses'),
    chapterId: v.id('chapters'),
    title: v.string(),
    type: lessonTypeValidator,
    duration: v.string(),
    previewRank: v.union(v.number(), v.null()),
    xpReward: v.optional(v.number()),
    summary: v.string(),
    contentMarkdown: v.optional(v.string()),
    contentBlocksJson: v.optional(v.string()),
    videoUrl: v.optional(v.string()),
    videoFileName: v.optional(v.string()),
    videoSourceType: v.optional(v.union(v.literal('upload'), v.literal('url'))),
    videoStorageId: v.optional(v.id('_storage')),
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
    quizId: v.optional(v.id('quizzes')),
  },
  handler: async (ctx, args) => {
    const { course } = await requireCourseManager(ctx, args.courseId, 'lesson:manage');
    const chapter = await ctx.db.get(args.chapterId);
    if (!chapter || chapter.courseId !== course._id) {
      throwAppError('VALIDATION_ERROR', 'Chapitre cible introuvable pour cette formation.');
    }

    const title = args.title.trim();
    if (!title) {
      throwAppError('VALIDATION_ERROR', 'Le titre de la leçon est requis.');
    }

    if (args.videoUrl && !/^https?:\/\//i.test(args.videoUrl) && !args.videoUrl.startsWith('/api/videos/')) {
      throwAppError('VALIDATION_ERROR', 'URL vidéo invalide.');
    }
    if (args.sandboxUrl?.trim() && !isValidHttpUrl(args.sandboxUrl)) {
      throwAppError('VALIDATION_ERROR', 'URL sandbox invalide (http:// ou https:// requis).');
    }

    const existing = await ctx.db
      .query('lessons')
      .withIndex('by_chapter_order', (q) => q.eq('chapterId', chapter._id))
      .collect();

    const now = Date.now();
    const lessonId = await ctx.db.insert('lessons', {
      courseId: course._id,
      chapterId: chapter._id,
      order: existing.length + 1,
      title,
      type: args.type,
      duration: args.duration.trim() || '10:00',
      previewRank: args.previewRank,
      isFreePreview: args.previewRank === 1,
      xpReward: Math.max(0, args.xpReward ?? (args.type === 'Quiz' ? 50 : 10)),
      summary: args.summary.trim() || 'Contenu pédagogique Learnity.',
      contentMarkdown: args.contentMarkdown,
      contentBlocksJson: args.contentBlocksJson,
      videoUrl: args.videoUrl?.trim(),
      videoFileName: args.videoFileName?.trim(),
      videoSourceType: args.videoSourceType,
      videoStorageId: args.videoStorageId,
      codeLanguage: args.codeLanguage?.trim(),
      codeSnippet: args.codeSnippet,
      sandboxUrl: args.sandboxUrl?.trim() || undefined,
      keyTakeaway: args.keyTakeaway?.trim(),
      exercise: args.exercise,
      quizId: args.quizId,
      createdAt: now,
      updatedAt: now,
    });

    const courseLessons = await ctx.db
      .query('lessons')
      .withIndex('by_course', (q) => q.eq('courseId', course._id))
      .collect();
    await ctx.db.patch(course._id, {
      lessonCount: courseLessons.length,
      quizCount: courseLessons.filter((l) => l.type === 'Quiz').length,
      updatedAt: now,
    });

    return lessonId;
  },
});

export const update = mutation({
  args: {
    lessonId: v.id('lessons'),
    title: v.optional(v.string()),
    type: v.optional(lessonTypeValidator),
    duration: v.optional(v.string()),
    previewRank: v.optional(v.union(v.number(), v.null())),
    xpReward: v.optional(v.number()),
    summary: v.optional(v.string()),
    contentMarkdown: v.optional(v.string()),
    contentBlocksJson: v.optional(v.string()),
    videoUrl: v.optional(v.string()),
    videoFileName: v.optional(v.string()),
    videoSourceType: v.optional(v.union(v.literal('upload'), v.literal('url'))),
    videoStorageId: v.optional(v.id('_storage')),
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
    quizId: v.optional(v.id('quizzes')),
  },
  handler: async (ctx, args) => {
    const lesson = await ctx.db.get(args.lessonId);
    if (!lesson) {
      throwAppError('NOT_FOUND', 'Leçon introuvable.');
    }
    await requireCourseManager(ctx, lesson.courseId, 'lesson:manage');

    if (args.videoUrl && !/^https?:\/\//i.test(args.videoUrl) && !args.videoUrl.startsWith('/api/videos/')) {
      throwAppError('VALIDATION_ERROR', 'URL vidéo invalide.');
    }
    if (args.sandboxUrl?.trim() && !isValidHttpUrl(args.sandboxUrl)) {
      throwAppError('VALIDATION_ERROR', 'URL sandbox invalide (http:// ou https:// requis).');
    }

    await ctx.db.patch(lesson._id, {
      ...(args.title?.trim() ? { title: args.title.trim() } : {}),
      ...(args.type !== undefined ? { type: args.type } : {}),
      ...(args.duration !== undefined ? { duration: args.duration.trim() } : {}),
      ...(args.previewRank !== undefined
        ? { previewRank: args.previewRank, isFreePreview: args.previewRank === 1 }
        : {}),
      ...(args.xpReward !== undefined ? { xpReward: Math.max(0, args.xpReward) } : {}),
      ...(args.summary !== undefined ? { summary: args.summary } : {}),
      ...(args.contentMarkdown !== undefined ? { contentMarkdown: args.contentMarkdown } : {}),
      ...(args.contentBlocksJson !== undefined ? { contentBlocksJson: args.contentBlocksJson } : {}),
      ...(args.videoUrl !== undefined ? { videoUrl: args.videoUrl.trim() || undefined } : {}),
      ...(args.videoFileName !== undefined ? { videoFileName: args.videoFileName.trim() || undefined } : {}),
      ...(args.videoSourceType !== undefined ? { videoSourceType: args.videoSourceType } : {}),
      ...(args.videoStorageId !== undefined ? { videoStorageId: args.videoStorageId } : {}),
      ...(args.codeLanguage !== undefined ? { codeLanguage: args.codeLanguage.trim() || undefined } : {}),
      ...(args.codeSnippet !== undefined ? { codeSnippet: args.codeSnippet } : {}),
      ...(args.sandboxUrl !== undefined ? { sandboxUrl: args.sandboxUrl.trim() || undefined } : {}),
      ...(args.keyTakeaway !== undefined ? { keyTakeaway: args.keyTakeaway.trim() || undefined } : {}),
      ...(args.exercise !== undefined ? { exercise: args.exercise } : {}),
      ...(args.quizId !== undefined ? { quizId: args.quizId } : {}),
      updatedAt: Date.now(),
    });
    return lesson._id;
  },
});

export const remove = mutation({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, args) => {
    const lesson = await ctx.db.get(args.lessonId);
    if (!lesson) {
      throwAppError('NOT_FOUND', 'Leçon introuvable.');
    }
    const { course } = await requireCourseManager(ctx, lesson.courseId, 'lesson:manage');
    await ctx.db.delete(lesson._id);

    const remaining = await ctx.db
      .query('lessons')
      .withIndex('by_course', (q) => q.eq('courseId', course._id))
      .collect();
    await ctx.db.patch(course._id, {
      lessonCount: remaining.length,
      quizCount: remaining.filter((l) => l.type === 'Quiz').length,
      updatedAt: Date.now(),
    });
    return { deleted: true };
  },
});
