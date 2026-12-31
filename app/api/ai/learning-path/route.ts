import { NextRequest, NextResponse } from 'next/server';
import {
  buildAdaptiveLearningPath,
  computeStudentAnalysis,
} from '@/lib/core/ai-analysis';
import {
  buildAiQuotaSummary,
  checkAiQuotaAllowance,
  estimateTokens,
} from '@/lib/core/ai-quota';
import { generateAiLearningPathWithGemini } from '@/lib/server/gemini-ai';
import { GeminiConfigError } from '@/lib/server/gemini-quiz';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser, serializeClientState } from '@/lib/server/session';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import {
  hydrateUserAiQuotaFromConvex,
  syncAiQuotaUsageToConvex,
  syncLearningPathToConvex,
} from '@/lib/server/convex-sync';

function buildAnalyticsInputForUser(
  store: Awaited<ReturnType<typeof loadStoreAsync>>,
  user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>
) {
  return {
    user,
    entitlements: store.entitlements,
    courses: [...store.courses, ...store.renforcementCourses],
    quizzes: store.quizzes,
    quizAttempts: store.quizAttempts.filter((qa) => qa.userId === user.id),
    completedLessonIds: store.completedLessonIds[user.id] ?? [],
    favoriteCourseIds: store.favoriteCourseIds[user.id] ?? [],
    codingExercises: store.codingExercises,
    codingChallenges: store.codingChallenges,
    guidedProjects: store.guidedProjects,
    exerciseSubmissions: store.exerciseSubmissions.filter((s) => s.userId === user.id),
    projectSubmissions: store.projectSubmissions.filter((p) => p.userId === user.id),
  };
}

export async function GET(req: NextRequest) {
  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }

  const rl = checkRateLimit(`ai-lp:get:${actor.id}:${getClientIp(req)}`, {
    max: 30,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Trop de requêtes. Réessaie dans ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  let learningPath = store.aiLearningPaths[actor.id] ?? null;
  if (!learningPath) {
    learningPath = buildAdaptiveLearningPath(buildAnalyticsInputForUser(store, actor));
    store.aiLearningPaths[actor.id] = learningPath;
    await saveStoreAsync(store);
    await syncLearningPathToConvex({
      goal: learningPath.goal ?? actor.goal,
      currentLevel: learningPath.currentLevel ?? actor.level,
      summary: learningPath.summary ?? '',
      focusSkills: learningPath.focusSkills ?? [],
      steps: learningPath.steps ?? [],
      generatedBy: 'adaptive_engine',
    });
  }

  return NextResponse.json({ learningPath });
}

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: 'Origine de requête non autorisée.' }, { status: 403 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }

  const rl = checkRateLimit(`ai-lp:post:${actor.id}:${getClientIp(req)}`, {
    max: 15,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Trop de générations de parcours IA. Réessaie dans ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const useAi = body.useAi !== false;
  const customGoal =
    typeof body.goal === 'string' && body.goal.trim()
      ? body.goal.trim().slice(0, 140)
      : actor.goal;

  const input = buildAnalyticsInputForUser(store, { ...actor, goal: customGoal });
  const fallbackPath = buildAdaptiveLearningPath(input);

  if (!useAi) {
    store.aiLearningPaths[actor.id] = fallbackPath;
    await saveStoreAsync(store);
    await syncLearningPathToConvex({
      goal: fallbackPath.goal ?? customGoal,
      currentLevel: fallbackPath.currentLevel ?? actor.level,
      summary: fallbackPath.summary ?? '',
      focusSkills: fallbackPath.focusSkills ?? [],
      steps: fallbackPath.steps ?? [],
      generatedBy: 'adaptive_engine',
    });
    return NextResponse.json({
      learningPath: fallbackPath,
      state: serializeClientState(store, actor),
    });
  }

  await hydrateUserAiQuotaFromConvex(store, actor);
  const quota = buildAiQuotaSummary({
    user: actor,
    entitlements: store.entitlements,
    usageEntries: store.aiUsageQuotas,
  });
  const allowance = checkAiQuotaAllowance({
    summary: quota,
    promptChars: customGoal.length + 200,
  });
  if (!allowance.allowed) {
    return NextResponse.json(
      { error: allowance.reason, code: allowance.code, quota },
      { status: allowance.status }
    );
  }

  try {
    const analysis = computeStudentAnalysis(input);
    const enrichedPath = await generateAiLearningPathWithGemini({
      goal: customGoal,
      analysis,
      fallbackPath,
    });
    store.aiLearningPaths[actor.id] = enrichedPath;
    await Promise.all([
      syncAiQuotaUsageToConvex(
        store,
        actor,
        estimateTokens(enrichedPath.summary) + 250
      ),
      syncLearningPathToConvex({
        goal: enrichedPath.goal ?? customGoal,
        currentLevel: enrichedPath.currentLevel ?? actor.level,
        summary: enrichedPath.summary ?? '',
        focusSkills: enrichedPath.focusSkills ?? [],
        steps: enrichedPath.steps ?? [],
        generatedBy: 'ai_gemini',
      }),
    ]);
    await saveStoreAsync(store);

    return NextResponse.json({
      learningPath: enrichedPath,
      quota: buildAiQuotaSummary({
        user: actor,
        entitlements: store.entitlements,
        usageEntries: store.aiUsageQuotas,
      }),
      state: serializeClientState(store, actor),
    });
  } catch (err) {
    if (err instanceof GeminiConfigError) {
      // Deterministic adaptive fallback remains usable when user did not strictly block fallback,
      // or report 503 explicitly if requested
      if (body.strictAi === true) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      store.aiLearningPaths[actor.id] = fallbackPath;
      await saveStoreAsync(store);
      await syncLearningPathToConvex({
        goal: fallbackPath.goal ?? customGoal,
        currentLevel: fallbackPath.currentLevel ?? actor.level,
        summary: fallbackPath.summary ?? '',
        focusSkills: fallbackPath.focusSkills ?? [],
        steps: fallbackPath.steps ?? [],
        generatedBy: 'adaptive_engine',
      });
      return NextResponse.json({
        learningPath: fallbackPath,
        warning: err.message,
        state: serializeClientState(store, actor),
      });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erreur de génération du parcours IA.' },
      { status: 502 }
    );
  }
}

export async function PATCH(req: NextRequest) {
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
  const actor = await getSessionUser(store);
  if (!actor) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }

  const rl = checkRateLimit(`ai-lp:patch:${actor.id}:${getClientIp(req)}`, {
    max: 30,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Trop de mises à jour. Réessaie dans ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const stepId = String(body.stepId ?? '').trim();
  const status =
    body.status === 'in_progress' || body.status === 'done' || body.status === 'todo'
      ? body.status
      : null;

  if (!stepId || !status) {
    return NextResponse.json({ error: 'stepId et status valides requis.' }, { status: 400 });
  }

  let learningPath = store.aiLearningPaths[actor.id];
  if (!learningPath) {
    learningPath = buildAdaptiveLearningPath(buildAnalyticsInputForUser(store, actor));
  }

  learningPath = {
    ...learningPath,
    steps: learningPath.steps.map((step) =>
      step.id === stepId ? { ...step, status } : step
    ),
    updatedAt: new Date().toISOString(),
  };

  store.aiLearningPaths[actor.id] = learningPath;
  await saveStoreAsync(store);

  await syncLearningPathToConvex({
    goal: learningPath.goal ?? actor.goal,
    currentLevel: learningPath.currentLevel ?? actor.level,
    summary: learningPath.summary ?? '',
    focusSkills: learningPath.focusSkills ?? [],
    steps: learningPath.steps ?? [],
    generatedBy: 'adaptive_engine',
  });

  return NextResponse.json({
    learningPath,
    state: serializeClientState(store, actor),
  });
}
