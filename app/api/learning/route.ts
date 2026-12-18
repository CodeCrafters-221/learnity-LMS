import { NextRequest, NextResponse } from 'next/server';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { getAccess } from '@/lib/core/access';
import { awardXpEvent } from '@/lib/core/xp';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import { verifySameOriginRequest } from '@/lib/server/security';
import {
  ensureDemoLearner,
  getSessionUser,
  serializeClientState,
  setSessionCookie,
} from '@/lib/server/session';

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
  let user = await getSessionUser(store);
  const hadSession = Boolean(user);

  const action = String(body.action ?? '');

  if (!user) {
    // Allow interactive demo learning actions only when Convex Auth is not configured
    if (!isConvexAuthConfigured() && body.autoSession) {
      user = ensureDemoLearner(store, user);
    } else {
      return NextResponse.json(
        { error: 'Connecte-toi pour enregistrer ta progression.' },
        { status: 401 }
      );
    }
  }

  const respond = (payload: unknown) => {
    const res = NextResponse.json(payload);
    if (!hadSession && user) {
      setSessionCookie(res, req, user.id);
    }
    return res;
  };

  const allCourses = [...store.courses, ...store.renforcementCourses];

  if (action === 'complete_lesson') {
    const courseId = String(body.courseId ?? '');
    const lessonId = String(body.lessonId ?? '');
    const course = allCourses.find((c) => c.id === courseId);
    if (!course) {
      return NextResponse.json({ error: 'Cours introuvable.' }, { status: 404 });
    }

    const access = getAccess(user, store.entitlements, course);
    const list = store.completedLessonIds[user.id] ?? [];
    if (!list.includes(lessonId)) {
      list.push(lessonId);
      store.completedLessonIds[user.id] = list;
    }

    const xpRes = awardXpEvent(store.xpEvents, {
      userId: user.id,
      reason: 'lesson_complete',
      targetId: lessonId,
      courseId: course.id,
      hasPaidEntitlement: access.hasPaidEntitlement,
    });
    if (xpRes.added && xpRes.event) {
      store.xpEvents.push(xpRes.event);
    }
    await saveStoreAsync(store);

    return respond({
      xpAdded: xpRes.added ? xpRes.event?.amount ?? 0 : 0,
      state: serializeClientState(store, user),
    });
  }

  if (action === 'complete_exercise') {
    const courseId = String(body.courseId ?? '');
    const lessonId = String(body.lessonId ?? '');
    const course = allCourses.find((c) => c.id === courseId);
    if (!course) {
      return NextResponse.json({ error: 'Cours introuvable.' }, { status: 404 });
    }
    const lesson = course.chapters
      .flatMap((ch) => ch.lessons)
      .find((l) => l.id === lessonId);
    if (!lesson) {
      return NextResponse.json({ error: 'Leçon introuvable.' }, { status: 404 });
    }
    const access = getAccess(user, store.entitlements, course);
    const canAccess = access.canAccessLesson(lesson);
    if (!canAccess) {
      return NextResponse.json(
        { error: 'Accès requis pour valider cet exercice.' },
        { status: 403 }
      );
    }
    const list = store.completedExerciseIds[user.id] ?? [];
    if (!list.includes(lessonId)) {
      list.push(lessonId);
      store.completedExerciseIds[user.id] = list;
    }

    const xpRes = awardXpEvent(store.xpEvents, {
      userId: user.id,
      reason: 'exercise_done',
      targetId: lessonId,
      courseId: course.id,
      hasPaidEntitlement: access.hasPaidEntitlement || canAccess,
    });
    if (xpRes.added && xpRes.event) {
      store.xpEvents.push(xpRes.event);
    }
    await saveStoreAsync(store);

    return respond({
      xpAdded: xpRes.added ? xpRes.event?.amount ?? 0 : 0,
      state: serializeClientState(store, user),
    });
  }

  if (action === 'ask_question') {
    const lessonId = String(body.lessonId ?? '');
    const content = String(body.content ?? '').trim();
    if (!content) {
      return NextResponse.json(
        { error: 'Merci d’écrire ta question.' },
        { status: 400 }
      );
    }
    store.lessonQuestions.unshift({
      id: `lq_${Date.now()}`,
      lessonId,
      author: user.name,
      date: "Aujourd'hui",
      content,
      status: 'En attente',
      replies: [],
    });
    await saveStoreAsync(store);
    return respond({ state: serializeClientState(store, user) });
  }

  if (action === 'toggle_favorite') {
    const courseId = String(body.courseId ?? '');
    const favs = store.favoriteCourseIds[user.id] ?? [];
    if (favs.includes(courseId)) {
      store.favoriteCourseIds[user.id] = favs.filter((id) => id !== courseId);
    } else {
      store.favoriteCourseIds[user.id] = [...favs, courseId];
    }
    await saveStoreAsync(store);
    return respond({ state: serializeClientState(store, user) });
  }

  if (action === 'submit_review') {
    const courseId = String(body.courseId ?? '');
    const rating = Math.min(5, Math.max(1, Number(body.rating ?? 5)));
    const comment = String(body.comment ?? '').trim();
    if (!comment) {
      return NextResponse.json(
        { error: 'Ajoute un court commentaire.' },
        { status: 400 }
      );
    }
    store.reviews.unshift({
      id: `rev_${Date.now()}`,
      courseId,
      author: user.name,
      rating,
      comment,
      date: "Aujourd'hui",
      status: 'Publié',
    });
    await saveStoreAsync(store);
    return respond({ state: serializeClientState(store, user) });
  }

  if (action === 'mark_probable_question') {
    const qId = String(body.questionId ?? '');
    const status = body.status as 'known' | 'review';
    const known = new Set(store.knownQuestionIds[user.id] ?? []);
    const review = new Set(store.reviewQuestionIds[user.id] ?? []);
    if (status === 'known') {
      known.add(qId);
      review.delete(qId);
    } else {
      review.add(qId);
      known.delete(qId);
    }
    store.knownQuestionIds[user.id] = Array.from(known);
    store.reviewQuestionIds[user.id] = Array.from(review);
    await saveStoreAsync(store);
    return respond({ state: serializeClientState(store, user) });
  }

  if (action === 'toggle_prepa_check') {
    const ueCode = String(body.ueCode ?? '').trim().toUpperCase();
    const itemId = String(body.itemId ?? '').trim();
    if (!ueCode || !itemId) {
      return NextResponse.json({ error: 'Paramètres invalides.' }, { status: 400 });
    }
    const key = `${ueCode}:${itemId}`;
    store.prepaChecklistIds = store.prepaChecklistIds ?? {};
    const list = store.prepaChecklistIds[user.id] ?? [];
    if (list.includes(key)) {
      store.prepaChecklistIds[user.id] = list.filter((k) => k !== key);
    } else {
      store.prepaChecklistIds[user.id] = [...list, key];
    }
    await saveStoreAsync(store);
    return respond({ state: serializeClientState(store, user) });
  }

  return NextResponse.json({ error: 'Action inconnue.' }, { status: 400 });
}
