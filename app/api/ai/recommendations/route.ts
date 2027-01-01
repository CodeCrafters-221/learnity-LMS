import { NextRequest, NextResponse } from 'next/server';
import { computeRecommendations } from '@/lib/core/ai-analysis';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser, serializeClientState } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';

function buildRecommendationsForUser(
  store: Awaited<ReturnType<typeof loadStoreAsync>>,
  user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>
) {
  const allowUnchk = canAccessUnchk(user);
  const courses = allowUnchk
    ? [...store.courses, ...store.renforcementCourses]
    : [...store.courses];
  const allowedCourseIds = new Set(courses.map((c) => c.id));

  return computeRecommendations({
    user,
    entitlements: store.entitlements,
    courses,
    quizzes: store.quizzes.filter((q) => allowedCourseIds.has(q.courseId)),
    quizAttempts: store.quizAttempts.filter((qa) => qa.userId === user.id),
    completedLessonIds: store.completedLessonIds[user.id] ?? [],
    favoriteCourseIds: store.favoriteCourseIds[user.id] ?? [],
    codingExercises: store.codingExercises,
    codingChallenges: store.codingChallenges,
    guidedProjects: store.guidedProjects,
    exerciseSubmissions: store.exerciseSubmissions.filter((s) => s.userId === user.id),
    projectSubmissions: store.projectSubmissions.filter((p) => p.userId === user.id),
  });
}

export async function GET(req: NextRequest) {
  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }

  const rl = checkRateLimit(`ai-rec:get:${actor.id}:${getClientIp(req)}`, {
    max: 30,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Trop de requêtes. Réessaie dans ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const recommendations = buildRecommendationsForUser(store, actor);
  return NextResponse.json({ recommendations });
}

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: 'Origine de requête non autorisée.' }, { status: 403 });
  }

  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }

  const rl = checkRateLimit(`ai-rec:post:${actor.id}:${getClientIp(req)}`, {
    max: 20,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Trop de requêtes. Réessaie dans ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const recommendations = buildRecommendationsForUser(store, actor);
  return NextResponse.json({
    recommendations,
    state: serializeClientState(store, actor),
  });
}
