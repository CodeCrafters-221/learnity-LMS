import { NextRequest, NextResponse } from 'next/server';
import { estimateTokens } from '@/lib/core/ai-quota';
import { isStaffRole } from '@/lib/core/rbac';
import type { Flashcard } from '@/lib/core/types';
import { callAiWithFailover, type AiUsageReport } from '@/lib/server/ai-gateway';
import { acquireAiQuotaLease } from '@/lib/server/ai-quota-guard';
import { persistCatalogEntityToConvex } from '@/lib/server/course-catalog-sync';
import {
  buildCourseQuizContext,
  GeminiConfigError,
} from '@/lib/server/gemini-quiz';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser, serializeClientState } from '@/lib/server/session';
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
  const actor = await getSessionUser(store);
  if (!actor || !isStaffRole(actor.role)) {
    return NextResponse.json(
      { error: 'Accès réservé aux administrateurs.' },
      { status: actor ? 403 : 401 }
    );
  }

  const courseId = String(body.courseId ?? '').trim();
  const rawUeCode = String(body.ueCode ?? '').trim().toUpperCase();
  const rawChapterId = String(body.chapterId ?? '').trim();
  const chapterId = rawChapterId && rawChapterId !== '__all__' ? rawChapterId : undefined;
  const count = Math.min(12, Math.max(2, Number(body.count ?? 6) || 6));
  const focus = typeof body.focus === 'string' ? body.focus.trim().slice(0, 300) : '';

  const allCourses = [...store.renforcementCourses, ...store.courses];
  const course = courseId
    ? allCourses.find((c) => c.id === courseId)
    : allCourses.find((c) => c.ueCode?.toUpperCase() === rawUeCode);

  if (!course) {
    return NextResponse.json(
      { error: 'Aucun cours de renforcement trouvé pour cette UE.' },
      { status: 404 }
    );
  }

  const ueCode = (rawUeCode || course.ueCode || '').trim().toUpperCase();
  if (!ueCode) {
    return NextResponse.json({ error: 'Code UE requis.' }, { status: 400 });
  }

  if (chapterId && !course.chapters.some((ch) => ch.id === chapterId)) {
    return NextResponse.json(
      { error: 'Chapitre introuvable dans cette formation.' },
      { status: 404 }
    );
  }

  const { contextText } = buildCourseQuizContext(course, chapterId);

  const quotaAcquire = await acquireAiQuotaLease({
    store,
    user: actor,
    feature: 'admin_flashcards',
    promptChars: focus.length + 350,
    estimatedInputTokens: estimateTokens(contextText) + 250,
  });
  if (!quotaAcquire.ok) {
    return quotaAcquire.response;
  }
  const lease = quotaAcquire.lease;

  const schema = {
    type: 'object',
    properties: {
      flashcards: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            front: { type: 'string' },
            back: { type: 'string' },
            hint: { type: 'string' },
          },
          required: ['front', 'back', 'hint'],
        },
      },
    },
    required: ['flashcards'],
  };

  const focusLine = focus ? `Consigne prioritaire de l'instructeur : ${focus}` : '';

  const userPrompt = [
    `Génère exactement ${count} flashcards de révision en français pour préparer l'examen de l'UE ${ueCode}.`,
    focusLine,
    '',
    contextText,
  ]
    .filter(Boolean)
    .join('\n');

  const systemInstruction = [
    'Tu es un concepteur pédagogique senior pour Learnity (plateforme tech francophone).',
    'Tu crées des flashcards façon NotebookLM : claires, mémorisables, directement ancrées dans les chapitres, notions et exemples de code du cours fourni.',
    'Règles strictes :',
    '1. front : une notion clé ou question courte (1 phrase max, percutante).',
    '2. back : une réponse synthétique, précise et pédagogique (1 à 3 phrases). Tu peux utiliser du `code en ligne` ou des blocs ```lang ... ``` quand c’est pertinent.',
    '3. hint : un indice court (1 phrase) qui aide à retrouver la réponse sans la donner mot pour mot.',
    '4. Pas de doublons, pas de questions triviales.',
    'Réponds STRICTEMENT en JSON valide selon le schéma requis.',
  ].join('\n');

  try {
    let capturedUsage: AiUsageReport | null = null;
    const rawText = await callAiWithFailover({
      systemInstruction,
      userPrompt,
      jsonSchema: schema,
      maxOutputTokens: lease.maxOutputTokens,
      onUsage: (u) => {
        capturedUsage = u;
      },
    });

    if (!rawText) {
      throw new Error("Réponse vide reçue de l'IA.");
    }

    let parsed: { flashcards?: unknown[] };
    try {
      parsed = JSON.parse(rawText) as { flashcards?: unknown[] };
    } catch {
      throw new Error("Format JSON invalide reçu de l'IA.");
    }

    const rawCards = Array.isArray(parsed.flashcards) ? parsed.flashcards : [];
    if (rawCards.length === 0) {
      throw new Error("Aucune flashcard exploitable n'a été générée.");
    }

    const stamp = Date.now();
    const createdFlashcards: Flashcard[] = [];
    rawCards.slice(0, count).forEach((item, idx) => {
      const obj = item as Record<string, unknown>;
      const front = String(obj?.front ?? '').trim();
      const back = String(obj?.back ?? '').trim();
      const hint = String(obj?.hint ?? '').trim();
      if (!front || !back) return;
      createdFlashcards.push({
        id: `fc_ai_${stamp}_${idx}`,
        ueCode,
        front,
        back,
        ...(hint ? { hint } : {}),
      });
    });

    if (createdFlashcards.length === 0) {
      throw new Error("Les flashcards générées étaient vides.");
    }

    store.flashcards.push(...createdFlashcards);
    const updatedQuota = await lease.reconcile({
      usage: capturedUsage,
      fallbackInputTokens: estimateTokens(userPrompt) + 200,
      fallbackOutputTokens: estimateTokens(rawText),
      status: 'ok',
    });
    store.auditLogs.unshift({
      id: `audit_${stamp}`,
      actor: actor.name,
      action: 'Génération flashcards IA',
      target: `${ueCode} · ${createdFlashcards.length} cartes`,
      date: "Aujourd'hui",
    });

    await saveStoreAsync(store);
    await Promise.all(
      createdFlashcards.map((fc) =>
        persistCatalogEntityToConvex('flashcard', fc.id, fc)
      )
    );

    return NextResponse.json(
      {
        createdFlashcards,
        count: createdFlashcards.length,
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
      err instanceof Error
        ? err.message
        : 'Erreur lors de la génération des flashcards avec l’IA.';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
