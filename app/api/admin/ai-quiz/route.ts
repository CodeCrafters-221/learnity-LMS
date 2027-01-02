import { NextRequest, NextResponse } from 'next/server';
import { estimateTokens } from '@/lib/core/ai-quota';
import type { AiDraftQuizQuestion, AiQuizDraft } from '@/lib/core/ai-types';
import { isStaffRole } from '@/lib/core/rbac';
import type { AiUsageReport } from '@/lib/server/ai-gateway';
import { acquireAiQuotaLease } from '@/lib/server/ai-quota-guard';
import {
  GeminiConfigError,
  generateQuizQuestionsWithAi,
} from '@/lib/server/gemini-quiz';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser, serializeClientState } from '@/lib/server/session';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import {
  deleteCatalogEntityFromConvex,
  hydrateStoreCoursesFromConvex,
  persistCatalogEntityToConvex,
} from '@/lib/server/course-catalog-sync';
import { syncAuditLogToConvex } from '@/lib/server/convex-sync';

export async function GET() {
  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor || !isStaffRole(actor.role)) {
    return NextResponse.json(
      { error: 'Accès réservé aux administrateurs.' },
      { status: actor ? 403 : 401 }
    );
  }
  await hydrateStoreCoursesFromConvex(store, { isStaff: true });

  const validCourseIds = new Set(
    [...store.courses, ...store.renforcementCourses].map((c) => c.id)
  );
  return NextResponse.json({
    drafts: (store.aiQuizDrafts ?? []).filter((d) => validCourseIds.has(d.courseId)),
  });
}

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
  const actor = await getSessionUser(store);
  if (!actor || !isStaffRole(actor.role)) {
    return NextResponse.json(
      { error: 'Accès réservé aux administrateurs.' },
      { status: actor ? 403 : 401 }
    );
  }
  await hydrateStoreCoursesFromConvex(store, { isStaff: true });

  const courseId = String(body.courseId ?? '').trim();
  const rawChapterId = String(body.chapterId ?? '').trim();
  const chapterId = rawChapterId && rawChapterId !== '__all__' ? rawChapterId : undefined;
  const count = Math.min(8, Math.max(1, Number(body.count ?? 3) || 3));
  const focus = typeof body.focus === 'string' ? body.focus.trim().slice(0, 300) : '';
  const saveToQuizId = typeof body.saveToQuizId === 'string' ? body.saveToQuizId.trim() : '';
  const createQuizTitle =
    typeof body.createQuizTitle === 'string' ? body.createQuizTitle.trim() : '';

  const course = [...store.courses, ...store.renforcementCourses].find(
    (c) => c.id === courseId || c.slug === courseId
  );
  if (!course) {
    return NextResponse.json({ error: 'Formation cible introuvable.' }, { status: 404 });
  }

  if (chapterId && !course.chapters.some((ch) => ch.id === chapterId)) {
    return NextResponse.json({ error: 'Chapitre introuvable dans cette formation.' }, { status: 404 });
  }

  const quotaAcquire = await acquireAiQuotaLease({
    store,
    user: actor,
    feature: 'admin_quiz',
    promptChars: focus.length + 300,
    estimatedInputTokens: 600,
  });
  if (!quotaAcquire.ok) {
    return quotaAcquire.response;
  }
  const lease = quotaAcquire.lease;

  try {
    let capturedUsage: AiUsageReport | null = null;
    const generated = await generateQuizQuestionsWithAi({
      course,
      chapterId,
      count,
      focus,
      maxOutputTokens: lease.maxOutputTokens,
      onUsage: (u) => {
        capturedUsage = u;
      },
    });

    const nowIso = new Date().toISOString();
    const chapter = chapterId ? course.chapters.find((c) => c.id === chapterId) : undefined;
    const draftQuestions: AiDraftQuizQuestion[] = generated.questions.map((q) => ({
      ...q,
      verified: false,
    }));

    const draft: AiQuizDraft = {
      id: `qdraft_${Date.now()}`,
      courseId: course.id,
      courseTitle: course.title,
      chapterId: chapter?.id,
      chapterTitle: generated.chapterTitle ?? chapter?.title,
      title: createQuizTitle || `Brouillon IA · ${chapter?.title ?? course.title}`,
      focus: focus || undefined,
      targetQuizId: saveToQuizId || undefined,
      status: 'pending_review',
      createdBy: actor.id,
      questions: draftQuestions,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.aiQuizDrafts.unshift(draft);
    store.auditLogs.unshift({
      id: `audit_${Date.now()}`,
      actor: actor.name,
      action: 'Brouillon quiz IA (à vérifier)',
      target: `${course.title} · ${draft.title} (${draft.questions.length} q.)`,
      date: "Aujourd'hui",
    });
    const [, updatedQuota] = await Promise.all([
      persistCatalogEntityToConvex('ai_quiz_draft', draft.id, draft),
      lease.reconcile({
        usage: capturedUsage,
        fallbackInputTokens: 500,
        fallbackOutputTokens: estimateTokens(JSON.stringify(generated.questions)),
        status: 'ok',
      }),
      syncAuditLogToConvex({
        actor: actor.name,
        action: 'Brouillon quiz IA (à vérifier)',
        target: `${course.title} · ${draft.title} (${draft.questions.length} q.)`,
      }),
    ]);
    await saveStoreAsync(store);

    return NextResponse.json(
      {
        draft,
        questions: draft.questions,
        courseId: course.id,
        chapterId,
        chapterTitle: draft.chapterTitle,
        requiresHumanVerification: true,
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
    const message =
      err instanceof Error ? err.message : 'Erreur lors de la génération du quiz avec Gemini.';
    return NextResponse.json({ error: message }, { status: 502 });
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
  if (!actor || !isStaffRole(actor.role)) {
    return NextResponse.json(
      { error: 'Accès réservé aux administrateurs.' },
      { status: actor ? 403 : 401 }
    );
  }
  await hydrateStoreCoursesFromConvex(store, { isStaff: true });

  const action = typeof body.action === 'string' ? body.action : '';
  const draftId = String(body.draftId ?? '').trim();
  const draft = store.aiQuizDrafts.find((d) => d.id === draftId);
  if (!draft) {
    return NextResponse.json({ error: 'Brouillon de quiz IA introuvable.' }, { status: 404 });
  }

  if (action === 'discard_draft') {
    store.aiQuizDrafts = store.aiQuizDrafts.filter((d) => d.id !== draftId);
    store.auditLogs.unshift({
      id: `audit_${Date.now()}`,
      actor: actor.name,
      action: 'Suppression brouillon quiz IA',
      target: `${draft.courseTitle} · ${draft.title}`,
      date: "Aujourd'hui",
    });
    await Promise.all([
      deleteCatalogEntityFromConvex('ai_quiz_draft', draftId),
      syncAuditLogToConvex({
        actor: actor.name,
        action: 'Suppression brouillon quiz IA',
        target: `${draft.courseTitle} · ${draft.title}`,
      }),
    ]);
    await saveStoreAsync(store);
    return NextResponse.json({
      deletedDraftId: draftId,
      state: serializeClientState(store, actor),
    });
  }

  const parentCourse = [...store.courses, ...store.renforcementCourses].find(
    (c) => c.id === draft.courseId
  );
  if (!parentCourse) {
    store.aiQuizDrafts = store.aiQuizDrafts.filter(
      (d) => d.courseId !== draft.courseId && d.id !== draftId
    );
    await deleteCatalogEntityFromConvex('ai_quiz_draft', draftId);
    await saveStoreAsync(store);
    return NextResponse.json(
      {
        error:
          'La formation liée à ce brouillon a été supprimée. Le brouillon orphelin a été nettoyé.',
        orphanCleaned: true,
        state: serializeClientState(store, actor),
      },
      { status: 410 }
    );
  }

  const nowIso = new Date().toISOString();

  if (action === 'verify_question') {
    const questionId = String(body.questionId ?? '').trim();
    const verified = Boolean(body.verified);
    const reviewNote =
      typeof body.reviewNote === 'string' ? body.reviewNote.trim().slice(0, 300) : undefined;
    const question = draft.questions.find((q) => q.id === questionId);
    if (!question) {
      return NextResponse.json({ error: 'Question introuvable dans le brouillon.' }, { status: 404 });
    }
    question.verified = verified;
    question.verifiedBy = verified ? actor.id : undefined;
    question.verifiedAt = verified ? nowIso : undefined;
    if (reviewNote !== undefined) question.reviewNote = reviewNote;

    if (typeof body.prompt === 'string' && body.prompt.trim()) {
      question.prompt = body.prompt.trim().slice(0, 500);
    }
    if (typeof body.explanation === 'string' && body.explanation.trim()) {
      question.explanation = body.explanation.trim().slice(0, 500);
    }

    const allVerified = draft.questions.length > 0 && draft.questions.every((q) => q.verified);
    draft.status = allVerified ? 'verified' : 'pending_review';
    draft.updatedAt = nowIso;

    await persistCatalogEntityToConvex('ai_quiz_draft', draft.id, draft);
    await saveStoreAsync(store);
    return NextResponse.json({
      draft,
      state: serializeClientState(store, actor),
    });
  }

  if (action === 'publish_draft') {
    if (draft.status === 'published') {
      return NextResponse.json({ error: 'Ce brouillon a déjà été publié.' }, { status: 409 });
    }

    const verifiedQuestions = draft.questions.filter((q) => q.verified);
    if (verifiedQuestions.length === 0) {
      return NextResponse.json(
        {
          error:
            'Validation humaine obligatoire : vérifiez au moins une question avant de publier ce quiz.',
        },
        { status: 400 }
      );
    }

    const course = parentCourse;

    const cleanQuestions = verifiedQuestions.map(
      ({ verified: _v, verifiedBy: _vb, verifiedAt: _va, reviewNote: _rn, ...rest }) => rest
    );

    const explicitSaveToQuizId =
      typeof body.saveToQuizId === 'string' && body.saveToQuizId.trim()
        ? body.saveToQuizId.trim()
        : '';
    const candidateQuizId = explicitSaveToQuizId || draft.targetQuizId;
    const targetQuiz = candidateQuizId
      ? store.quizzes.find((q) => q.id === candidateQuizId && q.courseId === course.id)
      : undefined;

    if (explicitSaveToQuizId && !targetQuiz) {
      return NextResponse.json({ error: 'Quiz cible introuvable.' }, { status: 404 });
    }

    let publishedQuizEntity: (typeof store.quizzes)[number] | null = null;
    if (targetQuiz) {
      targetQuiz.questions.push(...cleanQuestions);
      draft.status = 'published';
      draft.approvedBy = actor.id;
      draft.publishedQuizId = targetQuiz.id;
      draft.updatedAt = nowIso;
      publishedQuizEntity = targetQuiz;
    } else {
      const isFinalTest = !draft.chapterId;
      const newQuiz = {
        id: `quiz_${Date.now()}`,
        courseId: course.id,
        chapterId: draft.chapterId,
        chapterTitle: isFinalTest ? 'Tous les chapitres' : draft.chapterTitle,
        title:
          typeof body.title === 'string' && body.title.trim()
            ? body.title.trim().slice(0, 120)
            : draft.title,
        courseLabel: course.ueCode ? `${course.ueCode} · ${course.title}` : course.title,
        durationSeconds: Math.max(240, cleanQuestions.length * 120),
        passScorePercent: 60,
        xpReward: isFinalTest ? 100 : 50,
        isFinalTest,
        questions: cleanQuestions,
      };
      store.quizzes.push(newQuiz);
      draft.status = 'published';
      draft.approvedBy = actor.id;
      draft.publishedQuizId = newQuiz.id;
      draft.updatedAt = nowIso;
      publishedQuizEntity = newQuiz;
    }

    store.auditLogs.unshift({
      id: `audit_${Date.now()}`,
      actor: actor.name,
      action: 'Publication quiz IA vérifié',
      target: `${course.title} · ${draft.title} (${cleanQuestions.length} q. vérifiées)`,
      date: "Aujourd'hui",
    });
    if (publishedQuizEntity) {
      const convexRes = await persistCatalogEntityToConvex(
        'quiz',
        publishedQuizEntity.id,
        publishedQuizEntity
      );
      if (!convexRes.ok) {
        return NextResponse.json(
          {
            error:
              convexRes.error ??
              "Impossible d'enregistrer le quiz généré dans Convex. Réessaie.",
          },
          { status: 500 }
        );
      }
      if (convexRes.id) {
        draft.publishedQuizId = convexRes.id;
        publishedQuizEntity.id = convexRes.id;
      }
      await hydrateStoreCoursesFromConvex(store, { isStaff: true, force: true });
    }
    await Promise.all([
      persistCatalogEntityToConvex('ai_quiz_draft', draft.id, draft),
      syncAuditLogToConvex({
        actor: actor.name,
        action: 'Publication quiz IA vérifié',
        target: `${course.title} · ${draft.title} (${cleanQuestions.length} q. vérifiées)`,
      }),
    ]);
    await saveStoreAsync(store);

    return NextResponse.json({
      draft,
      publishedQuizId: draft.publishedQuizId,
      state: serializeClientState(store, actor),
    });
  }

  return NextResponse.json({ error: 'Action brouillon non reconnue.' }, { status: 400 });
}
