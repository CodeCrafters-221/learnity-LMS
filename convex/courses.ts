import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import {
  accessTypeValidator,
  courseFormatValidator,
  courseKindValidator,
  courseLevelValidator,
  courseStatusValidator,
} from './schema';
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

function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Public catalog query — returns only published courses (metadata only, no private lesson payloads).
 */
export const listPublished = query({
  args: {
    kind: v.optional(courseKindValidator),
    domain: v.optional(v.string()),
    level: v.optional(courseLevelValidator),
  },
  handler: async (ctx, args) => {
    const auth = await getOptionalAuthUser(ctx);
    const allowUnchk = canAuthAccessUnchk(auth);
    if (args.kind === 'reinforcement' && !allowUnchk) {
      return [];
    }

    const courses = args.kind
      ? await ctx.db
          .query('courses')
          .withIndex('by_kind_status', (q) =>
            q.eq('kind', args.kind!).eq('status', 'Publié')
          )
          .collect()
      : await ctx.db
          .query('courses')
          .withIndex('by_status', (q) => q.eq('status', 'Publié'))
          .collect();

    return courses.filter((c) => {
      if (c.kind === 'reinforcement' && !allowUnchk) return false;
      if (args.domain && c.domain !== args.domain) return false;
      if (args.level && c.level !== args.level) return false;
      return true;
    });
  },
});

/**
 * Staff catalog view — Admin/SuperAdmin see all courses; Instructor sees their own courses.
 */
export const listForStaff = query({
  args: {},
  handler: async (ctx) => {
    const auth = await requirePermission(ctx, 'course:create');
    if (isAdminRole(auth.role)) {
      return await ctx.db.query('courses').collect();
    }
    return await ctx.db
      .query('courses')
      .withIndex('by_owner', (q) => q.eq('ownerId', auth.appUser._id))
      .collect();
  },
});

/**
 * Fetches course + ordered chapters + lessons with strict Freemium / Subscription / RBAC gating.
 * Locked lessons NEVER return videoUrl, codeSnippet, exercise solutions, or downloadable resource URLs.
 */
export const getBySlugWithCurriculum = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const course = await ctx.db
      .query('courses')
      .withIndex('by_slug', (q) => q.eq('slug', args.slug))
      .unique();

    if (!course) {
      return null;
    }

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
    const chapters = await ctx.db
      .query('chapters')
      .withIndex('by_course_order', (q) => q.eq('courseId', course._id))
      .collect();

    const chaptersWithLessons = await Promise.all(
      chapters.map(async (chapter) => {
        const lessons = await ctx.db
          .query('lessons')
          .withIndex('by_chapter_order', (q) => q.eq('chapterId', chapter._id))
          .collect();

        return {
          ...chapter,
          lessons: lessons.map((lesson) => {
            const unlocked = canViewLessonWithAccess({
              course,
              lesson,
              hasFullAccess: access.hasFullAccess,
              isAuthenticated: Boolean(auth),
            });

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
                : 'Contenu réservé aux membres disposant d’un accès actif.',
              contentMarkdown: unlocked ? lesson.contentMarkdown : undefined,
              contentBlocksJson: unlocked ? lesson.contentBlocksJson : undefined,
              videoFileName: unlocked ? lesson.videoFileName : undefined,
              videoUrl: unlocked ? lesson.videoUrl : undefined,
              videoSourceType: unlocked ? lesson.videoSourceType : undefined,
              codeLanguage: unlocked ? lesson.codeLanguage : undefined,
              codeSnippet: unlocked ? lesson.codeSnippet : undefined,
              sandboxUrl: unlocked ? lesson.sandboxUrl : undefined,
              keyTakeaway: unlocked ? lesson.keyTakeaway : undefined,
              exercise: unlocked ? lesson.exercise : undefined,
              resources: access.canDownloadResources
                ? lesson.resources
                : lesson.resources?.map((r) => ({
                    id: r.id,
                    title: r.title,
                    fileName: r.fileName,
                    type: r.type,
                    size: r.size,
                    locked: true,
                  })),
            };
          }),
        };
      })
    );

    const enrollment = auth
      ? await ctx.db
          .query('enrollments')
          .withIndex('by_user_course', (q) =>
            q.eq('userId', auth.appUser._id).eq('courseId', course._id)
          )
          .unique()
      : null;

    return {
      course,
      chapters: chaptersWithLessons,
      access: {
        hasFullAccess: access.hasFullAccess,
        canAccessQuiz: access.canAccessQuiz,
        canDownloadResources: access.canDownloadResources,
        canEarnXp: access.canEarnXp,
      },
      enrollment,
    };
  },
});

export const create = mutation({
  args: {
    title: v.string(),
    subtitle: v.string(),
    kind: v.optional(courseKindValidator),
    categoryId: v.optional(v.id('categories')),
    domain: v.string(),
    technology: v.string(),
    level: courseLevelValidator,
    format: courseFormatValidator,
    accessType: v.optional(accessTypeValidator),
    lifetimePriceFcfa: v.number(),
    prerequisites: v.optional(v.string()),
    objectives: v.optional(v.array(v.string())),
    tags: v.optional(v.array(v.string())),
    ueCode: v.optional(v.string()),
    semester: v.optional(v.string()),
    credits: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const auth = await requirePermission(ctx, 'course:create');
    const title = args.title.trim();
    if (!title) {
      throwAppError('VALIDATION_ERROR', 'Le titre de la formation est requis.');
    }

    const price = Math.max(0, Math.round(args.lifetimePriceFcfa));
    const accessType = args.accessType ?? (price === 0 ? 'free' : 'freemium');
    const now = Date.now();
    const baseSlug = slugifyTitle(title);
    const existingSlug = await ctx.db
      .query('courses')
      .withIndex('by_slug', (q) => q.eq('slug', baseSlug))
      .unique();
    const slug = existingSlug ? `${baseSlug}-${String(now).slice(-4)}` : baseSlug;

    const courseId = await ctx.db.insert('courses', {
      slug,
      kind: args.kind ?? 'training',
      title,
      subtitle: args.subtitle.trim() || 'Nouveau cours sur Learnity.',
      categoryId: args.categoryId,
      domain: args.domain.trim(),
      technology: args.technology.trim(),
      level: args.level,
      format: args.format,
      status: 'Brouillon',
      accessType,
      isNew: true,
      lifetimePriceFcfa: price,
      accentVariant:
        args.domain === 'IA'
          ? 'dark'
          : args.domain === 'Web design'
            ? 'yellow'
            : args.domain === 'E-commerce'
              ? 'peach'
              : 'orange',
      iconText: args.domain === 'IA' ? 'AI' : '</>',
      prerequisites: args.prerequisites?.trim() || 'Aucun prérequis.',
      objectives: args.objectives ?? ['Comprendre les fondamentaux', 'Réaliser un projet concret'],
      tags: args.tags ?? [args.technology.toLowerCase()],
      ownerId: auth.appUser._id,
      ueCode: args.ueCode?.trim().toUpperCase(),
      semester: args.semester?.trim(),
      credits: args.credits,
      examPrepReady: false,
      lessonCount: 0,
      quizCount: 0,
      hasFinalTest: false,
      totalDuration: '0 h 00',
      createdAt: now,
      updatedAt: now,
    });

    return { courseId, slug };
  },
});

export const update = mutation({
  args: {
    courseId: v.id('courses'),
    title: v.optional(v.string()),
    subtitle: v.optional(v.string()),
    categoryId: v.optional(v.id('categories')),
    domain: v.optional(v.string()),
    technology: v.optional(v.string()),
    level: v.optional(courseLevelValidator),
    format: v.optional(courseFormatValidator),
    prerequisites: v.optional(v.string()),
    objectives: v.optional(v.array(v.string())),
    tags: v.optional(v.array(v.string())),
    totalDuration: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { course } = await requireCourseManager(ctx, args.courseId, 'course:update');
    await ctx.db.patch(course._id, {
      ...(args.title?.trim() ? { title: args.title.trim() } : {}),
      ...(args.subtitle !== undefined ? { subtitle: args.subtitle.trim() } : {}),
      ...(args.categoryId !== undefined ? { categoryId: args.categoryId } : {}),
      ...(args.domain?.trim() ? { domain: args.domain.trim() } : {}),
      ...(args.technology?.trim() ? { technology: args.technology.trim() } : {}),
      ...(args.level !== undefined ? { level: args.level } : {}),
      ...(args.format !== undefined ? { format: args.format } : {}),
      ...(args.prerequisites !== undefined ? { prerequisites: args.prerequisites.trim() } : {}),
      ...(args.objectives !== undefined ? { objectives: args.objectives } : {}),
      ...(args.tags !== undefined ? { tags: args.tags } : {}),
      ...(args.totalDuration !== undefined ? { totalDuration: args.totalDuration.trim() } : {}),
      updatedAt: Date.now(),
    });
    return course._id;
  },
});

export const setPricingAndAccess = mutation({
  args: {
    courseId: v.id('courses'),
    accessType: accessTypeValidator,
    lifetimePriceFcfa: v.number(),
  },
  handler: async (ctx, args) => {
    const { course } = await requireCourseManager(ctx, args.courseId, 'course:pricing');
    const safePrice = args.accessType === 'free' ? 0 : Math.max(0, Math.round(args.lifetimePriceFcfa));
    await ctx.db.patch(course._id, {
      accessType: args.accessType,
      lifetimePriceFcfa: safePrice,
      updatedAt: Date.now(),
    });
    return { courseId: course._id, accessType: args.accessType, lifetimePriceFcfa: safePrice };
  },
});

export const setPublishStatus = mutation({
  args: {
    courseId: v.id('courses'),
    status: courseStatusValidator,
  },
  handler: async (ctx, args) => {
    const permission =
      args.status === 'Archivé' ? 'course:archive' : 'course:publish';
    const { course } = await requireCourseManager(ctx, args.courseId, permission);
    const now = Date.now();
    await ctx.db.patch(course._id, {
      status: args.status,
      ...(args.status === 'Publié' && !course.publishedAt ? { publishedAt: now } : {}),
      ...(args.status === 'Archivé' ? { archivedAt: now } : {}),
      updatedAt: now,
    });
    return { courseId: course._id, status: args.status };
  },
});

export const remove = mutation({
  args: { courseId: v.id('courses') },
  handler: async (ctx, args) => {
    const { course } = await requireCourseManager(ctx, args.courseId, 'course:delete');
    const chapters = await ctx.db
      .query('chapters')
      .withIndex('by_course', (q) => q.eq('courseId', course._id))
      .collect();
    const lessons = await ctx.db
      .query('lessons')
      .withIndex('by_course', (q) => q.eq('courseId', course._id))
      .collect();
    const questions = await ctx.db
      .query('questions')
      .withIndex('by_course', (q) => q.eq('courseId', course._id))
      .collect();
    const quizzes = await ctx.db
      .query('quizzes')
      .withIndex('by_course', (q) => q.eq('courseId', course._id))
      .collect();
    const aiQuizDrafts = await ctx.db
      .query('aiQuizDrafts')
      .withIndex('by_course', (q) => q.eq('courseId', course._id))
      .collect();
    for (const question of questions) await ctx.db.delete('questions', question._id);
    for (const quiz of quizzes) await ctx.db.delete('quizzes', quiz._id);
    for (const draft of aiQuizDrafts) await ctx.db.delete('aiQuizDrafts', draft._id);
    for (const lesson of lessons) await ctx.db.delete('lessons', lesson._id);
    for (const chapter of chapters) await ctx.db.delete('chapters', chapter._id);
    await ctx.db.delete('courses', course._id);
    return { deleted: true };
  },
});
