import { NextRequest, NextResponse } from 'next/server';
import {
  recomputeCourseCounts,
  slugifyCourseTitle,
  validateHttpUrl,
} from '@/lib/core/admin';
import {
  formatSessionDateLabel,
  formatSessionTimeLabel,
} from '@/lib/core/live-sessions';
import { validateVideoUrl } from '@/lib/core/video';
import { validateResourceUrl } from '@/lib/core/resource';
import { processPaymentWebhook } from '@/lib/core/payment';
import {
  hasPermission,
  isStaffRole,
  normalizeRole,
  type PlatformRole,
} from '@/lib/core/rbac';
import type {
  AutomatedTestCase,
  CodeLanguage,
  CodingChallenge,
  CodingExercise,
  GuidedProject,
  LabDifficulty,
  ScrimCheckpoint,
  WorkspaceFiles,
  WorkspaceTabKey,
} from '@/lib/core/lab-types';
import type { LessonContentBlock } from '@/lib/core/lesson-blocks';
import type {
  Course,
  CourseStatus,
  Lesson,
  UeDirectoryItem,
} from '@/lib/core/types';
import {
  loadStoreAsync,
  purgeDeletedCourseArtifacts,
  saveStoreAsync,
} from '@/lib/server/store';
import {
  deleteCatalogEntityFromConvex,
  deleteCourseFromConvex,
  hydrateStoreCoursesFromConvex,
  persistCatalogEntitiesBulkToConvex,
  persistCatalogEntityToConvex,
  persistCategoryToConvex,
  persistCourseToConvex,
  persistCoursesBulkToConvex,
} from '@/lib/server/course-catalog-sync';
import { invalidateLabCatalogCache } from '@/lib/server/lab-catalog-sync';
import {
  hydrateStorePlansFromConvex,
  syncPaymentConfirmToConvex,
  syncPaymentRefundToConvex,
  syncPaymentRejectToConvex,
  syncReviewModerationToConvex,
  syncPlanToConvex,
  syncContactMessageStatusToConvex,
  syncAuditLogToConvex,
  syncAdminGrantSubscriptionToConvex,
  syncAdminRevokeSubscriptionToConvex,
  syncAssignUserRoleToConvex,
  syncDeleteCodingExerciseToConvex,
  syncDeleteCodingChallengeToConvex,
  syncDeleteGuidedProjectToConvex,
  syncAnswerLessonQuestionToConvex,
} from '@/lib/server/convex-sync';
import {
  createMeetEvent,
  deleteMeetEvent,
  isGoogleCalendarConfigured,
  updateMeetEvent,
} from '@/lib/server/google-calendar';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser, serializeClientState } from '@/lib/server/session';

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: 'Origine de requête non autorisée.' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Requête JSON invalide.' }, { status: 400 });
  }

  const store = await loadStoreAsync();
  const sessionUser = await getSessionUser(store);

  if (!sessionUser || !isStaffRole(sessionUser.role)) {
    return NextResponse.json(
      { error: 'Accès réservé à l’équipe pédagogique et aux administrateurs.' },
      { status: sessionUser ? 403 : 401 }
    );
  }

  const actor = sessionUser;
  const actorRole = normalizeRole(actor.role);

  await hydrateStoreCoursesFromConvex(store, { isStaff: true });

  const action = String(body.action ?? '');

  const logAudit = (act: string, target: string) => {
    store.auditLogs.unshift({
      id: `audit_${Date.now()}`,
      actor: actor.name,
      action: act,
      target,
      date: "Aujourd'hui",
    });
    // Persist to Convex (best-effort, fire-and-forget)
    void syncAuditLogToConvex({ actor: actor.name, action: act, target });
  };

  const syncCourseCounts = (course: Course) => {
    const counts = recomputeCourseCounts(course);
    course.lessonCount = counts.lessonCount;
    course.quizCount = counts.quizCount;
    course.hasFinalTest = counts.hasFinalTest;
    course.format = counts.primaryFormat;
    if (counts.totalDurationSeconds > 0) {
      course.totalDuration = counts.totalDuration;
    }
  };

  const persistAndSyncCourse = async (targetCourse: Course) => {
    await saveStoreAsync(store);
    const convexRes = await persistCourseToConvex(targetCourse);
    if (convexRes.ok) {
      await hydrateStoreCoursesFromConvex(store, { isStaff: true, force: true });
      await saveStoreAsync(store);
    }
    return convexRes;
  };

  /* -------------------- COURSES & STUDIO CRUD -------------------- */

  if (action === 'sync_courses_to_convex') {
    const allCourses = [...(store.courses ?? []), ...(store.renforcementCourses ?? [])];
    const [courseResult, entityResult] = await Promise.all([
      persistCoursesBulkToConvex(allCourses),
      persistCatalogEntitiesBulkToConvex(store),
    ]);
    if (!courseResult.ok) {
      return NextResponse.json(
        { error: courseResult.error ?? 'Échec de synchronisation avec Convex.' },
        { status: 500 }
      );
    }
    logAudit(
      'Synchronisation catalogue Convex',
      `${courseResult.count} cours et ${entityResult.count} entités synchronisés`
    );
    await saveStoreAsync(store);
    return NextResponse.json({
      syncedCount: courseResult.count,
      syncedEntitiesCount: entityResult.count,
      state: serializeClientState(store, actor),
    });
  }

  if (action === 'create_course') {
    const title = String(body.title ?? '').trim();
    const subtitle =
      String(body.subtitle ?? '').trim() ||
      'Nouveau cours créé depuis le studio Learnity.';
    const technology = String(body.technology ?? 'JavaScript').trim();
    const domain = String(body.domain ?? 'Développement web').trim();
    const level = (body.level ?? 'Débutant') as Course['level'];
    const format = (body.format ?? 'Vidéo') as Course['format'];
    const status = (body.status ?? 'Brouillon') as CourseStatus;
    const lifetimePriceFcfa = Math.max(0, Number(body.lifetimePriceFcfa ?? 15000) || 15000);

    if (!title) {
      return NextResponse.json({ error: 'Titre requis.' }, { status: 400 });
    }

    const courseId = `course_${Date.now()}`;
    const chId = `ch_${Date.now()}`;
    const slug = `${slugifyCourseTitle(title)}-${Date.now().toString().slice(-4)}`;

    const newCourse: Course = {
      id: courseId,
      slug,
      kind: 'training',
      title,
      subtitle,
      domain,
      technology,
      level,
      format,
      status,
      isNew: true,
      lessonCount: 1,
      quizCount: 0,
      totalDuration: '1 h 00',
      lifetimePriceFcfa,
      accentVariant:
        domain === 'IA'
          ? 'dark'
          : domain === 'Web design'
            ? 'yellow'
            : domain === 'E-commerce'
              ? 'peach'
              : 'orange',
      iconText:
        domain === 'IA'
          ? 'AI'
          : domain === 'Web design'
            ? 'Aa'
            : domain === 'E-commerce'
              ? '₣'
              : '</>',
      prerequisites: 'Aucun prérequis.',
      objectives: [
        'Comprendre les fondamentaux',
        'Mettre en pratique sur un mini-projet',
      ],
      tags: [technology.toLowerCase()],
      ownerId: actor.id,
      chapters: [
        {
          id: chId,
          courseId,
          order: 1,
          title: 'Introduction',
          lessons: [
            {
              id: `l_${Date.now()}`,
              chapterId: chId,
              title: 'Première leçon',
              type: format === 'Texte' ? 'Texte' : 'Vidéo',
              duration: '10:00',
              previewRank: 1,
              xpReward: 10,
              summary: 'Introduction au cours.',
            },
          ],
        },
      ],
    };

    syncCourseCounts(newCourse);
    store.courses.push(newCourse);
    logAudit('Création cours', title);
    const convexRes = await persistCourseToConvex(newCourse);
    if (convexRes.ok && convexRes.courseId) {
      await hydrateStoreCoursesFromConvex(store, { isStaff: true, force: true });
    }
    await saveStoreAsync(store);
    return NextResponse.json({
      createdCourseId: convexRes.courseId ?? newCourse.id,
      state: serializeClientState(store, actor),
    });
  }

  if (action === 'duplicate_course') {
    const courseId = String(body.courseId ?? '');
    const source = store.courses.find((c) => c.id === courseId);
    if (!source) {
      return NextResponse.json({ error: 'Cours introuvable.' }, { status: 404 });
    }
    const stamp = Date.now();
    const copyId = `course_${stamp}`;
    const clonedChapters = source.chapters.map((ch, idx) => {
      const chId = `ch_${stamp}_${idx}`;
      return {
        ...ch,
        id: chId,
        courseId: copyId,
        lessons: ch.lessons.map((l, lIdx) => ({
          ...l,
          id: `l_${stamp}_${idx}_${lIdx}`,
          chapterId: chId,
        })),
      };
    });

    const duplicate: Course = {
      ...source,
      id: copyId,
      slug: `${slugifyCourseTitle(source.title)}-copie-${String(stamp).slice(-4)}`,
      title: `${source.title} (copie)`,
      status: 'Brouillon',
      chapters: clonedChapters,
    };
    syncCourseCounts(duplicate);
    store.courses.push(duplicate);
    logAudit('Duplication cours', duplicate.title);
    const convexRes = await persistCourseToConvex(duplicate);
    if (convexRes.ok && convexRes.courseId) {
      await hydrateStoreCoursesFromConvex(store, { isStaff: true, force: true });
    }
    await saveStoreAsync(store);
    return NextResponse.json({
      createdCourseId: convexRes.courseId ?? duplicate.id,
      state: serializeClientState(store, actor),
    });
  }

  if (action === 'delete_course') {
    const courseId = String(body.courseId ?? '');
    let removed: Course | undefined;
    const trainingIdx = store.courses.findIndex((c) => c.id === courseId);
    if (trainingIdx !== -1) {
      [removed] = store.courses.splice(trainingIdx, 1);
    } else {
      const renfoIdx = (store.renforcementCourses ?? []).findIndex((c) => c.id === courseId);
      if (renfoIdx !== -1) {
        [removed] = store.renforcementCourses.splice(renfoIdx, 1);
      }
    }
    if (!removed) {
      return NextResponse.json({ error: 'Cours introuvable.' }, { status: 404 });
    }
    const removedLessonIds = removed.chapters.flatMap((ch) => ch.lessons.map((l) => l.id));
    const removedQuizIds = (store.quizzes ?? [])
      .filter((q) => q.courseId === courseId)
      .map((q) => q.id);
    purgeDeletedCourseArtifacts(store, courseId, removedLessonIds);
    logAudit('Suppression cours', removed.title);
    await saveStoreAsync(store);
    await Promise.all([
      deleteCourseFromConvex({
        courseId: removed.id,
        slug: removed.slug,
        kind: removed.kind,
      }),
      ...removedQuizIds.map((qId) => deleteCatalogEntityFromConvex('quiz', qId)),
    ]);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'toggle_course_status') {
    const courseId = String(body.courseId ?? '');
    const course =
      store.courses.find((c) => c.id === courseId) ??
      (store.renforcementCourses ?? []).find((c) => c.id === courseId);
    if (!course) {
      return NextResponse.json({ error: 'Cours introuvable.' }, { status: 404 });
    }
    course.status = (course.status === 'Publié' ? 'Brouillon' : 'Publié') as CourseStatus;
    logAudit('Changement statut cours', `${course.title} → ${course.status}`);
    await persistAndSyncCourse(course);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'toggle_course_visibility') {
    const courseId = String(body.courseId ?? '');
    const field = String(body.field ?? '');
    const course =
      store.courses.find((c) => c.id === courseId) ??
      (store.renforcementCourses ?? []).find((c) => c.id === courseId);
    if (!course) {
      return NextResponse.json({ error: 'Cours introuvable.' }, { status: 404 });
    }
    const defaultLandingIds = new Set([
      'course_html_css',
      'course_react',
      'course_nextjs',
      'course_flutter',
    ]);
    if (field === 'isAvailable') {
      const current = course.isAvailable !== false;
      course.isAvailable = !current;
      logAudit(
        'Disponibilité cours',
        `${course.title} → ${course.isAvailable ? 'Disponible' : 'Indisponible'}`
      );
    } else if (field === 'showOnLanding') {
      const current =
        course.showOnLanding !== undefined
          ? course.showOnLanding
          : defaultLandingIds.has(course.id);
      course.showOnLanding = !current;
      logAudit(
        'Visibilité accueil',
        `${course.title} → ${course.showOnLanding ? 'Affiché sur la landing page' : 'Masqué de la landing page'}`
      );
    } else {
      return NextResponse.json({ error: 'Champ de visibilité invalide.' }, { status: 400 });
    }
    await persistAndSyncCourse(course);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'update_course_settings') {
    const courseId = String(body.courseId ?? '');
    const course =
      store.courses.find((c) => c.id === courseId) ??
      store.renforcementCourses.find((c) => c.id === courseId);
    if (!course) {
      return NextResponse.json({ error: 'Cours introuvable.' }, { status: 404 });
    }
    if (typeof body.isAvailable === 'boolean') {
      course.isAvailable = body.isAvailable;
    }
    if (typeof body.showOnLanding === 'boolean') {
      course.showOnLanding = body.showOnLanding;
    }
    if (body.title !== undefined && String(body.title).trim()) {
      course.title = String(body.title).trim();
    }
    if (body.subtitle !== undefined) {
      course.subtitle = String(body.subtitle).trim();
    }
    if (body.domain !== undefined && String(body.domain).trim()) {
      course.domain = String(body.domain).trim();
    }
    if (body.technology !== undefined && String(body.technology).trim()) {
      course.technology = String(body.technology).trim();
    }
    if (body.lifetimePriceFcfa !== undefined) {
      course.lifetimePriceFcfa = Math.max(0, Number(body.lifetimePriceFcfa) || 0);
    }
    if (body.level === 'Débutant' || body.level === 'Intermédiaire' || body.level === 'Avancé') {
      course.level = body.level;
    }
    if (body.format === 'Vidéo' || body.format === 'Texte') {
      course.format = body.format;
    }
    if (body.status === 'Publié' || body.status === 'Brouillon' || body.status === 'Bientôt' || body.status === 'Archivé') {
      course.status = body.status;
    }
    if (body.prerequisites !== undefined) {
      course.prerequisites = String(body.prerequisites).trim();
    }
    if (body.ueCode !== undefined) {
      course.ueCode = String(body.ueCode).trim().toUpperCase();
      if (!course.iconText) course.iconText = course.ueCode;
    }
    if (body.semester !== undefined) {
      course.semester = String(body.semester).trim();
    }
    if (body.tags !== undefined) {
      course.tags = String(body.tags)
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
    }
    if (
      body.accentVariant === 'dark' ||
      body.accentVariant === 'orange' ||
      body.accentVariant === 'cream' ||
      body.accentVariant === 'yellow' ||
      body.accentVariant === 'peach'
    ) {
      course.accentVariant = body.accentVariant;
    }
    if (body.iconText !== undefined) {
      const nextIcon = String(body.iconText).trim().slice(0, 10);
      if (nextIcon) {
        course.iconText = nextIcon;
      }
    }
    if (body.coverColor !== undefined) {
      const rawColor = body.coverColor === null ? '' : String(body.coverColor).trim();
      if (!rawColor) {
        course.coverColor = undefined;
      } else if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(rawColor)) {
        const hex =
          rawColor.length === 4
            ? `#${rawColor[1]}${rawColor[1]}${rawColor[2]}${rawColor[2]}${rawColor[3]}${rawColor[3]}`.toUpperCase()
            : rawColor.toUpperCase();
        course.coverColor = hex;
      } else {
        return NextResponse.json(
          { error: 'Couleur personnalisée invalide (format hexadécimal #RRGGBB attendu).' },
          { status: 400 }
        );
      }
    }
    if (body.coverImageStorageId !== undefined) {
      const rawStorageId =
        body.coverImageStorageId === null ? '' : String(body.coverImageStorageId).trim();
      course.coverImageStorageId = rawStorageId || undefined;
    }
    if (body.coverImageUrl !== undefined) {
      const rawImg = body.coverImageUrl === null ? '' : String(body.coverImageUrl).trim();
      if (!rawImg) {
        course.coverImageUrl = undefined;
        course.coverImageStorageId = undefined;
      } else {
        const isSafeUrl =
          /^https?:\/\//i.test(rawImg) ||
          (rawImg.startsWith('/') && !rawImg.startsWith('//')) ||
          /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(rawImg);
        if (!isSafeUrl) {
          return NextResponse.json(
            { error: 'URL d’image invalide (HTTPS, chemin local ou image importée requis).' },
            { status: 400 }
          );
        }
        if (rawImg.length > 850_000) {
          return NextResponse.json(
            { error: 'Image trop volumineuse pour la couverture (800 Ko max en local).' },
            { status: 400 }
          );
        }
        course.coverImageUrl = rawImg;
      }
    }
    if (body.lessonId && body.lessonTitle) {
      for (const ch of course.chapters) {
        const l = ch.lessons.find((item) => item.id === body.lessonId);
        if (l) {
          l.title = String(body.lessonTitle).trim();
          if (body.lessonType === 'Vidéo' || body.lessonType === 'Texte' || body.lessonType === 'Quiz') {
            l.type = body.lessonType;
          }
          if (body.lessonDuration !== undefined && String(body.lessonDuration).trim()) {
            l.duration = String(body.lessonDuration).trim();
          }
          if (body.lessonVideoFileName !== undefined) {
            l.videoFileName = String(body.lessonVideoFileName).trim() || undefined;
          }
          if (body.lessonVideoUrl !== undefined) {
            const rawVideoUrl = String(body.lessonVideoUrl).trim();
            if (!rawVideoUrl) {
              l.videoUrl = undefined;
              l.videoSourceType = undefined;
            } else {
              const safeVideoUrl = validateVideoUrl(rawVideoUrl);
              if (!safeVideoUrl) {
                return NextResponse.json(
                  { error: 'URL vidéo invalide (HTTP/HTTPS ou fichier importé requis).' },
                  { status: 400 }
                );
              }
              l.videoUrl = safeVideoUrl;
              l.videoSourceType =
                body.lessonVideoSourceType === 'upload' ||
                safeVideoUrl.startsWith('/api/videos/')
                  ? 'upload'
                  : 'url';
            }
          }
          if (body.lessonSummary !== undefined) l.summary = String(body.lessonSummary);
          if (body.lessonContentMarkdown !== undefined) {
            l.contentMarkdown = String(body.lessonContentMarkdown).trim()
              ? String(body.lessonContentMarkdown)
              : undefined;
          }
          if (body.lessonContentBlocks !== undefined) {
            if (body.lessonContentBlocks === null) {
              l.contentBlocks = undefined;
            } else if (Array.isArray(body.lessonContentBlocks)) {
              const sanitized = (body.lessonContentBlocks as LessonContentBlock[]).filter((b) => {
                if (!b || typeof b !== 'object' || !('type' in b)) return false;
                if (b.type === 'image') {
                  const u = String(b.url ?? '').trim();
                  return (
                    /^https?:\/\//i.test(u) ||
                    u.startsWith('/') ||
                    /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(u)
                  );
                }
                return true;
              });
              l.contentBlocks = sanitized.length > 0 ? sanitized : undefined;
            }
          }
          if (body.lessonCodeLanguage !== undefined) {
            l.codeLanguage = String(body.lessonCodeLanguage).trim() || undefined;
          }
          if (body.lessonCodeSnippet !== undefined) {
            l.codeSnippet = String(body.lessonCodeSnippet).trim() || undefined;
          }
          if (body.lessonSandboxUrl !== undefined) {
            const rawSandbox = String(body.lessonSandboxUrl ?? '').trim();
            l.sandboxUrl =
              rawSandbox && /^https:\/\//i.test(rawSandbox)
                ? rawSandbox.slice(0, 320)
                : undefined;
          }
          if (body.lessonKeyTakeaway !== undefined) {
            l.keyTakeaway = String(body.lessonKeyTakeaway).trim() || undefined;
          }
          if (body.lessonExercise !== undefined) {
            if (body.lessonExercise && typeof body.lessonExercise === 'object') {
              const ex = body.lessonExercise as {
                prompt?: string;
                hint?: string;
                solutionCode?: string;
              };
              const prompt = String(ex.prompt ?? '').trim();
              l.exercise = prompt
                ? {
                    prompt,
                    hint: String(ex.hint ?? '').trim(),
                    solutionCode: String(ex.solutionCode ?? ''),
                  }
                : undefined;
            } else {
              l.exercise = undefined;
            }
          }
          if (body.lessonXp !== undefined) l.xpReward = Math.max(0, Number(body.lessonXp) || 10);
          if (body.lessonPreviewRank !== undefined) {
            l.previewRank =
              body.lessonPreviewRank === 'null' || body.lessonPreviewRank === null
                ? null
                : Number(body.lessonPreviewRank);
          }
          if (body.lessonQuizId !== undefined) {
            l.quizId = String(body.lessonQuizId).trim() || undefined;
          }
        }
      }
    }
    syncCourseCounts(course);
    logAudit('Modification cours', course.title);
    await persistAndSyncCourse(course);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'add_chapter') {
    const courseId = String(body.courseId ?? '');
    const title = String(body.title ?? '').trim();
    const course =
      store.courses.find((c) => c.id === courseId) ??
      store.renforcementCourses.find((c) => c.id === courseId);
    if (!course || !title) {
      return NextResponse.json({ error: 'Cours et titre du chapitre requis.' }, { status: 400 });
    }
    const newChapter = {
      id: `ch_${Date.now()}`,
      courseId: course.id,
      order: course.chapters.length + 1,
      title,
      lessons: [] as Lesson[],
    };
    course.chapters.push(newChapter);
    syncCourseCounts(course);
    logAudit('Ajout chapitre', `${course.title} › ${title}`);
    await persistAndSyncCourse(course);
    const syncedCourse =
      store.courses.find((c) => c.id === course.id || c.slug === course.slug) ??
      store.renforcementCourses.find((c) => c.id === course.id || c.slug === course.slug);
    const createdChapterId =
      syncedCourse?.chapters[syncedCourse.chapters.length - 1]?.id ?? newChapter.id;
    return NextResponse.json({
      createdChapterId,
      state: serializeClientState(store, actor),
    });
  }

  if (action === 'update_chapter') {
    const courseId = String(body.courseId ?? '');
    const chapterId = String(body.chapterId ?? '');
    const title = String(body.title ?? '').trim();
    const course =
      store.courses.find((c) => c.id === courseId) ??
      store.renforcementCourses.find((c) => c.id === courseId);
    const ch = course?.chapters.find((item) => item.id === chapterId);
    if (!course || !ch || !title) {
      return NextResponse.json({ error: 'Chapitre introuvable ou titre vide.' }, { status: 400 });
    }
    ch.title = title;
    logAudit('Modification chapitre', `${course.title} › ${title}`);
    await persistAndSyncCourse(course);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'delete_chapter') {
    const courseId = String(body.courseId ?? '');
    const chapterId = String(body.chapterId ?? '');
    const course =
      store.courses.find((c) => c.id === courseId) ??
      store.renforcementCourses.find((c) => c.id === courseId);
    if (!course) {
      return NextResponse.json({ error: 'Cours introuvable.' }, { status: 404 });
    }
    const idx = course.chapters.findIndex((c) => c.id === chapterId);
    if (idx === -1) {
      return NextResponse.json({ error: 'Chapitre introuvable.' }, { status: 404 });
    }
    const [removed] = course.chapters.splice(idx, 1);
    course.chapters.forEach((c, i) => {
      c.order = i + 1;
    });
    for (const q of store.quizzes) {
      if (q.courseId === courseId && q.chapterId === chapterId) {
        q.chapterId = undefined;
        q.chapterTitle = undefined;
      }
    }
    store.aiQuizDrafts = (store.aiQuizDrafts ?? []).filter(
      (d) => !(d.courseId === courseId && d.chapterId === chapterId && d.status !== 'published')
    );
    syncCourseCounts(course);
    logAudit('Suppression chapitre', `${course.title} › ${removed.title}`);
    await persistAndSyncCourse(course);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'reorder_chapters') {
    const courseId = String(body.courseId ?? '');
    const chapterId = String(body.chapterId ?? '');
    const direction = body.direction === 'up' ? 'up' : 'down';
    const course =
      store.courses.find((c) => c.id === courseId) ??
      store.renforcementCourses.find((c) => c.id === courseId);
    if (!course) {
      return NextResponse.json({ error: 'Cours introuvable.' }, { status: 404 });
    }
    const idx = course.chapters.findIndex((c) => c.id === chapterId);
    if (idx === -1) {
      return NextResponse.json({ error: 'Chapitre introuvable.' }, { status: 404 });
    }
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx >= 0 && targetIdx < course.chapters.length) {
      const [moved] = course.chapters.splice(idx, 1);
      course.chapters.splice(targetIdx, 0, moved);
      course.chapters.forEach((c, i) => {
        c.order = i + 1;
      });
      await persistAndSyncCourse(course);
    }
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'reorder_lessons') {
    const courseId = String(body.courseId ?? '');
    const chapterId = String(body.chapterId ?? '');
    const lessonId = String(body.lessonId ?? '');
    const direction = body.direction === 'up' ? 'up' : 'down';
    const course =
      store.courses.find((c) => c.id === courseId) ??
      store.renforcementCourses.find((c) => c.id === courseId);
    const chapter = course?.chapters.find((c) => c.id === chapterId);
    if (!course || !chapter) {
      return NextResponse.json({ error: 'Chapitre introuvable.' }, { status: 404 });
    }
    const idx = chapter.lessons.findIndex((l) => l.id === lessonId);
    if (idx === -1) {
      return NextResponse.json({ error: 'Leçon introuvable.' }, { status: 404 });
    }
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx >= 0 && targetIdx < chapter.lessons.length) {
      const [moved] = chapter.lessons.splice(idx, 1);
      chapter.lessons.splice(targetIdx, 0, moved);
      await persistAndSyncCourse(course);
    }
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'add_lesson') {
    const courseId = String(body.courseId ?? '');
    const chapterId = String(body.chapterId ?? '');
    const title = String(body.title ?? '').trim();
    const type = (body.type ?? 'Vidéo') as Lesson['type'];
    const duration = String(body.duration ?? (type === 'Quiz' ? '5 q.' : '12:00')).trim();
    const previewRank =
      body.previewRank === 'null' || body.previewRank === null || body.previewRank === undefined
        ? null
        : Number(body.previewRank);
    const xpReward = Math.max(0, Number(body.xpReward ?? (type === 'Quiz' ? 50 : 10)) || 10);
    const summary = String(body.summary ?? '').trim() || 'Contenu pédagogique de la leçon.';
    const course =
      store.courses.find((c) => c.id === courseId) ??
      store.renforcementCourses.find((c) => c.id === courseId);
    const chapter = course?.chapters.find((c) => c.id === chapterId);
    if (!course || !chapter || !title) {
      return NextResponse.json({ error: 'Chapitre et titre de leçon requis.' }, { status: 400 });
    }
    const requestedQuizId =
      type === 'Quiz' ? String(body.quizId ?? '').trim() : '';
    const matchedCourseQuiz = requestedQuizId
      ? store.quizzes.find((q) => q.id === requestedQuizId && q.courseId === course.id)
      : store.quizzes.find((q) => q.courseId === course.id && q.chapterId === chapter.id) ??
        store.quizzes.find((q) => q.courseId === course.id);
    const quizId = type === 'Quiz' ? matchedCourseQuiz?.id : undefined;
    const rawNewVideoUrl =
      type === 'Vidéo' && body.videoUrl ? String(body.videoUrl).trim() : '';
    const safeNewVideoUrl = rawNewVideoUrl ? validateVideoUrl(rawNewVideoUrl) : null;
    if (rawNewVideoUrl && !safeNewVideoUrl) {
      return NextResponse.json(
        { error: 'URL vidéo invalide (HTTP/HTTPS ou fichier importé requis).' },
        { status: 400 }
      );
    }

    const newLesson: Lesson = {
      id: `l_${Date.now()}`,
      chapterId: chapter.id,
      title,
      type,
      duration,
      previewRank,
      xpReward,
      summary,
      quizId: quizId || undefined,
      questionCount: type === 'Quiz' ? 5 : undefined,
      videoFileName:
        type === 'Vidéo'
          ? String(body.videoFileName ?? '').trim() || `${slugifyCourseTitle(title)}.mp4`
          : undefined,
      videoUrl: type === 'Vidéo' ? (safeNewVideoUrl ?? undefined) : undefined,
      videoSourceType:
        type === 'Vidéo' && safeNewVideoUrl
          ? body.videoSourceType === 'upload' ||
            safeNewVideoUrl.startsWith('/api/videos/')
            ? 'upload'
            : 'url'
          : undefined,
      videoHeadline: type === 'Vidéo' ? title.slice(0, 18) : undefined,
    };
    chapter.lessons.push(newLesson);
    syncCourseCounts(course);
    logAudit('Ajout leçon', `${course.title} › ${title}`);
    await persistAndSyncCourse(course);
    const syncedCourse =
      store.courses.find((c) => c.id === course.id || c.slug === course.slug) ??
      store.renforcementCourses.find((c) => c.id === course.id || c.slug === course.slug);
    const syncedChapter = syncedCourse?.chapters.find(
      (ch) => ch.id === chapter.id || ch.order === chapter.order
    );
    const createdLessonId =
      syncedChapter?.lessons[syncedChapter.lessons.length - 1]?.id ?? newLesson.id;
    return NextResponse.json({
      createdLessonId,
      state: serializeClientState(store, actor),
    });
  }

  if (action === 'delete_lesson') {
    const courseId = String(body.courseId ?? '');
    const lessonId = String(body.lessonId ?? '');
    const course =
      store.courses.find((c) => c.id === courseId) ??
      store.renforcementCourses.find((c) => c.id === courseId);
    if (!course) {
      return NextResponse.json({ error: 'Cours introuvable.' }, { status: 404 });
    }
    let deletedTitle = '';
    for (const ch of course.chapters) {
      const idx = ch.lessons.findIndex((l) => l.id === lessonId);
      if (idx !== -1) {
        deletedTitle = ch.lessons[idx].title;
        ch.lessons.splice(idx, 1);
        break;
      }
    }
    syncCourseCounts(course);
    logAudit('Suppression leçon', `${course.title} › ${deletedTitle || lessonId}`);
    await persistAndSyncCourse(course);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'add_lesson_resource') {
    const courseId = String(body.courseId ?? '');
    const lessonId = String(body.lessonId ?? '');
    const title = String(body.title ?? '').trim();
    const fileName = String(body.fileName ?? '').trim();
    const type =
      body.type === 'zip' ? 'zip' : body.type === 'code' ? 'code' : 'pdf';
    const size = String(body.size ?? '500 Ko').trim();
    const rawFileUrl = body.fileUrl ? String(body.fileUrl).trim() : '';
    const storageId =
      typeof body.storageId === 'string' && body.storageId.trim()
        ? body.storageId.trim()
        : undefined;
    const safeFileUrl = rawFileUrl ? validateResourceUrl(rawFileUrl) : null;
    if (rawFileUrl && !safeFileUrl) {
      return NextResponse.json(
        { error: 'URL de support invalide (HTTP/HTTPS ou fichier importé requis).' },
        { status: 400 }
      );
    }
    const course =
      store.courses.find((c) => c.id === courseId) ??
      store.renforcementCourses.find((c) => c.id === courseId);
    if (!course || !title || !fileName) {
      return NextResponse.json({ error: 'Titre et nom de fichier requis.' }, { status: 400 });
    }
    for (const ch of course.chapters) {
      const l = ch.lessons.find((item) => item.id === lessonId);
      if (l) {
        l.resources = l.resources ?? [];
        l.resources.push({
          id: `res_${Date.now()}`,
          title,
          fileName,
          type,
          size,
          fileUrl: safeFileUrl ?? undefined,
          storageId,
          sourceType: storageId
            ? 'upload'
            : safeFileUrl
              ? body.sourceType === 'upload' ||
                safeFileUrl.startsWith('/api/resources/files/')
                ? 'upload'
                : 'url'
              : undefined,
        });
        break;
      }
    }
    logAudit('Ajout support PDF/ZIP/Code', `${fileName} (${course.title})`);
    await persistAndSyncCourse(course);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'delete_lesson_resource') {
    const courseId = String(body.courseId ?? '');
    const lessonId = String(body.lessonId ?? '');
    const resourceId = String(body.resourceId ?? '');
    const course =
      store.courses.find((c) => c.id === courseId) ??
      store.renforcementCourses.find((c) => c.id === courseId);
    if (!course) {
      return NextResponse.json({ error: 'Cours introuvable.' }, { status: 404 });
    }
    for (const ch of course.chapters) {
      const l = ch.lessons.find((item) => item.id === lessonId);
      if (l && l.resources) {
        l.resources = l.resources.filter((r) => r.id !== resourceId);
        break;
      }
    }
    logAudit('Suppression support PDF/ZIP', resourceId);
    await persistAndSyncCourse(course);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  /* -------------------- QUIZZES & QUESTIONS CRUD -------------------- */

  if (action === 'create_quiz') {
    const title = String(body.title ?? '').trim();
    const courseId = String(body.courseId ?? store.courses[0]?.id ?? 'course_react');
    const rawChapterId = body.chapterId ? String(body.chapterId).trim() : '';
    const isFinalTest = Boolean(body.isFinalTest) || rawChapterId === '__all__';
    const passScorePercent = Math.min(100, Math.max(10, Number(body.passScorePercent ?? 60) || 60));
    const xpReward = Math.max(10, Number(body.xpReward ?? 50) || 50);
    const durationSeconds = Math.max(60, Number(body.durationSeconds ?? 600) || 600);
    const course = [...store.courses, ...store.renforcementCourses].find((c) => c.id === courseId);
    if (!course) {
      return NextResponse.json({ error: 'Cours associé introuvable.' }, { status: 400 });
    }
    if (!title) {
      return NextResponse.json({ error: 'Titre du quiz requis.' }, { status: 400 });
    }
    const chapter =
      !isFinalTest && rawChapterId
        ? course.chapters.find((ch) => ch.id === rawChapterId)
        : undefined;
    const sanitizeBatchQuestions = (rawList: unknown[]) => {
      const labels = ['A', 'B', 'C', 'D'];
      return rawList
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .slice(0, 12)
        .map((item, idx) => {
          const rawChoices = Array.isArray(item.choices) ? item.choices : [];
          const choices = rawChoices
            .slice(0, 4)
            .map((c, cIdx) => {
              const obj = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
              return {
                id: labels[cIdx].toLowerCase(),
                label: labels[cIdx],
                text: String(obj.text ?? c ?? '').trim() || `Option ${labels[cIdx]}`,
              };
            });
          if (choices.length < 2) return null;
          const rawCorrect = Array.isArray(item.correctChoiceIds)
            ? item.correctChoiceIds.map(String)
            : ['a'];
          const validCorrect = rawCorrect.filter((id) => choices.some((ch) => ch.id === id));
          return {
            id: `q_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
            prompt: String(item.prompt ?? '').trim() || 'Question',
            code: typeof item.code === 'string' && item.code.trim() ? item.code.trim() : undefined,
            type: 'single' as const,
            choices,
            correctChoiceIds: validCorrect.length > 0 ? validCorrect : [choices[0].id],
            explanation:
              String(item.explanation ?? '').trim() || 'Bonne réponse validée par Learnity.',
            hint: typeof item.hint === 'string' && item.hint.trim() ? item.hint.trim() : undefined,
            chapterTitle:
              typeof item.chapterTitle === 'string' && item.chapterTitle.trim()
                ? item.chapterTitle.trim()
                : undefined,
          };
        })
        .filter((q): q is NonNullable<typeof q> => Boolean(q));
    };

    const initialQuestions = Array.isArray(body.questions)
      ? sanitizeBatchQuestions(body.questions)
      : [];

    const newQuiz = {
      id: `quiz_${Date.now()}`,
      courseId: course.id,
      chapterId: isFinalTest ? undefined : chapter?.id,
      chapterTitle: isFinalTest ? 'Tous les chapitres' : chapter?.title,
      title,
      courseLabel: course.ueCode ? `${course.ueCode} · ${course.title}` : course.title,
      durationSeconds,
      passScorePercent,
      xpReward,
      isFinalTest,
      questions: initialQuestions.map((q) => ({
        ...q,
        chapterTitle: q.chapterTitle ?? (isFinalTest ? 'Tous les chapitres' : chapter?.title),
      })),
    };
    store.quizzes.push(newQuiz);
    logAudit('Création quiz', `${newQuiz.courseLabel} · ${title}`);
    const convexRes = await persistCatalogEntityToConvex('quiz', newQuiz.id, newQuiz);
    if (convexRes.ok && convexRes.id) {
      await hydrateStoreCoursesFromConvex(store, { isStaff: true, force: true });
    }
    await saveStoreAsync(store);
    return NextResponse.json({
      createdQuizId: convexRes.id ?? newQuiz.id,
      state: serializeClientState(store, actor),
    });
  }

  if (action === 'append_quiz_questions') {
    const quizId = String(body.quizId ?? '');
    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) {
      return NextResponse.json({ error: 'Quiz introuvable.' }, { status: 404 });
    }
    const rawList = Array.isArray(body.questions) ? body.questions : [];
    const labels = ['A', 'B', 'C', 'D'];
    const added = rawList
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .slice(0, 12)
      .map((item, idx) => {
        const rawChoices = Array.isArray(item.choices) ? item.choices : [];
        const choices = rawChoices.slice(0, 4).map((c, cIdx) => {
          const obj = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
          return {
            id: labels[cIdx].toLowerCase(),
            label: labels[cIdx],
            text: String(obj.text ?? c ?? '').trim() || `Option ${labels[cIdx]}`,
          };
        });
        if (choices.length < 2) return null;
        const rawCorrect = Array.isArray(item.correctChoiceIds)
          ? item.correctChoiceIds.map(String)
          : ['a'];
        const validCorrect = rawCorrect.filter((id) => choices.some((ch) => ch.id === id));
        return {
          id: `q_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
          prompt: String(item.prompt ?? '').trim() || 'Question',
          code: typeof item.code === 'string' && item.code.trim() ? item.code.trim() : undefined,
          type: 'single' as const,
          choices,
          correctChoiceIds: validCorrect.length > 0 ? validCorrect : [choices[0].id],
          explanation:
            String(item.explanation ?? '').trim() || 'Bonne réponse validée par Learnity.',
          hint: typeof item.hint === 'string' && item.hint.trim() ? item.hint.trim() : undefined,
          chapterTitle:
            typeof item.chapterTitle === 'string' && item.chapterTitle.trim()
              ? item.chapterTitle.trim()
              : quiz.chapterTitle,
        };
      })
      .filter((q): q is NonNullable<typeof q> => Boolean(q));

    if (added.length === 0) {
      return NextResponse.json({ error: 'Aucune question valide à ajouter.' }, { status: 400 });
    }
    quiz.questions.push(...added);
    logAudit('Ajout lot questions quiz', `${quiz.title} (+${added.length})`);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('quiz', quiz.id, quiz);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'update_quiz') {
    const quizId = String(body.quizId ?? '');
    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) {
      return NextResponse.json({ error: 'Quiz introuvable.' }, { status: 404 });
    }
    if (body.courseId !== undefined && String(body.courseId).trim()) {
      const nextCourse = [...store.courses, ...store.renforcementCourses].find(
        (c) => c.id === String(body.courseId).trim()
      );
      if (!nextCourse) {
        return NextResponse.json({ error: 'Cours associé introuvable.' }, { status: 400 });
      }
      quiz.courseId = nextCourse.id;
      quiz.courseLabel = nextCourse.ueCode ? `${nextCourse.ueCode} · ${nextCourse.title}` : nextCourse.title;
      if (quiz.chapterId && !nextCourse.chapters.some((ch) => ch.id === quiz.chapterId)) {
        quiz.chapterId = undefined;
        quiz.chapterTitle = undefined;
      }
    }
    if (body.chapterId !== undefined) {
      const rawCh = String(body.chapterId ?? '').trim();
      const parentCourse = [...store.courses, ...store.renforcementCourses].find(
        (c) => c.id === quiz.courseId
      );
      if (!rawCh || rawCh === '__all__') {
        quiz.chapterId = undefined;
        quiz.isFinalTest = rawCh === '__all__' || Boolean(body.isFinalTest);
        quiz.chapterTitle = quiz.isFinalTest ? 'Tous les chapitres' : undefined;
      } else {
        const ch = parentCourse?.chapters.find((c) => c.id === rawCh);
        quiz.chapterId = ch?.id;
        quiz.chapterTitle = ch?.title;
        quiz.isFinalTest = false;
      }
    } else if (body.isFinalTest !== undefined) {
      quiz.isFinalTest = Boolean(body.isFinalTest);
      if (quiz.isFinalTest) {
        quiz.chapterId = undefined;
        quiz.chapterTitle = 'Tous les chapitres';
      }
    }
    if (body.title !== undefined && String(body.title).trim()) {
      quiz.title = String(body.title).trim();
    }
    if (body.passScorePercent !== undefined) {
      quiz.passScorePercent = Math.min(100, Math.max(10, Number(body.passScorePercent) || 60));
    }
    if (body.xpReward !== undefined) {
      quiz.xpReward = Math.max(0, Number(body.xpReward) || 50);
    }
    if (body.durationSeconds !== undefined) {
      quiz.durationSeconds = Math.max(60, Number(body.durationSeconds) || 600);
    }
    logAudit('Modification quiz', quiz.title);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('quiz', quiz.id, quiz);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'add_question') {
    const quizId = String(body.quizId ?? '');
    const prompt = String(body.prompt ?? '').trim();
    const options: string[] = Array.isArray(body.options) ? body.options.map(String) : [];
    const correctIndex = Number(body.correctIndex ?? 1);
    const explanation = String(body.explanation ?? '').trim();
    const hint = String(body.hint ?? '').trim();
    const code = String(body.code ?? '').trim();

    if (!prompt || options.filter((o) => o.trim()).length < 2) {
      return NextResponse.json(
        { error: 'Énoncé et au moins 2 réponses requis.' },
        { status: 400 }
      );
    }

    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) {
      return NextResponse.json({ error: 'Quiz cible introuvable.' }, { status: 404 });
    }
    const labels = ['A', 'B', 'C', 'D'];
    const choices = options
      .filter((t) => t.trim().length > 0)
      .slice(0, 4)
      .map((text, idx) => ({
        id: labels[idx].toLowerCase(),
        label: labels[idx],
        text,
      }));
    const correctChoice = choices[correctIndex] ?? choices[0];

    quiz.questions.push({
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      prompt,
      code: code || undefined,
      type: 'single',
      choices,
      correctChoiceIds: [correctChoice.id],
      explanation: explanation || 'Bonne réponse validée par l’équipe Learnity.',
      hint: hint || undefined,
      chapterTitle: String(body.chapterTitle ?? '').trim() || quiz.chapterTitle,
    });
    logAudit('Ajout question quiz', quiz.title);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('quiz', quiz.id, quiz);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'update_question') {
    const quizId = String(body.quizId ?? '');
    const questionId = String(body.questionId ?? '');
    const prompt = String(body.prompt ?? '').trim();
    const options: string[] = Array.isArray(body.options) ? body.options.map(String) : [];
    const correctIndex = Number(body.correctIndex ?? 0);
    const explanation = String(body.explanation ?? '').trim();
    const hint = body.hint !== undefined ? String(body.hint).trim() : undefined;

    const quiz = store.quizzes.find((q) => q.id === quizId);
    const question = quiz?.questions.find((q) => q.id === questionId);
    if (!quiz || !question || !prompt) {
      return NextResponse.json({ error: 'Question introuvable ou énoncé vide.' }, { status: 400 });
    }
    const labels = ['A', 'B', 'C', 'D'];
    const filtered = options.filter((t) => t.trim().length > 0).slice(0, 4);
    if (filtered.length >= 2) {
      question.choices = filtered.map((text, idx) => ({
        id: labels[idx].toLowerCase(),
        label: labels[idx],
        text,
      }));
      const correctChoice = question.choices[correctIndex] ?? question.choices[0];
      question.correctChoiceIds = [correctChoice.id];
    }
    question.prompt = prompt;
    if (explanation) question.explanation = explanation;
    if (hint !== undefined) question.hint = hint || undefined;

    logAudit('Modification question quiz', quiz.title);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('quiz', quiz.id, quiz);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'delete_question') {
    const quizId = String(body.quizId ?? '');
    const questionId = String(body.questionId ?? '');
    const quiz = store.quizzes.find((q) => q.id === quizId);
    if (!quiz) {
      return NextResponse.json({ error: 'Quiz introuvable.' }, { status: 404 });
    }
    quiz.questions = quiz.questions.filter((q) => q.id !== questionId);
    logAudit('Suppression question quiz', quiz.title);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('quiz', quiz.id, quiz);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'delete_quiz') {
    const quizId = String(body.quizId ?? '');
    const idx = store.quizzes.findIndex((q) => q.id === quizId);
    if (idx === -1) {
      return NextResponse.json({ error: 'Quiz introuvable.' }, { status: 404 });
    }
    const [removed] = store.quizzes.splice(idx, 1);
    if (!Array.isArray(store.deletedQuizIds)) {
      store.deletedQuizIds = [];
    }
    if (!store.deletedQuizIds.includes(quizId)) {
      store.deletedQuizIds.push(quizId);
    }
    for (const draft of store.aiQuizDrafts ?? []) {
      if (draft.targetQuizId === quizId) {
        draft.targetQuizId = undefined;
      }
    }
    for (const c of [...store.courses, ...store.renforcementCourses]) {
      for (const ch of c.chapters) {
        for (const l of ch.lessons) {
          if (l.quizId === quizId) l.quizId = undefined;
        }
      }
    }
    logAudit('Suppression quiz', removed.title);
    await saveStoreAsync(store);
    await deleteCatalogEntityFromConvex('quiz', quizId);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  /* -------------------- PLANS / OFFERS -------------------- */

  if (action === 'update_plan') {
    await hydrateStorePlansFromConvex(store, { force: true });
    const planId = String(body.planId ?? '');
    const plan = store.plans.find((p) => p.id === planId);
    if (!plan) {
      return NextResponse.json({ error: 'Offre introuvable.' }, { status: 404 });
    }
    if (body.name !== undefined && String(body.name).trim()) {
      plan.name = String(body.name).trim();
    }
    if (body.priceFcfa !== undefined) {
      plan.priceFcfa = Math.max(0, Number(body.priceFcfa) || 0);
    }
    if (body.periodLabel !== undefined) {
      plan.periodLabel = String(body.periodLabel).trim();
    }
    if (body.description !== undefined && String(body.description).trim()) {
      plan.description = String(body.description).trim();
    }
    if (body.discountBadge !== undefined) {
      plan.discountBadge = String(body.discountBadge).trim() || undefined;
    }
    if (body.highlighted !== undefined) {
      plan.highlighted = Boolean(body.highlighted);
    }
    logAudit('Modification offre', `${plan.name} · ${plan.priceFcfa} FCFA`);
    await saveStoreAsync(store);
    // Persist to Convex. Awaited so the admin UI can warn when the DB did not
    // actually receive the new price (the store alone is not the source of
    // truth for Convex-side checkout pricing).
    const convexSynced = await syncPlanToConvex({
      planId: plan.id,
      name: plan.name,
      priceFcfa: plan.priceFcfa,
      originalPriceFcfa: plan.originalPriceFcfa,
      discountBadge: plan.discountBadge,
      durationDays: plan.durationDays,
      periodLabel: plan.periodLabel,
      monthlyEquivalent: plan.monthlyEquivalent,
      description: plan.description,
      features: plan.features,
      scopes: plan.scopes,
      displayOn: plan.displayOn,
      highlighted: plan.highlighted,
      updatedBy: actor.name,
    });
    if (!convexSynced) {
      console.error(
        `[admin] update_plan: échec de synchronisation Convex pour ${plan.id}`
      );
    }
    return NextResponse.json({ state: serializeClientState(store, actor), convexSynced });
  }

  /* -------------------- PAYMENTS & LEARNERS -------------------- */

  if (action === 'verify_payment') {
    if (!hasPermission(actorRole, 'payment:reconcile')) {
      return NextResponse.json({ error: 'Permission payment:reconcile requise.' }, { status: 403 });
    }
    const paymentId = String(body.paymentId ?? '').trim();
    const reference =
      typeof body.reference === 'string' ? body.reference.trim() : '';
    const idx = store.payments.findIndex(
      (p) => p.id === paymentId || (reference && p.reference === reference)
    );
    if (idx === -1) {
      const convexRes = await syncPaymentConfirmToConvex({
        reference: reference || undefined,
        paymentId: paymentId || undefined,
      });
      if (convexRes.synced) {
        logAudit('Rapprochement paiement', reference || paymentId);
        await saveStoreAsync(store);
        return NextResponse.json({
          state: serializeClientState(store, actor),
          convexSynced: true,
        });
      }
      if (convexRes.reason === 'refunded' || convexRes.reason === 'failed') {
        return NextResponse.json(
          { error: `Paiement ${convexRes.reason} : impossible de le valider.` },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: 'Paiement introuvable.' }, { status: 404 });
    }
    const payment = store.payments[idx];
    if (payment.status === 'refunded' || payment.status === 'failed') {
      return NextResponse.json(
        { error: `Paiement ${payment.status} : impossible de le valider.` },
        { status: 409 }
      );
    }
    if (payment.planId) {
      await hydrateStorePlansFromConvex(store);
    }
    const plan = payment.planId
      ? store.plans.find((p) => p.id === payment.planId)
      : undefined;
    const result = processPaymentWebhook({
      payment,
      existingEntitlements: store.entitlements,
      plan,
    });
    store.payments[idx] = result.alreadyProcessed
      ? result.updatedPayment
      : {
          ...result.updatedPayment,
          validatedBy: actor.id,
          validatedAt: new Date().toISOString(),
        };
    for (const ent of result.createdOrExtendedEntitlements) {
      const entIdx = store.entitlements.findIndex((e) => e.id === ent.id);
      if (entIdx >= 0) store.entitlements[entIdx] = ent;
      else store.entitlements.push(ent);
    }
    logAudit('Rapprochement paiement', payment.reference);
    await saveStoreAsync(store);
    const convexRes = await syncPaymentConfirmToConvex({
      reference: payment.reference,
      paymentId,
      receivedAmountFcfa: payment.amountFcfa,
    });
    return NextResponse.json({
      state: serializeClientState(store, actor),
      convexSynced: convexRes.synced,
    });
  }

  if (action === 'reject_payment') {
    if (!hasPermission(actorRole, 'payment:reconcile')) {
      return NextResponse.json({ error: 'Permission payment:reconcile requise.' }, { status: 403 });
    }
    const paymentId = String(body.paymentId ?? '').trim();
    const reference =
      typeof body.reference === 'string' ? body.reference.trim() : '';
    const reason = typeof body.reason === 'string' ? body.reason : undefined;
    const payment = store.payments.find(
      (p) => p.id === paymentId || (reference && p.reference === reference)
    );
    if (!payment) {
      const convexRes = await syncPaymentRejectToConvex({
        reference: reference || undefined,
        paymentId: paymentId || undefined,
        reason,
      });
      if (convexRes.synced) {
        logAudit('Rejet paiement', reference || paymentId);
        await saveStoreAsync(store);
        return NextResponse.json({
          state: serializeClientState(store, actor),
          convexSynced: true,
        });
      }
      if (
        convexRes.reason &&
        convexRes.reason !== 'not_found' &&
        convexRes.reason !== 'unauthenticated'
      ) {
        return NextResponse.json(
          { error: 'Seul un paiement en attente peut être rejeté.' },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: 'Paiement introuvable.' }, { status: 404 });
    }
    if (payment.status !== 'pending') {
      return NextResponse.json({ error: 'Seul un paiement en attente peut être rejeté.' }, { status: 409 });
    }
    payment.status = 'failed';
    payment.validatedBy = actor.id;
    payment.validatedAt = new Date().toISOString();
    logAudit('Rejet paiement', payment.reference);
    await saveStoreAsync(store);
    const convexRes = await syncPaymentRejectToConvex({
      reference: payment.reference,
      paymentId,
      reason,
    });
    return NextResponse.json({
      state: serializeClientState(store, actor),
      convexSynced: convexRes.synced,
    });
  }

  if (action === 'refund_payment') {
    if (!hasPermission(actorRole, 'payment:refund')) {
      return NextResponse.json({ error: 'Permission payment:refund requise.' }, { status: 403 });
    }
    const paymentId = String(body.paymentId ?? '').trim();
    const reference =
      typeof body.reference === 'string' ? body.reference.trim() : '';
    const payment = store.payments.find(
      (p) => p.id === paymentId || (reference && p.reference === reference)
    );
    if (!payment) {
      const convexRes = await syncPaymentRefundToConvex({
        reference: reference || undefined,
        paymentId: paymentId || undefined,
      });
      if (convexRes.synced) {
        logAudit('Remboursement', reference || paymentId);
        await saveStoreAsync(store);
        return NextResponse.json({
          state: serializeClientState(store, actor),
          convexSynced: true,
        });
      }
      if (
        convexRes.reason &&
        convexRes.reason !== 'not_found' &&
        convexRes.reason !== 'unauthenticated'
      ) {
        return NextResponse.json(
          { error: 'Seul un paiement confirmé peut être remboursé.' },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: 'Paiement introuvable.' }, { status: 404 });
    }
    payment.status = 'refunded';
    logAudit('Remboursement', payment.reference);
    await saveStoreAsync(store);
    const convexRes = await syncPaymentRefundToConvex({
      reference: payment.reference,
      paymentId,
    });
    return NextResponse.json({
      state: serializeClientState(store, actor),
      convexSynced: convexRes.synced,
    });
  }

  if (action === 'grant_entitlement') {
    if (!hasPermission(actorRole, 'subscription:manage')) {
      return NextResponse.json({ error: 'Permission subscription:manage requise.' }, { status: 403 });
    }
    const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
    if (!userId) {
      return NextResponse.json({ error: 'userId requis.' }, { status: 400 });
    }
    const scope = (body.scope ?? 'all_courses') as 'all_courses' | 'reinforcement';
    const endsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    store.entitlements.push({
      id: `ent_grant_${Date.now()}`,
      userId,
      scope,
      startsAt: new Date().toISOString(),
      endsAt,
      source: 'admin_grant',
      active: true,
    });
    logAudit('Geste admin (+30j)', `${userId} · ${scope}`);
    await saveStoreAsync(store);
    void syncAdminGrantSubscriptionToConvex({ userId, scope, durationDays: 30 });
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'revoke_entitlement') {
    if (!hasPermission(actorRole, 'subscription:manage')) {
      return NextResponse.json({ error: 'Permission subscription:manage requise.' }, { status: 403 });
    }
    const entitlementId = String(body.entitlementId ?? '');
    const ent = store.entitlements.find((e) => e.id === entitlementId);
    if (ent) {
      ent.active = false;
      logAudit('Révocation accès', `${ent.userId} · ${ent.scope}`);
      await saveStoreAsync(store);
      void syncAdminRevokeSubscriptionToConvex(entitlementId);
    }
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'assign_user_role') {
    if (!hasPermission(actorRole, 'role:manage') && actor.role !== 'admin') {
      return NextResponse.json({ error: 'Permission role:manage requise.' }, { status: 403 });
    }
    const targetUserId = String(body.userId ?? '');
    const nextRole = String(body.roleName ?? 'Student') as PlatformRole;
    if (!['Student', 'Instructor', 'Admin', 'SuperAdmin'].includes(nextRole)) {
      return NextResponse.json({ error: 'Rôle invalide.' }, { status: 400 });
    }
    const targetUser = store.users.find((u) => u.id === targetUserId);
    if (!targetUser) {
      return NextResponse.json({ error: 'Utilisateur introuvable.' }, { status: 404 });
    }
    targetUser.role = nextRole;
    logAudit('Attribution rôle RBAC', `${targetUser.name} → ${nextRole}`);
    await saveStoreAsync(store);
    void syncAssignUserRoleToConvex({ targetUserId, roleName: nextRole });
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  /* -------------------- MODERATION & CATEGORIES -------------------- */

  if (action === 'answer_question') {
    const qId = String(body.questionId ?? '');
    const reply = String(body.reply ?? '').trim();
    const q = store.lessonQuestions.find((item) => item.id === qId);
    if (q && reply) {
      q.status = 'Répondu';
      q.replies.push({
        id: `lqr_${Date.now()}`,
        author: 'Équipe Learnity',
        role: 'team',
        date: "Aujourd'hui",
        content: reply,
      });
      logAudit('Réponse question', q.author);
      await saveStoreAsync(store);
      void syncAnswerLessonQuestionToConvex({
        questionId: qId,
        reply,
        authorName: actor.name,
      });
    }
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'moderate_review') {
    const reviewId = String(body.reviewId ?? '');
    const status = body.status as 'Publié' | 'Masqué' | 'En attente';
    const rev = store.reviews.find((r) => r.id === reviewId);
    if (rev) {
      rev.status = status;
      logAudit('Modération avis', `${rev.author} → ${status}`);
      await saveStoreAsync(store);
    }
    await syncReviewModerationToConvex({ reviewId, status });
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'mark_contact_status') {
    const messageId = String(body.messageId ?? '');
    const status = body.status === 'Traité' ? 'Traité' : 'Nouveau';
    const msg = (store.contactMessages ?? []).find((m) => m.id === messageId);
    if (msg) {
      msg.status = status;
      logAudit('Traitement message contact', `${msg.name} → ${status}`);
      await saveStoreAsync(store).catch(() => {});
    }
    // Persist status change to Convex (awaited so serverless never drops the write)
    await syncContactMessageStatusToConvex({ localId: messageId, status });
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'add_category') {
    const domain = String(body.domain ?? '').trim();
    const tech = String(body.technology ?? '').trim();
    if (domain && tech) {
      const cat = store.categories.find(
        (c) => c.domain.toLowerCase() === domain.toLowerCase()
      );
      if (cat) {
        if (!cat.technologies.includes(tech)) cat.technologies.push(tech);
      } else {
        store.categories.push({
          id: `cat_${Date.now()}`,
          domain,
          technologies: [tech],
        });
      }
      logAudit('Ajout catégorie', `${domain} › ${tech}`);
      await persistCategoryToConvex({ domain, technologies: [tech] });
      await hydrateStoreCoursesFromConvex(store, { isStaff: true, force: true });
      await saveStoreAsync(store);
    }
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  /* -------------------- UNCHK RENFORCEMENT ADMIN -------------------- */

  if (action === 'add_filiere') {
    const name = String(body.name ?? '').trim();
    const code = String(body.code ?? '').trim().toUpperCase();
    const status = body.status === 'Ouverte' ? 'Ouverte' : 'Bientôt';
    if (!name || !code) {
      return NextResponse.json({ error: 'Nom et code de la filière requis.' }, { status: 400 });
    }
    const defaultSemesters = ['S1 · L1', 'S2 · L1', 'S3 · L2', 'S4 · L2', 'S5 · L3'];
    const rawSemesters = Array.isArray(body.semesters)
      ? body.semesters.map((s: unknown) => String(s).trim()).filter(Boolean)
      : defaultSemesters;
    const newFiliere = {
      id: `fil_${Date.now()}`,
      code,
      name,
      university: 'UNCHK — Université numérique Cheikh Hamidou Kane',
      status: status as 'Ouverte' | 'Bientôt',
      semesters: rawSemesters.length > 0 ? rawSemesters : defaultSemesters,
    };
    store.filieres = store.filieres ?? [];
    store.filieres.push(newFiliere);
    logAudit('Création filière UNCHK', `${code} · ${name}`);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('filiere', newFiliere.id, newFiliere);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'update_filiere') {
    const filiereId = String(body.filiereId ?? '');
    const fil = (store.filieres ?? []).find((f) => f.id === filiereId);
    if (!fil) {
      return NextResponse.json({ error: 'Filière introuvable.' }, { status: 404 });
    }
    if (body.name !== undefined && String(body.name).trim()) {
      fil.name = String(body.name).trim();
    }
    if (body.status === 'Ouverte' || body.status === 'Bientôt') {
      fil.status = body.status;
    }
    logAudit('Modification filière UNCHK', fil.name);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('filiere', fil.id, fil);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'delete_filiere') {
    const filiereId = String(body.filiereId ?? '');
    const idx = (store.filieres ?? []).findIndex((f) => f.id === filiereId);
    if (idx === -1) {
      return NextResponse.json({ error: 'Filière introuvable.' }, { status: 404 });
    }
    const [removed] = store.filieres.splice(idx, 1);
    logAudit('Suppression filière UNCHK', `${removed.code} · ${removed.name}`);
    await saveStoreAsync(store);
    await deleteCatalogEntityFromConvex('filiere', filiereId);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'add_ue') {
    const code = String(body.code ?? '').trim().toUpperCase();
    const title = String(body.title ?? '').trim();
    const semesterRaw = String(body.semester ?? 'IDA · S5 · L3');
    const academicYear = String(body.academicYear ?? '2026-2027');
    if (!code || !title) {
      return NextResponse.json(
        { error: 'Code et intitulé de l’UE requis.' },
        { status: 400 }
      );
    }
    const levelMatch = semesterRaw.match(/L[1-3]/);
    const semMatch = semesterRaw.match(/S[1-5]/);
    const level = (levelMatch?.[0] ?? 'L3') as 'L1' | 'L2' | 'L3';
    const semester = (semMatch?.[0] ?? 'S5') as 'S1' | 'S2' | 'S3' | 'S4' | 'S5';

    const filCodeFromSem = semesterRaw.split('·')[0]?.trim().toUpperCase();
    const filArg = String(body.filiere ?? '').trim();
    const matchedFiliere = (store.filieres ?? []).find(
      (f) =>
        (filArg && (f.name.toLowerCase() === filArg.toLowerCase() || f.code.toUpperCase() === filArg.toUpperCase())) ||
        (filCodeFromSem && f.code.toUpperCase() === filCodeFromSem)
    );
    const filiereLabel = matchedFiliere
      ? matchedFiliere.name.includes(`(${matchedFiliere.code})`)
        ? matchedFiliere.name
        : `${matchedFiliere.name} (${matchedFiliere.code})`
      : filArg || "Informatique, Développement d'Applications (IDA)";

    const existingCourse = (store.renforcementCourses ?? []).find(
      (c) => c.ueCode?.toUpperCase() === code
    );
    const newUe: UeDirectoryItem = {
      code,
      title,
      university: 'UNCHK',
      filiere: filiereLabel,
      level,
      semester,
      credits: Math.max(1, Number(body.credits ?? 5) || 5),
      academicYear,
      status: body.status === 'Publiée' ? 'Publiée' : 'Brouillon',
      examPrepReady: Boolean(body.examPrepReady),
      courseSlug: existingCourse?.slug ?? '',
    };
    store.ueDirectory.push(newUe);
    logAudit('Création UE', `${code} · ${title}`);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('ue', newUe.code, newUe);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'update_ue') {
    const code = String(body.code ?? '').trim().toUpperCase();
    const ue = store.ueDirectory.find((u) => u.code === code);
    if (!ue) {
      return NextResponse.json({ error: 'UE introuvable.' }, { status: 404 });
    }
    if (body.title !== undefined && String(body.title).trim()) {
      ue.title = String(body.title).trim();
    }
    if (body.credits !== undefined) {
      ue.credits = Math.max(1, Number(body.credits) || ue.credits);
    }
    if (body.status === 'Publiée' || body.status === 'Brouillon') {
      ue.status = body.status;
    }
    if (body.examPrepReady !== undefined) {
      ue.examPrepReady = Boolean(body.examPrepReady);
    }
    logAudit('Modification UE', `${ue.code} · ${ue.title}`);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('ue', ue.code, ue);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'delete_ue') {
    const code = String(body.code ?? '').trim().toUpperCase();
    const idx = (store.ueDirectory ?? []).findIndex((u) => u.code.toUpperCase() === code);
    if (idx === -1) {
      return NextResponse.json({ error: 'UE introuvable.' }, { status: 404 });
    }
    const [removed] = store.ueDirectory.splice(idx, 1);

    const removedPqs = (store.probableQuestions ?? []).filter(
      (p) => p.ueCode.toUpperCase() === code
    );
    store.probableQuestions = (store.probableQuestions ?? []).filter(
      (p) => p.ueCode.toUpperCase() !== code
    );

    const removedFcs = (store.flashcards ?? []).filter(
      (f) => f.ueCode.toUpperCase() === code
    );
    store.flashcards = (store.flashcards ?? []).filter(
      (f) => f.ueCode.toUpperCase() !== code
    );

    const removedLives = (store.liveSessions ?? []).filter(
      (s) => s.ueCode.toUpperCase() === code
    );
    if (isGoogleCalendarConfigured()) {
      for (const live of removedLives) {
        if (live.googleEventId) {
          try {
            await deleteMeetEvent(live.googleEventId);
          } catch {
            // Best-effort remote cleanup.
          }
        }
      }
    }
    store.liveSessions = (store.liveSessions ?? []).filter(
      (s) => s.ueCode.toUpperCase() !== code
    );

    const remainingCoursesCount = (store.renforcementCourses ?? []).filter(
      (c) => c.ueCode?.toUpperCase() === code
    ).length;

    logAudit(
      'Suppression UE',
      `${removed.code} · ${removed.title} (${removedPqs.length} questions, ${removedFcs.length} flashcards, ${removedLives.length} lives supprimés)`
    );
    await saveStoreAsync(store);
    await Promise.all([
      deleteCatalogEntityFromConvex('ue', removed.code),
      ...removedPqs.map((p) =>
        deleteCatalogEntityFromConvex('probable_question', p.id)
      ),
      ...removedFcs.map((f) => deleteCatalogEntityFromConvex('flashcard', f.id)),
      ...removedLives.map((s) =>
        deleteCatalogEntityFromConvex('live_session', s.id)
      ),
    ]);
    return NextResponse.json({
      deletedCounts: {
        probableQuestions: removedPqs.length,
        flashcards: removedFcs.length,
        liveSessions: removedLives.length,
      },
      remainingCoursesCount,
      state: serializeClientState(store, actor),
    });
  }

  if (action === 'create_renforcement_course') {
    const title = String(body.title ?? '').trim();
    const ueCode = String(body.ueCode ?? '').trim().toUpperCase();
    const semester = String(body.semester ?? 'S5').trim();
    const level = (body.level ?? 'Intermédiaire') as Course['level'];
    const subtitle = String(body.subtitle ?? '').trim() || `Contenu de renforcement pour l'UE ${ueCode}`;
    const technology = String(body.technology ?? 'Informatique / Web').trim();
    const credits = Math.max(1, Number(body.credits ?? 5) || 5);
    const initialLessonTitle = String(body.lessonTitle ?? '').trim() || `Présentation de l'UE ${ueCode}`;
    const initialLessonVideoUrl = String(body.videoUrl ?? '').trim();
    const initialLessonDuration = String(body.duration ?? '12:00').trim();

    if (!title || !ueCode) {
      return NextResponse.json({ error: 'Titre et code UE requis.' }, { status: 400 });
    }

    const courseId = `ue_${ueCode.toLowerCase()}_${Date.now()}`;
    const slug = `${ueCode.toLowerCase()}-${slugifyCourseTitle(title)}-${Date.now().toString().slice(-4)}`;
    const chId = `ch_${Date.now()}`;
    const lessonId = `l_${Date.now()}`;

    const newCourse: Course = {
      id: courseId,
      slug,
      kind: 'reinforcement',
      ueCode,
      semester,
      credits,
      examPrepReady: true,
      title,
      subtitle,
      domain: 'Renforcement UNCHK',
      technology,
      level,
      format: initialLessonVideoUrl ? 'Vidéo' : 'Texte',
      status: (body.status ?? 'Brouillon') as CourseStatus,
      isNew: true,
      lessonCount: 1,
      quizCount: 0,
      totalDuration: initialLessonDuration || '1 h 00',
      lifetimePriceFcfa: 0,
      accentVariant: 'dark',
      iconText: ueCode,
      prerequisites: 'Programme UNCHK de la filière.',
      objectives: [
        'Comprendre les fondamentaux de cette unité d’enseignement',
        'Acquérir les méthodes pour réussir les examens',
      ],
      tags: ['unchk', ueCode.toLowerCase(), semester.toLowerCase()],
      ownerId: actor.id,
      chapters: [
        {
          id: chId,
          courseId,
          order: 1,
          title: 'Chapitre 1 : Introduction & Fondamentaux',
          description: `Concepts fondamentaux de l'UE ${ueCode}`,
          lessons: [
            {
              id: lessonId,
              chapterId: chId,
              title: initialLessonTitle,
              type: initialLessonVideoUrl ? 'Vidéo' : 'Texte',
              duration: initialLessonDuration,
              previewRank: 1,
              xpReward: 10,
              summary: `Introduction générale au programme de l'UE ${ueCode}.`,
              videoUrl: initialLessonVideoUrl || undefined,
              videoSourceType: initialLessonVideoUrl?.startsWith('/api/videos/') ? 'upload' : 'url',
            },
          ],
        },
      ],
    };

    syncCourseCounts(newCourse);
    store.renforcementCourses = store.renforcementCourses ?? [];
    store.renforcementCourses.push(newCourse);

    const ue = (store.ueDirectory ?? []).find((u) => u.code === ueCode);
    if (ue) {
      ue.courseSlug = slug;
    }

    logAudit('Création cours renforcement', `${ueCode} · ${title}`);
    const [convexRes] = await Promise.all([
      persistCourseToConvex(newCourse),
      ue ? persistCatalogEntityToConvex('ue', ue.code, ue) : Promise.resolve({ ok: true }),
    ]);
    if (convexRes.ok && convexRes.courseId) {
      await hydrateStoreCoursesFromConvex(store, { isStaff: true, force: true });
    }
    await saveStoreAsync(store);
    return NextResponse.json({
      createdCourseId: convexRes.courseId ?? newCourse.id,
      state: serializeClientState(store, actor),
    });
  }

  if (action === 'add_probable_question') {
    const ueCode = String(body.ueCode ?? 'INF351').trim().toUpperCase();
    const question = String(body.question ?? '').trim();
    const modelAnswer = String(body.modelAnswer ?? '').trim();
    if (!question || !modelAnswer) {
      return NextResponse.json({ error: 'Question et réponse type requises.' }, { status: 400 });
    }
    const newPq = {
      id: `pq_${Date.now()}`,
      ueCode,
      question,
      modelAnswer,
    };
    store.probableQuestions.push(newPq);
    logAudit('Ajout question examen', ueCode);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('probable_question', newPq.id, newPq);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'update_probable_question') {
    const id = String(body.id ?? '');
    const pq = (store.probableQuestions ?? []).find((p) => p.id === id);
    if (!pq) {
      return NextResponse.json({ error: 'Question introuvable.' }, { status: 404 });
    }
    if (body.ueCode) pq.ueCode = String(body.ueCode).trim().toUpperCase();
    if (body.question) pq.question = String(body.question).trim();
    if (body.modelAnswer) pq.modelAnswer = String(body.modelAnswer).trim();
    logAudit('Modification question examen', `${pq.ueCode} · ${pq.question.slice(0, 30)}`);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('probable_question', pq.id, pq);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'delete_probable_question') {
    const id = String(body.id ?? '');
    store.probableQuestions = store.probableQuestions.filter((p) => p.id !== id);
    logAudit('Suppression question examen', id);
    await saveStoreAsync(store);
    await deleteCatalogEntityFromConvex('probable_question', id);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'add_flashcard') {
    const ueCode = String(body.ueCode ?? 'INF351').trim().toUpperCase();
    const front = String(body.front ?? '').trim();
    const back = String(body.back ?? '').trim();
    const hint = typeof body.hint === 'string' ? body.hint.trim() : '';
    if (!front || !back) {
      return NextResponse.json({ error: 'Recto et verso requis.' }, { status: 400 });
    }
    const newFc = {
      id: `fc_${Date.now()}`,
      ueCode,
      front,
      back,
      ...(hint ? { hint } : {}),
    };
    store.flashcards.push(newFc);
    logAudit('Ajout flashcard', ueCode);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('flashcard', newFc.id, newFc);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'update_flashcard') {
    const id = String(body.id ?? '');
    const fc = (store.flashcards ?? []).find((f) => f.id === id);
    if (!fc) {
      return NextResponse.json({ error: 'Flashcard introuvable.' }, { status: 404 });
    }
    if (body.ueCode) fc.ueCode = String(body.ueCode).trim().toUpperCase();
    if (body.front) fc.front = String(body.front).trim();
    if (body.back) fc.back = String(body.back).trim();
    if (typeof body.hint === 'string') {
      const trimmedHint = body.hint.trim();
      fc.hint = trimmedHint || undefined;
    }
    logAudit('Modification flashcard', `${fc.ueCode} · ${fc.front.slice(0, 30)}`);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('flashcard', fc.id, fc);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'delete_flashcard') {
    const id = String(body.id ?? '');
    store.flashcards = store.flashcards.filter((f) => f.id !== id);
    logAudit('Suppression flashcard', id);
    await saveStoreAsync(store);
    await deleteCatalogEntityFromConvex('flashcard', id);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'add_live_session') {
    const ueCode = String(body.ueCode ?? 'INF351').trim().toUpperCase();
    const title = String(body.title ?? '').trim();
    const rawStartsAt = typeof body.startsAt === 'string' ? body.startsAt.trim() : '';
    const parsedStartMs = rawStartsAt ? Date.parse(rawStartsAt) : NaN;
    const hasValidStart = !Number.isNaN(parsedStartMs);
    const rawDuration = Number(body.durationMinutes);
    const durationMinutes =
      Number.isFinite(rawDuration) && rawDuration >= 15 && rawDuration <= 360
        ? Math.round(rawDuration)
        : 60;
    const startsAt = hasValidStart ? new Date(parsedStartMs).toISOString() : undefined;
    const endsAt = hasValidStart
      ? new Date(parsedStartMs + durationMinutes * 60_000).toISOString()
      : undefined;

    const dateLabel =
      String(body.dateLabel ?? '').trim() || (startsAt ? formatSessionDateLabel(startsAt) : '');
    const timeLabel =
      String(body.timeLabel ?? '').trim() || (startsAt ? formatSessionTimeLabel(startsAt) : '');
    const ue = store.ueDirectory.find((u) => u.code === ueCode);
    const ueTitle = ue?.title ?? 'Renforcement UNCHK';

    if (!title || !dateLabel || !timeLabel) {
      return NextResponse.json(
        { error: 'Titre, date et heure requis.' },
        { status: 400 }
      );
    }

    const autoCreateMeet = Boolean(body.autoCreateMeet);
    let meetUrl = validateHttpUrl(String(body.meetUrl ?? ''));
    let googleEventId: string | undefined;
    let googleCalendarLink: string | undefined;
    let syncSource: 'google_calendar' | 'manual' = 'manual';
    let warning: string | undefined;

    if (autoCreateMeet && isGoogleCalendarConfigured()) {
      if (!startsAt || !endsAt) {
        return NextResponse.json(
          { error: 'Une date et une heure valides sont requises pour générer un Google Meet.' },
          { status: 400 }
        );
      }
      try {
        const created = await createMeetEvent({
          ueCode,
          ueTitle,
          title,
          startsAt,
          endsAt,
        });
        meetUrl = created.meetUrl;
        googleEventId = created.eventId;
        googleCalendarLink = created.htmlLink;
        syncSource = 'google_calendar';
      } catch (err) {
        if (!meetUrl) {
          return NextResponse.json(
            {
              error:
                err instanceof Error
                  ? `Google Calendar : ${err.message}`
                  : 'Impossible de créer le Google Meet automatiquement.',
            },
            { status: 502 }
          );
        }
        warning =
          err instanceof Error
            ? `Sync Google Calendar échouée (${err.message}), lien manuel utilisé.`
            : 'Sync Google Calendar échouée, lien manuel utilisé.';
      }
    }

    if (!meetUrl) {
      return NextResponse.json(
        { error: 'Lien Google Meet HTTPS valide requis (ou active la génération automatique).' },
        { status: 400 }
      );
    }

    const newSession = {
      id: `live_${Date.now()}`,
      ueCode,
      ueTitle,
      title,
      dateLabel,
      timeLabel,
      startsAt,
      endsAt,
      durationMinutes: hasValidStart ? durationMinutes : undefined,
      platform: 'Google Meet' as const,
      meetUrl,
      googleEventId,
      googleCalendarLink,
      syncSource,
      status: 'upcoming' as const,
    };
    store.liveSessions.unshift(newSession);
    logAudit(
      'Planification live',
      `${ueCode} · ${title}${syncSource === 'google_calendar' ? ' (Google Calendar)' : ''}`
    );
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('live_session', newSession.id, newSession);
    return NextResponse.json({
      state: serializeClientState(store, actor),
      session: newSession,
      warning,
    });
  }

  if (action === 'update_live_session') {
    const id = String(body.id ?? '');
    const session = store.liveSessions.find((s) => s.id === id);
    if (!session) {
      return NextResponse.json({ error: 'Séance introuvable.' }, { status: 404 });
    }
    let calendarDirty = false;

    if (body.title !== undefined && String(body.title).trim()) {
      const nextTitle = String(body.title).trim();
      if (nextTitle !== session.title) calendarDirty = true;
      session.title = nextTitle;
    }
    if (body.startsAt !== undefined) {
      const rawStartsAt = String(body.startsAt).trim();
      if (rawStartsAt) {
        const parsedMs = Date.parse(rawStartsAt);
        if (Number.isNaN(parsedMs)) {
          return NextResponse.json({ error: 'Date/heure de début invalide.' }, { status: 400 });
        }
        const rawDur = Number(body.durationMinutes ?? session.durationMinutes ?? 60);
        const durationMinutes =
          Number.isFinite(rawDur) && rawDur >= 15 && rawDur <= 360 ? Math.round(rawDur) : 60;
        const nextStartIso = new Date(parsedMs).toISOString();
        const nextEndIso = new Date(parsedMs + durationMinutes * 60_000).toISOString();
        if (nextStartIso !== session.startsAt || nextEndIso !== session.endsAt) {
          calendarDirty = true;
        }
        session.startsAt = nextStartIso;
        session.endsAt = nextEndIso;
        session.durationMinutes = durationMinutes;
        session.dateLabel = formatSessionDateLabel(nextStartIso);
        session.timeLabel = formatSessionTimeLabel(nextStartIso);
      }
    } else if (body.durationMinutes !== undefined && session.startsAt) {
      const rawDur = Number(body.durationMinutes);
      if (Number.isFinite(rawDur) && rawDur >= 15 && rawDur <= 360) {
        const durationMinutes = Math.round(rawDur);
        session.durationMinutes = durationMinutes;
        session.endsAt = new Date(
          Date.parse(session.startsAt) + durationMinutes * 60_000
        ).toISOString();
        calendarDirty = true;
      }
    }
    if (body.dateLabel !== undefined && String(body.dateLabel).trim()) {
      session.dateLabel = String(body.dateLabel).trim();
    }
    if (body.timeLabel !== undefined && String(body.timeLabel).trim()) {
      session.timeLabel = String(body.timeLabel).trim();
    }
    if (body.meetUrl !== undefined && String(body.meetUrl).trim()) {
      const safeMeet = validateHttpUrl(String(body.meetUrl));
      if (!safeMeet) {
        return NextResponse.json({ error: 'Lien Google Meet invalide.' }, { status: 400 });
      }
      session.meetUrl = safeMeet;
    }
    if (body.replayUrl !== undefined) {
      const rawReplay = String(body.replayUrl).trim();
      if (!rawReplay) {
        session.replayUrl = undefined;
      } else {
        const safeReplay = validateVideoUrl(rawReplay);
        if (!safeReplay) {
          return NextResponse.json({ error: 'Lien Replay invalide.' }, { status: 400 });
        }
        session.replayUrl = safeReplay;
      }
    }
    if (body.replayDuration !== undefined) {
      const rawReplayDuration = String(body.replayDuration).trim();
      session.replayDuration = rawReplayDuration || undefined;
    }
    if (body.status === 'upcoming' || body.status === 'replay') {
      session.status = body.status;
    }

    let warning: string | undefined;
    if (calendarDirty && session.googleEventId && isGoogleCalendarConfigured()) {
      try {
        const updated = await updateMeetEvent(session.googleEventId, {
          ueCode: session.ueCode,
          ueTitle: session.ueTitle,
          title: session.title,
          startsAt: session.startsAt,
          endsAt: session.endsAt,
        });
        if (updated.htmlLink) session.googleCalendarLink = updated.htmlLink;
      } catch (err) {
        warning =
          err instanceof Error
            ? `Sauvegardé dans Learnity, mais synchro Google Calendar échouée : ${err.message}`
            : 'Sauvegardé dans Learnity, mais synchro Google Calendar échouée.';
      }
    }

    logAudit('Mise à jour séance live', `${session.ueCode} · ${session.status}`);
    await saveStoreAsync(store);
    await persistCatalogEntityToConvex('live_session', session.id, session);
    return NextResponse.json({ state: serializeClientState(store, actor), warning });
  }

  if (action === 'delete_live_session') {
    const id = String(body.id ?? '');
    const existing = store.liveSessions.find((s) => s.id === id);
    if (existing?.googleEventId && isGoogleCalendarConfigured()) {
      try {
        await deleteMeetEvent(existing.googleEventId);
      } catch {
        // Best-effort remote cleanup so admins can always remove stale sessions.
      }
    }
    store.liveSessions = store.liveSessions.filter((s) => s.id !== id);
    logAudit('Suppression séance live', id);
    await saveStoreAsync(store);
    await deleteCatalogEntityFromConvex('live_session', id);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  /* -------------------- PRACTICE LAB & GUIDED PROJECTS CRUD -------------------- */

  const sanitizeFiles = (raw: unknown): WorkspaceFiles => {
    const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    return {
      html: typeof obj.html === 'string' ? obj.html.slice(0, 48_000) : '',
      css: typeof obj.css === 'string' ? obj.css.slice(0, 48_000) : '',
      js: typeof obj.js === 'string' ? obj.js.slice(0, 48_000) : '',
      ts: typeof obj.ts === 'string' ? obj.ts.slice(0, 48_000) : '',
    };
  };

  const sanitizeLines = (raw: unknown): string[] => {
    if (!Array.isArray(raw)) return [];
    return raw
      .map((item) => String(item ?? '').trim())
      .filter(Boolean)
      .slice(0, 30);
  };

  const sanitizeTests = (raw: unknown): AutomatedTestCase[] => {
    if (!Array.isArray(raw)) return [];
    const allowedKinds = new Set(['js_eval', 'html_contains', 'css_contains', 'console_includes']);
    return raw
      .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
      .map((t, idx) => {
        const rawKind = String(t.kind ?? 'js_eval');
        const kind = (allowedKinds.has(rawKind) ? rawKind : 'js_eval') as AutomatedTestCase['kind'];
        return {
          id: String(t.id ?? `t_${idx + 1}`).trim() || `t_${idx + 1}`,
          label: String(t.label ?? `Test ${idx + 1}`).trim() || `Test ${idx + 1}`,
          kind,
          assertionCode:
            typeof t.assertionCode === 'string' && t.assertionCode.trim()
              ? t.assertionCode.trim()
              : undefined,
          expectedPattern:
            typeof t.expectedPattern === 'string' && t.expectedPattern.trim()
              ? t.expectedPattern.trim()
              : undefined,
          regexPattern:
            typeof t.regexPattern === 'string' && t.regexPattern.trim()
              ? t.regexPattern.trim()
              : undefined,
          hint: typeof t.hint === 'string' && t.hint.trim() ? t.hint.trim() : undefined,
        };
      })
      .slice(0, 25);
  };

  const sanitizeDifficulty = (raw: unknown): LabDifficulty => {
    if (raw === 'Intermédiaire' || raw === 'Avancé') return raw;
    return 'Débutant';
  };

  const sanitizeLanguage = (raw: unknown): CodeLanguage => {
    if (raw === 'html' || raw === 'css' || raw === 'typescript') return raw;
    return 'javascript';
  };

  const sanitizeScrimSteps = (raw: unknown): ScrimCheckpoint[] | undefined => {
    if (!Array.isArray(raw)) return undefined;
    const allowedKinds = new Set(['start', 'step', 'solution']);
    const allowedFocus = new Set(['html', 'css', 'js', 'ts']);
    const cleaned = raw
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx): ScrimCheckpoint => {
        const rawKind = String(item.kind ?? 'step');
        const kind = (allowedKinds.has(rawKind) ? rawKind : 'step') as ScrimCheckpoint['kind'];
        const rawFocus = typeof item.focusFile === 'string' ? item.focusFile : '';
        const rawAudioUrl = typeof item.audioUrl === 'string' ? item.audioUrl.trim() : '';
        const safeAudioUrl =
          rawAudioUrl.startsWith('/api/lab/audio/') ||
          rawAudioUrl.startsWith('https://') ||
          rawAudioUrl.startsWith('http://')
            ? rawAudioUrl.slice(0, 500)
            : undefined;
        const durationNum = Number(item.audioDurationSec);
        return {
          id: String(item.id ?? `step_${idx + 1}`).trim() || `step_${idx + 1}`,
          order: Number.isFinite(Number(item.order)) ? Number(item.order) : idx,
          label: String(item.label ?? `Étape ${idx + 1}`).trim().slice(0, 80) || `Étape ${idx + 1}`,
          note: String(item.note ?? '').trim().slice(0, 400),
          kind,
          files: sanitizeFiles(item.files),
          audioUrl: safeAudioUrl,
          audioDurationSec:
            Number.isFinite(durationNum) && durationNum > 0
              ? Math.round(durationNum * 10) / 10
              : undefined,
          focusFile: allowedFocus.has(rawFocus) ? (rawFocus as WorkspaceTabKey) : undefined,
        };
      })
      .slice(0, 20)
      .sort((a, b) => a.order - b.order)
      .map((step, idx) => ({ ...step, order: idx }));
    return cleaned.length > 0 ? cleaned : undefined;
  };

  if (action === 'upsert_coding_exercise') {
    const title = String(body.title ?? '').trim();
    if (!title) {
      return NextResponse.json({ error: 'Le titre de l’exercice est requis.' }, { status: 400 });
    }
    const rawSlug = String(body.slug ?? '').trim();
    const slug = slugifyCourseTitle(rawSlug || title);
    if (!slug) {
      return NextResponse.json({ error: 'Slug invalide.' }, { status: 400 });
    }
    const rawCategory = String(body.category ?? 'JavaScript');
    const category: CodingExercise['category'] =
      rawCategory === 'HTML/CSS' ||
      rawCategory === 'JavaScript' ||
      rawCategory === 'TypeScript' ||
      rawCategory === 'DOM' ||
      rawCategory === 'React' ||
      rawCategory === 'Next.js'
        ? rawCategory
        : 'JavaScript';

    const courseSlug = String(body.courseSlug ?? '').trim() || undefined;
    const payload: CodingExercise = {
      id: String(body.id ?? '').trim() || `ex_${slug.replace(/-/g, '_')}`,
      slug,
      title,
      description: String(body.description ?? '').trim() || title,
      category,
      primaryLanguage: sanitizeLanguage(body.primaryLanguage),
      difficulty: sanitizeDifficulty(body.difficulty),
      durationMinutes: Math.max(5, Math.min(240, Number(body.durationMinutes ?? 15) || 15)),
      xpReward: Math.max(10, Math.min(500, Number(body.xpReward ?? 40) || 40)),
      courseSlug,
      objectives: sanitizeLines(body.objectives),
      instructions: sanitizeLines(body.instructions),
      validationCriteria: sanitizeLines(body.validationCriteria),
      starterFiles: sanitizeFiles(body.starterFiles),
      tests: sanitizeTests(body.tests),
      solutionFiles: sanitizeFiles(body.solutionFiles),
      solutionExplanation: String(body.solutionExplanation ?? '').trim(),
      sandboxUrl:
        typeof body.sandboxUrl === 'string' && /^https:\/\//i.test(body.sandboxUrl.trim())
          ? body.sandboxUrl.trim().slice(0, 320)
          : undefined,
      scrimSteps: sanitizeScrimSteps(body.scrimSteps),
      isPublished: body.isPublished !== false,
    };

    const existingIdx = store.codingExercises.findIndex(
      (e) => e.slug === slug || (body.originalSlug && e.slug === String(body.originalSlug))
    );
    if (existingIdx >= 0) {
      payload.id = store.codingExercises[existingIdx].id;
      store.codingExercises[existingIdx] = payload;
      logAudit('Modification exercice de code', `${payload.title} (${payload.slug})`);
    } else {
      store.codingExercises.unshift(payload);
      logAudit('Création exercice de code', `${payload.title} (${payload.slug})`);
    }

    invalidateLabCatalogCache();
    await saveStoreAsync(store);
    return NextResponse.json({ exercise: payload, state: serializeClientState(store, actor) });
  }

  if (action === 'delete_coding_exercise') {
    const slug = String(body.slug ?? '').trim();
    if (!slug) {
      return NextResponse.json({ error: 'Slug requis.' }, { status: 400 });
    }
    store.codingExercises = store.codingExercises.filter((e) => e.slug !== slug);
    logAudit('Suppression exercice de code', slug);
    invalidateLabCatalogCache();
    await saveStoreAsync(store);
    void syncDeleteCodingExerciseToConvex(slug);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'upsert_coding_challenge') {
    const title = String(body.title ?? '').trim();
    if (!title) {
      return NextResponse.json({ error: 'Le titre du défi est requis.' }, { status: 400 });
    }
    const rawSlug = String(body.slug ?? '').trim();
    const slug = slugifyCourseTitle(rawSlug || title);
    if (!slug) {
      return NextResponse.json({ error: 'Slug invalide.' }, { status: 400 });
    }
    const primaryLanguage: CodingChallenge['primaryLanguage'] =
      body.primaryLanguage === 'typescript' ? 'typescript' : 'javascript';

    const payload: CodingChallenge = {
      id: String(body.id ?? '').trim() || `ch_${slug.replace(/-/g, '_')}`,
      slug,
      title,
      description: String(body.description ?? '').trim() || title,
      primaryLanguage,
      difficulty: sanitizeDifficulty(body.difficulty),
      estimatedMinutes: Math.max(5, Math.min(240, Number(body.estimatedMinutes ?? 20) || 20)),
      xpReward: Math.max(10, Math.min(500, Number(body.xpReward ?? 60) || 60)),
      tags: sanitizeLines(body.tags),
      objectives: sanitizeLines(body.objectives),
      instructions: sanitizeLines(body.instructions),
      validationCriteria: sanitizeLines(body.validationCriteria),
      starterFiles: sanitizeFiles(body.starterFiles),
      tests: sanitizeTests(body.tests),
      solutionFiles: sanitizeFiles(body.solutionFiles),
      solutionExplanation: String(body.solutionExplanation ?? '').trim(),
      sandboxUrl:
        typeof body.sandboxUrl === 'string' && /^https:\/\//i.test(body.sandboxUrl.trim())
          ? body.sandboxUrl.trim().slice(0, 320)
          : undefined,
      scrimSteps: sanitizeScrimSteps(body.scrimSteps),
      isPublished: body.isPublished !== false,
    };

    const existingIdx = store.codingChallenges.findIndex(
      (c) => c.slug === slug || (body.originalSlug && c.slug === String(body.originalSlug))
    );
    if (existingIdx >= 0) {
      payload.id = store.codingChallenges[existingIdx].id;
      store.codingChallenges[existingIdx] = payload;
      logAudit('Modification défi de code', `${payload.title} (${payload.slug})`);
    } else {
      store.codingChallenges.unshift(payload);
      logAudit('Création défi de code', `${payload.title} (${payload.slug})`);
    }

    invalidateLabCatalogCache();
    await saveStoreAsync(store);
    return NextResponse.json({ challenge: payload, state: serializeClientState(store, actor) });
  }

  if (action === 'delete_coding_challenge') {
    const slug = String(body.slug ?? '').trim();
    if (!slug) {
      return NextResponse.json({ error: 'Slug requis.' }, { status: 400 });
    }
    store.codingChallenges = store.codingChallenges.filter((c) => c.slug !== slug);
    logAudit('Suppression défi de code', slug);
    invalidateLabCatalogCache();
    await saveStoreAsync(store);
    void syncDeleteCodingChallengeToConvex(slug);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'upsert_guided_project') {
    const title = String(body.title ?? '').trim();
    if (!title) {
      return NextResponse.json({ error: 'Le titre du projet est requis.' }, { status: 400 });
    }
    const rawSlug = String(body.slug ?? '').trim();
    const slug = slugifyCourseTitle(rawSlug || title);
    if (!slug) {
      return NextResponse.json({ error: 'Slug invalide.' }, { status: 400 });
    }
    const rawAccent = String(body.accentVariant ?? 'dark');
    const accentVariant: GuidedProject['accentVariant'] =
      rawAccent === 'orange' ||
      rawAccent === 'cream' ||
      rawAccent === 'yellow' ||
      rawAccent === 'peach'
        ? rawAccent
        : 'dark';

    const courseSlug = String(body.courseSlug ?? '').trim() || undefined;
    const payload: GuidedProject = {
      id: String(body.id ?? '').trim() || `proj_${slug.replace(/-/g, '_')}`,
      slug,
      title,
      tagline: String(body.tagline ?? '').trim() || title,
      description: String(body.description ?? '').trim() || title,
      difficulty: sanitizeDifficulty(body.difficulty),
      estimatedHours: String(body.estimatedHours ?? '2h').trim() || '2h',
      xpReward: Math.max(20, Math.min(1000, Number(body.xpReward ?? 150) || 150)),
      courseSlug,
      skills: sanitizeLines(body.skills),
      accentVariant,
      objectives: sanitizeLines(body.objectives),
      instructions: sanitizeLines(body.instructions),
      validationCriteria: sanitizeLines(body.validationCriteria),
      starterFiles: sanitizeFiles(body.starterFiles),
      tests: sanitizeTests(body.tests),
      solutionFiles: sanitizeFiles(body.solutionFiles),
      solutionExplanation: String(body.solutionExplanation ?? '').trim(),
      scrimSteps: sanitizeScrimSteps(body.scrimSteps),
      isPublished: body.isPublished !== false,
    };

    const existingIdx = store.guidedProjects.findIndex(
      (p) => p.slug === slug || (body.originalSlug && p.slug === String(body.originalSlug))
    );
    if (existingIdx >= 0) {
      payload.id = store.guidedProjects[existingIdx].id;
      store.guidedProjects[existingIdx] = payload;
      logAudit('Modification projet guidé', `${payload.title} (${payload.slug})`);
    } else {
      store.guidedProjects.unshift(payload);
      logAudit('Création projet guidé', `${payload.title} (${payload.slug})`);
    }

    invalidateLabCatalogCache();
    await saveStoreAsync(store);
    return NextResponse.json({ project: payload, state: serializeClientState(store, actor) });
  }

  if (action === 'delete_guided_project') {
    const slug = String(body.slug ?? '').trim();
    if (!slug) {
      return NextResponse.json({ error: 'Slug requis.' }, { status: 400 });
    }
    store.guidedProjects = store.guidedProjects.filter((p) => p.slug !== slug);
    logAudit('Suppression projet guidé', slug);
    invalidateLabCatalogCache();
    await saveStoreAsync(store);
    void syncDeleteGuidedProjectToConvex(slug);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  return NextResponse.json({ error: 'Action admin inconnue.' }, { status: 400 });
}
