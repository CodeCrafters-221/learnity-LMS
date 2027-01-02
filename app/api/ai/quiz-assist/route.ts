import { NextRequest, NextResponse } from 'next/server';
import { getAccess } from '@/lib/core/access';
import { estimateTokens } from '@/lib/core/ai-quota';
import { isStaffRole } from '@/lib/core/rbac';
import { canAccessQuizForCourse, evaluateQuestion } from '@/lib/core/quiz';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import { hydrateStoreCoursesFromConvex } from '@/lib/server/course-catalog-sync';
import {
  hydrateUserAiQuotaFromConvex,
  hydrateUserSubscriptionsFromConvex,
} from '@/lib/server/convex-sync';
import type { AiUsageReport } from '@/lib/server/ai-gateway';
import { acquireAiQuotaLease } from '@/lib/server/ai-quota-guard';
import {
  GeminiConfigError,
  generateExerciseHintWithAi,
  generateQuizCorrectionWithAi,
  generateQuizHintWithAi,
} from '@/lib/server/gemini-quiz';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';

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
  const user = await getSessionUser(store);
  if (!user) {
    return NextResponse.json(
      { error: 'Connecte-toi pour utiliser l’assistant IA sur les quiz et exercices.' },
      { status: 401 }
    );
  }

  const rl = checkRateLimit(`ai-quiz:${user.id}:${getClientIp(req)}`, {
    max: 15,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Trop de requêtes IA. Réessaie dans ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const allowUnchk = canAccessUnchk(user);
  await Promise.all([
    hydrateStoreCoursesFromConvex(store, {
      isStaff: isStaffRole(user.role),
      canAccessUnchk: allowUnchk,
    }),
    hydrateUserSubscriptionsFromConvex(store, user),
    hydrateUserAiQuotaFromConvex(store, user),
  ]);
  const allCourses = allowUnchk
    ? [...store.courses, ...store.renforcementCourses]
    : [...store.courses];
  const visibleCourseIds = new Set(allCourses.map((c) => c.id));

  const scope = body.scope === 'exercise' ? 'exercise' : 'quiz';
  const action = body.action === 'explain' ? 'explain' : 'hint';
  const rawAttemptLen = typeof body.learnerAttempt === 'string' ? body.learnerAttempt.length : 120;

  if (scope === 'exercise') {
    const courseId = String(body.courseId ?? '').trim();
    const lessonId = String(body.lessonId ?? '').trim();
    const learnerAttempt =
      typeof body.learnerAttempt === 'string' ? body.learnerAttempt.slice(0, 1000) : undefined;

    const course = allCourses.find((c) => c.id === courseId);
    let chapterTitle = '';
    const lesson = course?.chapters
      .flatMap((ch) =>
        ch.lessons.map((l) => {
          if (l.id === lessonId) chapterTitle = ch.title;
          return l;
        })
      )
      .find((l) => l.id === lessonId);

    if (!course || !lesson || !lesson.exercise) {
      return NextResponse.json({ error: 'Exercice de leçon introuvable.' }, { status: 404 });
    }

    const access = getAccess(user, store.entitlements, course);
    if (!access.canAccessLesson(lesson)) {
      return NextResponse.json(
        { error: 'Débloque cette leçon pour utiliser l’assistant pédagogique.' },
        { status: 403 }
      );
    }

    const quotaAcquire = await acquireAiQuotaLease({
      store,
      user,
      feature: 'quiz_assist',
      promptChars: rawAttemptLen,
      estimatedInputTokens: estimateTokens(learnerAttempt ?? '') + 250,
      maxOutputTokensOverride: 400,
    });
    if (!quotaAcquire.ok) return quotaAcquire.response;
    const lease = quotaAcquire.lease;

    try {
      let capturedUsage: AiUsageReport | null = null;
      const message = await generateExerciseHintWithAi({
        course,
        chapterTitle,
        lesson,
        action,
        learnerAttempt,
        maxOutputTokens: lease.maxOutputTokens,
        onUsage: (u) => {
          capturedUsage = u;
        },
      });
      const updatedQuota = await lease.reconcile({
        usage: capturedUsage,
        fallbackInputTokens: estimateTokens(learnerAttempt ?? '') + 200,
        fallbackOutputTokens: estimateTokens(message),
        status: 'ok',
      });
      await saveStoreAsync(store);
      return NextResponse.json(
        { message, quota: updatedQuota },
        { headers: lease.rateLimitHeaders }
      );
    } catch (err) {
      await lease.release();
      if (err instanceof GeminiConfigError) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      return NextResponse.json(
        { error: err instanceof Error ? err.message : 'Erreur du tuteur IA.' },
        { status: 502 }
      );
    }
  }

  // Quiz scope
  const quizId = String(body.quizId ?? '').trim();
  const questionId = String(body.questionId ?? '').trim();
  const quiz = store.quizzes.find(
    (q) => q.id === quizId && visibleCourseIds.has(q.courseId)
  );
  if (!quiz) {
    return NextResponse.json({ error: 'Quiz introuvable.' }, { status: 404 });
  }

  const course = allCourses.find((c) => c.id === quiz.courseId);
  if (!course) {
    return NextResponse.json({ error: 'Formation parente introuvable.' }, { status: 404 });
  }

  if (!canAccessQuizForCourse(user, store.entitlements, course, quiz)) {
    return NextResponse.json(
      { error: 'Accès verrouillé : débloque cette formation pour obtenir de l’aide sur ce quiz.' },
      { status: 403 }
    );
  }

  const question = quiz.questions.find((q) => q.id === questionId);
  if (!question) {
    return NextResponse.json({ error: 'Question introuvable.' }, { status: 404 });
  }

  const quotaAcquire = await acquireAiQuotaLease({
    store,
    user,
    feature: 'quiz_assist',
    promptChars: 120,
    estimatedInputTokens: 300,
    maxOutputTokensOverride: 400,
  });
  if (!quotaAcquire.ok) return quotaAcquire.response;
  const lease = quotaAcquire.lease;

  try {
    let capturedUsage: AiUsageReport | null = null;
    if (action === 'hint') {
      const message = await generateQuizHintWithAi({
        course,
        chapterId: quiz.chapterId,
        question,
        maxOutputTokens: lease.maxOutputTokens,
        onUsage: (u) => {
          capturedUsage = u;
        },
      });
      const updatedQuota = await lease.reconcile({
        usage: capturedUsage,
        fallbackInputTokens: 250,
        fallbackOutputTokens: estimateTokens(message),
        status: 'ok',
      });
      await saveStoreAsync(store);
      return NextResponse.json(
        { message, quota: updatedQuota },
        { headers: lease.rateLimitHeaders }
      );
    }

    const selectedChoiceIds = Array.isArray(body.selectedChoiceIds)
      ? body.selectedChoiceIds.map(String)
      : [];
    const evalResult = evaluateQuestion(question, selectedChoiceIds);
    const result = await generateQuizCorrectionWithAi({
      course,
      chapterId: quiz.chapterId,
      question,
      selectedChoiceIds,
      isCorrect: evalResult.isCorrect,
      maxOutputTokens: lease.maxOutputTokens,
      onUsage: (u) => {
        capturedUsage = u;
      },
    });
    const updatedQuota = await lease.reconcile({
      usage: capturedUsage,
      fallbackInputTokens: 280,
      fallbackOutputTokens: estimateTokens(result.explanation),
      status: 'ok',
    });
    await saveStoreAsync(store);
    return NextResponse.json(
      {
        message: result.explanation,
        lessonToReview: result.lessonToReview,
        quota: updatedQuota,
      },
      { headers: lease.rateLimitHeaders }
    );
  } catch (err) {
    await lease.release();
    if (err instanceof GeminiConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erreur du tuteur IA.' },
      { status: 502 }
    );
  }
}
