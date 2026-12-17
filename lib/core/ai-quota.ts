import type { AiQuotaSummary, AiSubscriptionTier } from './ai-types';
import { isStaffRole } from './rbac';
import { getSubscriptionStatus } from './subscription';
import type { Entitlement, User } from './types';

export const FREE_GEMINI_MODEL = 'gemini-3.5-flash-lite' as const;

export const AI_TIER_LIMITS: Record<
  AiSubscriptionTier,
  { requestsPerDay: number; tokensPerDay: number; maxPromptChars: number }
> = {
  free: {
    requestsPerDay: 15,
    tokensPerDay: 30000,
    maxPromptChars: 2000,
  },
  premium: {
    requestsPerDay: 80,
    tokensPerDay: 150000,
    maxPromptChars: 6000,
  },
  staff: {
    requestsPerDay: 200,
    tokensPerDay: 400000,
    maxPromptChars: 12000,
  },
};

export function getTodayDateKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function resolveAiSubscriptionTier(
  user: User | null,
  entitlements: Entitlement[],
  now: Date = new Date()
): AiSubscriptionTier {
  if (!user) return 'free';
  if (isStaffRole(user.role)) return 'staff';

  const hasActivePaidEntitlement = entitlements
    .filter((ent) => ent.userId === user.id)
    .some((ent) => {
      const status = getSubscriptionStatus(ent, now);
      return status.status === 'active' || status.status === 'grace';
    });

  return hasActivePaidEntitlement ? 'premium' : 'free';
}

export function estimateTokens(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  return Math.max(1, Math.ceil(clean.length / 4));
}

export interface StoredAiUsageEntry {
  userId: string;
  dateKey: string;
  requestsUsed: number;
  tokensUsed: number;
  updatedAt: string;
}

export function buildAiQuotaSummary(params: {
  user: User | null;
  entitlements: Entitlement[];
  usageEntries: StoredAiUsageEntry[];
  now?: Date;
}): AiQuotaSummary {
  const now = params.now ?? new Date();
  const dateKey = getTodayDateKey(now);
  const tier = resolveAiSubscriptionTier(params.user, params.entitlements, now);
  const limits = AI_TIER_LIMITS[tier];
  const uid = params.user?.id ?? 'guest';

  const entry = params.usageEntries.find(
    (item) => item.userId === uid && item.dateKey === dateKey
  );

  const requestsUsedToday = entry?.requestsUsed ?? 0;
  const tokensUsedToday = entry?.tokensUsed ?? 0;

  return {
    userId: uid,
    tier,
    dateKey,
    requestsUsedToday,
    requestsLimitToday: limits.requestsPerDay,
    tokensUsedToday,
    tokensLimitToday: limits.tokensPerDay,
    remainingRequests: Math.max(0, limits.requestsPerDay - requestsUsedToday),
    remainingTokens: Math.max(0, limits.tokensPerDay - tokensUsedToday),
    model: FREE_GEMINI_MODEL,
  };
}

export function checkAiQuotaAllowance(params: {
  summary: AiQuotaSummary;
  promptChars: number;
}): { allowed: true } | { allowed: false; status: number; code: string; reason: string } {
  const limits = AI_TIER_LIMITS[params.summary.tier];

  if (params.promptChars > limits.maxPromptChars) {
    return {
      allowed: false,
      status: 400,
      code: 'PROMPT_TOO_LONG',
      reason: `Votre message dépasse la limite autorisée (${limits.maxPromptChars} caractères max pour le palier ${params.summary.tier}).`,
    };
  }

  if (params.summary.remainingRequests <= 0) {
    return {
      allowed: false,
      status: 429,
      code: 'DAILY_REQUEST_QUOTA_EXCEEDED',
      reason:
        params.summary.tier === 'free'
          ? `Quota gratuit atteint (${params.summary.requestsLimitToday} requêtes/jour). Passez Premium pour débloquer jusqu'à 80 requêtes/jour.`
          : `Quota journalier atteint (${params.summary.requestsLimitToday} requêtes/jour). Réessayez demain.`,
    };
  }

  if (params.summary.remainingTokens <= 0) {
    return {
      allowed: false,
      status: 429,
      code: 'DAILY_TOKEN_QUOTA_EXCEEDED',
      reason: `Budget journalier de jetons IA épuisé pour le palier ${params.summary.tier}.`,
    };
  }

  return { allowed: true };
}

export function consumeAiQuotaUsage(
  usageEntries: StoredAiUsageEntry[],
  params: {
    userId: string;
    tokensUsed: number;
    now?: Date;
  }
): StoredAiUsageEntry[] {
  const now = params.now ?? new Date();
  const dateKey = getTodayDateKey(now);
  const existing = usageEntries.find(
    (entry) => entry.userId === params.userId && entry.dateKey === dateKey
  );

  if (existing) {
    existing.requestsUsed += 1;
    existing.tokensUsed += Math.max(1, Math.round(params.tokensUsed));
    existing.updatedAt = now.toISOString();
    return usageEntries;
  }

  usageEntries.push({
    userId: params.userId,
    dateKey,
    requestsUsed: 1,
    tokensUsed: Math.max(1, Math.round(params.tokensUsed)),
    updatedAt: now.toISOString(),
  });
  return usageEntries;
}
