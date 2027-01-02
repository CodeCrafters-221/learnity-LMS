import { NextRequest, NextResponse } from 'next/server';
import { getAccess } from '@/lib/core/access';
import { isStaffRole } from '@/lib/core/rbac';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import {
  buildAiQuotaSummary,
  estimateTokens,
} from '@/lib/core/ai-quota';
import type { AiConversation, AiPreferences, AiTutorMode } from '@/lib/core/ai-types';
import { hydrateStoreCoursesFromConvex } from '@/lib/server/course-catalog-sync';
import type { AiUsageReport } from '@/lib/server/ai-gateway';
import { acquireAiQuotaLease } from '@/lib/server/ai-quota-guard';
import { runAiTutorTurn, streamAiTutorTurn } from '@/lib/server/gemini-ai';
import { GeminiConfigError } from '@/lib/server/gemini-quiz';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser, hasActiveSession, serializeClientState } from '@/lib/server/session';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import {
  hydrateUserAiAndLabStateFromConvex,
  hydrateUserAiQuotaFromConvex,
  hydrateUserSubscriptionsFromConvex,
  syncAiConversationArchiveToConvex,
  syncAiPreferencesToConvex,
  syncAiQuotaUsageToConvex,
  syncAiTurnToConvex,
} from '@/lib/server/convex-sync';

function getOrDefaultPreferences(userId: string, map: Record<string, AiPreferences>): AiPreferences {
  return (
    map[userId] ?? {
      userId,
      tutorTone: 'bienveillant',
      defaultHintLevel: 1,
      preferredLanguage: 'fr',
      neverRevealFullSolutionFirst: true,
      updatedAt: new Date().toISOString(),
    }
  );
}

export async function GET() {
  if (!(await hasActiveSession())) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }

  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }

  await Promise.all([
    hydrateUserAiAndLabStateFromConvex(store, actor),
    hydrateUserSubscriptionsFromConvex(store, actor),
    hydrateUserAiQuotaFromConvex(store, actor),
  ]);

  const conversations = store.aiConversations
    .filter((c) => c.userId === actor.id && !c.archived)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const preferences = getOrDefaultPreferences(actor.id, store.aiPreferences);
  const quota = buildAiQuotaSummary({
    user: actor,
    entitlements: store.entitlements,
    usageEntries: store.aiUsageQuotas,
  });

  return NextResponse.json({ conversations, preferences, quota });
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

  if (!(await hasActiveSession())) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }

  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }

  const current = getOrDefaultPreferences(actor.id, store.aiPreferences);
  const tutorTone =
    body.tutorTone === 'concis' || body.tutorTone === 'socratique' || body.tutorTone === 'bienveillant'
      ? body.tutorTone
      : current.tutorTone;
  const defaultHintLevel =
    body.defaultHintLevel === 1 || body.defaultHintLevel === 2 || body.defaultHintLevel === 3
      ? body.defaultHintLevel
      : current.defaultHintLevel;
  const neverRevealFullSolutionFirst =
    typeof body.neverRevealFullSolutionFirst === 'boolean'
      ? body.neverRevealFullSolutionFirst
      : current.neverRevealFullSolutionFirst;

  const updated: AiPreferences = {
    userId: actor.id,
    tutorTone,
    defaultHintLevel,
    preferredLanguage: 'fr',
    neverRevealFullSolutionFirst,
    updatedAt: new Date().toISOString(),
  };
  store.aiPreferences[actor.id] = updated;
  await Promise.all([
    syncAiPreferencesToConvex({
      tutorTone,
      defaultHintLevel,
      neverRevealFullSolutionFirst,
    }),
    saveStoreAsync(store),
  ]);

  return NextResponse.json({
    preferences: updated,
    state: serializeClientState(store, actor),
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

  if (!(await hasActiveSession())) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }

  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }

  const action = typeof body.action === 'string' ? body.action : 'send_message';

  if (action === 'archive_conversation') {
    const conversationId = String(body.conversationId ?? '').trim();
    const conv = store.aiConversations.find((c) => c.id === conversationId);
    if (!conv) {
      return NextResponse.json({ error: 'Conversation introuvable.' }, { status: 404 });
    }
    if (conv.userId !== actor.id) {
      return NextResponse.json(
        { error: 'Vous ne pouvez pas modifier la conversation d’un autre apprenant.' },
        { status: 403 }
      );
    }
    conv.archived = true;
    conv.updatedAt = new Date().toISOString();
    await Promise.all([
      syncAiConversationArchiveToConvex(conversationId),
      saveStoreAsync(store),
    ]);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'create_conversation') {
    const allowUnchk = canAccessUnchk(actor);
    await Promise.all([
      hydrateStoreCoursesFromConvex(store, {
        isStaff: isStaffRole(actor.role),
        canAccessUnchk: allowUnchk,
      }),
      hydrateUserSubscriptionsFromConvex(store, actor),
    ]);

    const courseId = typeof body.courseId === 'string' ? body.courseId.trim() : undefined;
    const lessonId = typeof body.lessonId === 'string' ? body.lessonId.trim() : undefined;
    const allCourses = allowUnchk
      ? [...store.courses, ...store.renforcementCourses]
      : [...store.courses];
    const course = courseId ? allCourses.find((c) => c.id === courseId) : undefined;
    if (courseId && !course) {
      return NextResponse.json({ error: 'Formation introuvable.' }, { status: 404 });
    }
    const lesson =
      course && lessonId
        ? course.chapters.flatMap((ch) => ch.lessons).find((l) => l.id === lessonId)
        : undefined;

    if (course) {
      const access = getAccess(actor, store.entitlements, course);
      if (lesson && !access.canAccessLesson(lesson)) {
        return NextResponse.json(
          { error: 'Cette leçon est réservée aux membres disposant d’un accès actif.' },
          { status: 403 }
        );
      }
      if (!lesson && !access.hasPaidEntitlement && (course.kind === 'reinforcement' || course.lifetimePriceFcfa > 0)) {
        const hasPreview = course.chapters.some((ch) =>
          ch.lessons.some((l) => access.canAccessLesson(l))
        );
        if (!hasPreview) {
          return NextResponse.json(
            { error: 'Formation Premium verrouillée pour votre abonnement.' },
            { status: 403 }
          );
        }
      }
    }

    const mode: AiTutorMode =
      body.mode === 'simplify' ||
      body.mode === 'example' ||
      body.mode === 'exercise' ||
      body.mode === 'socratic'
        ? body.mode
        : 'explain';

    const nowIso = new Date().toISOString();
    const conv: AiConversation = {
      id: `aiconv_${Date.now()}`,
      userId: actor.id,
      module: 'aiTutor',
      title:
        typeof body.title === 'string' && body.title.trim()
          ? body.title.trim().slice(0, 90)
          : lesson
            ? `${course?.title ?? 'Cours'} · ${lesson.title}`.slice(0, 90)
            : course
              ? `Tuteur · ${course.title}`.slice(0, 90)
              : 'Session Tuteur IA',
      courseId: course?.id,
      courseTitle: course?.title,
      lessonId: lesson?.id,
      lessonTitle: lesson?.title,
      mode,
      archived: false,
      messages: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.aiConversations.unshift(conv);
    await saveStoreAsync(store);
    return NextResponse.json({
      conversation: conv,
      state: serializeClientState(store, actor),
    });
  }

  // Send message turn
  const rl = checkRateLimit(`ai-tutor:${actor.id}:${getClientIp(req)}`, {
    max: 20,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Trop de messages au Tuteur IA. Réessaie dans ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) {
    return NextResponse.json({ error: 'Veuillez saisir une question pour le Tuteur IA.' }, { status: 400 });
  }

  const allowUnchk = canAccessUnchk(actor);
  await Promise.all([
    hydrateStoreCoursesFromConvex(store, {
      isStaff: isStaffRole(actor.role),
      canAccessUnchk: allowUnchk,
    }),
    hydrateUserSubscriptionsFromConvex(store, actor),
    hydrateUserAiQuotaFromConvex(store, actor),
  ]);

  const conversationId =
    typeof body.conversationId === 'string' ? body.conversationId.trim() : '';
  const conv = conversationId
    ? store.aiConversations.find((c) => c.id === conversationId)
    : undefined;

  if (conv && conv.userId !== actor.id) {
    return NextResponse.json(
      { error: 'Accès refusé à cette conversation.' },
      { status: 403 }
    );
  }

  const courseId =
    typeof body.courseId === 'string' && body.courseId.trim()
      ? body.courseId.trim()
      : conv?.courseId;
  const lessonId =
    typeof body.lessonId === 'string' && body.lessonId.trim()
      ? body.lessonId.trim()
      : conv?.lessonId;

  const allCourses = allowUnchk
    ? [...store.courses, ...store.renforcementCourses]
    : [...store.courses];
  const course = courseId ? allCourses.find((c) => c.id === courseId) : undefined;
  if (courseId && !course) {
    return NextResponse.json({ error: 'Formation introuvable.' }, { status: 404 });
  }
  const lesson =
    course && lessonId
      ? course.chapters.flatMap((ch) => ch.lessons).find((l) => l.id === lessonId)
      : undefined;

  if (course) {
    const access = getAccess(actor, store.entitlements, course);
    if (lesson && !access.canAccessLesson(lesson)) {
      return NextResponse.json(
        { error: 'Débloquez cette formation ou passez Premium pour interroger le Tuteur sur cette leçon.' },
        { status: 403 }
      );
    }
    if (!lesson && !access.hasPaidEntitlement && course.kind === 'reinforcement') {
      return NextResponse.json(
        { error: 'Le tutorat sur le renforcement UNCHK nécessite le Pass Renforcement actif.' },
        { status: 403 }
      );
    }
  }

  const quotaAcquire = await acquireAiQuotaLease({
    store,
    user: actor,
    feature: 'tutor',
    promptChars: message.length,
    estimatedInputTokens: estimateTokens(message) + 350,
  });
  if (!quotaAcquire.ok) {
    return quotaAcquire.response;
  }
  const lease = quotaAcquire.lease;

  const mode: AiTutorMode =
    body.mode === 'simplify' ||
    body.mode === 'example' ||
    body.mode === 'exercise' ||
    body.mode === 'socratic'
      ? body.mode
      : (conv?.mode ?? 'explain');

  const preferences = getOrDefaultPreferences(actor.id, store.aiPreferences);
  const wantStream = body.stream === true;

  const persistTutorTurn = async (reply: string, usage?: AiUsageReport | null) => {
    const nowIso = new Date().toISOString();
    let targetConv = conv;
    if (!targetConv) {
      targetConv = {
        id: `aiconv_${Date.now()}`,
        userId: actor.id,
        module: 'aiTutor',
        title: lesson
          ? `${course?.title ?? 'Cours'} · ${lesson.title}`.slice(0, 90)
          : course
            ? `Tuteur · ${course.title}`.slice(0, 90)
            : message.slice(0, 65),
        courseId: course?.id,
        courseTitle: course?.title,
        lessonId: lesson?.id,
        lessonTitle: lesson?.title,
        mode,
        archived: false,
        messages: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      store.aiConversations.unshift(targetConv);
    }

    const userTokens = usage?.inputTokens ?? estimateTokens(message);
    const assistantTokens = usage?.outputTokens ?? estimateTokens(reply);

    targetConv.mode = mode;
    targetConv.updatedAt = nowIso;
    targetConv.messages.push(
      {
        id: `aimsg_${Date.now()}_u`,
        conversationId: targetConv.id,
        role: 'user',
        content: message,
        mode,
        tokensEstimated: userTokens,
        createdAt: nowIso,
      },
      {
        id: `aimsg_${Date.now()}_a`,
        conversationId: targetConv.id,
        role: 'assistant',
        content: reply,
        mode,
        tokensEstimated: assistantTokens,
        createdAt: nowIso,
      }
    );

    const [updatedQuota] = await Promise.all([
      lease.reconcile({
        usage,
        fallbackInputTokens: estimateTokens(message) + 250,
        fallbackOutputTokens: estimateTokens(reply),
        status: 'ok',
      }),
      syncAiTurnToConvex({
        legacyConvId: targetConv.id,
        module: 'aiTutor',
        title: targetConv.title,
        mode,
        userContent: message,
        assistantContent: reply,
        tokensEstimated: userTokens + assistantTokens,
      }),
    ]);
    await saveStoreAsync(store);

    return {
      conversation: targetConv,
      reply,
      quota: updatedQuota,
      state: serializeClientState(store, actor),
    };
  };

  if (wantStream) {
    const encoder = new TextEncoder();
    const sseStream = new ReadableStream({
      async start(controller) {
        const send = (payload: Record<string, unknown>) => {
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
          } catch {
            // stream closed by client
          }
        };
        let fullReply = '';
        let capturedUsage: AiUsageReport | null = null;
        let reconciled = false;
        try {
          for await (const chunk of streamAiTutorTurn({
            message,
            mode,
            preferences,
            history: conv?.messages ?? [],
            course,
            lesson,
            abortSignal: req.signal,
            maxOutputTokens: lease.maxOutputTokens,
            onUsage: (u) => {
              capturedUsage = u;
            },
          })) {
            if (!chunk) continue;
            fullReply += chunk;
            send({ type: 'delta', text: chunk });
          }

          const trimmed = fullReply.trim();
          if (!trimmed) {
            await lease.release();
            reconciled = true;
            send({ type: 'error', error: 'Réponse vide reçue depuis le Tuteur IA.' });
          } else {
            const payload = await persistTutorTurn(trimmed, capturedUsage);
            reconciled = true;
            send({ type: 'done', ...payload });
          }
        } catch (err) {
          if (!req.signal.aborted) {
            send({
              type: 'error',
              error: err instanceof Error ? err.message : 'Erreur du Tuteur IA.',
            });
          }
        } finally {
          // Always reconcile partial output on client abort so users cannot bypass quotas by aborting streams.
          if (!reconciled) {
            if (fullReply.trim().length > 0) {
              await lease.reconcile({
                usage: capturedUsage,
                fallbackInputTokens: estimateTokens(message) + 250,
                fallbackOutputTokens: estimateTokens(fullReply),
                status: req.signal.aborted ? 'aborted' : 'error',
              });
              await saveStoreAsync(store).catch(() => undefined);
            } else {
              await lease.release();
            }
          }
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      },
    });

    return new Response(sseStream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        ...lease.rateLimitHeaders,
      },
    });
  }

  try {
    let capturedUsage: AiUsageReport | null = null;
    const { reply } = await runAiTutorTurn({
      message,
      mode,
      preferences,
      history: conv?.messages ?? [],
      course,
      lesson,
      maxOutputTokens: lease.maxOutputTokens,
      onUsage: (u) => {
        capturedUsage = u;
      },
    });

    const payload = await persistTutorTurn(reply, capturedUsage);
    return NextResponse.json(payload, { headers: lease.rateLimitHeaders });
  } catch (err) {
    await lease.release();
    if (err instanceof GeminiConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erreur du Tuteur IA.' },
      { status: 502 }
    );
  }
}
