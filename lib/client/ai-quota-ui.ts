'use client';

import type { AiQuotaErrorCode, AiQuotaTier } from '@/lib/core/ai-quota';

export interface MyAiQuotaStatus {
  tier: AiQuotaTier;
  dateKey: string;
  monthKey: string;
  resetAt: string;
  aiPaused: boolean;
  aiKillSwitch: boolean;
  model: string;
  requestsUsedToday: number;
  requestsReservedToday: number;
  requestsLimitToday: number;
  remainingRequests: number;
  tokensUsedToday: number;
  tokensReservedToday: number;
  tokensLimitToday: number;
  remainingTokensToday: number;
  tokensUsedMonth: number;
  tokensLimitMonth: number;
  remainingTokensMonth: number;
  activeStreams: number;
  maxConcurrency: number;
  rateLimitPerMinute: number;
  maxPromptChars: number;
  maxOutputTokens: number;
  liveAudioUsedSec: number;
  liveAudioLimitSec: number;
  liveAudioRemainingSec: number;
}

export type ParsedAiQuotaErrorKind =
  | 'rate_limit'
  | 'quota_exceeded'
  | 'paused'
  | 'prompt_too_long'
  | 'generic';

export interface ParsedAiQuotaError {
  kind: ParsedAiQuotaErrorKind;
  code?: AiQuotaErrorCode | string;
  message: string;
  retryAfterSeconds?: number;
  resetAt?: string;
  upgradeAvailable: boolean;
}

export function getTierDisplayLabel(tier: AiQuotaTier | 'staff' | string): string {
  switch (tier) {
    case 'free':
      return 'Gratuit';
    case 'premium':
      return 'Premium';
    case 'instructor':
      return 'Formateur';
    case 'admin':
      return 'Admin';
    case 'staff':
      return 'Équipe';
    default:
      return tier;
  }
}

export function formatCompactNumber(value: number): string {
  const safe = Math.max(0, Math.round(value));
  if (safe >= 1_000_000) {
    return `${(safe / 1_000_000).toFixed(safe >= 10_000_000 ? 1 : 2)}M`;
  }
  if (safe >= 10_000) {
    return `${Math.round(safe / 1_000)}k`;
  }
  if (safe >= 1_000) {
    return `${(safe / 1_000).toFixed(1)}k`;
  }
  return safe.toLocaleString('fr-FR');
}

export function formatUsdFromMicroUsd(microUsd: number): string {
  const usd = Math.max(0, microUsd) / 1_000_000;
  if (usd < 0.01 && usd > 0) {
    return `$${usd.toFixed(4)}`;
  }
  return `$${usd.toFixed(2)}`;
}

export function formatMinutesSec(totalSec: number): string {
  const clamped = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatResetTimeFr(iso?: string): string {
  if (!iso) return 'demain à 00h00 UTC';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'demain';
  return d.toLocaleString('fr-FR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function parseAiQuotaErrorResponse(
  res: Response,
  data: Record<string, unknown> | null | undefined,
  fallbackMessage: string
): ParsedAiQuotaError {
  const code = typeof data?.code === 'string' ? data.code : undefined;
  const rawMessage =
    typeof data?.error === 'string' && data.error.trim().length > 0
      ? data.error.trim()
      : fallbackMessage;

  const headerRetry = Number.parseInt(res.headers.get('retry-after') ?? '', 10);
  const bodyRetry =
    typeof data?.retryAfterSeconds === 'number' && Number.isFinite(data.retryAfterSeconds)
      ? Math.ceil(data.retryAfterSeconds)
      : undefined;
  const retryAfterSeconds =
    bodyRetry && bodyRetry > 0
      ? bodyRetry
      : Number.isFinite(headerRetry) && headerRetry > 0
        ? headerRetry
        : undefined;

  const resetAt = typeof data?.resetAt === 'string' ? data.resetAt : undefined;
  const upgradeAvailable = Boolean(data?.upgradeAvailable);

  if (code === 'RATE_LIMIT_EXCEEDED' || code === 'CONCURRENCY_LIMIT_EXCEEDED') {
    return {
      kind: 'rate_limit',
      code,
      message: rawMessage,
      retryAfterSeconds: retryAfterSeconds ?? 15,
      resetAt,
      upgradeAvailable,
    };
  }

  if (
    code === 'DAILY_REQUEST_QUOTA_EXCEEDED' ||
    code === 'DAILY_TOKEN_QUOTA_EXCEEDED' ||
    code === 'MONTHLY_TOKEN_QUOTA_EXCEEDED' ||
    code === 'LIVE_DAILY_QUOTA_EXCEEDED'
  ) {
    return {
      kind: 'quota_exceeded',
      code,
      message: rawMessage,
      retryAfterSeconds,
      resetAt,
      upgradeAvailable,
    };
  }

  if (code === 'AI_KILL_SWITCH' || code === 'GLOBAL_DAILY_BUDGET_EXCEEDED') {
    return {
      kind: 'paused',
      code,
      message: rawMessage,
      retryAfterSeconds,
      resetAt,
      upgradeAvailable: false,
    };
  }

  if (code === 'PROMPT_TOO_LONG') {
    return {
      kind: 'prompt_too_long',
      code,
      message: rawMessage,
      upgradeAvailable,
    };
  }

  if (res.status === 429) {
    if (retryAfterSeconds && retryAfterSeconds <= 120) {
      return {
        kind: 'rate_limit',
        code,
        message: rawMessage,
        retryAfterSeconds,
        resetAt,
        upgradeAvailable,
      };
    }
    return {
      kind: 'quota_exceeded',
      code,
      message: rawMessage,
      retryAfterSeconds,
      resetAt,
      upgradeAvailable,
    };
  }

  return {
    kind: 'generic',
    code,
    message: rawMessage,
    upgradeAvailable: false,
  };
}
