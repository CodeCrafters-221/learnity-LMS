import { NextRequest, NextResponse } from 'next/server';
import { estimateTokens } from '@/lib/core/ai-quota';
import type { AiCodeAction } from '@/lib/core/ai-types';
import type { CodeLanguage } from '@/lib/core/lab-types';
import type { AiUsageReport } from '@/lib/server/ai-gateway';
import { acquireAiQuotaLease } from '@/lib/server/ai-quota-guard';
import { runAiCodeAssistant } from '@/lib/server/gemini-ai';
import { GeminiConfigError } from '@/lib/server/gemini-quiz';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser, serializeClientState } from '@/lib/server/session';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import {
  hydrateUserAiQuotaFromConvex,
  hydrateUserSubscriptionsFromConvex,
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

  await Promise.all([
    hydrateUserSubscriptionsFromConvex(store, actor),
    hydrateUserAiQuotaFromConvex(store, actor),
  ]);

  const boundedCode = code.slice(0, 4500);
  const quotaAcquire = await acquireAiQuotaLease({
    store,
    user: actor,
    feature: 'code_assistant',
    promptChars: Math.min(boundedCode.length, 1400) + Math.min(errorMessage?.length ?? 0, 500),
    estimatedInputTokens:
      estimateTokens(boundedCode) + estimateTokens(errorMessage ?? '') + 200,
    skipPromptCharCheck: true,
  });
  if (!quotaAcquire.ok) {
    return quotaAcquire.response;
  }
  const lease = quotaAcquire.lease;

  try {
    let capturedUsage: AiUsageReport | null = null;
    const { feedback } = await runAiCodeAssistant({
      action,
      language,
      code: boundedCode,
      targetTitle,
      errorMessage,
      hintLevel,
      maxOutputTokens: lease.maxOutputTokens,
      onUsage: (u) => {
        capturedUsage = u;
      },
    });

    const fallbackIn = estimateTokens(boundedCode) + estimateTokens(errorMessage ?? '') + 180;
    const fallbackOut = estimateTokens(feedback);
    const [updatedQuota] = await Promise.all([
      lease.reconcile({
        usage: capturedUsage,
        fallbackInputTokens: fallbackIn,
        fallbackOutputTokens: fallbackOut,
        status: 'ok',
      }),
      syncAiTurnToConvex({
        legacyConvId: `code_${actor.id}_${language}_${Date.now()}`,
        module: 'aiCodeAssistant',
        title: targetTitle || `Assistant code (${language})`,
        mode: action === 'explain_code' || action === 'explain_error' ? 'explain' : 'exercise',
        userContent: (errorMessage ? `Erreur: ${errorMessage}\n\n` : '') + boundedCode,
        assistantContent: feedback,
        tokensEstimated:
          ((capturedUsage as AiUsageReport | null)?.inputTokens ?? fallbackIn) +
          ((capturedUsage as AiUsageReport | null)?.outputTokens ?? fallbackOut),
      }),
    ]);
    await saveStoreAsync(store);

    return NextResponse.json(
      {
        feedback,
        hintLevel,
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
      { error: err instanceof Error ? err.message : 'Erreur de l’assistant code IA.' },
      { status: 502 }
    );
  }
}
