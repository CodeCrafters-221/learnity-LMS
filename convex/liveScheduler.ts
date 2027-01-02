import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import { getOptionalAuthUser, isAdminRole, requireAuthUser } from './lib/rbac';
import { throwAppError } from './lib/errors';
import {
  loadEffectiveAiQuotaConfig,
  readGlobalDailyCostMicroUsd,
  resolveUserQuotaTier,
} from './aiQuotas';

const HEARTBEAT_GRACE_MS = 75_000;
const QUEUE_ENTRY_TTL_MS = 45_000;
const DEFAULT_MAX_CONCURRENT = 1;
const DEFAULT_MAX_CONCURRENT_LIVE1 = 10;
const DEFAULT_DAILY_QUOTA_SEC = 540; // 9 minutes per day fallback
const DEFAULT_MAX_DURATION_SEC = 540;
const LIVE_VOICES = ['Aoede', 'Puck', 'Charon', 'Kore', 'Fenrir'] as const;

function sanitizeVoiceName(value: string | undefined): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return LIVE_VOICES.find((v) => v.toLowerCase() === trimmed.toLowerCase());
}

function clampConcurrentLive1(value: number | undefined, duplexMax: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return Math.max(DEFAULT_MAX_CONCURRENT_LIVE1, duplexMax);
  }
  return Math.max(1, Math.min(200, Math.floor(value)));
}

async function readLiveServerConfig(ctx: QueryCtx | MutationCtx) {
  const row = await ctx.db
    .query('liveConfig')
    .withIndex('by_key', (q) => q.eq('key', 'default'))
    .unique();
  const maxConcurrent = clampConcurrent(row?.maxConcurrentSessions);
  const maxConcurrentLive1 = clampConcurrentLive1(
    row?.maxConcurrentLive1Sessions,
    maxConcurrent
  );
  const baseDailyQuotaSec = clampDailyQuotaSec(row?.dailyQuotaSec);
  const baseMaxDurationSec = clampDurationSec(row?.maxDurationSec);
  return {
    duplexEnabled: row?.duplexEnabled ?? true,
    maxConcurrent,
    maxConcurrentLive1,
    baseDailyQuotaSec,
    baseMaxDurationSec,
    duplexUpstreamModel: row?.duplexUpstreamModel?.trim() || undefined,
    standardUpstreamModel: row?.standardUpstreamModel?.trim() || undefined,
    duplexVoiceName: sanitizeVoiceName(row?.duplexVoiceName),
    standardVoiceName: sanitizeVoiceName(row?.standardVoiceName),
  };
}

async function resolveUserLivePolicy(
  ctx: QueryCtx | MutationCtx,
  userId: Id<'users'>,
  roleName: string,
  now: number
) {
  const [liveCfg, aiCfg, tier] = await Promise.all([
    readLiveServerConfig(ctx),
    loadEffectiveAiQuotaConfig(ctx),
    resolveUserQuotaTier(ctx, userId, roleName, now),
  ]);
  const globalCostMicroUsd =
    aiCfg.globalDailyBudgetMicroUsd > 0
      ? await readGlobalDailyCostMicroUsd(
          ctx,
          getDateKey(now),
          aiCfg.globalDailyBudgetMicroUsd
        )
      : 0;
  const globalBudgetExceeded =
    aiCfg.globalDailyBudgetMicroUsd > 0 &&
    globalCostMicroUsd >= aiCfg.globalDailyBudgetMicroUsd;
  const blockedCode = aiCfg.aiKillSwitch
    ? ('KILL_SWITCH' as const)
    : globalBudgetExceeded
      ? ('GLOBAL_BUDGET_EXCEEDED' as const)
      : null;
  const blockedReason = aiCfg.aiKillSwitch
    ? "Les services IA Live sont temporairement mis en pause par l'administration."
    : globalBudgetExceeded
      ? 'Le budget IA quotidien global de la plateforme est atteint. Les sessions vocales Live reprendront demain.'
      : null;

  const tierAudioSec = aiCfg.tiers[tier].liveAudioSecPerDay;
  const dailyQuotaSec = Math.max(0, Math.min(86400, Math.floor(tierAudioSec)));
  const maxDurationSec =
    dailyQuotaSec > 0
      ? Math.max(1, Math.min(liveCfg.baseMaxDurationSec, dailyQuotaSec))
      : 0;
  return {
    tier,
    aiKillSwitch: aiCfg.aiKillSwitch,
    globalBudgetExceeded,
    blockedCode,
    blockedReason,
    duplexEnabled: liveCfg.duplexEnabled,
    maxConcurrent: liveCfg.maxConcurrent,
    maxConcurrentLive1: liveCfg.maxConcurrentLive1,
    dailyQuotaSec,
    maxDurationSec,
    duplexRuntimeConfig: {
      ...(liveCfg.duplexUpstreamModel ? { upstreamModel: liveCfg.duplexUpstreamModel } : {}),
      ...(liveCfg.duplexVoiceName ? { voiceName: liveCfg.duplexVoiceName } : {}),
    },
    standardRuntimeConfig: {
      ...(liveCfg.standardUpstreamModel ? { upstreamModel: liveCfg.standardUpstreamModel } : {}),
      ...(liveCfg.standardVoiceName ? { voiceName: liveCfg.standardVoiceName } : {}),
    },
  };
}

function clampConcurrent(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_MAX_CONCURRENT;
  return Math.max(1, Math.min(100, Math.floor(value)));
}

function clampDailyQuotaSec(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_DAILY_QUOTA_SEC;
  return Math.max(60, Math.min(86400, Math.floor(value)));
}

function clampDurationSec(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_MAX_DURATION_SEC;
  }
  return Math.max(60, Math.min(3600, Math.floor(value)));
}

function getDateKey(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

function makeOpaqueId(prefix: string, now: number): string {
  const rand = Math.random().toString(36).slice(2, 12);
  const rand2 = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${now.toString(36)}_${rand}${rand2}`;
}

async function readDailyQuota(
  ctx: QueryCtx | MutationCtx,
  userId: string,
  now: number,
  dailyQuotaSec: number
) {
  const dateKey = getDateKey(now);
  const row = await ctx.db
    .query('liveDailyUsage')
    .withIndex('by_user_date', (q) => q.eq('userId', userId).eq('dateKey', dateKey))
    .unique();
  const usedSec = Math.min(dailyQuotaSec, Math.max(0, Math.round(row?.usedSec ?? 0)));
  return {
    dateKey,
    limitSec: dailyQuotaSec,
    usedSec,
    remainingSec: Math.max(0, dailyQuotaSec - usedSec),
  };
}

async function addDailyUsage(
  ctx: MutationCtx,
  userId: string,
  deltaSec: number,
  now: number,
  dailyQuotaSec: number
) {
  const dateKey = getDateKey(now);
  const increment = Math.max(0, Math.ceil(deltaSec));
  const row = await ctx.db
    .query('liveDailyUsage')
    .withIndex('by_user_date', (q) => q.eq('userId', userId).eq('dateKey', dateKey))
    .unique();

  const nextUsed = Math.min(dailyQuotaSec, (row?.usedSec ?? 0) + increment);
  if (row) {
    if (increment > 0) {
      await ctx.db.patch(row._id, { usedSec: nextUsed, updatedAt: now });
    }
  } else if (increment > 0) {
    await ctx.db.insert('liveDailyUsage', {
      userId,
      dateKey,
      usedSec: nextUsed,
      updatedAt: now,
    });
  }

  return {
    dateKey,
    limitSec: dailyQuotaSec,
    usedSec: nextUsed,
    remainingSec: Math.max(0, dailyQuotaSec - nextUsed),
  };
}

async function resolvePolicyForRawUserId(
  ctx: QueryCtx | MutationCtx,
  rawUserId: string,
  now: number,
  liveCfg: Awaited<ReturnType<typeof readLiveServerConfig>>,
  aiCfg: Awaited<ReturnType<typeof loadEffectiveAiQuotaConfig>>
): Promise<{ dailyQuotaSec: number; maxDurationSec: number }> {
  let tierAudioSec = aiCfg.tiers.free.liveAudioSecPerDay;
  try {
    const user = await ctx.db.get('users', rawUserId as Id<'users'>);
    if (user && user.isActive) {
      const tier = await resolveUserQuotaTier(ctx, user._id, user.roleName, now);
      tierAudioSec = aiCfg.tiers[tier].liveAudioSecPerDay;
    }
  } catch {
    // Non-Convex legacy ID or deleted user: fail safe to free tier limit
  }
  const dailyQuotaSec = Math.max(0, Math.min(86400, Math.floor(tierAudioSec)));
  const maxDurationSec =
    dailyQuotaSec > 0
      ? Math.max(1, Math.min(liveCfg.baseMaxDurationSec, dailyQuotaSec))
      : 0;
  return { dailyQuotaSec, maxDurationSec };
}

function isUnclaimedPromotedLease(lease: {
  promotedFromQueue: boolean;
  claimedAt?: number;
}): boolean {
  return lease.promotedFromQueue && lease.claimedAt === undefined;
}

function computeLeaseBilling(
  lease: {
    startedAt: number;
    lastAccountedAt?: number;
    claimedAt?: number;
    leaseExpiresAt: number;
    sessionExpiresAt: number;
    promotedFromQueue: boolean;
  },
  now: number
): { deltaSec: number; effectiveEnd: number } {
  if (isUnclaimedPromotedLease(lease)) {
    return { deltaSec: 0, effectiveEnd: now };
  }
  const lastAccounted = lease.lastAccountedAt ?? lease.claimedAt ?? lease.startedAt;
  const effectiveEnd = Math.min(now, lease.sessionExpiresAt, lease.leaseExpiresAt);
  const deltaSec = Math.ceil(Math.max(0, effectiveEnd - lastAccounted) / 1000);
  return { deltaSec, effectiveEnd };
}

function computeLive1Billing(
  session: {
    lastAccountedAt: number;
    leaseExpiresAt?: number;
    sessionExpiresAt: number;
  },
  now: number
): { deltaSec: number; effectiveEnd: number } {
  const leaseEnd = session.leaseExpiresAt ?? session.sessionExpiresAt;
  const effectiveEnd = Math.min(now, session.sessionExpiresAt, leaseEnd);
  const deltaSec = Math.ceil(Math.max(0, effectiveEnd - session.lastAccountedAt) / 1000);
  return { deltaSec, effectiveEnd };
}

async function evictUserActiveSessions(
  ctx: MutationCtx,
  userId: string,
  now: number,
  dailyQuotaSec: number,
  options: { evictDuplex?: boolean; evictLive1?: boolean }
): Promise<{ evictedDuplex: boolean; evictedLive1: boolean }> {
  let evictedDuplex = false;
  let evictedLive1 = false;

  if (options.evictLive1) {
    const existingLive1 = await ctx.db
      .query('liveStandardSessions')
      .withIndex('by_user_id', (q) => q.eq('userId', userId))
      .collect();
    for (const prev of existingLive1) {
      const { deltaSec, effectiveEnd } = computeLive1Billing(prev, now);
      if (deltaSec > 0) {
        await addDailyUsage(ctx, userId, deltaSec, effectiveEnd, dailyQuotaSec);
      }
      await ctx.db.delete('liveStandardSessions', prev._id);
      evictedLive1 = true;
    }
  }

  if (options.evictDuplex) {
    const existingLeases = await ctx.db
      .query('liveDuplexLeases')
      .withIndex('by_user_id', (q) => q.eq('userId', userId))
      .collect();
    for (const lease of existingLeases) {
      const { deltaSec, effectiveEnd } = computeLeaseBilling(lease, now);
      if (deltaSec > 0) {
        await addDailyUsage(ctx, userId, deltaSec, effectiveEnd, dailyQuotaSec);
      }
      await ctx.db.delete('liveDuplexLeases', lease._id);
      evictedDuplex = true;
    }
  }

  return { evictedDuplex, evictedLive1 };
}

async function cleanupAndPromoteInternal(
  ctx: MutationCtx,
  now: number,
  options: { includeQueue?: boolean } = {}
) {
  const includeQueue = options.includeQueue ?? true;
  const [liveCfg, aiCfg] = await Promise.all([
    readLiveServerConfig(ctx),
    loadEffectiveAiQuotaConfig(ctx),
  ]);
  const globalCostMicroUsd =
    aiCfg.globalDailyBudgetMicroUsd > 0
      ? await readGlobalDailyCostMicroUsd(
          ctx,
          getDateKey(now),
          aiCfg.globalDailyBudgetMicroUsd
        )
      : 0;
  const globalBudgetExceeded =
    aiCfg.globalDailyBudgetMicroUsd > 0 &&
    globalCostMicroUsd >= aiCfg.globalDailyBudgetMicroUsd;
  const maxConcurrent = liveCfg.maxConcurrent;
  const policyCache = new Map<string, { dailyQuotaSec: number; maxDurationSec: number }>();
  const getPolicyForUser = async (uid: string) => {
    const cached = policyCache.get(uid);
    if (cached) return cached;
    const resolved = await resolvePolicyForRawUserId(ctx, uid, now, liveCfg, aiCfg);
    policyCache.set(uid, resolved);
    return resolved;
  };

  // Use by_lease_expires index so expired leases are cleaned in bounded batches without full-table OCC scans.
  const expiredLeases = await ctx.db
    .query('liveDuplexLeases')
    .withIndex('by_lease_expires', (q) => q.lte('leaseExpiresAt', now))
    .take(200);

  for (const lease of expiredLeases) {
    const { deltaSec, effectiveEnd } = computeLeaseBilling(lease, now);
    if (deltaSec > 0) {
      const userPolicy = await getPolicyForUser(lease.userId);
      await addDailyUsage(ctx, lease.userId, deltaSec, effectiveEnd, userPolicy.dailyQuotaSec);
    }
    await ctx.db.delete('liveDuplexLeases', lease._id);
  }

  // Read only currently-active leases via index (bounded to maxConcurrent + buffer; leaseExpiresAt <= sessionExpiresAt invariant).
  const candidateActiveLeases = await ctx.db
    .query('liveDuplexLeases')
    .withIndex('by_lease_expires', (q) => q.gt('leaseExpiresAt', now))
    .take(maxConcurrent + 10);
  const activeLeases = [];

  for (const lease of candidateActiveLeases) {
    if (now >= lease.sessionExpiresAt) {
      const { deltaSec, effectiveEnd } = computeLeaseBilling(lease, now);
      if (deltaSec > 0) {
        const userPolicy = await getPolicyForUser(lease.userId);
        await addDailyUsage(ctx, lease.userId, deltaSec, effectiveEnd, userPolicy.dailyQuotaSec);
      }
      await ctx.db.delete('liveDuplexLeases', lease._id);
    } else {
      activeLeases.push(lease);
    }
  }

  // Clean expired Live-1 sessions by leaseExpiresAt (missed heartbeat) AND sessionExpiresAt (hard cap / legacy docs).
  const deletedLive1Ids = new Set<string>();
  const expiredLive1ByLease = await ctx.db
    .query('liveStandardSessions')
    .withIndex('by_lease_expires', (q) => q.lte('leaseExpiresAt', now))
    .take(200);
  for (const s of expiredLive1ByLease) {
    // In Convex index ordering, undefined < number: skip legacy docs without leaseExpiresAt if not yet expired.
    if (s.leaseExpiresAt === undefined && now < s.sessionExpiresAt) {
      continue;
    }
    const { deltaSec, effectiveEnd } = computeLive1Billing(s, now);
    if (deltaSec > 0) {
      const userPolicy = await getPolicyForUser(s.userId);
      await addDailyUsage(ctx, s.userId, deltaSec, effectiveEnd, userPolicy.dailyQuotaSec);
    }
    await ctx.db.delete('liveStandardSessions', s._id);
    deletedLive1Ids.add(String(s._id));
  }

  const expiredLive1BySession = await ctx.db
    .query('liveStandardSessions')
    .withIndex('by_session_expires', (q) => q.lte('sessionExpiresAt', now))
    .take(200);
  for (const s of expiredLive1BySession) {
    if (deletedLive1Ids.has(String(s._id))) continue;
    const { deltaSec, effectiveEnd } = computeLive1Billing(s, now);
    if (deltaSec > 0) {
      const userPolicy = await getPolicyForUser(s.userId);
      await addDailyUsage(ctx, s.userId, deltaSec, effectiveEnd, userPolicy.dailyQuotaSec);
    }
    await ctx.db.delete('liveStandardSessions', s._id);
  }

  // Clean expired queue entries via by_expires_at index so active queued pollers stay out of the OCC read-set.
  const expiredQueue = await ctx.db
    .query('liveDuplexQueue')
    .withIndex('by_expires_at', (q) => q.lte('expiresAt', now))
    .take(200);
  for (const entry of expiredQueue) {
    await ctx.db.delete('liveDuplexQueue', entry._id);
  }

  const canPromote =
    !aiCfg.aiKillSwitch &&
    !globalBudgetExceeded &&
    liveCfg.duplexEnabled &&
    activeLeases.length < maxConcurrent;

  const activeQueue =
    includeQueue || canPromote
      ? (
          await ctx.db
            .query('liveDuplexQueue')
            .withIndex('by_enqueued_at')
            .order('asc')
            .take(200)
        ).filter((entry) => now < entry.expiresAt)
      : [];

  const activeUserIds = new Set(activeLeases.map((l) => l.userId));

  // Do not promote queued users when global AI kill-switch/budget is active or Duplex is disabled
  while (
    !aiCfg.aiKillSwitch &&
    !globalBudgetExceeded &&
    liveCfg.duplexEnabled &&
    activeLeases.length < maxConcurrent &&
    activeQueue.length > 0
  ) {
    const next = activeQueue.shift();
    if (!next) break;
    await ctx.db.delete('liveDuplexQueue', next._id);

    if (activeUserIds.has(next.userId)) {
      continue;
    }

    const userPolicy = await getPolicyForUser(next.userId);
    if (userPolicy.dailyQuotaSec <= 0 || userPolicy.maxDurationSec <= 0) {
      continue;
    }

    const quota = await readDailyQuota(ctx, next.userId, now, userPolicy.dailyQuotaSec);
    if (quota.remainingSec <= 0) {
      continue;
    }

    const effectiveDurationSec = Math.max(
      1,
      Math.min(userPolicy.maxDurationSec, quota.remainingSec)
    );
    const sessionExpiresAt = now + effectiveDurationSec * 1000;
    const leaseExpiresAt = Math.min(sessionExpiresAt, now + QUEUE_ENTRY_TTL_MS);
    // Promoted leases stay unclaimed (claimedAt/lastAccountedAt omitted) until the client polls & claims,
    // guaranteeing 0s billed if the promoted lease expires unclaimed.
    const leaseData = {
      sessionId: makeOpaqueId('duplex', now),
      userId: next.userId,
      language: next.language,
      startedAt: now,
      lastHeartbeatAt: now,
      leaseExpiresAt,
      sessionExpiresAt,
      maxDurationSec: effectiveDurationSec,
      promotedFromQueue: true,
    };
    const id = await ctx.db.insert('liveDuplexLeases', leaseData);
    activeLeases.push({ ...leaseData, _id: id, _creationTime: now });
    activeUserIds.add(next.userId);
  }

  return { activeLeases, activeQueue };
}

function computeEstimatedWaitSec(
  activeLeases: Array<{ sessionExpiresAt: number }>,
  position: number,
  now: number,
  maxConcurrent: number,
  maxDurationSec: number
): number {
  if (activeLeases.length === 0) return 3;
  const sorted = [...activeLeases].sort((a, b) => a.sessionExpiresAt - b.sessionExpiresAt);
  const earliestRemaining = Math.max(15, Math.ceil((sorted[0].sessionExpiresAt - now) / 1000));
  const waveIndex = Math.floor(Math.max(0, position - 1) / maxConcurrent);
  return Math.min(3600, earliestRemaining + waveIndex * Math.round(maxDurationSec * 0.5));
}

export const getMyDailyQuota = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;
    const now = Date.now();
    const policy = await resolveUserLivePolicy(ctx, auth.appUser._id, auth.role, now);
    return readDailyQuota(ctx, String(auth.appUser._id), now, policy.dailyQuotaSec);
  },
});

export const startLive1Session = mutation({
  args: {
    language: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const userId = String(auth.appUser._id);
    const now = Date.now();
    const policy = await resolveUserLivePolicy(ctx, auth.appUser._id, auth.role, now);

    if (policy.blockedCode) {
      const quota = await readDailyQuota(ctx, userId, now, policy.dailyQuotaSec);
      return {
        ok: false as const,
        code: policy.blockedCode,
        tier: policy.tier,
        reason: policy.blockedReason!,
        dailyQuota: quota,
      };
    }

    // Enforce single active session per user across BOTH Live-1 and Duplex:
    // account & evict any previous Live-1 session and any active Duplex lease.
    const { evictedDuplex } = await evictUserActiveSessions(
      ctx,
      userId,
      now,
      policy.dailyQuotaSec,
      { evictDuplex: true, evictLive1: true }
    );
    if (evictedDuplex) {
      await cleanupAndPromoteInternal(ctx, now);
    }

    const quota = await readDailyQuota(ctx, userId, now, policy.dailyQuotaSec);
    if (quota.remainingSec <= 0 || policy.maxDurationSec <= 0) {
      return {
        ok: false as const,
        code: 'QUOTA_EXCEEDED' as const,
        tier: policy.tier,
        reason: `Quota vocal Live atteint (${Math.round(quota.limitSec / 60)} min / jour). Revenez demain ou continuez avec le Tuteur IA texte.`,
        dailyQuota: quota,
      };
    }

    // Enforce global concurrency cap on Live-1 sessions (protects Gemini API key from 429 spikes).
    const candidateLive1 = await ctx.db
      .query('liveStandardSessions')
      .withIndex('by_session_expires', (q) => q.gt('sessionExpiresAt', now))
      .take(policy.maxConcurrentLive1 + 50);
    const activeLive1Count = candidateLive1.filter(
      (s) => now < (s.leaseExpiresAt ?? s.sessionExpiresAt)
    ).length;
    if (activeLive1Count >= policy.maxConcurrentLive1) {
      return {
        ok: false as const,
        code: 'CONCURRENCY_LIMIT' as const,
        tier: policy.tier,
        reason:
          'Trop de sessions vocales Live sont actuellement actives. Réessayez dans quelques instants.',
        dailyQuota: quota,
      };
    }

    const effectiveDurationSec = Math.max(1, Math.min(policy.maxDurationSec, quota.remainingSec));
    const sessionExpiresAt = now + effectiveDurationSec * 1000;
    const leaseExpiresAt = Math.min(sessionExpiresAt, now + HEARTBEAT_GRACE_MS);
    const session = {
      sessionId: makeOpaqueId('live1', now),
      userId,
      language: args.language,
      startedAt: now,
      lastAccountedAt: now,
      leaseExpiresAt,
      sessionExpiresAt,
      maxDurationSec: effectiveDurationSec,
    };
    await ctx.db.insert('liveStandardSessions', session);

    return {
      ok: true as const,
      session,
      dailyQuota: quota,
      runtimeConfig: policy.standardRuntimeConfig,
    };
  },
});

export const heartbeatLive1Session = mutation({
  args: {
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const userId = String(auth.appUser._id);
    const now = Date.now();
    const policy = await resolveUserLivePolicy(ctx, auth.appUser._id, auth.role, now);
    const dailyQuotaSec = policy.dailyQuotaSec;

    const session = await ctx.db
      .query('liveStandardSessions')
      .withIndex('by_session_id', (q) => q.eq('sessionId', args.sessionId))
      .unique();

    if (!session) {
      return {
        ok: false as const,
        code: 'EXPIRED' as const,
        reason: 'La session Live 1 a expiré.',
      };
    }
    if (session.userId !== userId) {
      return {
        ok: false as const,
        code: 'FORBIDDEN' as const,
        reason: 'Session appartenant à un autre utilisateur.',
      };
    }

    const currentLeaseEnd = session.leaseExpiresAt ?? session.sessionExpiresAt;
    const { deltaSec, effectiveEnd } = computeLive1Billing(session, now);
    const quota = await addDailyUsage(ctx, userId, deltaSec, effectiveEnd, dailyQuotaSec);

    if (policy.aiKillSwitch) {
      await ctx.db.delete('liveStandardSessions', session._id);
      return {
        ok: false as const,
        code: 'EXPIRED' as const,
        reason: policy.blockedReason!,
      };
    }

    if (quota.remainingSec <= 0) {
      await ctx.db.delete('liveStandardSessions', session._id);
      return {
        ok: false as const,
        code: 'QUOTA_EXCEEDED' as const,
        reason: `Quota journalier atteint (${Math.round(quota.limitSec / 60)} min / jour).`,
      };
    }

    if (now >= session.sessionExpiresAt || now >= currentLeaseEnd) {
      await ctx.db.delete('liveStandardSessions', session._id);
      return {
        ok: false as const,
        code: 'EXPIRED' as const,
        reason: 'La session Live 1 a expiré.',
      };
    }

    const nextLeaseExpiresAt = Math.min(session.sessionExpiresAt, now + HEARTBEAT_GRACE_MS);
    await ctx.db.patch('liveStandardSessions', session._id, {
      lastAccountedAt: effectiveEnd,
      leaseExpiresAt: nextLeaseExpiresAt,
    });
    const remainingSec = Math.min(
      quota.remainingSec,
      Math.max(0, Math.ceil((session.sessionExpiresAt - now) / 1000))
    );

    return {
      ok: true as const,
      remainingSec,
      leaseExpiresAt: nextLeaseExpiresAt,
      sessionExpiresAt: now + remainingSec * 1000,
      dailyQuota: quota,
    };
  },
});

export const requestDuplexSlot = mutation({
  args: {
    language: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const userId = String(auth.appUser._id);
    const now = Date.now();
    const policy = await resolveUserLivePolicy(ctx, auth.appUser._id, auth.role, now);
    const maxConcurrent = policy.maxConcurrent;
    const dailyQuotaSec = policy.dailyQuotaSec;
    const maxDurationSec = policy.maxDurationSec;

    if (policy.blockedCode) {
      const quota = await readDailyQuota(ctx, userId, now, dailyQuotaSec);
      return {
        status: 'quota_exceeded' as const,
        code: policy.blockedCode,
        tier: policy.tier,
        reason: policy.blockedReason!,
        dailyQuota: quota,
      };
    }

    const { activeLeases, activeQueue } = await cleanupAndPromoteInternal(ctx, now);

    const quota = await readDailyQuota(ctx, userId, now, dailyQuotaSec);
    if (quota.remainingSec <= 0 || maxDurationSec <= 0) {
      return {
        status: 'quota_exceeded' as const,
        code: 'QUOTA_EXCEEDED' as const,
        tier: policy.tier,
        reason: `Quota vocal Live atteint (${Math.round(quota.limitSec / 60)} min / jour). Revenez demain ou continuez avec le Tuteur IA texte.`,
        dailyQuota: quota,
      };
    }

    // 1. User already holds an active lease (idempotent)
    const existingLease = activeLeases.find((l) => l.userId === userId);
    if (existingLease) {
      // Enforce 1 active session max per user across Duplex + Live 1
      await evictUserActiveSessions(ctx, userId, now, dailyQuotaSec, { evictLive1: true });

      if (isUnclaimedPromotedLease(existingLease)) {
        const freshQuota = await readDailyQuota(ctx, userId, now, dailyQuotaSec);
        if (freshQuota.remainingSec <= 0 || maxDurationSec <= 0) {
          await ctx.db.delete('liveDuplexLeases', existingLease._id);
          await cleanupAndPromoteInternal(ctx, now);
          return {
            status: 'quota_exceeded' as const,
            code: 'QUOTA_EXCEEDED' as const,
            tier: policy.tier,
            reason: `Quota vocal Live atteint (${Math.round(freshQuota.limitSec / 60)} min / jour).`,
            dailyQuota: freshQuota,
          };
        }
        const effectiveDurationSec = Math.max(
          1,
          Math.min(maxDurationSec, freshQuota.remainingSec)
        );
        const sessionExpiresAt = now + effectiveDurationSec * 1000;
        const nextLeaseExpiresAt = Math.min(sessionExpiresAt, now + HEARTBEAT_GRACE_MS);
        await ctx.db.patch('liveDuplexLeases', existingLease._id, {
          startedAt: now,
          claimedAt: now,
          lastHeartbeatAt: now,
          lastAccountedAt: now,
          leaseExpiresAt: nextLeaseExpiresAt,
          sessionExpiresAt,
          maxDurationSec: effectiveDurationSec,
        });
        return {
          status: 'granted' as const,
          dailyQuota: freshQuota,
          runtimeConfig: policy.duplexRuntimeConfig,
          lease: {
            sessionId: existingLease.sessionId,
            userId: existingLease.userId,
            language: existingLease.language,
            startedAt: now,
            lastHeartbeatAt: now,
            lastAccountedAt: now,
            leaseExpiresAt: nextLeaseExpiresAt,
            sessionExpiresAt,
            maxDurationSec: effectiveDurationSec,
            promotedFromQueue: existingLease.promotedFromQueue,
          },
        };
      }

      const { deltaSec, effectiveEnd } = computeLeaseBilling(existingLease, now);
      const updatedQuota = await addDailyUsage(ctx, userId, deltaSec, effectiveEnd, dailyQuotaSec);
      if (updatedQuota.remainingSec <= 0) {
        await ctx.db.delete('liveDuplexLeases', existingLease._id);
        await cleanupAndPromoteInternal(ctx, now);
        return {
          status: 'quota_exceeded' as const,
          code: 'QUOTA_EXCEEDED' as const,
          tier: policy.tier,
          reason: `Quota vocal Live atteint (${Math.round(updatedQuota.limitSec / 60)} min / jour).`,
          dailyQuota: updatedQuota,
        };
      }
      const nextLeaseExpiresAt = Math.min(
        existingLease.sessionExpiresAt,
        now + HEARTBEAT_GRACE_MS
      );
      await ctx.db.patch('liveDuplexLeases', existingLease._id, {
        lastHeartbeatAt: now,
        lastAccountedAt: effectiveEnd,
        leaseExpiresAt: nextLeaseExpiresAt,
      });
      return {
        status: 'granted' as const,
        dailyQuota: updatedQuota,
        runtimeConfig: policy.duplexRuntimeConfig,
        lease: {
          sessionId: existingLease.sessionId,
          userId: existingLease.userId,
          language: existingLease.language,
          startedAt: existingLease.startedAt,
          lastHeartbeatAt: now,
          lastAccountedAt: effectiveEnd,
          leaseExpiresAt: nextLeaseExpiresAt,
          sessionExpiresAt: existingLease.sessionExpiresAt,
          maxDurationSec: existingLease.maxDurationSec,
          promotedFromQueue: existingLease.promotedFromQueue,
        },
      };
    }

    // 2. User already queued (idempotent)
    const existingQueueIdx = activeQueue.findIndex((q) => q.userId === userId);
    if (existingQueueIdx >= 0) {
      const entry = activeQueue[existingQueueIdx];
      const nextExpiresAt = now + QUEUE_ENTRY_TTL_MS;
      await ctx.db.patch('liveDuplexQueue', entry._id, {
        lastPolledAt: now,
        expiresAt: nextExpiresAt,
      });
      const position = existingQueueIdx + 1;
      return {
        status: 'queued' as const,
        queueId: entry.queueId,
        position,
        queueLength: activeQueue.length,
        estimatedWaitSec: computeEstimatedWaitSec(
          activeLeases,
          position,
          now,
          maxConcurrent,
          maxDurationSec
        ),
        expiresAt: nextExpiresAt,
        dailyQuota: quota,
      };
    }

    // 3. Free slot available and no queue ahead
    if (activeLeases.length < maxConcurrent && activeQueue.length === 0) {
      // Enforce 1 active session max per user across Duplex + Live 1
      await evictUserActiveSessions(ctx, userId, now, dailyQuotaSec, { evictLive1: true });
      const freshQuota = await readDailyQuota(ctx, userId, now, dailyQuotaSec);
      if (freshQuota.remainingSec <= 0 || maxDurationSec <= 0) {
        return {
          status: 'quota_exceeded' as const,
          code: 'QUOTA_EXCEEDED' as const,
          tier: policy.tier,
          reason: `Quota vocal Live atteint (${Math.round(freshQuota.limitSec / 60)} min / jour). Revenez demain ou continuez avec le Tuteur IA texte.`,
          dailyQuota: freshQuota,
        };
      }
      const effectiveDurationSec = Math.max(1, Math.min(maxDurationSec, freshQuota.remainingSec));
      const sessionExpiresAt = now + effectiveDurationSec * 1000;
      const leaseExpiresAt = Math.min(sessionExpiresAt, now + HEARTBEAT_GRACE_MS);
      const lease = {
        sessionId: makeOpaqueId('duplex', now),
        userId,
        language: args.language,
        startedAt: now,
        claimedAt: now,
        lastHeartbeatAt: now,
        lastAccountedAt: now,
        leaseExpiresAt,
        sessionExpiresAt,
        maxDurationSec: effectiveDurationSec,
        promotedFromQueue: false,
      };
      await ctx.db.insert('liveDuplexLeases', lease);
      return {
        status: 'granted' as const,
        lease,
        dailyQuota: freshQuota,
        runtimeConfig: policy.duplexRuntimeConfig,
      };
    }

    // 4. Enqueue FIFO
    const queueId = makeOpaqueId('q', now);
    const expiresAt = now + QUEUE_ENTRY_TTL_MS;
    await ctx.db.insert('liveDuplexQueue', {
      queueId,
      userId,
      language: args.language,
      enqueuedAt: now,
      lastPolledAt: now,
      expiresAt,
    });

    const position = activeQueue.length + 1;
    return {
      status: 'queued' as const,
      queueId,
      position,
      queueLength: position,
      estimatedWaitSec: computeEstimatedWaitSec(
        activeLeases,
        position,
        now,
        maxConcurrent,
        maxDurationSec
      ),
      expiresAt,
      dailyQuota: quota,
    };
  },
});

export const pollQueueStatus = mutation({
  args: {
    queueId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const userId = String(auth.appUser._id);
    const now = Date.now();
    const policy = await resolveUserLivePolicy(ctx, auth.appUser._id, auth.role, now);
    const maxConcurrent = policy.maxConcurrent;
    const dailyQuotaSec = policy.dailyQuotaSec;
    const maxDurationSec = policy.maxDurationSec;

    const claimAndReturnLease = async (existingLease: {
      _id: Id<'liveDuplexLeases'>;
      sessionId: string;
      userId: string;
      language: string;
      startedAt: number;
      lastHeartbeatAt: number;
      lastAccountedAt?: number;
      claimedAt?: number;
      leaseExpiresAt: number;
      sessionExpiresAt: number;
      maxDurationSec: number;
      promotedFromQueue: boolean;
    }) => {
      // Enforce 1 active session max per user across Duplex + Live 1
      await evictUserActiveSessions(ctx, userId, now, dailyQuotaSec, { evictLive1: true });
      const quota = await readDailyQuota(ctx, userId, now, dailyQuotaSec);

      if (isUnclaimedPromotedLease(existingLease)) {
        if (quota.remainingSec <= 0 || maxDurationSec <= 0) {
          await ctx.db.delete('liveDuplexLeases', existingLease._id);
          await cleanupAndPromoteInternal(ctx, now);
          return {
            status: 'expired' as const,
            reason: `Quota vocal Live atteint (${Math.round(quota.limitSec / 60)} min / jour).`,
          };
        }
        const effectiveDurationSec = Math.max(1, Math.min(maxDurationSec, quota.remainingSec));
        const sessionExpiresAt = now + effectiveDurationSec * 1000;
        const nextLeaseExpiresAt = Math.min(sessionExpiresAt, now + HEARTBEAT_GRACE_MS);
        await ctx.db.patch('liveDuplexLeases', existingLease._id, {
          startedAt: now,
          claimedAt: now,
          lastHeartbeatAt: now,
          lastAccountedAt: now,
          leaseExpiresAt: nextLeaseExpiresAt,
          sessionExpiresAt,
          maxDurationSec: effectiveDurationSec,
        });
        return {
          status: 'granted' as const,
          dailyQuota: quota,
          runtimeConfig: policy.duplexRuntimeConfig,
          lease: {
            sessionId: existingLease.sessionId,
            userId: existingLease.userId,
            language: existingLease.language,
            startedAt: now,
            lastHeartbeatAt: now,
            lastAccountedAt: now,
            leaseExpiresAt: nextLeaseExpiresAt,
            sessionExpiresAt,
            maxDurationSec: effectiveDurationSec,
            promotedFromQueue: existingLease.promotedFromQueue,
          },
        };
      }

      const nextLeaseExpiresAt = Math.min(
        existingLease.sessionExpiresAt,
        now + HEARTBEAT_GRACE_MS
      );
      await ctx.db.patch('liveDuplexLeases', existingLease._id, {
        lastHeartbeatAt: now,
        leaseExpiresAt: nextLeaseExpiresAt,
      });
      return {
        status: 'granted' as const,
        dailyQuota: quota,
        runtimeConfig: policy.duplexRuntimeConfig,
        lease: {
          sessionId: existingLease.sessionId,
          userId: existingLease.userId,
          language: existingLease.language,
          startedAt: existingLease.startedAt,
          lastHeartbeatAt: now,
          lastAccountedAt: existingLease.lastAccountedAt ?? existingLease.startedAt,
          leaseExpiresAt: nextLeaseExpiresAt,
          sessionExpiresAt: existingLease.sessionExpiresAt,
          maxDurationSec: existingLease.maxDurationSec,
          promotedFromQueue: existingLease.promotedFromQueue,
        },
      };
    };

    const userLeases = await ctx.db
      .query('liveDuplexLeases')
      .withIndex('by_user_id', (q) => q.eq('userId', userId))
      .collect();
    const existingLease = userLeases.find(
      (l) => now < l.sessionExpiresAt && now < l.leaseExpiresAt
    );

    if (existingLease) {
      return await claimAndReturnLease(existingLease);
    }

    const userQueueEntries = await ctx.db
      .query('liveDuplexQueue')
      .withIndex('by_user_id', (q) => q.eq('userId', userId))
      .collect();
    const entry = userQueueEntries.find(
      (q) => !args.queueId || q.queueId === args.queueId
    );

    if (!entry || now >= entry.expiresAt) {
      if (entry && now >= entry.expiresAt) {
        await ctx.db.delete('liveDuplexQueue', entry._id);
      }
      return {
        status: args.queueId ? ('expired' as const) : ('not_found' as const),
        reason: args.queueId
          ? 'Votre place en file d’attente a expiré ou a été libérée.'
          : 'Aucune demande en file d’attente active.',
      };
    }

    const quota = await readDailyQuota(ctx, userId, now, dailyQuotaSec);
    if (quota.remainingSec <= 0) {
      await ctx.db.delete('liveDuplexQueue', entry._id);
      return {
        status: 'expired' as const,
        reason: `Quota vocal Live atteint (${Math.round(quota.limitSec / 60)} min / jour).`,
      };
    }

    // Throttle queue TTL patches to cut write contention by ~2x while keeping full liveness margin.
    let nextExpiresAt = entry.expiresAt;
    if (entry.expiresAt - now < QUEUE_ENTRY_TTL_MS * 0.6) {
      nextExpiresAt = now + QUEUE_ENTRY_TTL_MS;
      await ctx.db.patch('liveDuplexQueue', entry._id, {
        lastPolledAt: now,
        expiresAt: nextExpiresAt,
      });
    }

    const activeQueueEntries = await ctx.db
      .query('liveDuplexQueue')
      .withIndex('by_expires_at', (q) => q.gt('expiresAt', now))
      .take(200);
    const activeAhead = activeQueueEntries.filter(
      (q) => q.enqueuedAt <= entry.enqueuedAt
    );
    const position = Math.max(1, activeAhead.length);
    const queueLength = Math.max(position, activeQueueEntries.length);

    const boundedLeases = await ctx.db
      .query('liveDuplexLeases')
      .withIndex('by_lease_expires', (q) => q.gt('leaseExpiresAt', now))
      .take(maxConcurrent);
    const activeLeases = boundedLeases.filter((l) => now < l.sessionExpiresAt);

    // C5: Promote immediately when a slot is free and this user is next in line instead of waiting for the 2-min cron.
    if (
      !policy.blockedCode &&
      policy.duplexEnabled &&
      activeLeases.length < maxConcurrent &&
      position <= maxConcurrent - activeLeases.length
    ) {
      await cleanupAndPromoteInternal(ctx, now);
      const promotedLeases = await ctx.db
        .query('liveDuplexLeases')
        .withIndex('by_user_id', (q) => q.eq('userId', userId))
        .collect();
      const promoted = promotedLeases.find(
        (l) => now < l.sessionExpiresAt && now < l.leaseExpiresAt
      );
      if (promoted) {
        return await claimAndReturnLease(promoted);
      }
    }

    return {
      status: 'queued' as const,
      queueId: entry.queueId,
      position,
      queueLength,
      estimatedWaitSec: computeEstimatedWaitSec(
        activeLeases,
        position,
        now,
        maxConcurrent,
        maxDurationSec
      ),
      expiresAt: nextExpiresAt,
      dailyQuota: quota,
    };
  },
});

export const heartbeatLease = mutation({
  args: {
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const userId = String(auth.appUser._id);
    const now = Date.now();
    const policy = await resolveUserLivePolicy(ctx, auth.appUser._id, auth.role, now);
    const dailyQuotaSec = policy.dailyQuotaSec;

    // Avoid global cleanupAndPromoteInternal on normal heartbeats; only promote when a lease terminates.
    const lease = await ctx.db
      .query('liveDuplexLeases')
      .withIndex('by_session_id', (q) => q.eq('sessionId', args.sessionId))
      .unique();

    if (!lease) {
      return {
        ok: false as const,
        code: 'EXPIRED' as const,
        reason: 'La session Duplex a expiré ou a déjà été fermée.',
      };
    }

    if (lease.userId !== userId) {
      return {
        ok: false as const,
        code: 'FORBIDDEN' as const,
        reason: 'Vous ne pouvez pas prolonger la session d’un autre utilisateur.',
      };
    }

    const unclaimed = isUnclaimedPromotedLease(lease);
    const { deltaSec, effectiveEnd } = computeLeaseBilling(lease, now);
    const quota = await addDailyUsage(ctx, userId, deltaSec, effectiveEnd, dailyQuotaSec);

    if (policy.aiKillSwitch) {
      await ctx.db.delete('liveDuplexLeases', lease._id);
      await cleanupAndPromoteInternal(ctx, now);
      return {
        ok: false as const,
        code: 'EXPIRED' as const,
        reason: policy.blockedReason!,
      };
    }

    if (quota.remainingSec <= 0) {
      await ctx.db.delete('liveDuplexLeases', lease._id);
      await cleanupAndPromoteInternal(ctx, now);
      return {
        ok: false as const,
        code: 'QUOTA_EXCEEDED' as const,
        reason: `Quota journalier atteint (${Math.round(quota.limitSec / 60)} min / jour).`,
      };
    }

    if (now >= lease.sessionExpiresAt || now >= lease.leaseExpiresAt) {
      await ctx.db.delete('liveDuplexLeases', lease._id);
      await cleanupAndPromoteInternal(ctx, now);
      return {
        ok: false as const,
        code: 'EXPIRED' as const,
        reason: 'Durée maximale de session atteinte.',
      };
    }

    const nextLeaseExpiresAt = Math.min(lease.sessionExpiresAt, now + HEARTBEAT_GRACE_MS);
    await ctx.db.patch('liveDuplexLeases', lease._id, {
      ...(unclaimed ? { claimedAt: now } : {}),
      lastHeartbeatAt: now,
      lastAccountedAt: effectiveEnd,
      leaseExpiresAt: nextLeaseExpiresAt,
    });

    const remainingSec = Math.min(
      quota.remainingSec,
      Math.max(0, Math.ceil((lease.sessionExpiresAt - now) / 1000))
    );
    return {
      ok: true as const,
      remainingSec,
      dailyQuota: quota,
      lease: {
        sessionId: lease.sessionId,
        userId: lease.userId,
        language: lease.language,
        startedAt: lease.startedAt,
        lastHeartbeatAt: now,
        lastAccountedAt: effectiveEnd,
        leaseExpiresAt: nextLeaseExpiresAt,
        sessionExpiresAt: lease.sessionExpiresAt,
        maxDurationSec: lease.maxDurationSec,
        promotedFromQueue: lease.promotedFromQueue,
      },
    };
  },
});

export const releaseSlot = mutation({
  args: {
    sessionId: v.optional(v.string()),
    queueId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const userId = String(auth.appUser._id);
    const now = Date.now();
    const policy = await resolveUserLivePolicy(ctx, auth.appUser._id, auth.role, now);
    const dailyQuotaSec = policy.dailyQuotaSec;
    let released = false;

    const releaseAll = !args.sessionId && !args.queueId;

    if (args.sessionId) {
      const lease = await ctx.db
        .query('liveDuplexLeases')
        .withIndex('by_session_id', (q) => q.eq('sessionId', args.sessionId!))
        .unique();
      if (lease && lease.userId === userId) {
        const { deltaSec, effectiveEnd } = computeLeaseBilling(lease, now);
        if (deltaSec > 0) {
          await addDailyUsage(ctx, userId, deltaSec, effectiveEnd, dailyQuotaSec);
        }
        await ctx.db.delete('liveDuplexLeases', lease._id);
        released = true;
      }

      const live1 = await ctx.db
        .query('liveStandardSessions')
        .withIndex('by_session_id', (q) => q.eq('sessionId', args.sessionId!))
        .unique();
      if (live1 && live1.userId === userId) {
        const { deltaSec, effectiveEnd } = computeLive1Billing(live1, now);
        if (deltaSec > 0) {
          await addDailyUsage(ctx, userId, deltaSec, effectiveEnd, dailyQuotaSec);
        }
        await ctx.db.delete('liveStandardSessions', live1._id);
        released = true;
      }
    } else if (releaseAll) {
      const { evictedDuplex, evictedLive1 } = await evictUserActiveSessions(
        ctx,
        userId,
        now,
        dailyQuotaSec,
        { evictDuplex: true, evictLive1: true }
      );
      released = evictedDuplex || evictedLive1;
    }

    if (args.queueId || releaseAll) {
      const userQueueEntries = await ctx.db
        .query('liveDuplexQueue')
        .withIndex('by_user_id', (q) => q.eq('userId', userId))
        .collect();
      for (const entry of userQueueEntries) {
        if (!args.queueId || entry.queueId === args.queueId) {
          await ctx.db.delete('liveDuplexQueue', entry._id);
          released = true;
        }
      }
    }

    await cleanupAndPromoteInternal(ctx, now);
    const dailyQuota = await readDailyQuota(ctx, userId, now, dailyQuotaSec);
    return { released, dailyQuota };
  },
});

export const getMyLiveQueueSnapshot = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;
    const userId = String(auth.appUser._id);
    const now = Date.now();

    const leases = await ctx.db
      .query('liveDuplexLeases')
      .withIndex('by_lease_expires', (q) => q.gt('leaseExpiresAt', now))
      .take(200);
    const activeLeases = leases.filter((l) => now < l.sessionExpiresAt);

    const queue = await ctx.db
      .query('liveDuplexQueue')
      .withIndex('by_enqueued_at')
      .order('asc')
      .take(200);
    const activeQueue = queue.filter((q) => now < q.expiresAt);

    const myLease = activeLeases.find((l) => l.userId === userId) ?? null;
    const myQueueIdx = activeQueue.findIndex((q) => q.userId === userId);
    const policy = await resolveUserLivePolicy(ctx, auth.appUser._id, auth.role, now);
    const dailyQuota = await readDailyQuota(ctx, userId, now, policy.dailyQuotaSec);

    return {
      activeCount: activeLeases.length,
      queueLength: activeQueue.length,
      mySessionId: myLease?.sessionId ?? null,
      myQueuePosition: myQueueIdx >= 0 ? myQueueIdx + 1 : null,
      myQueueId: myQueueIdx >= 0 ? activeQueue[myQueueIdx].queueId : null,
      dailyQuota,
    };
  },
});

export const getPublicLiveConfig = query({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query('liveConfig')
      .withIndex('by_key', (q) => q.eq('key', 'default'))
      .unique();
    return {
      duplexEnabled: row?.duplexEnabled ?? true,
      maxDurationSec: clampDurationSec(row?.maxDurationSec),
    };
  },
});

export const getLiveConfig = query({
  args: {},
  handler: async (ctx) => {
    const auth = await requireAuthUser(ctx);
    if (!isAdminRole(auth.role)) {
      throwAppError('FORBIDDEN', 'Réservé aux administrateurs.');
    }
    const row = await ctx.db
      .query('liveConfig')
      .withIndex('by_key', (q) => q.eq('key', 'default'))
      .unique();
    if (!row) return null;
    return {
      duplexEnabled: row.duplexEnabled,
      maxConcurrentSessions: row.maxConcurrentSessions,
      maxConcurrentLive1Sessions: clampConcurrentLive1(
        row.maxConcurrentLive1Sessions,
        clampConcurrent(row.maxConcurrentSessions)
      ),
      dailyQuotaSec: row.dailyQuotaSec,
      maxDurationSec: row.maxDurationSec,
      duplexUpstreamModel: row.duplexUpstreamModel,
      standardUpstreamModel: row.standardUpstreamModel,
      duplexVoiceName: row.duplexVoiceName,
      standardVoiceName: row.standardVoiceName,
      updatedAt: row.updatedAt,
      updatedBy: row.updatedBy,
    };
  },
});

export const updateLiveConfig = mutation({
  args: {
    duplexEnabled: v.boolean(),
    maxConcurrentSessions: v.number(),
    maxConcurrentLive1Sessions: v.optional(v.number()),
    dailyQuotaSec: v.number(),
    maxDurationSec: v.number(),
    duplexUpstreamModel: v.string(),
    standardUpstreamModel: v.string(),
    duplexVoiceName: v.optional(v.string()),
    standardVoiceName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    if (!isAdminRole(auth.role)) {
      throwAppError('FORBIDDEN', 'Réservé aux administrateurs.');
    }

    const maxConcurrentSessions = clampConcurrent(args.maxConcurrentSessions);
    const maxConcurrentLive1Sessions = clampConcurrentLive1(
      args.maxConcurrentLive1Sessions,
      maxConcurrentSessions
    );
    const dailyQuotaSec = clampDailyQuotaSec(args.dailyQuotaSec);
    const maxDurationSec = clampDurationSec(args.maxDurationSec);
    const duplexUpstreamModel =
      args.duplexUpstreamModel.trim().slice(0, 100) || 'gemini-live-duplex-1';
    const standardUpstreamModel =
      args.standardUpstreamModel.trim().slice(0, 100) || 'gemini-live-1';
    const duplexVoiceName = sanitizeVoiceName(args.duplexVoiceName);
    const standardVoiceName = sanitizeVoiceName(args.standardVoiceName);
    const now = Date.now();

    const existing = await ctx.db
      .query('liveConfig')
      .withIndex('by_key', (q) => q.eq('key', 'default'))
      .unique();

    const doc = {
      key: 'default' as const,
      duplexEnabled: args.duplexEnabled,
      maxConcurrentSessions,
      maxConcurrentLive1Sessions,
      dailyQuotaSec,
      maxDurationSec,
      duplexUpstreamModel,
      standardUpstreamModel,
      ...(duplexVoiceName ? { duplexVoiceName } : {}),
      ...(standardVoiceName ? { standardVoiceName } : {}),
      updatedAt: now,
      updatedBy: auth.name,
    };

    if (existing) {
      await ctx.db.patch('liveConfig', existing._id, doc);
    } else {
      await ctx.db.insert('liveConfig', doc);
    }

    return {
      duplexEnabled: doc.duplexEnabled,
      maxConcurrentSessions: doc.maxConcurrentSessions,
      maxConcurrentLive1Sessions: doc.maxConcurrentLive1Sessions,
      dailyQuotaSec: doc.dailyQuotaSec,
      maxDurationSec: doc.maxDurationSec,
      duplexUpstreamModel: doc.duplexUpstreamModel,
      standardUpstreamModel: doc.standardUpstreamModel,
      duplexVoiceName: doc.duplexVoiceName,
      standardVoiceName: doc.standardVoiceName,
      updatedAt: doc.updatedAt,
      updatedBy: doc.updatedBy,
    };
  },
});

export const getLiveRuntimeStats = query({
  args: {},
  handler: async (ctx) => {
    const auth = await requireAuthUser(ctx);
    if (!isAdminRole(auth.role)) {
      throwAppError('FORBIDDEN', 'Réservé aux administrateurs.');
    }
    const now = Date.now();
    const [leases, live1Sessions, queue, aiCfg] = await Promise.all([
      ctx.db
        .query('liveDuplexLeases')
        .withIndex('by_lease_expires', (q) => q.gt('leaseExpiresAt', now))
        .take(200),
      ctx.db
        .query('liveStandardSessions')
        .withIndex('by_session_expires', (q) => q.gt('sessionExpiresAt', now))
        .take(200),
      ctx.db
        .query('liveDuplexQueue')
        .withIndex('by_expires_at', (q) => q.gt('expiresAt', now))
        .take(200),
      loadEffectiveAiQuotaConfig(ctx),
    ]);
    const activeDuplexLeases = leases.filter((l) => now < l.sessionExpiresAt).length;
    const activeLive1Sessions = live1Sessions.filter(
      (s) => now < (s.leaseExpiresAt ?? s.sessionExpiresAt)
    ).length;
    const queueLength = queue.length;
    return {
      activeDuplexLeases,
      activeLive1Sessions,
      queueLength,
      aiKillSwitch: aiCfg.aiKillSwitch,
      tierQuotasSec: {
        free: aiCfg.tiers.free.liveAudioSecPerDay,
        premium: aiCfg.tiers.premium.liveAudioSecPerDay,
        instructor: aiCfg.tiers.instructor.liveAudioSecPerDay,
        admin: aiCfg.tiers.admin.liveAudioSecPerDay,
      },
    };
  },
});

export const cleanupExpired = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    await cleanupAndPromoteInternal(ctx, now, { includeQueue: false });
  },
});
