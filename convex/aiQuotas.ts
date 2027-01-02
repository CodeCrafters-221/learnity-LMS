import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import { throwAppError } from './lib/errors';
import {
  getOptionalAuthUser,
  isAdminRole,
  isConvexSubscriptionActive,
  normalizeRole,
  requireAuthUser,
} from './lib/rbac';
import {
  aiFeatureValidator,
  aiQuotaTierValidator,
  aiTierLimitsValidator,
} from './schema';
import {
  DEFAULT_AI_QUOTA_CONFIG,
  FREE_GEMINI_MODEL,
  estimateCostMicroUsd,
  getCurrentMonthKey,
  getNextUtcMidnightIso,
  getTodayDateKey,
  mapQuotaTierToLegacyTier,
  mapRoleToQuotaTier,
  sanitizeAiQuotaAdminConfig,
  type AiFeatureName,
  type AiQuotaAdminConfig,
  type AiQuotaErrorCode,
  type AiQuotaTier,
} from '../lib/core/ai-quota';

const RATE_LIMIT_WINDOW_MS = 60_000;
const DEFAULT_RESERVATION_TTL_MS = 90_000;
const PDF_IMPORT_RESERVATION_TTL_MS = 180_000;

function makeReservationId(now: number): string {
  const r1 = Math.random().toString(36).slice(2, 10);
  const r2 = Math.random().toString(36).slice(2, 8);
  return `aires_${now.toString(36)}_${r1}${r2}`;
}

export async function loadEffectiveAiQuotaConfig(
  ctx: QueryCtx | MutationCtx
): Promise<AiQuotaAdminConfig> {
  const row = await ctx.db
    .query('aiQuotaConfig')
    .withIndex('by_key', (q) => q.eq('key', 'default'))
    .unique();

  if (!row) {
    return {
      ...DEFAULT_AI_QUOTA_CONFIG,
      tiers: {
        free: { ...DEFAULT_AI_QUOTA_CONFIG.tiers.free },
        premium: { ...DEFAULT_AI_QUOTA_CONFIG.tiers.premium },
        instructor: { ...DEFAULT_AI_QUOTA_CONFIG.tiers.instructor },
        admin: { ...DEFAULT_AI_QUOTA_CONFIG.tiers.admin },
      },
    };
  }

  return sanitizeAiQuotaAdminConfig({
    tiers: row.tiers,
    aiKillSwitch: row.aiKillSwitch,
    globalDailyBudgetMicroUsd: row.globalDailyBudgetMicroUsd,
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy,
  });
}

export async function resolveUserQuotaTier(
  ctx: QueryCtx | MutationCtx,
  userId: Id<'users'>,
  roleName: string,
  nowMs: number = Date.now()
): Promise<AiQuotaTier> {
  const role = normalizeRole(roleName);
  if (role === 'Admin' || role === 'SuperAdmin') return 'admin';
  if (role === 'Instructor') return 'instructor';

  const subs = await ctx.db
    .query('subscriptions')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .collect();
  const hasActiveSub = subs.some((s) => isConvexSubscriptionActive(s, nowMs));
  return mapRoleToQuotaTier(role, hasActiveSub);
}

async function readUserLedger(
  ctx: QueryCtx | MutationCtx,
  userId: Id<'users'>,
  periodType: 'daily' | 'monthly',
  periodKey: string
) {
  return await ctx.db
    .query('aiQuotaLedgers')
    .withIndex('by_user_period', (q) =>
      q.eq('userId', userId).eq('periodType', periodType).eq('periodKey', periodKey)
    )
    .unique();
}

export async function readGlobalDailyCostMicroUsd(
  ctx: QueryCtx | MutationCtx,
  dateKey: string,
  stopAtMicroUsd?: number
): Promise<number> {
  const query = ctx.db
    .query('aiQuotaLedgers')
    .withIndex('by_period', (q) => q.eq('periodType', 'daily').eq('periodKey', dateKey));
  let total = 0;
  for await (const row of query) {
    total += row.estimatedCostMicroUsd;
    if (stopAtMicroUsd !== undefined && stopAtMicroUsd > 0 && total >= stopAtMicroUsd) {
      break;
    }
  }
  return total;
}

export interface UserQuotaSnapshot {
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

async function buildUserQuotaSnapshot(
  ctx: QueryCtx | MutationCtx,
  userId: Id<'users'>,
  roleName: string,
  nowMs: number
): Promise<{
  snapshot: UserQuotaSnapshot;
  config: AiQuotaAdminConfig;
  globalCostMicroUsd: number;
}> {
  const nowDate = new Date(nowMs);
  const dateKey = getTodayDateKey(nowDate);
  const monthKey = getCurrentMonthKey(nowDate);

  const [config, tier, dailyLedger, monthlyLedger, liveUsageRow, globalCostMicroUsd] =
    await Promise.all([
      loadEffectiveAiQuotaConfig(ctx),
      resolveUserQuotaTier(ctx, userId, roleName, nowMs),
      readUserLedger(ctx, userId, 'daily', dateKey),
      readUserLedger(ctx, userId, 'monthly', monthKey),
      ctx.db
        .query('liveDailyUsage')
        .withIndex('by_user_date', (q) =>
          q.eq('userId', String(userId)).eq('dateKey', dateKey)
        )
        .unique(),
      readGlobalDailyCostMicroUsd(ctx, dateKey),
    ]);

  const limits = config.tiers[tier];
  const requestsUsedToday = dailyLedger?.requestsUsed ?? 0;
  const requestsReservedToday = dailyLedger?.requestsReserved ?? 0;
  const tokensUsedToday = dailyLedger?.tokensUsed ?? 0;
  const tokensReservedToday = dailyLedger?.tokensReserved ?? 0;
  const tokensUsedMonth = monthlyLedger?.tokensUsed ?? 0;
  const activeStreams = dailyLedger?.activeStreams ?? 0;

  const liveAudioLimitSec = limits.liveAudioSecPerDay;
  const liveAudioUsedSec = Math.min(
    liveAudioLimitSec,
    Math.max(0, Math.round(liveUsageRow?.usedSec ?? 0))
  );

  const budgetExceeded =
    config.globalDailyBudgetMicroUsd > 0 &&
    globalCostMicroUsd >= config.globalDailyBudgetMicroUsd;

  return {
    config,
    globalCostMicroUsd,
    snapshot: {
      tier,
      dateKey,
      monthKey,
      resetAt: getNextUtcMidnightIso(nowDate),
      aiPaused: config.aiKillSwitch || budgetExceeded,
      aiKillSwitch: config.aiKillSwitch,
      model: FREE_GEMINI_MODEL,
      requestsUsedToday,
      requestsReservedToday,
      requestsLimitToday: limits.requestsPerDay,
      remainingRequests: Math.max(
        0,
        limits.requestsPerDay - (requestsUsedToday + requestsReservedToday)
      ),
      tokensUsedToday,
      tokensReservedToday,
      tokensLimitToday: limits.tokensPerDay,
      remainingTokensToday: Math.max(
        0,
        limits.tokensPerDay - (tokensUsedToday + tokensReservedToday)
      ),
      tokensUsedMonth,
      tokensLimitMonth: limits.tokensPerMonth,
      remainingTokensMonth: Math.max(0, limits.tokensPerMonth - tokensUsedMonth),
      activeStreams,
      maxConcurrency: limits.maxConcurrency,
      rateLimitPerMinute: limits.rateLimitPerMinute,
      maxPromptChars: limits.maxPromptChars,
      maxOutputTokens: limits.maxOutputTokens,
      liveAudioUsedSec,
      liveAudioLimitSec,
      liveAudioRemainingSec: Math.max(0, liveAudioLimitSec - liveAudioUsedSec),
    },
  };
}

export type ReserveQuotaResult =
  | {
      ok: true;
      reservationId: string;
      tier: AiQuotaTier;
      maxOutputTokens: number;
      maxPromptChars: number;
      rateLimitPerMinute: number;
      rateLimitRemaining: number;
      quota: UserQuotaSnapshot;
    }
  | {
      ok: false;
      status: number;
      code: AiQuotaErrorCode;
      reason: string;
      retryAfterSeconds: number;
      resetAt: string;
      upgradeAvailable: boolean;
      quota: UserQuotaSnapshot;
    };

export async function reserveQuotaForUser(
  ctx: MutationCtx,
  params: {
    userId: Id<'users'>;
    roleName: string;
    feature: AiFeatureName;
    promptChars: number;
    estimatedInputTokens?: number;
    maxOutputTokensOverride?: number;
    skipPromptCharCheck?: boolean;
  }
): Promise<ReserveQuotaResult> {
  const now = Date.now();
  const nowDate = new Date(now);
  const dateKey = getTodayDateKey(nowDate);
  const monthKey = getCurrentMonthKey(nowDate);
  const resetAt = getNextUtcMidnightIso(nowDate);
  const secondsUntilReset = Math.max(
    1,
    Math.ceil((Date.parse(resetAt) - now) / 1000)
  );

  const { snapshot, config, globalCostMicroUsd } = await buildUserQuotaSnapshot(
    ctx,
    params.userId,
    params.roleName,
    now
  );
  const tier = snapshot.tier;
  const limits = config.tiers[tier];
  const upgradeAvailable = tier === 'free';

  // 1. Global kill-switch
  if (config.aiKillSwitch) {
    return {
      ok: false,
      status: 503,
      code: 'AI_KILL_SWITCH',
      reason: "Les services IA sont temporairement mis en pause par l'administration.",
      retryAfterSeconds: 300,
      resetAt,
      upgradeAvailable: false,
      quota: snapshot,
    };
  }

  // 2. Global daily cost circuit-breaker (admins bypass only for emergency; still enforce for non-admins)
  if (
    tier !== 'admin' &&
    config.globalDailyBudgetMicroUsd > 0 &&
    globalCostMicroUsd >= config.globalDailyBudgetMicroUsd
  ) {
    return {
      ok: false,
      status: 503,
      code: 'GLOBAL_DAILY_BUDGET_EXCEEDED',
      reason:
        "Le budget IA journalier de la plateforme est temporairement atteint. Réessayez demain.",
      retryAfterSeconds: secondsUntilReset,
      resetAt,
      upgradeAvailable: false,
      quota: snapshot,
    };
  }

  // 3. Prompt length check
  if (!params.skipPromptCharCheck && params.promptChars > limits.maxPromptChars) {
    return {
      ok: false,
      status: 400,
      code: 'PROMPT_TOO_LONG',
      reason: `Votre message dépasse la limite autorisée (${limits.maxPromptChars} caractères max pour votre palier ${tier}).`,
      retryAfterSeconds: 0,
      resetAt,
      upgradeAvailable,
      quota: snapshot,
    };
  }

  // 4. Per-user distributed 60s rate limit bucket
  const effectiveRpm =
    params.feature === 'admin_autocomplete'
      ? Math.max(30, limits.rateLimitPerMinute)
      : limits.rateLimitPerMinute;
  const bucketKey = `${String(params.userId)}:${params.feature}`;
  const bucket = await ctx.db
    .query('aiRateLimitBuckets')
    .withIndex('by_bucket_key', (q) => q.eq('bucketKey', bucketKey))
    .unique();

  let nextCount = 1;
  let windowStart = now;
  if (bucket && now - bucket.windowStart < RATE_LIMIT_WINDOW_MS) {
    if (bucket.count >= effectiveRpm) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((bucket.windowStart + RATE_LIMIT_WINDOW_MS - now) / 1000)
      );
      return {
        ok: false,
        status: 429,
        code: 'RATE_LIMIT_EXCEEDED',
        reason: `Trop de requêtes IA en peu de temps (${effectiveRpm}/min max). Réessayez dans ${retryAfterSeconds}s.`,
        retryAfterSeconds,
        resetAt,
        upgradeAvailable,
        quota: snapshot,
      };
    }
    nextCount = bucket.count + 1;
    windowStart = bucket.windowStart;
  }

  // 5. Concurrency check (active streams/calls)
  if (snapshot.activeStreams >= limits.maxConcurrency) {
    return {
      ok: false,
      status: 429,
      code: 'CONCURRENCY_LIMIT_EXCEEDED',
      reason:
        "Une requête IA est déjà en cours pour votre compte. Attendez la fin de la réponse avant d'en lancer une nouvelle.",
      retryAfterSeconds: 5,
      resetAt,
      upgradeAvailable,
      quota: snapshot,
    };
  }

  // 6. Daily request quota check (except lightweight staff autocomplete which still checks tokens & RL)
  const countsAsRequest = params.feature !== 'admin_autocomplete';
  const reqIncrement = countsAsRequest ? 1 : 0;
  if (
    countsAsRequest &&
    snapshot.requestsUsedToday + snapshot.requestsReservedToday + 1 >
      limits.requestsPerDay
  ) {
    return {
      ok: false,
      status: 429,
      code: 'DAILY_REQUEST_QUOTA_EXCEEDED',
      reason:
        tier === 'free'
          ? `Quota gratuit atteint (${limits.requestsPerDay} requêtes/jour). Passez Abonné pour débloquer jusqu'à ${config.tiers.premium.requestsPerDay} requêtes/jour.`
          : `Quota journalier IA atteint (${limits.requestsPerDay} requêtes/jour). Réessayez demain.`,
      retryAfterSeconds: secondsUntilReset,
      resetAt,
      upgradeAvailable,
      quota: snapshot,
    };
  }

  const effectiveMaxOutputTokens = Math.min(
    limits.maxOutputTokens,
    Math.max(64, Math.round(params.maxOutputTokensOverride ?? limits.maxOutputTokens))
  );
  const estInputTokens = Math.max(
    1,
    Math.round(params.estimatedInputTokens ?? Math.ceil(params.promptChars / 4))
  );
  const reservedTokens = estInputTokens + effectiveMaxOutputTokens;

  // 7. Daily token quota check
  if (
    limits.tokensPerDay <= 0 ||
    snapshot.tokensUsedToday + snapshot.tokensReservedToday >= limits.tokensPerDay
  ) {
    return {
      ok: false,
      status: 429,
      code: 'DAILY_TOKEN_QUOTA_EXCEEDED',
      reason:
        tier === 'free'
          ? `Budget journalier de jetons IA épuisé (${limits.tokensPerDay.toLocaleString('fr-FR')} jetons/jour). Passez Abonné pour augmenter votre quota.`
          : `Budget journalier de jetons IA épuisé (${limits.tokensPerDay.toLocaleString('fr-FR')} jetons/jour). Réessayez demain.`,
      retryAfterSeconds: secondsUntilReset,
      resetAt,
      upgradeAvailable,
      quota: snapshot,
    };
  }

  // 8. Monthly token quota check
  if (
    limits.tokensPerMonth <= 0 ||
    snapshot.tokensUsedMonth >= limits.tokensPerMonth
  ) {
    return {
      ok: false,
      status: 429,
      code: 'MONTHLY_TOKEN_QUOTA_EXCEEDED',
      reason:
        tier === 'free'
          ? `Budget mensuel de jetons IA épuisé pour le palier gratuit. Passez Abonné pour continuer.`
          : `Budget mensuel de jetons IA épuisé. Réessayez le mois prochain.`,
      retryAfterSeconds: secondsUntilReset,
      resetAt,
      upgradeAvailable,
      quota: snapshot,
    };
  }

  // Commit rate-limit bucket
  if (bucket) {
    await ctx.db.patch('aiRateLimitBuckets', bucket._id, {
      windowStart,
      count: nextCount,
      updatedAt: now,
    });
  } else {
    await ctx.db.insert('aiRateLimitBuckets', {
      bucketKey,
      windowStart,
      count: 1,
      updatedAt: now,
    });
  }

  // Atomically reserve on daily ledger
  const dailyLedger = await readUserLedger(ctx, params.userId, 'daily', dateKey);
  if (dailyLedger) {
    await ctx.db.patch('aiQuotaLedgers', dailyLedger._id, {
      tier,
      requestsReserved: dailyLedger.requestsReserved + reqIncrement,
      tokensReserved: dailyLedger.tokensReserved + reservedTokens,
      activeStreams: dailyLedger.activeStreams + 1,
      updatedAt: now,
    });
  } else {
    await ctx.db.insert('aiQuotaLedgers', {
      userId: params.userId,
      periodType: 'daily',
      periodKey: dateKey,
      tier,
      requestsUsed: 0,
      requestsReserved: reqIncrement,
      tokensUsed: 0,
      tokensReserved: reservedTokens,
      activeStreams: 1,
      estimatedCostMicroUsd: 0,
      updatedAt: now,
    });
  }

  // Atomically reserve on monthly ledger
  const monthlyLedger = await readUserLedger(ctx, params.userId, 'monthly', monthKey);
  if (monthlyLedger) {
    await ctx.db.patch('aiQuotaLedgers', monthlyLedger._id, {
      tier,
      requestsReserved: monthlyLedger.requestsReserved + reqIncrement,
      tokensReserved: monthlyLedger.tokensReserved + reservedTokens,
      activeStreams: monthlyLedger.activeStreams + 1,
      updatedAt: now,
    });
  } else {
    await ctx.db.insert('aiQuotaLedgers', {
      userId: params.userId,
      periodType: 'monthly',
      periodKey: monthKey,
      tier,
      requestsUsed: 0,
      requestsReserved: reqIncrement,
      tokensUsed: 0,
      tokensReserved: reservedTokens,
      activeStreams: 1,
      estimatedCostMicroUsd: 0,
      updatedAt: now,
    });
  }

  const ttlMs =
    params.feature === 'admin_pdf_import'
      ? PDF_IMPORT_RESERVATION_TTL_MS
      : DEFAULT_RESERVATION_TTL_MS;
  const reservationId = makeReservationId(now);
  await ctx.db.insert('aiQuotaReservations', {
    reservationId,
    userId: params.userId,
    feature: params.feature,
    tier,
    dailyKey: dateKey,
    monthlyKey: monthKey,
    reservedTokens,
    status: 'reserved',
    createdAt: now,
    expiresAt: now + ttlMs,
  });

  const updatedSnapshot: UserQuotaSnapshot = {
    ...snapshot,
    requestsReservedToday: snapshot.requestsReservedToday + reqIncrement,
    remainingRequests: Math.max(0, snapshot.remainingRequests - reqIncrement),
    tokensReservedToday: snapshot.tokensReservedToday + reservedTokens,
    remainingTokensToday: Math.max(0, snapshot.remainingTokensToday - reservedTokens),
    activeStreams: snapshot.activeStreams + 1,
  };

  return {
    ok: true,
    reservationId,
    tier,
    maxOutputTokens: effectiveMaxOutputTokens,
    maxPromptChars: limits.maxPromptChars,
    rateLimitPerMinute: effectiveRpm,
    rateLimitRemaining: Math.max(0, effectiveRpm - nextCount),
    quota: updatedSnapshot,
  };
}

export async function reconcileQuotaForUser(
  ctx: MutationCtx,
  params: {
    userId: Id<'users'>;
    roleName: string;
    reservationId: string;
    provider: 'gemini' | 'groq';
    model: string;
    inputTokens: number;
    outputTokens: number;
    status: 'ok' | 'aborted' | 'error';
    durationMs: number;
  }
): Promise<{ ok: boolean; quota: UserQuotaSnapshot }> {
  const now = Date.now();
  const reservation = await ctx.db
    .query('aiQuotaReservations')
    .withIndex('by_reservation_id', (q) => q.eq('reservationId', params.reservationId))
    .unique();

  if (!reservation || reservation.userId !== params.userId) {
    const { snapshot } = await buildUserQuotaSnapshot(ctx, params.userId, params.roleName, now);
    return { ok: false, quota: snapshot };
  }

  if (reservation.status !== 'reserved') {
    // Idempotent: already committed/released/expired
    const { snapshot } = await buildUserQuotaSnapshot(ctx, params.userId, params.roleName, now);
    return { ok: true, quota: snapshot };
  }

  const safeIn = Math.max(0, Math.round(params.inputTokens));
  const safeOut = Math.max(0, Math.round(params.outputTokens));
  const totalTokens = Math.max(1, safeIn + safeOut);
  const costMicroUsd = estimateCostMicroUsd(params.model, safeIn, safeOut);
  const countsAsRequest = reservation.feature !== 'admin_autocomplete';
  const reqInc = countsAsRequest ? 1 : 0;

  // Update daily ledger
  const dailyLedger = await readUserLedger(ctx, params.userId, 'daily', reservation.dailyKey);
  if (dailyLedger) {
    await ctx.db.patch('aiQuotaLedgers', dailyLedger._id, {
      requestsUsed: dailyLedger.requestsUsed + reqInc,
      requestsReserved: Math.max(0, dailyLedger.requestsReserved - reqInc),
      tokensUsed: dailyLedger.tokensUsed + totalTokens,
      tokensReserved: Math.max(0, dailyLedger.tokensReserved - reservation.reservedTokens),
      activeStreams: Math.max(0, dailyLedger.activeStreams - 1),
      estimatedCostMicroUsd: dailyLedger.estimatedCostMicroUsd + costMicroUsd,
      updatedAt: now,
    });
  }

  // Update monthly ledger
  const monthlyLedger = await readUserLedger(ctx, params.userId, 'monthly', reservation.monthlyKey);
  if (monthlyLedger) {
    await ctx.db.patch('aiQuotaLedgers', monthlyLedger._id, {
      requestsUsed: monthlyLedger.requestsUsed + reqInc,
      requestsReserved: Math.max(0, monthlyLedger.requestsReserved - reqInc),
      tokensUsed: monthlyLedger.tokensUsed + totalTokens,
      tokensReserved: Math.max(0, monthlyLedger.tokensReserved - reservation.reservedTokens),
      activeStreams: Math.max(0, monthlyLedger.activeStreams - 1),
      estimatedCostMicroUsd: monthlyLedger.estimatedCostMicroUsd + costMicroUsd,
      updatedAt: now,
    });
  }

  // Mirror to legacy aiUsageQuotas for backwards compatibility
  const legacyQuota = await ctx.db
    .query('aiUsageQuotas')
    .withIndex('by_user_date', (q) =>
      q.eq('userId', params.userId).eq('dateKey', reservation.dailyKey)
    )
    .unique();
  const legacyTier = mapQuotaTierToLegacyTier(reservation.tier);
  if (legacyQuota) {
    await ctx.db.patch('aiUsageQuotas', legacyQuota._id, {
      requestsUsed: legacyQuota.requestsUsed + reqInc,
      tokensUsed: legacyQuota.tokensUsed + totalTokens,
      tier: legacyTier,
      updatedAt: now,
    });
  } else {
    await ctx.db.insert('aiUsageQuotas', {
      userId: params.userId,
      dateKey: reservation.dailyKey,
      tier: legacyTier,
      requestsUsed: reqInc,
      tokensUsed: totalTokens,
      updatedAt: now,
    });
  }

  await ctx.db.patch('aiQuotaReservations', reservation._id, {
    status: 'committed',
  });

  await ctx.db.insert('aiUsageEvents', {
    userId: params.userId,
    tier: reservation.tier,
    feature: reservation.feature,
    provider: params.provider,
    model: params.model.slice(0, 80),
    inputTokens: safeIn,
    outputTokens: safeOut,
    estimatedCostMicroUsd: costMicroUsd,
    status: params.status,
    durationMs: Math.max(0, Math.round(params.durationMs)),
    createdAt: now,
  });

  const { snapshot } = await buildUserQuotaSnapshot(ctx, params.userId, params.roleName, now);
  return { ok: true, quota: snapshot };
}

export async function releaseQuotaForUser(
  ctx: MutationCtx,
  params: {
    userId: Id<'users'>;
    reservationId: string;
  }
): Promise<{ released: boolean }> {
  const now = Date.now();
  const reservation = await ctx.db
    .query('aiQuotaReservations')
    .withIndex('by_reservation_id', (q) => q.eq('reservationId', params.reservationId))
    .unique();

  if (!reservation || reservation.userId !== params.userId || reservation.status !== 'reserved') {
    return { released: false };
  }

  const reqInc = reservation.feature !== 'admin_autocomplete' ? 1 : 0;

  const dailyLedger = await readUserLedger(ctx, params.userId, 'daily', reservation.dailyKey);
  if (dailyLedger) {
    await ctx.db.patch('aiQuotaLedgers', dailyLedger._id, {
      requestsReserved: Math.max(0, dailyLedger.requestsReserved - reqInc),
      tokensReserved: Math.max(0, dailyLedger.tokensReserved - reservation.reservedTokens),
      activeStreams: Math.max(0, dailyLedger.activeStreams - 1),
      updatedAt: now,
    });
  }

  const monthlyLedger = await readUserLedger(ctx, params.userId, 'monthly', reservation.monthlyKey);
  if (monthlyLedger) {
    await ctx.db.patch('aiQuotaLedgers', monthlyLedger._id, {
      requestsReserved: Math.max(0, monthlyLedger.requestsReserved - reqInc),
      tokensReserved: Math.max(0, monthlyLedger.tokensReserved - reservation.reservedTokens),
      activeStreams: Math.max(0, monthlyLedger.activeStreams - 1),
      updatedAt: now,
    });
  }

  await ctx.db.patch('aiQuotaReservations', reservation._id, {
    status: 'released',
  });

  return { released: true };
}

// ============================================================================
// PUBLIC & INTERNAL CONVEX ENDPOINTS
// ============================================================================

export const getMyQuotaStatus = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;
    const { snapshot } = await buildUserQuotaSnapshot(
      ctx,
      auth.appUser._id,
      auth.role,
      Date.now()
    );
    return snapshot;
  },
});

export const getAdminConfig = query({
  args: {},
  handler: async (ctx) => {
    const auth = await requireAuthUser(ctx);
    if (!isAdminRole(auth.role)) {
      throwAppError('FORBIDDEN', 'Accès réservé aux administrateurs.');
    }

    const now = Date.now();
    const nowDate = new Date(now);
    const dateKey = getTodayDateKey(nowDate);
    const monthKey = getCurrentMonthKey(nowDate);

    const [config, dailyRows, activeReservations, recentEvents] = await Promise.all([
      loadEffectiveAiQuotaConfig(ctx),
      ctx.db
        .query('aiQuotaLedgers')
        .withIndex('by_period', (q) => q.eq('periodType', 'daily').eq('periodKey', dateKey))
        .take(500),
      ctx.db
        .query('aiQuotaReservations')
        .withIndex('by_status_expires', (q) =>
          q.eq('status', 'reserved').gt('expiresAt', now)
        )
        .take(200),
      ctx.db
        .query('aiUsageEvents')
        .withIndex('by_created')
        .order('desc')
        .take(20),
    ]);

    const byTier: Record<
      AiQuotaTier,
      {
        usersActive: number;
        requestsUsed: number;
        tokensUsed: number;
        estimatedCostMicroUsd: number;
      }
    > = {
      free: { usersActive: 0, requestsUsed: 0, tokensUsed: 0, estimatedCostMicroUsd: 0 },
      premium: { usersActive: 0, requestsUsed: 0, tokensUsed: 0, estimatedCostMicroUsd: 0 },
      instructor: { usersActive: 0, requestsUsed: 0, tokensUsed: 0, estimatedCostMicroUsd: 0 },
      admin: { usersActive: 0, requestsUsed: 0, tokensUsed: 0, estimatedCostMicroUsd: 0 },
    };

    let totalRequestsToday = 0;
    let totalTokensToday = 0;
    let totalCostMicroUsdToday = 0;

    for (const row of dailyRows) {
      const bucket = byTier[row.tier];
      if (bucket) {
        if (row.requestsUsed > 0 || row.tokensUsed > 0) {
          bucket.usersActive += 1;
        }
        bucket.requestsUsed += row.requestsUsed;
        bucket.tokensUsed += row.tokensUsed;
        bucket.estimatedCostMicroUsd += row.estimatedCostMicroUsd;
      }
      totalRequestsToday += row.requestsUsed;
      totalTokensToday += row.tokensUsed;
      totalCostMicroUsdToday += row.estimatedCostMicroUsd;
    }

    const enrichedEvents = await Promise.all(
      recentEvents.map(async (evt) => {
        const u = await ctx.db.get('users', evt.userId);
        return {
          id: String(evt._id),
          userName: u?.name ?? 'Utilisateur',
          tier: evt.tier,
          feature: evt.feature,
          provider: evt.provider,
          model: evt.model,
          inputTokens: evt.inputTokens,
          outputTokens: evt.outputTokens,
          estimatedCostMicroUsd: evt.estimatedCostMicroUsd,
          status: evt.status,
          durationMs: evt.durationMs,
          createdAt: evt.createdAt,
        };
      })
    );

    return {
      config,
      defaults: DEFAULT_AI_QUOTA_CONFIG,
      stats: {
        dateKey,
        monthKey,
        totalRequestsToday,
        totalTokensToday,
        totalCostMicroUsdToday,
        activeReservations: activeReservations.length,
        byTier,
        recentEvents: enrichedEvents,
      },
    };
  },
});

export const updateAdminConfig = mutation({
  args: {
    tiers: v.object({
      free: aiTierLimitsValidator,
      premium: aiTierLimitsValidator,
      instructor: aiTierLimitsValidator,
      admin: aiTierLimitsValidator,
    }),
    aiKillSwitch: v.boolean(),
    globalDailyBudgetMicroUsd: v.number(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    if (!isAdminRole(auth.role)) {
      throwAppError('FORBIDDEN', 'Accès réservé aux administrateurs.');
    }

    const now = Date.now();
    const sanitized = sanitizeAiQuotaAdminConfig({
      tiers: args.tiers,
      aiKillSwitch: args.aiKillSwitch,
      globalDailyBudgetMicroUsd: args.globalDailyBudgetMicroUsd,
      updatedAt: now,
      updatedBy: auth.name,
    });

    const existing = await ctx.db
      .query('aiQuotaConfig')
      .withIndex('by_key', (q) => q.eq('key', 'default'))
      .unique();

    const doc = {
      key: 'default' as const,
      tiers: sanitized.tiers,
      aiKillSwitch: sanitized.aiKillSwitch,
      globalDailyBudgetMicroUsd: sanitized.globalDailyBudgetMicroUsd,
      updatedAt: now,
      updatedBy: auth.name,
    };

    if (existing) {
      await ctx.db.patch('aiQuotaConfig', existing._id, doc);
    } else {
      await ctx.db.insert('aiQuotaConfig', doc);
    }

    const summary = `Free: ${sanitized.tiers.free.requestsPerDay} req/j (${Math.round(sanitized.tiers.free.liveAudioSecPerDay / 60)}m live) · Premium: ${sanitized.tiers.premium.requestsPerDay} req/j (${Math.round(sanitized.tiers.premium.liveAudioSecPerDay / 60)}m live) · KillSwitch: ${sanitized.aiKillSwitch ? 'ON' : 'OFF'} · Budget: $${(sanitized.globalDailyBudgetMicroUsd / 1_000_000).toFixed(2)}/j`;
    await ctx.db.insert('auditLogs', {
      actor: auth.name,
      action: 'Configuration Quotas IA',
      target: summary,
      createdAt: now,
    });

    return sanitized;
  },
});

export const resetAdminConfig = mutation({
  args: {},
  handler: async (ctx) => {
    const auth = await requireAuthUser(ctx);
    if (!isAdminRole(auth.role)) {
      throwAppError('FORBIDDEN', 'Accès réservé aux administrateurs.');
    }

    const now = Date.now();
    const sanitized = sanitizeAiQuotaAdminConfig({
      ...DEFAULT_AI_QUOTA_CONFIG,
      updatedAt: now,
      updatedBy: auth.name,
    });

    const existing = await ctx.db
      .query('aiQuotaConfig')
      .withIndex('by_key', (q) => q.eq('key', 'default'))
      .unique();

    const doc = {
      key: 'default' as const,
      tiers: sanitized.tiers,
      aiKillSwitch: sanitized.aiKillSwitch,
      globalDailyBudgetMicroUsd: sanitized.globalDailyBudgetMicroUsd,
      updatedAt: now,
      updatedBy: auth.name,
    };

    if (existing) {
      await ctx.db.patch('aiQuotaConfig', existing._id, doc);
    } else {
      await ctx.db.insert('aiQuotaConfig', doc);
    }

    await ctx.db.insert('auditLogs', {
      actor: auth.name,
      action: 'Réinitialisation Quotas IA',
      target: 'Valeurs par défaut restaurées',
      createdAt: now,
    });

    return sanitized;
  },
});

export const reserveAiQuota = mutation({
  args: {
    feature: aiFeatureValidator,
    promptChars: v.number(),
    estimatedInputTokens: v.optional(v.number()),
    maxOutputTokensOverride: v.optional(v.number()),
    skipPromptCharCheck: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    return await reserveQuotaForUser(ctx, {
      userId: auth.appUser._id,
      roleName: auth.role,
      feature: args.feature,
      promptChars: args.promptChars,
      estimatedInputTokens: args.estimatedInputTokens,
      maxOutputTokensOverride: args.maxOutputTokensOverride,
      skipPromptCharCheck: args.skipPromptCharCheck,
    });
  },
});

export const reconcileAiQuota = mutation({
  args: {
    reservationId: v.string(),
    provider: v.union(v.literal('gemini'), v.literal('groq')),
    model: v.string(),
    inputTokens: v.number(),
    outputTokens: v.number(),
    status: v.union(v.literal('ok'), v.literal('aborted'), v.literal('error')),
    durationMs: v.number(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    return await reconcileQuotaForUser(ctx, {
      userId: auth.appUser._id,
      roleName: auth.role,
      reservationId: args.reservationId,
      provider: args.provider,
      model: args.model,
      inputTokens: args.inputTokens,
      outputTokens: args.outputTokens,
      status: args.status,
      durationMs: args.durationMs,
    });
  },
});

export const releaseAiQuota = mutation({
  args: {
    reservationId: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    return await releaseQuotaForUser(ctx, {
      userId: auth.appUser._id,
      reservationId: args.reservationId,
    });
  },
});

export const reserveAiQuotaInternal = internalMutation({
  args: {
    authUserId: v.string(),
    feature: aiFeatureValidator,
    promptChars: v.number(),
    estimatedInputTokens: v.optional(v.number()),
    maxOutputTokensOverride: v.optional(v.number()),
    skipPromptCharCheck: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query('users')
      .withIndex('by_auth_user_id', (q) => q.eq('authUserId', args.authUserId))
      .unique();
    if (!user || !user.isActive) {
      throwAppError('UNAUTHENTICATED', 'Authentification requise.');
    }
    return await reserveQuotaForUser(ctx, {
      userId: user._id,
      roleName: user.roleName,
      feature: args.feature,
      promptChars: args.promptChars,
      estimatedInputTokens: args.estimatedInputTokens,
      maxOutputTokensOverride: args.maxOutputTokensOverride,
      skipPromptCharCheck: args.skipPromptCharCheck,
    });
  },
});

export const reconcileAiQuotaInternal = internalMutation({
  args: {
    authUserId: v.string(),
    reservationId: v.string(),
    provider: v.union(v.literal('gemini'), v.literal('groq')),
    model: v.string(),
    inputTokens: v.number(),
    outputTokens: v.number(),
    status: v.union(v.literal('ok'), v.literal('aborted'), v.literal('error')),
    durationMs: v.number(),
  },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query('users')
      .withIndex('by_auth_user_id', (q) => q.eq('authUserId', args.authUserId))
      .unique();
    if (!user) return { ok: false };
    return await reconcileQuotaForUser(ctx, {
      userId: user._id,
      roleName: user.roleName,
      reservationId: args.reservationId,
      provider: args.provider,
      model: args.model,
      inputTokens: args.inputTokens,
      outputTokens: args.outputTokens,
      status: args.status,
      durationMs: args.durationMs,
    });
  },
});

export const releaseAiQuotaInternal = internalMutation({
  args: {
    authUserId: v.string(),
    reservationId: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query('users')
      .withIndex('by_auth_user_id', (q) => q.eq('authUserId', args.authUserId))
      .unique();
    if (!user) return { released: false };
    return await releaseQuotaForUser(ctx, {
      userId: user._id,
      reservationId: args.reservationId,
    });
  },
});

export const reapExpiredReservations = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const expired = await ctx.db
      .query('aiQuotaReservations')
      .withIndex('by_status_expires', (q) =>
        q.eq('status', 'reserved').lte('expiresAt', now)
      )
      .take(200);

    for (const res of expired) {
      const reqInc = res.feature !== 'admin_autocomplete' ? 1 : 0;

      const dailyLedger = await readUserLedger(ctx, res.userId, 'daily', res.dailyKey);
      if (dailyLedger) {
        await ctx.db.patch('aiQuotaLedgers', dailyLedger._id, {
          requestsReserved: Math.max(0, dailyLedger.requestsReserved - reqInc),
          tokensReserved: Math.max(0, dailyLedger.tokensReserved - res.reservedTokens),
          activeStreams: Math.max(0, dailyLedger.activeStreams - 1),
          updatedAt: now,
        });
      }

      const monthlyLedger = await readUserLedger(ctx, res.userId, 'monthly', res.monthlyKey);
      if (monthlyLedger) {
        await ctx.db.patch('aiQuotaLedgers', monthlyLedger._id, {
          requestsReserved: Math.max(0, monthlyLedger.requestsReserved - reqInc),
          tokensReserved: Math.max(0, monthlyLedger.tokensReserved - res.reservedTokens),
          activeStreams: Math.max(0, monthlyLedger.activeStreams - 1),
          updatedAt: now,
        });
      }

      await ctx.db.patch('aiQuotaReservations', res._id, {
        status: 'expired',
      });
    }

    return { reaped: expired.length };
  },
});
