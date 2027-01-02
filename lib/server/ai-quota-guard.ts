import { NextResponse } from 'next/server';
import {
  buildAiQuotaSummary,
  checkAiQuotaAllowance,
  consumeAiQuotaUsage,
  DEFAULT_AI_QUOTA_CONFIG,
  FREE_GEMINI_MODEL,
  getNextUtcMidnightIso,
  mapQuotaTierToLegacyTier,
  type AiFeatureName,
  type AiQuotaTier,
} from '@/lib/core/ai-quota';
import type { AiQuotaSummary } from '@/lib/core/ai-types';
import type { User } from '@/lib/core/types';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';
import type { ServerStore } from '@/lib/server/store';
import type { AiUsageReport } from '@/lib/server/ai-gateway';
import { api } from '@/convex/_generated/api';

export interface ActiveAiQuotaLease {
  reservationId: string | null;
  tier: AiQuotaTier;
  maxOutputTokens: number;
  maxPromptChars: number;
  startedAt: number;
  rateLimitHeaders: Record<string, string>;
  /**
   * Commits actual token usage (idempotent). Always call on success OR mid-stream abort.
   */
  reconcile: (params: {
    usage?: AiUsageReport | null;
    fallbackInputTokens: number;
    fallbackOutputTokens: number;
    status: 'ok' | 'aborted' | 'error';
  }) => Promise<AiQuotaSummary>;
  /**
   * Releases reservation without debiting requests/tokens when LLM fails before first token.
   */
  release: () => Promise<void>;
}

export type AcquireAiQuotaResult =
  | { ok: true; lease: ActiveAiQuotaLease }
  | { ok: false; response: NextResponse };

function toLegacySummary(
  userId: string,
  snapshot: {
    tier: AiQuotaTier;
    dateKey: string;
    requestsUsedToday: number;
    requestsLimitToday: number;
    tokensUsedToday: number;
    tokensLimitToday: number;
    remainingRequests: number;
    remainingTokensToday: number;
    model: string;
  }
): AiQuotaSummary {
  return {
    userId,
    tier: mapQuotaTierToLegacyTier(snapshot.tier),
    dateKey: snapshot.dateKey,
    requestsUsedToday: snapshot.requestsUsedToday,
    requestsLimitToday: snapshot.requestsLimitToday,
    tokensUsedToday: snapshot.tokensUsedToday,
    tokensLimitToday: snapshot.tokensLimitToday,
    remainingRequests: snapshot.remainingRequests,
    remainingTokens: snapshot.remainingTokensToday,
    model: snapshot.model,
  };
}

function syncStoreEntry(
  store: ServerStore,
  userId: string,
  dateKey: string,
  requestsUsed: number,
  tokensUsed: number
) {
  if (!Array.isArray(store.aiUsageQuotas)) {
    store.aiUsageQuotas = [];
  }
  const existing = store.aiUsageQuotas.find(
    (e) => e.userId === userId && e.dateKey === dateKey
  );
  const updatedAt = new Date().toISOString();
  if (existing) {
    existing.requestsUsed = requestsUsed;
    existing.tokensUsed = tokensUsed;
    existing.updatedAt = updatedAt;
  } else {
    store.aiUsageQuotas.push({
      userId,
      dateKey,
      requestsUsed,
      tokensUsed,
      updatedAt,
    });
  }
}

/**
 * Atomically reserves an AI quota slot via Convex `api.aiQuotas.reserveAiQuota`
 * (or falls back to local store only when Convex Auth is not configured in local dev).
 * Returns a uniform HTTP 429 / 400 / 503 NextResponse with Retry-After & X-RateLimit-* headers on denial.
 */
export async function acquireAiQuotaLease(params: {
  store: ServerStore;
  user: User;
  feature: AiFeatureName;
  promptChars: number;
  estimatedInputTokens?: number;
  maxOutputTokensOverride?: number;
  skipPromptCharCheck?: boolean;
}): Promise<AcquireAiQuotaResult> {
  const startedAt = Date.now();

  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    if (convexServer) {
      const res = await convexServer.fetchAuthMutation(api.aiQuotas.reserveAiQuota, {
        feature: params.feature,
        promptChars: params.promptChars,
        estimatedInputTokens: params.estimatedInputTokens,
        maxOutputTokensOverride: params.maxOutputTokensOverride,
        skipPromptCharCheck: params.skipPromptCharCheck,
      });

      if (!res.ok) {
        const resetEpochSec = Math.floor(Date.parse(res.resetAt) / 1000);
        const headers: Record<string, string> = {
          'Cache-Control': 'no-store',
          'X-RateLimit-Limit': String(res.quota.requestsLimitToday),
          'X-RateLimit-Remaining': String(res.quota.remainingRequests),
          'X-RateLimit-Reset': String(resetEpochSec),
        };
        if (res.retryAfterSeconds > 0) {
          headers['Retry-After'] = String(res.retryAfterSeconds);
        }

        return {
          ok: false,
          response: NextResponse.json(
            {
              error: res.reason,
              code: res.code,
              retryAfterSeconds: res.retryAfterSeconds,
              resetAt: res.resetAt,
              upgradeAvailable: res.upgradeAvailable,
              quota: toLegacySummary(params.user.id, res.quota),
              quotaDetails: res.quota,
            },
            { status: res.status, headers }
          ),
        };
      }

      const resetEpochSec = Math.floor(Date.parse(res.quota.resetAt) / 1000);
      const rateLimitHeaders: Record<string, string> = {
        'X-RateLimit-Limit': String(res.quota.requestsLimitToday),
        'X-RateLimit-Remaining': String(res.quota.remainingRequests),
        'X-RateLimit-Reset': String(resetEpochSec),
      };

      let settled = false;
      const lease: ActiveAiQuotaLease = {
        reservationId: res.reservationId,
        tier: res.tier,
        maxOutputTokens: res.maxOutputTokens,
        maxPromptChars: res.maxPromptChars,
        startedAt,
        rateLimitHeaders,
        reconcile: async ({ usage, fallbackInputTokens, fallbackOutputTokens, status }) => {
          if (settled) {
            return toLegacySummary(params.user.id, res.quota);
          }
          settled = true;
          const provider = usage?.provider ?? 'gemini';
          const model = usage?.model ?? FREE_GEMINI_MODEL;
          const inputTokens = Math.max(0, Math.round(usage?.inputTokens ?? fallbackInputTokens));
          const outputTokens = Math.max(0, Math.round(usage?.outputTokens ?? fallbackOutputTokens));
          try {
            const reconciled = await convexServer.fetchAuthMutation(
              api.aiQuotas.reconcileAiQuota,
              {
                reservationId: res.reservationId,
                provider,
                model,
                inputTokens,
                outputTokens,
                status,
                durationMs: Date.now() - startedAt,
              }
            );
            syncStoreEntry(
              params.store,
              params.user.id,
              reconciled.quota.dateKey,
              reconciled.quota.requestsUsedToday,
              reconciled.quota.tokensUsedToday
            );
            return toLegacySummary(params.user.id, reconciled.quota);
          } catch (err) {
            console.warn(
              '[ai-quota-guard] reconcileAiQuota failed:',
              err instanceof Error ? err.message : err
            );
            return toLegacySummary(params.user.id, res.quota);
          }
        },
        release: async () => {
          if (settled) return;
          settled = true;
          try {
            await convexServer.fetchAuthMutation(api.aiQuotas.releaseAiQuota, {
              reservationId: res.reservationId,
            });
          } catch (err) {
            console.warn(
              '[ai-quota-guard] releaseAiQuota failed:',
              err instanceof Error ? err.message : err
            );
          }
        },
      };

      return { ok: true, lease };
    }
  }

  // Local dev fallback when Convex is not configured
  const summary = buildAiQuotaSummary({
    user: params.user,
    entitlements: params.store.entitlements,
    usageEntries: params.store.aiUsageQuotas,
  });
  const allowance = checkAiQuotaAllowance({
    summary,
    promptChars: params.skipPromptCharCheck ? 0 : params.promptChars,
  });
  const resetAt = getNextUtcMidnightIso();
  const resetEpochSec = Math.floor(Date.parse(resetAt) / 1000);
  const secondsUntilReset = Math.max(1, Math.ceil((Date.parse(resetAt) - Date.now()) / 1000));

  if (!allowance.allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: allowance.reason,
          code: allowance.code,
          retryAfterSeconds: allowance.status === 429 ? secondsUntilReset : 0,
          resetAt,
          upgradeAvailable: summary.tier === 'free',
          quota: summary,
        },
        {
          status: allowance.status,
          headers: {
            'Cache-Control': 'no-store',
            ...(allowance.status === 429 ? { 'Retry-After': String(secondsUntilReset) } : {}),
            'X-RateLimit-Limit': String(summary.requestsLimitToday),
            'X-RateLimit-Remaining': String(summary.remainingRequests),
            'X-RateLimit-Reset': String(resetEpochSec),
          },
        }
      ),
    };
  }

  const fallbackTier: AiQuotaTier =
    summary.tier === 'staff' ? 'instructor' : summary.tier;
  const limits = DEFAULT_AI_QUOTA_CONFIG.tiers[fallbackTier];
  const maxOutputTokens = Math.min(
    limits.maxOutputTokens,
    Math.max(64, Math.round(params.maxOutputTokensOverride ?? limits.maxOutputTokens))
  );

  let settled = false;
  const lease: ActiveAiQuotaLease = {
    reservationId: null,
    tier: fallbackTier,
    maxOutputTokens,
    maxPromptChars: limits.maxPromptChars,
    startedAt,
    rateLimitHeaders: {
      'X-RateLimit-Limit': String(summary.requestsLimitToday),
      'X-RateLimit-Remaining': String(Math.max(0, summary.remainingRequests - 1)),
      'X-RateLimit-Reset': String(resetEpochSec),
    },
    reconcile: async ({ usage, fallbackInputTokens, fallbackOutputTokens }) => {
      if (settled) return summary;
      settled = true;
      const total =
        (usage?.inputTokens ?? fallbackInputTokens) +
        (usage?.outputTokens ?? fallbackOutputTokens);
      if (params.feature !== 'admin_autocomplete') {
        consumeAiQuotaUsage(params.store.aiUsageQuotas, {
          userId: params.user.id,
          tokensUsed: Math.max(1, total),
        });
      }
      return buildAiQuotaSummary({
        user: params.user,
        entitlements: params.store.entitlements,
        usageEntries: params.store.aiUsageQuotas,
      });
    },
    release: async () => {
      settled = true;
    },
  };

  return { ok: true, lease };
}
