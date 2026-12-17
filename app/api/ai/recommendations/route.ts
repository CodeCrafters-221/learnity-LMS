import { NextRequest, NextResponse } from 'next/server';
import { computeRecommendations } from '@/lib/core/ai-analysis';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser, serializeClientState } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';

function buildRecommendationsForUser(
  store: Awaited<ReturnType<typeof loadStoreAsync>>,
  user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>
) {
  return computeRecommendations({
    user,
    entitlements: store.entitlements,
    courses: [...store.courses, ...store.renforcementCourses],
    quizzes: store.quizzes,
    quizAttempts: store.quizAttempts.filter((qa) =>
      qa.userId ? qa.userId === user.id : user.id === 'user_aminata'
    ),
    completedLessonIds: store.completedLessonIds[user.id] ?? [],
    favoriteCourseIds: store.favoriteCourseIds[user.id] ?? [],
    codingExercises: store.codingExercises,
    codingChallenges: store.codingChallenges,
    guidedProjects: store.guidedProjects,
    exerciseSubmissions: store.exerciseSubmissions.filter((s) => s.userId === user.id),
    projectSubmissions: store.projectSubmissions.filter((p) => p.userId === user.id),
  });
}

export async function GET() {
  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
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

  const recommendations = buildRecommendationsForUser(store, actor);
  return NextResponse.json({
    recommendations,
    state: serializeClientState(store, actor),
  });
}
