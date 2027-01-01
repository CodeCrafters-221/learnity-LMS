/**
 * pdfImport.ts
 *
 * Public Convex mutations/queries for the PDF import workflow.
 * The route handler calls these via fetchAuthMutation/fetchAuthQuery
 * so they must be public (not internal) — RBAC is enforced inside each handler.
 */
import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { mutation, query } from './_generated/server';
import {
  canAuthAccessUnchk,
  canViewLessonWithAccess,
  evaluateCourseAccess,
  getOptionalAuthUser,
  isAdminRole,
  requirePermission,
} from './lib/rbac';
import { throwAppError } from './lib/errors';
import { isStaffRole } from '../lib/core/rbac';
import {
  courseFormatValidator,
  courseKindValidator,
  courseLevelValidator,
  courseStatusValidator,
} from './schema';

// ─── Shared sub-validators ────────────────────────────────────────────────────

const resourceValidator = v.object({
  id: v.string(),
  title: v.string(),
  fileName: v.string(),
  type: v.union(v.literal('pdf'), v.literal('zip'), v.literal('code')),
  size: v.string(),
  fileUrl: v.optional(v.string()),
  storageId: v.optional(v.id('_storage')),
  sourceType: v.optional(v.union(v.literal('upload'), v.literal('url'))),
});

const exerciseValidator = v.object({
  prompt: v.string(),
  hint: v.string(),
  solutionCode: v.string(),
});

const questionChoiceValidator = v.object({
  id: v.string(),
  label: v.string(),
  text: v.string(),
});

const quizQuestionValidator = v.object({
  tempId: v.string(),
  order: v.number(),
  prompt: v.string(),
  code: v.optional(v.string()),
  type: v.union(v.literal('single'), v.literal('multiple'), v.literal('boolean')),
  choices: v.array(questionChoiceValidator),
  correctChoiceIds: v.array(v.string()),
  explanation: v.string(),
  hint: v.optional(v.string()),
  chapterTitle: v.optional(v.string()),
});

const lessonInputValidator = v.object({
  tempId: v.string(),
  title: v.string(),
  type: v.union(v.literal('Vidéo'), v.literal('Texte'), v.literal('Quiz')),
  duration: v.string(),
  previewRank: v.union(v.number(), v.null()),
  xpReward: v.number(),
  summary: v.string(),
  contentMarkdown: v.optional(v.string()),
  contentBlocksJson: v.optional(v.string()),
  codeLanguage: v.optional(v.string()),
  codeSnippet: v.optional(v.string()),
  keyTakeaway: v.optional(v.string()),
  exercise: v.optional(exerciseValidator),
  resources: v.optional(v.array(resourceValidator)),
  isQuizLesson: v.optional(v.boolean()),
});

const chapterInputValidator = v.object({
  tempId: v.string(),
  order: v.number(),
  title: v.string(),
  description: v.optional(v.string()),
  lessons: v.array(lessonInputValidator),
  quiz: v.optional(
    v.object({
      tempId: v.string(),
      title: v.string(),
      isFinalTest: v.boolean(),
      durationSeconds: v.number(),
      passScorePercent: v.number(),
      xpReward: v.number(),
      questions: v.array(quizQuestionValidator),
    })
  ),
});

const courseMetaValidator = v.object({
  existingCourseId: v.optional(v.id('courses')),
  title: v.optional(v.string()),
  subtitle: v.optional(v.string()),
  kind: v.optional(courseKindValidator),
  domain: v.optional(v.string()),
  technology: v.optional(v.string()),
  level: v.optional(courseLevelValidator),
  format: v.optional(courseFormatValidator),
  status: v.optional(courseStatusValidator),
  lifetimePriceFcfa: v.optional(v.number()),
  accentVariant: v.optional(
    v.union(
      v.literal('dark'),
      v.literal('orange'),
      v.literal('cream'),
      v.literal('yellow'),
      v.literal('peach')
    )
  ),
  iconText: v.optional(v.string()),
  coverColor: v.optional(v.string()),
  coverImageUrl: v.optional(v.string()),
  coverImageStorageId: v.optional(v.id('_storage')),
  prerequisites: v.optional(v.string()),
  objectives: v.optional(v.array(v.string())),
  tags: v.optional(v.array(v.string())),
  totalDuration: v.optional(v.string()),
  ownerId: v.id('users'),
  ueCode: v.optional(v.string()),
  semester: v.optional(v.string()),
  credits: v.optional(v.number()),
  examPrepReady: v.optional(v.boolean()),
  slug: v.optional(v.string()),
});

// ─── Shared helpers ───────────────────────────────────────────────────────────

const SYNTHETIC_PDF_NAME_RE = /^support-cours-[a-z0-9]{8}\.pdf$/i;

function isRealFileName(name: string | undefined | null): name is string {
  const trimmed = (name ?? '').trim();
  return Boolean(trimmed) && !SYNTHETIC_PDF_NAME_RE.test(trimmed);
}

/**
 * Records the original filename for a Convex _storage object so that
 * unattached or legacy PDFs remain recognizable in the admin UI.
 */
export const recordStoredFile = mutation({
  args: {
    storageId: v.id('_storage'),
    originalFileName: v.string(),
    contentType: v.optional(v.string()),
    sizeBytes: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requirePermission(ctx, 'lesson:manage');
    const cleanName = args.originalFileName.trim();
    if (!cleanName) return null;

    const existing = await ctx.db
      .query('storedFiles')
      .withIndex('by_storage_id', (q) => q.eq('storageId', args.storageId))
      .first();

    if (existing) {
      if (isRealFileName(cleanName) && !isRealFileName(existing.originalFileName)) {
        await ctx.db.patch(existing._id, {
          originalFileName: cleanName,
          contentType: args.contentType ?? existing.contentType,
          sizeBytes: args.sizeBytes ?? existing.sizeBytes,
        });
      }
      return null;
    }

    await ctx.db.insert('storedFiles', {
      storageId: args.storageId,
      originalFileName: cleanName,
      contentType: args.contentType,
      sizeBytes: args.sizeBytes,
      uploadedBy: user.appUser._id,
      createdAt: Date.now(),
    });
    return null;
  },
});

// ─── importCoursePublic ───────────────────────────────────────────────────────

/**
 * Writes a full PDF-imported course (or appends chapters to an existing one)
 * directly into native Convex tables: courses / chapters / lessons / quizzes / questions.
 * RBAC: requires course:create permission (Admin / SuperAdmin / Instructor).
 */
export const importCoursePublic = mutation({
  args: {
    meta: courseMetaValidator,
    chapters: v.array(chapterInputValidator),
  },
  handler: async (ctx, args) => {
    const auth = await requirePermission(ctx, 'course:create');

    const now = Date.now();

    // ── 1. Resolve or create the course ──────────────────────────────────────
    let courseId!: Id<'courses'>;
    let slug!: string;
    let appendedToExisting = false;
    let existingChapterCount = 0;

    if (args.meta.existingCourseId) {
      const existing = await ctx.db.get(args.meta.existingCourseId);
      if (!existing) throwAppError('NOT_FOUND', 'Le cours Convex cible est introuvable.');
      if (!isAdminRole(auth.role) && existing.ownerId !== auth.appUser._id) {
        throwAppError(
          'FORBIDDEN',
          "Un formateur ne peut importer des chapitres que dans les formations dont il est propriétaire."
        );
      }

      courseId = existing._id;
      slug = existing.slug;
      appendedToExisting = true;

      const existingChapters = await ctx.db
        .query('chapters')
        .withIndex('by_course', (q) => q.eq('courseId', existing._id))
        .collect();
      existingChapterCount = existingChapters.length;

      await ctx.db.patch(existing._id, {
        objectives: Array.from(
          new Set([...existing.objectives, ...(args.meta.objectives ?? [])])
        ).slice(0, 12),
        tags: Array.from(
          new Set([...existing.tags, ...(args.meta.tags ?? [])])
        ).slice(0, 12),
        updatedAt: now,
      });
    } else {
      const rawSlug =
        args.meta.slug ??
        (args.meta.title ?? 'cours-pdf')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
      slug = `${rawSlug}-${String(now).slice(-4)}`;

      const domainName = (args.meta.domain ?? 'Développement web').trim();
      const matchedCategory = await ctx.db
        .query('categories')
        .withIndex('by_domain', (q) => q.eq('domain', domainName))
        .first();
      const normalizedUe = args.meta.ueCode?.trim().toUpperCase();
      const matchedUe = normalizedUe
        ? await ctx.db
            .query('ues')
            .withIndex('by_code', (q) => q.eq('code', normalizedUe))
            .unique()
        : null;

      courseId = await ctx.db.insert('courses', {
        slug,
        kind: args.meta.kind ?? 'training',
        title: (args.meta.title ?? 'Cours PDF').trim(),
        subtitle: (args.meta.subtitle ?? 'Cours importé depuis un PDF.').trim(),
        categoryId: matchedCategory?._id,
        domain: domainName,
        technology: (args.meta.technology ?? 'HTML & CSS').trim(),
        level: args.meta.level ?? 'Débutant',
        format: args.meta.format ?? 'Texte',
        status: args.meta.status ?? 'Brouillon',
        isAvailable: true,
        accessType:
          (args.meta.kind ?? 'training') === 'reinforcement'
            ? 'premium'
            : (args.meta.lifetimePriceFcfa ?? 0) === 0
              ? 'free'
              : 'freemium',
        isNew: true,
        lifetimePriceFcfa: args.meta.lifetimePriceFcfa ?? 0,
        accentVariant: args.meta.accentVariant ?? 'orange',
        iconText: args.meta.iconText ?? '</>',
        coverColor: args.meta.coverColor,
        coverImageUrl: args.meta.coverImageUrl,
        coverImageStorageId: args.meta.coverImageStorageId,
        prerequisites: args.meta.prerequisites ?? 'Aucun prérequis.',
        objectives: args.meta.objectives ?? ['Maîtriser les notions clés du cours.'],
        tags: args.meta.tags ?? ['cours', 'pdf'],
        ownerId: isAdminRole(auth.role) ? args.meta.ownerId : auth.appUser._id,
        filiereId: matchedUe?.filiereId,
        semesterId: matchedUe?.semesterId,
        ueId: matchedUe?._id,
        ueCode: normalizedUe,
        semester: args.meta.semester,
        credits: args.meta.credits,
        examPrepReady: args.meta.examPrepReady,
        lessonCount: 0,
        quizCount: 0,
        hasFinalTest: false,
        totalDuration: args.meta.totalDuration ?? '0 h 00',
        createdAt: now,
        updatedAt: now,
      });
    }

    // ── 2. Insert chapters, lessons, quizzes ──────────────────────────────────
    let totalLessons = 0;
    let totalQuizzes = 0;
    let globalLessonOrder = 0;
    let pdfAttached = false;

    for (const chInput of args.chapters) {
      const chapterId = await ctx.db.insert('chapters', {
        courseId,
        order: existingChapterCount + chInput.order,
        title: chInput.title,
        description: chInput.description,
        isPublished: true,
        createdAt: now,
        updatedAt: now,
      });

      // Insert quiz first so the quiz lesson can reference it
      let quizConvexId: Id<'quizzes'> | undefined;
      if (chInput.quiz) {
        const q = chInput.quiz;
        quizConvexId = await ctx.db.insert('quizzes', {
          courseId,
          chapterId: q.isFinalTest ? undefined : chapterId,
          chapterTitle: q.isFinalTest ? 'Tous les chapitres' : chInput.title,
          title: q.title,
          courseLabel: args.meta.title ?? 'Cours',
          durationSeconds: Math.max(60, q.durationSeconds),
          passScorePercent: Math.min(100, Math.max(10, q.passScorePercent)),
          xpReward: Math.max(10, q.xpReward),
          isFinalTest: q.isFinalTest,
          isFreePreview: false,
          isPublished: true,
          createdBy: args.meta.ownerId,
          createdAt: now,
          updatedAt: now,
        });
        totalQuizzes += 1;

        for (const qn of q.questions) {
          await ctx.db.insert('questions', {
            quizId: quizConvexId,
            courseId,
            order: qn.order,
            prompt: qn.prompt,
            code: qn.code,
            type: qn.type,
            choices: qn.choices,
            correctChoiceIds: qn.correctChoiceIds,
            explanation: qn.explanation,
            hint: qn.hint,
            chapterTitle: qn.chapterTitle ?? chInput.title,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      // Insert lessons
      for (const lesInput of chInput.lessons) {
        globalLessonOrder += 1;

        const resources =
          !pdfAttached && lesInput.resources && lesInput.resources.length > 0
            ? lesInput.resources
            : undefined;
        if (resources) {
          pdfAttached = true;
          for (const r of resources) {
            if (r.storageId && isRealFileName(r.fileName)) {
              const existingMeta = await ctx.db
                .query('storedFiles')
                .withIndex('by_storage_id', (q) => q.eq('storageId', r.storageId!))
                .first();
              if (!existingMeta) {
                await ctx.db.insert('storedFiles', {
                  storageId: r.storageId,
                  originalFileName: r.fileName.trim(),
                  contentType: r.type === 'pdf' ? 'application/pdf' : undefined,
                  uploadedBy: args.meta.ownerId,
                  createdAt: now,
                });
              }
            }
          }
        }

        await ctx.db.insert('lessons', {
          courseId,
          chapterId,
          order: globalLessonOrder,
          title: lesInput.title,
          type: lesInput.type,
          duration: lesInput.duration,
          previewRank: lesInput.previewRank,
          isFreePreview: lesInput.previewRank === 1,
          xpReward: lesInput.xpReward,
          summary: lesInput.summary,
          contentMarkdown: lesInput.contentMarkdown,
          contentBlocksJson: lesInput.contentBlocksJson,
          codeLanguage: lesInput.codeLanguage,
          codeSnippet: lesInput.codeSnippet,
          keyTakeaway: lesInput.keyTakeaway,
          exercise: lesInput.exercise,
          resources,
          quizId: lesInput.isQuizLesson ? quizConvexId : undefined,
          createdAt: now,
          updatedAt: now,
        });
        totalLessons += 1;
      }
    }

    // ── 3. Recompute course counts ────────────────────────────────────────────
    const allLessons = await ctx.db
      .query('lessons')
      .withIndex('by_course', (q) => q.eq('courseId', courseId))
      .collect();
    const allQuizzes = await ctx.db
      .query('quizzes')
      .withIndex('by_course', (q) => q.eq('courseId', courseId))
      .collect();

    await ctx.db.patch(courseId, {
      lessonCount: allLessons.length,
      quizCount: allQuizzes.length,
      hasFinalTest: allQuizzes.some((q) => q.isFinalTest),
      updatedAt: now,
    });

    return {
      courseId,
      slug,
      chaptersCount: args.chapters.length,
      lessonsCount: totalLessons,
      quizzesCount: totalQuizzes,
      appendedToExisting,
    };
  },
});

// ─── listCoursesForState ──────────────────────────────────────────────────────

/**
 * Returns all courses with their chapters and lessons for the Next.js /api/state hydration.
 * Staff see all statuses. Public sees only 'Publié'.
 * This replaces the courseCatalog blob-JSON approach with native table reads.
 */
export const listCoursesForState = query({
  args: { isStaff: v.optional(v.boolean()) },
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    const effectiveIsStaff = Boolean(auth && isStaffRole(auth.role));
    const allowUnchk = canAuthAccessUnchk(auth);

    const allCourses = effectiveIsStaff
      ? await ctx.db.query('courses').collect()
      : await ctx.db
          .query('courses')
          .withIndex('by_status', (q) => q.eq('status', 'Publié'))
          .collect();

    const courses = allowUnchk
      ? allCourses
      : allCourses.filter((c) => c.kind !== 'reinforcement');

    return Promise.all(
      courses.map(async (course) => {
        const access = effectiveIsStaff
          ? { hasFullAccess: true, canDownloadResources: true }
          : await evaluateCourseAccess(ctx, auth, course);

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

            const resolvedLessons = await Promise.all(
              lessons.map(async (l) => {
                const canView =
                  effectiveIsStaff ||
                  canViewLessonWithAccess({
                    course,
                    lesson: l,
                    hasFullAccess: access.hasFullAccess,
                    isAuthenticated: Boolean(auth),
                  });

                const canDownload =
                  effectiveIsStaff ||
                  access.canDownloadResources ||
                  l.previewRank === 1;

                const resolvedResources =
                  canView && l.resources
                    ? await Promise.all(
                        l.resources.map(async (r) => {
                          if (!canDownload) {
                            return { ...r, fileUrl: undefined, storageId: undefined };
                          }
                          if (!r.storageId) return r;
                          const liveUrl = await ctx.storage.getUrl(r.storageId);
                          return {
                            ...r,
                            fileUrl: liveUrl ?? r.fileUrl,
                          };
                        })
                      )
                    : undefined;

                const safeExercise =
                  canView && l.exercise
                    ? effectiveIsStaff
                      ? l.exercise
                      : { ...l.exercise, solutionCode: '' }
                    : undefined;

                return {
                  id: l._id.toString(),
                  chapterId: chapter._id.toString(),
                  order: l.order,
                  title: l.title,
                  type: l.type,
                  duration: l.duration,
                  previewRank: l.previewRank,
                  xpReward: l.xpReward,
                  summary: canView ? l.summary : '',
                  contentMarkdown: canView ? l.contentMarkdown : undefined,
                  contentBlocksJson: canView ? l.contentBlocksJson : undefined,
                  codeLanguage: l.codeLanguage,
                  codeSnippet: canView ? l.codeSnippet : undefined,
                  keyTakeaway: canView ? l.keyTakeaway : undefined,
                  exercise: safeExercise,
                  resources: resolvedResources,
                  quizId: l.quizId?.toString(),
                };
              })
            );

            return {
              id: chapter._id.toString(),
              courseId: course._id.toString(),
              order: chapter.order,
              title: chapter.title,
              description: chapter.description,
              lessons: resolvedLessons,
            };
          })
        );

        const resolvedCoverImageUrl = course.coverImageStorageId
          ? ((await ctx.storage.getUrl(course.coverImageStorageId)) ??
            course.coverImageUrl ??
            null)
          : (course.coverImageUrl ?? null);

        return {
          id: course._id.toString(),
          slug: course.slug,
          kind: course.kind,
          title: course.title,
          subtitle: course.subtitle,
          domain: course.domain,
          technology: course.technology,
          level: course.level,
          format: course.format,
          status: course.status,
          isAvailable: course.isAvailable ?? true,
          showOnLanding: course.showOnLanding,
          isNew: course.isNew,
          lessonCount: course.lessonCount,
          quizCount: course.quizCount,
          hasFinalTest: course.hasFinalTest,
          totalDuration: course.totalDuration,
          lifetimePriceFcfa: course.lifetimePriceFcfa,
          accentVariant: course.accentVariant,
          iconText: course.iconText,
          coverColor: course.coverColor ?? null,
          coverImageUrl: resolvedCoverImageUrl,
          coverImageStorageId: course.coverImageStorageId?.toString() ?? null,
          prerequisites: course.prerequisites,
          objectives: course.objectives,
          tags: course.tags,
          ownerId: course.ownerId.toString(),
          ueCode: course.ueCode,
          semester: course.semester,
          credits: course.credits,
          examPrepReady: course.examPrepReady,
          chapters: chaptersWithLessons,
        };
      })
    );
  },
});

// ─── listStoredPdfsPublic ─────────────────────────────────────────────────────

/**
 * Returns all PDF resources stored in Convex _storage (*.convex.cloud URLs).
 * Used by the "PDF dans Convex" tab — always fresh, no TTL cache.
 */
export const listStoredPdfsPublic = query({
  args: { isStaff: v.optional(v.boolean()) },
  returns: v.array(
    v.object({
      storageId: v.optional(v.string()),
      fileUrl: v.string(),
      fileName: v.string(),
      size: v.string(),
      title: v.string(),
      courseId: v.string(),
      courseTitle: v.string(),
    })
  ),
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth || !isStaffRole(auth.role)) return [];

    const allLessons = await ctx.db.query('lessons').collect();
    const storedMetaRows = await ctx.db.query('storedFiles').collect();
    const storedNameById = new Map<string, string>();
    for (const meta of storedMetaRows) {
      if (isRealFileName(meta.originalFileName)) {
        storedNameById.set(meta.storageId.toString(), meta.originalFileName.trim());
      }
    }

    const seen = new Set<string>();
    const pdfs: {
      storageId?: string;
      fileUrl: string;
      fileName: string;
      size: string;
      title: string;
      courseId: string;
      courseTitle: string;
    }[] = [];

    const courseTitleCache = new Map<string, string>();

    for (const lesson of allLessons) {
      if (!lesson.resources) continue;
      for (const r of lesson.resources) {
        if (r.type !== 'pdf' || seen.has(r.fileUrl ?? '')) continue;

        // If a storageId is recorded, verify the file still exists in _storage.
        // getUrl returns null when the object has been deleted.
        if (r.storageId) {
          const liveUrl = await ctx.storage.getUrl(r.storageId);
          if (!liveUrl) continue; // file no longer in _storage — skip it
          // Use the fresh signed URL so the caller gets a working link.
          const sid = r.storageId.toString();
          const key = sid || liveUrl;
          if (seen.has(key)) continue;
          seen.add(key);

          const cidStr = lesson.courseId.toString();
          if (!courseTitleCache.has(cidStr)) {
            const course = await ctx.db.get(lesson.courseId);
            courseTitleCache.set(cidStr, course?.title ?? '');
          }

          const resolvedName = isRealFileName(r.fileName)
            ? r.fileName.trim()
            : (storedNameById.get(sid) ?? r.fileName);

          pdfs.push({
            storageId: sid,
            fileUrl: liveUrl,
            fileName: resolvedName,
            size: r.size,
            title: r.title,
            courseId: cidStr,
            courseTitle: courseTitleCache.get(cidStr) ?? '',
          });
          continue;
        }

        // Legacy resources without a storageId: keep only Convex-hosted URLs.
        // Try to extract the storageId from the URL path so we can refresh it.
        if (!r.fileUrl) continue;
        let legacyStorageId: string | null = null;
        try {
          const u = new URL(r.fileUrl);
          if (
            u.protocol !== 'https:' ||
            (!u.hostname.endsWith('.convex.cloud') &&
              !u.hostname.endsWith('.convex.site'))
          ) {
            continue;
          }
          // Convex storage URLs look like:
          //   https://<dep>.convex.cloud/api/storage/<storageId>
          // Extract the last path segment as a potential storageId.
          const segments = u.pathname.split('/').filter(Boolean);
          const candidate = segments[segments.length - 1];
          if (candidate && candidate.length > 10) {
            legacyStorageId = candidate;
          }
        } catch {
          continue;
        }

        // If we can extract a storageId, verify the file is still alive and
        // return a fresh signed URL instead of the potentially-expired stored one.
        if (legacyStorageId) {
          let liveUrl: string | null = null;
          try {
            liveUrl = await ctx.storage.getUrl(legacyStorageId as never);
          } catch {
            liveUrl = null;
          }
          if (!liveUrl) continue; // file deleted or id wrong — skip

          const key = legacyStorageId;
          if (seen.has(key)) continue;
          seen.add(key);

          const cidStr = lesson.courseId.toString();
          if (!courseTitleCache.has(cidStr)) {
            const course = await ctx.db.get(lesson.courseId);
            courseTitleCache.set(cidStr, course?.title ?? '');
          }

          const resolvedName = isRealFileName(r.fileName)
            ? r.fileName.trim()
            : (storedNameById.get(legacyStorageId) ?? r.fileName);

          pdfs.push({
            storageId: legacyStorageId,
            fileUrl: liveUrl,
            fileName: resolvedName,
            size: r.size,
            title: r.title,
            courseId: cidStr,
            courseTitle: courseTitleCache.get(cidStr) ?? '',
          });
          continue;
        }

        seen.add(r.fileUrl);

        const cidStr = lesson.courseId.toString();
        if (!courseTitleCache.has(cidStr)) {
          const course = await ctx.db.get(lesson.courseId);
          courseTitleCache.set(cidStr, course?.title ?? '');
        }

        pdfs.push({
          fileUrl: r.fileUrl,
          fileName: r.fileName,
          size: r.size,
          title: r.title,
          courseId: cidStr,
          courseTitle: courseTitleCache.get(cidStr) ?? '',
        });
      }
    }

    return pdfs;
  },
});

// ─── listRawStoragePdfs ───────────────────────────────────────────────────────

/**
 * Reads _storage directly and returns every PDF file, regardless of whether
 * it has been attached to a lesson yet. Resolves real filenames from
 * storedFiles, lessons.resources, and legacy courseCatalog payloads.
 */
export const listRawStoragePdfs = query({
  args: { isStaff: v.optional(v.boolean()) },
  returns: v.array(
    v.object({
      storageId: v.string(),
      fileUrl: v.string(),
      fileName: v.union(v.string(), v.null()),
      title: v.union(v.string(), v.null()),
      courseTitle: v.union(v.string(), v.null()),
      size: v.string(),
      createdAt: v.number(),
    })
  ),
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth || !isStaffRole(auth.role)) return [];

    // _storage is a system table — read PDF entries
    const files = await ctx.db.system.query('_storage').collect();
    const pdfStorageFiles = files.filter((f) => f.contentType === 'application/pdf');
    if (pdfStorageFiles.length === 0) return [];

    // 1. Metadata table (primary source of truth for original filenames)
    const metaById = new Map<string, string>();
    const storedMetaRows = await ctx.db.query('storedFiles').collect();
    for (const meta of storedMetaRows) {
      if (isRealFileName(meta.originalFileName)) {
        metaById.set(meta.storageId.toString(), meta.originalFileName.trim());
      }
    }

    // 2. Fallback: existing lessons.resources (in case metadata wasn't recorded)
    const lessonMetaById = new Map<
      string,
      { fileName: string; title: string; courseId: Id<'courses'> }
    >();
    const allLessons = await ctx.db.query('lessons').collect();
    for (const lesson of allLessons) {
      if (!lesson.resources) continue;
      for (const r of lesson.resources) {
        if (r.type !== 'pdf' || !isRealFileName(r.fileName)) continue;
        let sid = r.storageId?.toString() ?? '';
        if (!sid && r.fileUrl) {
          try {
            const u = new URL(r.fileUrl);
            const segs = u.pathname.split('/').filter(Boolean);
            const candidate = segs[segs.length - 1];
            if (candidate && candidate.length > 10) sid = candidate;
          } catch {
            // ignore invalid URL
          }
        }
        if (sid && !lessonMetaById.has(sid)) {
          lessonMetaById.set(sid, {
            fileName: r.fileName.trim(),
            title: r.title,
            courseId: lesson.courseId,
          });
        }
      }
    }

    // 3. Fallback: legacy courseCatalog JSON payloads
    const catalogMetaById = new Map<
      string,
      { fileName: string; title: string; courseTitle: string }
    >();
    const missingIds = pdfStorageFiles
      .map((f) => f._id.toString())
      .filter((sid) => !metaById.has(sid) && !lessonMetaById.has(sid));

    if (missingIds.length > 0) {
      const catalogRows = await ctx.db.query('courseCatalog').collect();
      for (const row of catalogRows) {
        if (!row.payloadJson) continue;
        const hits = missingIds.filter((sid) => row.payloadJson.includes(sid));
        if (hits.length === 0) continue;
        try {
          const parsed = JSON.parse(row.payloadJson) as {
            title?: string;
            chapters?: {
              lessons?: {
                resources?: {
                  type?: string;
                  fileName?: string;
                  title?: string;
                  storageId?: string;
                  fileUrl?: string;
                }[];
              }[];
            }[];
          };
          const courseTitle = parsed.title ?? '';
          for (const ch of parsed.chapters ?? []) {
            for (const les of ch.lessons ?? []) {
              for (const r of les.resources ?? []) {
                if (r.type !== 'pdf' || !isRealFileName(r.fileName)) continue;
                for (const sid of hits) {
                  if (
                    (r.storageId === sid || (r.fileUrl && r.fileUrl.includes(sid))) &&
                    !catalogMetaById.has(sid)
                  ) {
                    catalogMetaById.set(sid, {
                      fileName: r.fileName.trim(),
                      title: r.title ?? r.fileName.trim(),
                      courseTitle,
                    });
                  }
                }
              }
            }
          }
        } catch {
          // ignore malformed catalog payload
        }
      }
    }

    const courseTitleCache = new Map<string, string>();
    const pdfs = [];
    for (const file of pdfStorageFiles) {
      const url = await ctx.storage.getUrl(file._id);
      if (!url) continue;
      const sid = file._id.toString();
      const lessonMeta = lessonMetaById.get(sid);
      const catalogMeta = catalogMetaById.get(sid);
      const resolvedFileName =
        metaById.get(sid) ?? lessonMeta?.fileName ?? catalogMeta?.fileName ?? null;

      let courseTitle: string | null = null;
      if (lessonMeta) {
        const cidStr = lessonMeta.courseId.toString();
        if (!courseTitleCache.has(cidStr)) {
          const course = await ctx.db.get(lessonMeta.courseId);
          courseTitleCache.set(cidStr, course?.title ?? '');
        }
        courseTitle = courseTitleCache.get(cidStr) || null;
      } else if (catalogMeta?.courseTitle) {
        courseTitle = catalogMeta.courseTitle;
      }

      pdfs.push({
        storageId: sid,
        fileUrl: url,
        fileName: resolvedFileName,
        title: lessonMeta?.title ?? catalogMeta?.title ?? resolvedFileName,
        courseTitle,
        size: `${(file.size / (1024 * 1024)).toFixed(2)} Mo`,
        createdAt: file._creationTime,
      });
    }

    return pdfs;
  },
});
