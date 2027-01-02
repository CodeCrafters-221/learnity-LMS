import type { AiQuotaSummary, AiSubscriptionTier } from './ai-types';
import { isAdminRole, isStaffRole } from './rbac';
import { getSubscriptionStatus } from './subscription';
import type { Entitlement, User } from './types';

export const FREE_GEMINI_MODEL = 'gemini-3.5-flash-lite' as const;

export type AiQuotaTier = 'free' | 'premium' | 'instructor' | 'admin';

export type AiFeatureName =
  | 'tutor'
  | 'code_assistant'
  | 'quiz_assist'
  | 'learning_path'
  | 'student_analysis'
  | 'admin_blog'
  | 'admin_autocomplete'
  | 'admin_quiz'
  | 'admin_flashcards'
  | 'admin_lab'
  | 'admin_pdf_import';

export type AiQuotaErrorCode =
  | 'PROMPT_TOO_LONG'
  | 'RATE_LIMIT_EXCEEDED'
  | 'CONCURRENCY_LIMIT_EXCEEDED'
  | 'DAILY_REQUEST_QUOTA_EXCEEDED'
  | 'DAILY_TOKEN_QUOTA_EXCEEDED'
  | 'MONTHLY_TOKEN_QUOTA_EXCEEDED'
  | 'AI_KILL_SWITCH'
  | 'GLOBAL_DAILY_BUDGET_EXCEEDED'
  | 'LIVE_DAILY_QUOTA_EXCEEDED';

export interface AiTierQuotaLimits {
  requestsPerDay: number;
  tokensPerDay: number;
  tokensPerMonth: number;
  rateLimitPerMinute: number;
  maxConcurrency: number;
  maxPromptChars: number;
  maxOutputTokens: number;
  liveAudioSecPerDay: number;
}

export interface AiQuotaAdminConfig {
  tiers: Record<AiQuotaTier, AiTierQuotaLimits>;
  aiKillSwitch: boolean;
  globalDailyBudgetMicroUsd: number;
  updatedAt?: number;
  updatedBy?: string;
}

export const DEFAULT_AI_QUOTA_CONFIG: AiQuotaAdminConfig = {
  tiers: {
    free: {
      requestsPerDay: 15,
      tokensPerDay: 30_000,
      tokensPerMonth: 300_000,
      rateLimitPerMinute: 4,
      maxConcurrency: 1,
      maxPromptChars: 2_000,
      maxOutputTokens: 800,
      liveAudioSecPerDay: 180,
    },
    premium: {
      requestsPerDay: 80,
      tokensPerDay: 180_000,
      tokensPerMonth: 3_000_000,
      rateLimitPerMinute: 12,
      maxConcurrency: 2,
      maxPromptChars: 6_000,
      maxOutputTokens: 1_500,
      liveAudioSecPerDay: 900,
    },
    instructor: {
      requestsPerDay: 200,
      tokensPerDay: 500_000,
      tokensPerMonth: 8_000_000,
      rateLimitPerMinute: 20,
      maxConcurrency: 2,
      maxPromptChars: 12_000,
      maxOutputTokens: 3_000,
      liveAudioSecPerDay: 1_800,
    },
    admin: {
      requestsPerDay: 400,
      tokensPerDay: 1_200_000,
      tokensPerMonth: 20_000_000,
      rateLimitPerMinute: 30,
      maxConcurrency: 3,
      maxPromptChars: 20_000,
      maxOutputTokens: 4_096,
      liveAudioSecPerDay: 2_700,
    },
  },
  aiKillSwitch: false,
  globalDailyBudgetMicroUsd: 10_000_000, // $10.00 / day
};

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

export function sanitizeTierLimits(
  input: Partial<AiTierQuotaLimits> | undefined,
  fallback: AiTierQuotaLimits
): AiTierQuotaLimits {
  const requestsPerDay = clampInt(input?.requestsPerDay, fallback.requestsPerDay, 0, 10_000);
  const tokensPerDay = clampInt(input?.tokensPerDay, fallback.tokensPerDay, 0, 50_000_000);
  const rawTokensPerMonth = clampInt(input?.tokensPerMonth, fallback.tokensPerMonth, 0, 500_000_000);
  const tokensPerMonth = Math.max(tokensPerDay, rawTokensPerMonth);
  const rateLimitPerMinute = clampInt(input?.rateLimitPerMinute, fallback.rateLimitPerMinute, 1, 120);
  const maxConcurrency = clampInt(input?.maxConcurrency, fallback.maxConcurrency, 1, 10);
  const maxPromptChars = clampInt(input?.maxPromptChars, fallback.maxPromptChars, 200, 50_000);
  const maxOutputTokens = clampInt(input?.maxOutputTokens, fallback.maxOutputTokens, 64, 16_384);
  const liveAudioSecPerDay = clampInt(input?.liveAudioSecPerDay, fallback.liveAudioSecPerDay, 0, 14_400);

  return {
    requestsPerDay,
    tokensPerDay,
    tokensPerMonth,
    rateLimitPerMinute,
    maxConcurrency,
    maxPromptChars,
    maxOutputTokens,
    liveAudioSecPerDay,
  };
}

export function sanitizeAiQuotaAdminConfig(
  input?: Partial<AiQuotaAdminConfig> | null
): AiQuotaAdminConfig {
  const d = DEFAULT_AI_QUOTA_CONFIG;
  return {
    tiers: {
      free: sanitizeTierLimits(input?.tiers?.free, d.tiers.free),
      premium: sanitizeTierLimits(input?.tiers?.premium, d.tiers.premium),
      instructor: sanitizeTierLimits(input?.tiers?.instructor, d.tiers.instructor),
      admin: sanitizeTierLimits(input?.tiers?.admin, d.tiers.admin),
    },
    aiKillSwitch:
      typeof input?.aiKillSwitch === 'boolean' ? input.aiKillSwitch : d.aiKillSwitch,
    globalDailyBudgetMicroUsd: clampInt(
      input?.globalDailyBudgetMicroUsd,
      d.globalDailyBudgetMicroUsd,
      0,
      1_000_000_000 // up to $1,000/day
    ),
    ...(typeof input?.updatedAt === 'number' ? { updatedAt: input.updatedAt } : {}),
    ...(typeof input?.updatedBy === 'string' ? { updatedBy: input.updatedBy } : {}),
  };
}

export function getCurrentMonthKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7);
}

export function getNextUtcMidnightIso(now: Date = new Date()): string {
  const next = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0)
  );
  return next.toISOString();
}

export function mapRoleToQuotaTier(
  role: string,
  hasActivePaidSubscription: boolean
): AiQuotaTier {
  if (isAdminRole(role)) return 'admin';
  if (isStaffRole(role)) return 'instructor';
  return hasActivePaidSubscription ? 'premium' : 'free';
}

export function mapQuotaTierToLegacyTier(tier: AiQuotaTier): AiSubscriptionTier {
  if (tier === 'admin' || tier === 'instructor') return 'staff';
  return tier;
}

/**
 * Estimates provider cost in micro-USD (1 USD = 1_000_000 micro-USD).
 * Conservative upper-bound rates for Gemini Flash-Lite / Groq models.
 */
export function estimateCostMicroUsd(
  model: string,
  inputTokens: number,
  outputTokens: number
): number {
  const safeIn = Math.max(0, Math.round(inputTokens));
  const safeOut = Math.max(0, Math.round(outputTokens));
  const normalized = model.toLowerCase();

  // Per 1M tokens in USD:
  // gemini-flash-lite: ~$0.10 in / $0.40 out
  // groq llama-3.1-8b: ~$0.05 in / $0.08 out
  // larger fallback models: ~$0.50 in / $1.50 out
  let inPerMillionUsd = 0.10;
  let outPerMillionUsd = 0.40;
  if (normalized.includes('llama-3.1-8b')) {
    inPerMillionUsd = 0.05;
    outPerMillionUsd = 0.08;
  } else if (normalized.includes('120b') || normalized.includes('27b') || normalized.includes('pro')) {
    inPerMillionUsd = 0.50;
    outPerMillionUsd = 1.50;
  }

  return Math.max(1, Math.round(safeIn * inPerMillionUsd + safeOut * outPerMillionUsd));
}

export const AI_TIER_LIMITS: Record<
  AiSubscriptionTier,
  { requestsPerDay: number; tokensPerDay: number; maxPromptChars: number }
> = {
  free: {
    requestsPerDay: DEFAULT_AI_QUOTA_CONFIG.tiers.free.requestsPerDay,
    tokensPerDay: DEFAULT_AI_QUOTA_CONFIG.tiers.free.tokensPerDay,
    maxPromptChars: DEFAULT_AI_QUOTA_CONFIG.tiers.free.maxPromptChars,
  },
  premium: {
    requestsPerDay: DEFAULT_AI_QUOTA_CONFIG.tiers.premium.requestsPerDay,
    tokensPerDay: DEFAULT_AI_QUOTA_CONFIG.tiers.premium.tokensPerDay,
    maxPromptChars: DEFAULT_AI_QUOTA_CONFIG.tiers.premium.maxPromptChars,
  },
  staff: {
    requestsPerDay: DEFAULT_AI_QUOTA_CONFIG.tiers.instructor.requestsPerDay,
    tokensPerDay: DEFAULT_AI_QUOTA_CONFIG.tiers.instructor.tokensPerDay,
    maxPromptChars: DEFAULT_AI_QUOTA_CONFIG.tiers.instructor.maxPromptChars,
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
