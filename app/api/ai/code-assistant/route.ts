import { NextRequest, NextResponse } from 'next/server';
import {
  buildAiQuotaSummary,
  checkAiQuotaAllowance,
  estimateTokens,
} from '@/lib/core/ai-quota';
import type { AiCodeAction } from '@/lib/core/ai-types';
import type { CodeLanguage } from '@/lib/core/lab-types';
import { runAiCodeAssistant } from '@/lib/server/gemini-ai';
import { GeminiConfigError } from '@/lib/server/gemini-quiz';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser, serializeClientState } from '@/lib/server/session';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import {
  hydrateUserAiQuotaFromConvex,
  syncAiQuotaUsageToConvex,
  syncAiTurnToConvex,
} from '@/lib/server/convex-sync';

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

  const rl = checkRateLimit(`ai-code:${actor.id}:${getClientIp(req)}`, {
    max: 20,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Trop de requêtes à l’assistant code. Réessaie dans ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const action: AiCodeAction =
    body.action === 'explain_error' ||
    body.action === 'explain_code' ||
    body.action === 'improve_code' ||
    body.action === 'bad_practices' ||
    body.action === 'hint'
      ? body.action
      : 'hint';

  const language: CodeLanguage =
    body.language === 'html' ||
    body.language === 'css' ||
    body.language === 'javascript' ||
    body.language === 'typescript'
      ? body.language
      : body.language === 'tsx'
        ? 'typescript'
        : 'javascript';

  const code = typeof body.code === 'string' ? body.code : '';
  const errorMessage =
    typeof body.errorMessage === 'string' ? body.errorMessage.slice(0, 1200) : undefined;
  const targetTitle =
    typeof body.targetTitle === 'string' ? body.targetTitle.slice(0, 120) : undefined;
  const hintLevel: 1 | 2 | 3 =
    body.hintLevel === 2 ? 2 : body.hintLevel === 3 ? 3 : 1;

  if (!code.trim() && !errorMessage?.trim()) {
    return NextResponse.json(
      { error: 'Ajoutez du code ou une erreur à analyser avant de solliciter l’assistant.' },
      { status: 400 }
    );
  }

  await hydrateUserAiQuotaFromConvex(store, actor);
  const quota = buildAiQuotaSummary({
    user: actor,
    entitlements: store.entitlements,
    usageEntries: store.aiUsageQuotas,
  });
  // Decouple code file size from free-tier promptChars cap so a ~60-line file is never rejected
  const allowance = checkAiQuotaAllowance({
    summary: quota,
    promptChars: Math.min(code.length, 1400) + Math.min(errorMessage?.length ?? 0, 500),
  });
  if (!allowance.allowed) {
    return NextResponse.json(
      { error: allowance.reason, code: allowance.code, quota },
      { status: allowance.status }
    );
  }

  try {
    const { feedback } = await runAiCodeAssistant({
      action,
      language,
      code,
      targetTitle,
      errorMessage,
      hintLevel,
    });

    const tokensUsed = estimateTokens(code.slice(0, 4500)) + estimateTokens(feedback);
    await Promise.all([
      syncAiQuotaUsageToConvex(store, actor, tokensUsed),
      syncAiTurnToConvex({
        legacyConvId: `code_${actor.id}_${language}_${Date.now()}`,
        module: 'aiCodeAssistant',
        title: targetTitle || `Assistant code (${language})`,
        mode: action === 'explain_code' || action === 'explain_error' ? 'explain' : 'exercise',
        userContent: (errorMessage ? `Erreur: ${errorMessage}\n\n` : '') + code.slice(0, 4500),
        assistantContent: feedback,
        tokensEstimated: tokensUsed,
      }),
    ]);
    await saveStoreAsync(store);

    return NextResponse.json({
      feedback,
      hintLevel,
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
      { error: err instanceof Error ? err.message : 'Erreur de l’assistant code IA.' },
      { status: 502 }
    );
  }
}
