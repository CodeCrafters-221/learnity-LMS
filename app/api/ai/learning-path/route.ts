import { NextRequest, NextResponse } from 'next/server';
import {
  buildAdaptiveLearningPath,
  computeStudentAnalysis,
} from '@/lib/core/ai-analysis';
import { estimateTokens } from '@/lib/core/ai-quota';
import type { AiLearningPath } from '@/lib/core/ai-types';
import { isStaffRole } from '@/lib/core/rbac';
import type { CourseLevel } from '@/lib/core/types';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import { hydrateStoreCoursesFromConvex } from '@/lib/server/course-catalog-sync';
import type { AiUsageReport } from '@/lib/server/ai-gateway';
import { acquireAiQuotaLease } from '@/lib/server/ai-quota-guard';
import { generateAiLearningPathWithGemini } from '@/lib/server/gemini-ai';
import { GeminiConfigError } from '@/lib/server/gemini-quiz';
import { hydrateStoreLabFromConvex } from '@/lib/server/lab-catalog-sync';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser, serializeClientState } from '@/lib/server/session';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import {
  hydrateUserAiQuotaFromConvex,
  hydrateUserSubscriptionsFromConvex,
  syncAiQuotaUsageToConvex,
  syncLearningPathToConvex,
} from '@/lib/server/convex-sync';

const VALID_LEVELS = new Set<CourseLevel>(['Débutant', 'Intermédiaire', 'Avancé']);

function sanitizeTechnologiesBody(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const normalized = item
      .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(normalized);
    if (cleaned.length >= 12) break;
  }
  return cleaned;
}

async function hydrateForLearningPath(
  store: Awaited<ReturnType<typeof loadStoreAsync>>,
  actor: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>
): Promise<void> {
  const isStaff = isStaffRole(actor.role);
  await Promise.all([
    hydrateStoreCoursesFromConvex(store, {
      isStaff,
      canAccessUnchk: canAccessUnchk(actor),
    }),
    hydrateStoreLabFromConvex(store, { isStaff }),
    hydrateUserSubscriptionsFromConvex(store, actor),
  ]);
}

function filterLearningPathForActor(
  path: AiLearningPath,
  store: Awaited<ReturnType<typeof loadStoreAsync>>,
  actor: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>
): { path: AiLearningPath; changed: boolean } {
  if (canAccessUnchk(actor)) {
    return { path, changed: false };
  }
  const renfoCourses = store.renforcementCourses ?? [];
  const renfoCourseIds = new Set(renfoCourses.map((c) => c.id));
  const renfoCourseSlugs = new Set(renfoCourses.map((c) => c.slug));
  const renfoLessonIds = new Set(
    renfoCourses.flatMap((c) => c.chapters.flatMap((ch) => ch.lessons.map((l) => l.id)))
  );
  const renfoQuizIds = new Set(
    (store.quizzes ?? [])
      .filter((q) => renfoCourseIds.has(q.courseId))
      .map((q) => q.id)
  );

  const filteredSteps = path.steps.filter((step) => {
    if (step.href.startsWith('/renforcement')) return false;
    if (renfoCourseIds.has(step.targetId)) return false;
    if (step.targetSlug && renfoCourseSlugs.has(step.targetSlug)) return false;
    if (renfoLessonIds.has(step.targetId)) return false;
    if (renfoQuizIds.has(step.targetId)) return false;
    for (const slug of renfoCourseSlugs) {
      if (step.href === `/cours/${slug}` || step.href.startsWith(`/cours/${slug}/`)) {
        return false;
      }
    }
    return true;
  });

  if (filteredSteps.length === path.steps.length) {
    return { path, changed: false };
  }

  return {
    path: {
      ...path,
      steps: filteredSteps.map((step, idx) => ({ ...step, order: idx + 1 })),
      updatedAt: new Date().toISOString(),
    },
    changed: true,
  };
}

function buildAnalyticsInputForUser(
  store: Awaited<ReturnType<typeof loadStoreAsync>>,
  user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>
) {
  const allowUnchk = canAccessUnchk(user);
  const courses = allowUnchk
    ? [...store.courses, ...store.renforcementCourses]
    : [...store.courses];
  const allowedCourseIds = new Set(courses.map((c) => c.id));

  return {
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

  await hydrateForLearningPath(store, actor);

  let learningPath: AiLearningPath | null = store.aiLearningPaths[actor.id] ?? null;
  let shouldPersist = false;
  if (learningPath) {
    const filtered = filterLearningPathForActor(learningPath, store, actor);
    if (filtered.changed) {
      learningPath = filtered.path.steps.length > 0 ? filtered.path : null;
      shouldPersist = true;
    }
  }
  if (!learningPath) {
    learningPath = buildAdaptiveLearningPath(buildAnalyticsInputForUser(store, actor));
    shouldPersist = true;
  }
  if (shouldPersist) {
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

  await hydrateForLearningPath(store, actor);

  const useAi = body.useAi !== false;
  const customGoal =
    typeof body.goal === 'string' && body.goal.trim()
      ? body.goal.trim().slice(0, 140)
      : actor.goal;
  const parsedTechnologies = sanitizeTechnologiesBody(body.technologies);
  const customTechnologies = parsedTechnologies ?? actor.technologies;
  const customLevel: CourseLevel =
    typeof body.level === 'string' && VALID_LEVELS.has(body.level as CourseLevel)
      ? (body.level as CourseLevel)
      : actor.level;

  const effectiveActor = {
    ...actor,
    goal: customGoal,
    level: customLevel,
    technologies: customTechnologies,
  };

  const input = buildAnalyticsInputForUser(store, effectiveActor);
  const fallbackPath = buildAdaptiveLearningPath(input);

  if (!useAi) {
    store.aiLearningPaths[actor.id] = fallbackPath;
    await saveStoreAsync(store);
    await syncLearningPathToConvex({
      goal: fallbackPath.goal ?? customGoal,
      currentLevel: fallbackPath.currentLevel ?? customLevel,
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
  const quotaAcquire = await acquireAiQuotaLease({
    store,
    user: actor,
    feature: 'learning_path',
    promptChars: customGoal.length + 200,
    estimatedInputTokens: estimateTokens(customGoal) + 350,
  });
  if (!quotaAcquire.ok) {
    return quotaAcquire.response;
  }
  const lease = quotaAcquire.lease;

  try {
    let capturedUsage: AiUsageReport | null = null;
    const analysis = computeStudentAnalysis(input);
    const enrichedPath = await generateAiLearningPathWithGemini({
      goal: customGoal,
      technologies: customTechnologies,
      analysis,
      fallbackPath,
      maxOutputTokens: lease.maxOutputTokens,
      onUsage: (u) => {
        capturedUsage = u;
      },
    });
    store.aiLearningPaths[actor.id] = enrichedPath;
    const [updatedQuota] = await Promise.all([
      lease.reconcile({
        usage: capturedUsage,
        fallbackInputTokens: 350,
        fallbackOutputTokens: estimateTokens(enrichedPath.summary) + 150,
        status: 'ok',
      }),
      syncLearningPathToConvex({
        goal: enrichedPath.goal ?? customGoal,
        currentLevel: enrichedPath.currentLevel ?? customLevel,
        summary: enrichedPath.summary ?? '',
        focusSkills: enrichedPath.focusSkills ?? [],
        steps: enrichedPath.steps ?? [],
        generatedBy: 'ai_gemini',
      }),
    ]);
    await saveStoreAsync(store);

    return NextResponse.json(
      {
        learningPath: enrichedPath,
        quota: updatedQuota,
        state: serializeClientState(store, actor),
      },
      { headers: lease.rateLimitHeaders }
    );
  } catch (err) {
    await lease.release();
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
        currentLevel: fallbackPath.currentLevel ?? customLevel,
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

  await hydrateForLearningPath(store, actor);

  let learningPath: AiLearningPath | undefined = store.aiLearningPaths[actor.id];
  if (learningPath) {
    const filtered = filterLearningPathForActor(learningPath, store, actor);
    learningPath = filtered.path.steps.length > 0 ? filtered.path : undefined;
  }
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
