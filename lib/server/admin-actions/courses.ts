import { NextResponse } from 'next/server';
import { recomputeCourseCounts, slugifyCourseTitle } from '@/lib/core/admin';
import type { LessonContentBlock } from '@/lib/core/lesson-blocks';
import type { Course, CourseStatus, Lesson } from '@/lib/core/types';
import { validateResourceUrl } from '@/lib/core/resource';
import { validateVideoUrl } from '@/lib/core/video';
import {
  deleteCatalogEntityFromConvex,
  deleteCourseFromConvex,
  hydrateStoreCoursesFromConvex,
  persistCatalogEntitiesBulkToConvex,
  persistCourseToConvex,
  persistCoursesBulkToConvex,
} from '@/lib/server/course-catalog-sync';
import { serializeClientState } from '@/lib/server/session';
import {
  purgeDeletedCourseArtifacts,
  saveStoreAsync,
  type ServerStore,
} from '@/lib/server/store';
import type { AdminActionContext } from './billing-users';

export function syncCourseCounts(course: Course) {
  const counts = recomputeCourseCounts(course);
  course.lessonCount = counts.lessonCount;
  course.quizCount = counts.quizCount;
  course.hasFinalTest = counts.hasFinalTest;
  course.format = counts.primaryFormat;
  if (counts.totalDurationSeconds > 0) {
    course.totalDuration = counts.totalDuration;
  }
}

async function persistAndSyncCourse(store: ServerStore, targetCourse: Course) {
  await saveStoreAsync(store);
  const convexRes = await persistCourseToConvex(targetCourse);
  if (convexRes.ok) {
    await hydrateStoreCoursesFromConvex(store, { isStaff: true, force: true });
    await saveStoreAsync(store);
  }
  return convexRes;
}

/**
 * Handles all admin CRUD actions for courses, chapters, lessons, resources, and Convex catalog sync.
 */
export async function handleAdminCourseAction(
  ctx: AdminActionContext
): Promise<NextResponse | null> {
  const { action, body, store, actor, logAudit } = ctx;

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
    await persistAndSyncCourse(store, course);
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
    await persistAndSyncCourse(store, course);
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
    await persistAndSyncCourse(store, course);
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
    await persistAndSyncCourse(store, course);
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
    await persistAndSyncCourse(store, course);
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
    await persistAndSyncCourse(store, course);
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
      await persistAndSyncCourse(store, course);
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
      await persistAndSyncCourse(store, course);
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
    await persistAndSyncCourse(store, course);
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
    await persistAndSyncCourse(store, course);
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
    await persistAndSyncCourse(store, course);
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
    await persistAndSyncCourse(store, course);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  return null;
}
