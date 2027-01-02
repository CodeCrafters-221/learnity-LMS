import { NextResponse } from 'next/server';
import { slugifyCourseTitle, validateHttpUrl } from '@/lib/core/admin';
import { isAdminRole } from '@/lib/core/rbac';
import {
  formatSessionDateLabel,
  formatSessionTimeLabel,
} from '@/lib/core/live-sessions';
import type { Course, CourseStatus, UeDirectoryItem } from '@/lib/core/types';
import { validateVideoUrl } from '@/lib/core/video';
import {
  deleteCatalogEntityFromConvex,
  hydrateStoreCoursesFromConvex,
  persistCatalogEntityToConvex,
  persistCourseToConvex,
} from '@/lib/server/course-catalog-sync';
import {
  createMeetEvent,
  deleteMeetEvent,
  isGoogleCalendarConfigured,
  updateMeetEvent,
} from '@/lib/server/google-calendar';
import { serializeClientState } from '@/lib/server/session';
import { saveStoreAsync } from '@/lib/server/store';
import type { AdminActionContext } from './billing-users';
import { syncCourseCounts } from './courses';

const RENFORCEMENT_ADMIN_ACTIONS = new Set([
  'add_filiere',
  'update_filiere',
  'delete_filiere',
  'add_ue',
  'update_ue',
  'delete_ue',
  'create_renforcement_course',
  'add_probable_question',
  'update_probable_question',
  'delete_probable_question',
  'add_flashcard',
  'update_flashcard',
  'delete_flashcard',
  'add_live_session',
  'update_live_session',
  'delete_live_session',
]);

/**
 * Handles all admin CRUD actions for UNCHK Renforcement: filières, UEs,
 * renforcement courses, probable exam questions, flashcards, and Google Meet live sessions.
 */
export async function handleAdminRenforcementAction(
  ctx: AdminActionContext
): Promise<NextResponse | null> {
  const { action, body, store, actor, actorRole, logAudit } = ctx;

  if (!RENFORCEMENT_ADMIN_ACTIONS.has(action)) {
    return null;
  }

  if (!isAdminRole(actorRole)) {
    return NextResponse.json(
      { error: 'Accès réservé aux administrateurs pour la gestion du renforcement UNCHK.' },
      { status: 403 }
    );
  }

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

  return null;
}
