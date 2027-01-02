import { NextRequest, NextResponse } from 'next/server';
import { computeStudentAnalysis } from '@/lib/core/ai-analysis';
import { estimateTokens } from '@/lib/core/ai-quota';
import { isStaffRole } from '@/lib/core/rbac';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import type { AiUsageReport } from '@/lib/server/ai-gateway';
import { acquireAiQuotaLease } from '@/lib/server/ai-quota-guard';
import { enrichStudentAnalysisWithGemini } from '@/lib/server/gemini-ai';
import { GeminiConfigError } from '@/lib/server/gemini-quiz';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser, serializeClientState } from '@/lib/server/session';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import {
  hydrateUserAiQuotaFromConvex,
  hydrateUserSubscriptionsFromConvex,
  syncStudentAnalysisSummaryToConvex,
} from '@/lib/server/convex-sync';

function computeAnalysisForUser(
  store: Awaited<ReturnType<typeof loadStoreAsync>>,
  user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>
) {
  const allowUnchk = canAccessUnchk(user);
  const courses = allowUnchk
    ? [...store.courses, ...store.renforcementCourses]
    : [...store.courses];
  const allowedCourseIds = new Set(courses.map((c) => c.id));

  return computeStudentAnalysis({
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

  const rl = checkRateLimit(`ai-analysis:get:${actor.id}:${getClientIp(req)}`, {
    max: 30,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Trop de requêtes d'analyse. Réessaie dans ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const scope = req.nextUrl.searchParams.get('scope');
  if (scope === 'staff') {
    if (!isStaffRole(actor.role)) {
      return NextResponse.json({ error: 'Accès réservé au staff pédagogique.' }, { status: 403 });
    }
    const atRiskStudents = store.users
      .filter((u) => !isStaffRole(u.role))
      .map((student) => computeAnalysisForUser(store, student))
      .sort((a, b) => b.dropoutRisk.score - a.dropoutRisk.score);
    return NextResponse.json({ atRiskStudents });
  }

  const analysis = computeAnalysisForUser(store, actor);
  const stored = store.aiStudentAnalyses[actor.id];
  const merged = {
    ...analysis,
    pedagogicalSummary: stored?.pedagogicalSummary,
  };
  store.aiStudentAnalyses[actor.id] = merged;
  await saveStoreAsync(store);

  return NextResponse.json({ analysis: merged });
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

  const rl = checkRateLimit(`ai-analysis:post:${actor.id}:${getClientIp(req)}`, {
    max: 15,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Trop de demandes de bilan IA. Réessaie dans ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const analysis = computeAnalysisForUser(store, actor);
  const withSummary = Boolean(body.withAiSummary);

  if (!withSummary) {
    const existingSummary = store.aiStudentAnalyses[actor.id]?.pedagogicalSummary;
    const saved = { ...analysis, pedagogicalSummary: existingSummary };
    store.aiStudentAnalyses[actor.id] = saved;
    await saveStoreAsync(store);
    await syncStudentAnalysisSummaryToConvex({ pedagogicalSummary: existingSummary });
    return NextResponse.json({
      analysis: saved,
      state: serializeClientState(store, actor),
    });
  }

  await Promise.all([
    hydrateUserSubscriptionsFromConvex(store, actor),
    hydrateUserAiQuotaFromConvex(store, actor),
  ]);
  const quotaAcquire = await acquireAiQuotaLease({
    store,
    user: actor,
    feature: 'student_analysis',
    promptChars: 400,
    estimatedInputTokens: 250,
    maxOutputTokensOverride: 350,
  });
  if (!quotaAcquire.ok) {
    return quotaAcquire.response;
  }
  const lease = quotaAcquire.lease;

  try {
    let capturedUsage: AiUsageReport | null = null;
    const summary = await enrichStudentAnalysisWithGemini(analysis, {
      maxOutputTokens: lease.maxOutputTokens,
      onUsage: (u) => {
        capturedUsage = u;
      },
    });
    const saved = { ...analysis, pedagogicalSummary: summary };
    store.aiStudentAnalyses[actor.id] = saved;
    const [updatedQuota] = await Promise.all([
      lease.reconcile({
        usage: capturedUsage,
        fallbackInputTokens: 220,
        fallbackOutputTokens: estimateTokens(summary),
        status: 'ok',
      }),
      syncStudentAnalysisSummaryToConvex({ pedagogicalSummary: summary }),
    ]);
    await saveStoreAsync(store);

    return NextResponse.json(
      {
        analysis: saved,
        quota: updatedQuota,
        state: serializeClientState(store, actor),
      },
      { headers: lease.rateLimitHeaders }
    );
  } catch (err) {
    await lease.release();
    if (err instanceof GeminiConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erreur lors du bilan IA.' },
      { status: 502 }
    );
  }
}
