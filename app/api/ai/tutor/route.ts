import { NextRequest, NextResponse } from 'next/server';
import { getAccess } from '@/lib/core/access';
import {
  buildAiQuotaSummary,
  checkAiQuotaAllowance,
  consumeAiQuotaUsage,
  estimateTokens,
} from '@/lib/core/ai-quota';
import type { AiConversation, AiPreferences, AiTutorMode } from '@/lib/core/ai-types';
import { runAiTutorTurn } from '@/lib/server/gemini-ai';
import { GeminiConfigError } from '@/lib/server/gemini-quiz';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser, serializeClientState } from '@/lib/server/session';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import { syncAiConversationArchiveToConvex, syncAiTurnToConvex } from '@/lib/server/convex-sync';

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
  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }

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
  await saveStoreAsync(store);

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
    await saveStoreAsync(store);
    void syncAiConversationArchiveToConvex(conversationId);
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'create_conversation') {
    const courseId = typeof body.courseId === 'string' ? body.courseId.trim() : undefined;
    const lessonId = typeof body.lessonId === 'string' ? body.lessonId.trim() : undefined;
    const allCourses = [...store.courses, ...store.renforcementCourses];
    const course = courseId ? allCourses.find((c) => c.id === courseId) : undefined;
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
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) {
    return NextResponse.json({ error: 'Veuillez saisir une question pour le Tuteur IA.' }, { status: 400 });
  }

  const quota = buildAiQuotaSummary({
    user: actor,
    entitlements: store.entitlements,
    usageEntries: store.aiUsageQuotas,
  });
  const allowance = checkAiQuotaAllowance({
    summary: quota,
    promptChars: message.length,
  });
  if (!allowance.allowed) {
    return NextResponse.json(
      { error: allowance.reason, code: allowance.code, quota },
      { status: allowance.status }
    );
  }

  const conversationId =
    typeof body.conversationId === 'string' ? body.conversationId.trim() : '';
  let conv = conversationId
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

  const allCourses = [...store.courses, ...store.renforcementCourses];
  const course = courseId ? allCourses.find((c) => c.id === courseId) : undefined;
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

  const mode: AiTutorMode =
    body.mode === 'simplify' ||
    body.mode === 'example' ||
    body.mode === 'exercise' ||
    body.mode === 'socratic'
      ? body.mode
      : (conv?.mode ?? 'explain');

  const preferences = getOrDefaultPreferences(actor.id, store.aiPreferences);

  try {
    const { reply } = await runAiTutorTurn({
      message,
      mode,
      preferences,
      history: conv?.messages ?? [],
      course,
      lesson,
    });

    const nowIso = new Date().toISOString();
    if (!conv) {
      conv = {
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
      store.aiConversations.unshift(conv);
    }

    const userTokens = estimateTokens(message);
    const assistantTokens = estimateTokens(reply);

    conv.mode = mode;
    conv.updatedAt = nowIso;
    conv.messages.push(
      {
        id: `aimsg_${Date.now()}_u`,
        conversationId: conv.id,
        role: 'user',
        content: message,
        mode,
        tokensEstimated: userTokens,
        createdAt: nowIso,
      },
      {
        id: `aimsg_${Date.now()}_a`,
        conversationId: conv.id,
        role: 'assistant',
        content: reply,
        mode,
        tokensEstimated: assistantTokens,
        createdAt: nowIso,
      }
    );

    consumeAiQuotaUsage(store.aiUsageQuotas, {
      userId: actor.id,
      tokensUsed: userTokens + assistantTokens,
    });
    await saveStoreAsync(store);

    void syncAiTurnToConvex({
      legacyConvId: conv.id,
      module: 'aiTutor',
      title: conv.title,
      mode,
      userContent: message,
      assistantContent: reply,
      tokensEstimated: userTokens + assistantTokens,
    });

    return NextResponse.json({
      conversation: conv,
      reply,
      quota: buildAiQuotaSummary({
        user: actor,
        entitlements: store.entitlements,
        usageEntries: store.aiUsageQuotas,
      }),
      state: serializeClientState(store, actor),
    });
  } catch (err) {
    if (err instanceof GeminiConfigError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Erreur du Tuteur IA.' },
      { status: 502 }
    );
  }
}
