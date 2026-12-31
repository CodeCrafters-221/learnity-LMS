import { v } from 'convex/values';
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import { getOptionalAuthUser, isAdminRole, requireAuthUser } from './lib/rbac';
import { throwAppError } from './lib/errors';

const HEARTBEAT_GRACE_MS = 75_000;
const QUEUE_ENTRY_TTL_MS = 45_000;
const DEFAULT_MAX_CONCURRENT = 1;
const DEFAULT_DAILY_QUOTA_SEC = 540; // 9 minutes per day
const DEFAULT_MAX_DURATION_SEC = 540;

function clampConcurrent(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_MAX_CONCURRENT;
  return Math.max(1, Math.min(100, Math.floor(value)));
}

function clampDailyQuotaSec(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_DAILY_QUOTA_SEC;
  return Math.max(60, Math.min(86400, Math.floor(value)));
}

function clampDurationSec(value: number | undefined, dailyQuotaSec: number): number {
  const raw =
    typeof value === 'number' && Number.isFinite(value)
      ? Math.max(60, Math.min(3600, Math.floor(value)))
      : DEFAULT_MAX_DURATION_SEC;
  return Math.min(raw, dailyQuotaSec);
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

async function cleanupAndPromoteInternal(
  ctx: MutationCtx,
  now: number,
  maxConcurrent: number,
  maxDurationSec: number,
  dailyQuotaSec: number
) {
  const allLeases = await ctx.db.query('liveDuplexLeases').collect();
  const activeLeases = [];

  for (const lease of allLeases) {
    if (now >= lease.sessionExpiresAt || now >= lease.leaseExpiresAt) {
      const lastAccounted = lease.lastAccountedAt ?? lease.startedAt;
      const effectiveEnd = Math.min(now, lease.sessionExpiresAt, lease.leaseExpiresAt);
      const deltaSec = Math.ceil(Math.max(0, effectiveEnd - lastAccounted) / 1000);
      if (deltaSec > 0) {
        await addDailyUsage(ctx, lease.userId, deltaSec, effectiveEnd, dailyQuotaSec);
      }
      await ctx.db.delete(lease._id);
    } else {
      activeLeases.push(lease);
    }
  }

  // Use by_session_expires index so active Live-1 sessions are never scanned or added to OCC read-set.
  const expiredLive1 = await ctx.db
    .query('liveStandardSessions')
    .withIndex('by_session_expires', (q) => q.lte('sessionExpiresAt', now))
    .take(200);
  for (const s of expiredLive1) {
    const effectiveEnd = Math.min(now, s.sessionExpiresAt);
    const deltaSec = Math.ceil(Math.max(0, effectiveEnd - s.lastAccountedAt) / 1000);
    if (deltaSec > 0) {
      await addDailyUsage(ctx, s.userId, deltaSec, effectiveEnd, dailyQuotaSec);
    }
    await ctx.db.delete(s._id);
  }

  const allQueue = await ctx.db
    .query('liveDuplexQueue')
    .withIndex('by_enqueued_at')
    .order('asc')
    .collect();
  const activeQueue = [];

  for (const entry of allQueue) {
    if (now >= entry.expiresAt) {
      await ctx.db.delete(entry._id);
    } else {
      activeQueue.push(entry);
    }
  }

  const activeUserIds = new Set(activeLeases.map((l) => l.userId));

  while (activeLeases.length < maxConcurrent && activeQueue.length > 0) {
    const next = activeQueue.shift();
    if (!next) break;
    await ctx.db.delete(next._id);

    if (activeUserIds.has(next.userId)) {
      continue;
    }

    const quota = await readDailyQuota(ctx, next.userId, now, dailyQuotaSec);
    if (quota.remainingSec <= 0) {
      continue;
    }

    const effectiveDurationSec = Math.max(1, Math.min(maxDurationSec, quota.remainingSec));
    const sessionExpiresAt = now + effectiveDurationSec * 1000;
    const leaseExpiresAt = Math.min(sessionExpiresAt, now + QUEUE_ENTRY_TTL_MS);
    const leaseData = {
      sessionId: makeOpaqueId('duplex', now),
      userId: next.userId,
      language: next.language,
      startedAt: now,
      lastHeartbeatAt: now,
      lastAccountedAt: now,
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
  args: {
    dailyQuotaSec: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;
    const userId = String(auth.appUser._id);
    const dailyQuotaSec = clampDailyQuotaSec(args.dailyQuotaSec);
    return readDailyQuota(ctx, userId, Date.now(), dailyQuotaSec);
  },
});

export const startLive1Session = mutation({
  args: {
    language: v.string(),
    maxDurationSec: v.optional(v.number()),
    dailyQuotaSec: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const userId = String(auth.appUser._id);
    const now = Date.now();
    const dailyQuotaSec = clampDailyQuotaSec(args.dailyQuotaSec);
    const maxDurationSec = clampDurationSec(args.maxDurationSec, dailyQuotaSec);

    // Do NOT run global cleanupAndPromoteInternal here: Live-1 sessions are independent
    // of Duplex leases/queue; expired sessions are evicted by the 2-min cron.
    const quota = await readDailyQuota(ctx, userId, now, dailyQuotaSec);
    if (quota.remainingSec <= 0) {
      return {
        ok: false as const,
        reason: `Quota vocal Live atteint (${Math.round(quota.limitSec / 60)} min / jour). Revenez demain ou continuez avec le Tuteur IA texte.`,
        dailyQuota: quota,
      };
    }

    const effectiveDurationSec = Math.max(1, Math.min(maxDurationSec, quota.remainingSec));
    const session = {
      sessionId: makeOpaqueId('live1', now),
      userId,
      language: args.language,
      startedAt: now,
      lastAccountedAt: now,
      sessionExpiresAt: now + effectiveDurationSec * 1000,
      maxDurationSec: effectiveDurationSec,
    };
    await ctx.db.insert('liveStandardSessions', session);

    return {
      ok: true as const,
      session,
      dailyQuota: quota,
    };
  },
});

export const heartbeatLive1Session = mutation({
  args: {
    sessionId: v.string(),
    dailyQuotaSec: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const userId = String(auth.appUser._id);
    const now = Date.now();
    const dailyQuotaSec = clampDailyQuotaSec(args.dailyQuotaSec);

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

    const effectiveEnd = Math.min(now, session.sessionExpiresAt);
    const deltaSec = Math.ceil(Math.max(0, effectiveEnd - session.lastAccountedAt) / 1000);
    const quota = await addDailyUsage(ctx, userId, deltaSec, effectiveEnd, dailyQuotaSec);

    if (quota.remainingSec <= 0 || now >= session.sessionExpiresAt) {
      await ctx.db.delete(session._id);
      return {
        ok: false as const,
        code: 'QUOTA_EXCEEDED' as const,
        reason: `Quota journalier atteint (${Math.round(quota.limitSec / 60)} min / jour).`,
      };
    }

    await ctx.db.patch(session._id, { lastAccountedAt: effectiveEnd });
    const remainingSec = Math.min(
      quota.remainingSec,
      Math.max(0, Math.ceil((session.sessionExpiresAt - now) / 1000))
    );

    return {
      ok: true as const,
      remainingSec,
      sessionExpiresAt: now + remainingSec * 1000,
      dailyQuota: quota,
    };
  },
});

export const requestDuplexSlot = mutation({
  args: {
    language: v.string(),
    maxConcurrentSessions: v.optional(v.number()),
    maxDurationSec: v.optional(v.number()),
    dailyQuotaSec: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const userId = String(auth.appUser._id);
    const now = Date.now();
    const maxConcurrent = clampConcurrent(args.maxConcurrentSessions);
    const dailyQuotaSec = clampDailyQuotaSec(args.dailyQuotaSec);
    const maxDurationSec = clampDurationSec(args.maxDurationSec, dailyQuotaSec);

    const { activeLeases, activeQueue } = await cleanupAndPromoteInternal(
      ctx,
      now,
      maxConcurrent,
      maxDurationSec,
      dailyQuotaSec
    );

    const quota = await readDailyQuota(ctx, userId, now, dailyQuotaSec);
    if (quota.remainingSec <= 0) {
      return {
        status: 'quota_exceeded' as const,
        reason: `Quota vocal Live atteint (${Math.round(quota.limitSec / 60)} min / jour). Revenez demain ou continuez avec le Tuteur IA texte.`,
        dailyQuota: quota,
      };
    }

    // 1. User already holds an active lease (idempotent)
    const existingLease = activeLeases.find((l) => l.userId === userId);
    if (existingLease) {
      const lastAccounted = existingLease.lastAccountedAt ?? existingLease.startedAt;
      const deltaSec = Math.ceil(Math.max(0, now - lastAccounted) / 1000);
      const updatedQuota = await addDailyUsage(ctx, userId, deltaSec, now, dailyQuotaSec);
      if (updatedQuota.remainingSec <= 0) {
        await ctx.db.delete(existingLease._id);
        await cleanupAndPromoteInternal(ctx, now, maxConcurrent, maxDurationSec, dailyQuotaSec);
        return {
          status: 'quota_exceeded' as const,
          reason: `Quota vocal Live atteint (${Math.round(updatedQuota.limitSec / 60)} min / jour).`,
          dailyQuota: updatedQuota,
        };
      }
      const nextLeaseExpiresAt = Math.min(
        existingLease.sessionExpiresAt,
        now + HEARTBEAT_GRACE_MS
      );
      await ctx.db.patch(existingLease._id, {
        lastHeartbeatAt: now,
        lastAccountedAt: now,
        leaseExpiresAt: nextLeaseExpiresAt,
      });
      return {
        status: 'granted' as const,
        dailyQuota: updatedQuota,
        lease: {
          sessionId: existingLease.sessionId,
          userId: existingLease.userId,
          language: existingLease.language,
          startedAt: existingLease.startedAt,
          lastHeartbeatAt: now,
          lastAccountedAt: now,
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
      await ctx.db.patch(entry._id, {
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
      const effectiveDurationSec = Math.max(1, Math.min(maxDurationSec, quota.remainingSec));
      const sessionExpiresAt = now + effectiveDurationSec * 1000;
      const leaseExpiresAt = Math.min(sessionExpiresAt, now + HEARTBEAT_GRACE_MS);
      const lease = {
        sessionId: makeOpaqueId('duplex', now),
        userId,
        language: args.language,
        startedAt: now,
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
        dailyQuota: quota,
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
    maxConcurrentSessions: v.optional(v.number()),
    maxDurationSec: v.optional(v.number()),
    dailyQuotaSec: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const userId = String(auth.appUser._id);
    const now = Date.now();
    const maxConcurrent = clampConcurrent(args.maxConcurrentSessions);
    const dailyQuotaSec = clampDailyQuotaSec(args.dailyQuotaSec);
    const maxDurationSec = clampDurationSec(args.maxDurationSec, dailyQuotaSec);

    // Targeted per-user index lookups avoid full 3-table OCC read-set conflicts across concurrent pollers.
    // Expired leases/queue entries and promotions are handled by releaseSlot and the 2-min cleanupExpired cron.
    const userLeases = await ctx.db
      .query('liveDuplexLeases')
      .withIndex('by_user_id', (q) => q.eq('userId', userId))
      .collect();
    const existingLease = userLeases.find(
      (l) => now < l.sessionExpiresAt && now < l.leaseExpiresAt
    );

    if (existingLease) {
      const quota = await readDailyQuota(ctx, userId, now, dailyQuotaSec);
      const nextLeaseExpiresAt = Math.min(
        existingLease.sessionExpiresAt,
        now + HEARTBEAT_GRACE_MS
      );
      await ctx.db.patch(existingLease._id, {
        lastHeartbeatAt: now,
        leaseExpiresAt: nextLeaseExpiresAt,
      });
      return {
        status: 'granted' as const,
        dailyQuota: quota,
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
        await ctx.db.delete(entry._id);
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
      await ctx.db.delete(entry._id);
      return {
        status: 'expired' as const,
        reason: `Quota vocal Live atteint (${Math.round(quota.limitSec / 60)} min / jour).`,
      };
    }

    // Throttle queue TTL patches to cut write contention by ~2x while keeping full liveness margin.
    let nextExpiresAt = entry.expiresAt;
    if (entry.expiresAt - now < QUEUE_ENTRY_TTL_MS * 0.6) {
      nextExpiresAt = now + QUEUE_ENTRY_TTL_MS;
      await ctx.db.patch(entry._id, {
        lastPolledAt: now,
        expiresAt: nextExpiresAt,
      });
    }

    const aheadEntries = await ctx.db
      .query('liveDuplexQueue')
      .withIndex('by_enqueued_at', (q) => q.lte('enqueuedAt', entry.enqueuedAt))
      .take(200);
    const activeAhead = aheadEntries.filter((q) => now < q.expiresAt);
    const position = Math.max(1, activeAhead.length);

    const boundedLeases = await ctx.db
      .query('liveDuplexLeases')
      .withIndex('by_lease_expires', (q) => q.gt('leaseExpiresAt', now))
      .take(maxConcurrent);
    const activeLeases = boundedLeases.filter((l) => now < l.sessionExpiresAt);

    return {
      status: 'queued' as const,
      queueId: entry.queueId,
      position,
      queueLength: position,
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
    maxConcurrentSessions: v.optional(v.number()),
    maxDurationSec: v.optional(v.number()),
    dailyQuotaSec: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const userId = String(auth.appUser._id);
    const now = Date.now();
    const maxConcurrent = clampConcurrent(args.maxConcurrentSessions);
    const dailyQuotaSec = clampDailyQuotaSec(args.dailyQuotaSec);
    const maxDurationSec = clampDurationSec(args.maxDurationSec, dailyQuotaSec);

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

    const lastAccounted = lease.lastAccountedAt ?? lease.startedAt;
    const effectiveEnd = Math.min(now, lease.sessionExpiresAt);
    const deltaSec = Math.ceil(Math.max(0, effectiveEnd - lastAccounted) / 1000);
    const quota = await addDailyUsage(ctx, userId, deltaSec, effectiveEnd, dailyQuotaSec);

    if (quota.remainingSec <= 0) {
      await ctx.db.delete(lease._id);
      await cleanupAndPromoteInternal(ctx, now, maxConcurrent, maxDurationSec, dailyQuotaSec);
      return {
        ok: false as const,
        code: 'QUOTA_EXCEEDED' as const,
        reason: `Quota journalier atteint (${Math.round(quota.limitSec / 60)} min / jour).`,
      };
    }

    if (now >= lease.sessionExpiresAt) {
      await ctx.db.delete(lease._id);
      await cleanupAndPromoteInternal(ctx, now, maxConcurrent, maxDurationSec, dailyQuotaSec);
      return {
        ok: false as const,
        code: 'EXPIRED' as const,
        reason: 'Durée maximale de session atteinte.',
      };
    }

    const nextLeaseExpiresAt = Math.min(lease.sessionExpiresAt, now + HEARTBEAT_GRACE_MS);
    await ctx.db.patch(lease._id, {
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
    maxConcurrentSessions: v.optional(v.number()),
    maxDurationSec: v.optional(v.number()),
    dailyQuotaSec: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const userId = String(auth.appUser._id);
    const now = Date.now();
    const maxConcurrent = clampConcurrent(args.maxConcurrentSessions);
    const dailyQuotaSec = clampDailyQuotaSec(args.dailyQuotaSec);
    const maxDurationSec = clampDurationSec(args.maxDurationSec, dailyQuotaSec);
    let released = false;

    const releaseAll = !args.sessionId && !args.queueId;

    if (args.sessionId) {
      const lease = await ctx.db
        .query('liveDuplexLeases')
        .withIndex('by_session_id', (q) => q.eq('sessionId', args.sessionId!))
        .unique();
      if (lease && lease.userId === userId) {
        const lastAccounted = lease.lastAccountedAt ?? lease.startedAt;
        const effectiveEnd = Math.min(now, lease.sessionExpiresAt, lease.leaseExpiresAt);
        const deltaSec = Math.ceil(Math.max(0, effectiveEnd - lastAccounted) / 1000);
        if (deltaSec > 0) {
          await addDailyUsage(ctx, userId, deltaSec, effectiveEnd, dailyQuotaSec);
        }
        await ctx.db.delete(lease._id);
        released = true;
      }

      const live1 = await ctx.db
        .query('liveStandardSessions')
        .withIndex('by_session_id', (q) => q.eq('sessionId', args.sessionId!))
        .unique();
      if (live1 && live1.userId === userId) {
        const effectiveEnd = Math.min(now, live1.sessionExpiresAt);
        const deltaSec = Math.ceil(Math.max(0, effectiveEnd - live1.lastAccountedAt) / 1000);
        if (deltaSec > 0) {
          await addDailyUsage(ctx, userId, deltaSec, effectiveEnd, dailyQuotaSec);
        }
        await ctx.db.delete(live1._id);
        released = true;
      }
    } else if (releaseAll) {
      const userLeases = await ctx.db
        .query('liveDuplexLeases')
        .withIndex('by_user_id', (q) => q.eq('userId', userId))
        .collect();
      for (const lease of userLeases) {
        const lastAccounted = lease.lastAccountedAt ?? lease.startedAt;
        const effectiveEnd = Math.min(now, lease.sessionExpiresAt, lease.leaseExpiresAt);
        const deltaSec = Math.ceil(Math.max(0, effectiveEnd - lastAccounted) / 1000);
        if (deltaSec > 0) {
          await addDailyUsage(ctx, userId, deltaSec, effectiveEnd, dailyQuotaSec);
        }
        await ctx.db.delete(lease._id);
        released = true;
      }

      const userLive1 = await ctx.db
        .query('liveStandardSessions')
        .withIndex('by_user_id', (q) => q.eq('userId', userId))
        .collect();
      for (const live1 of userLive1) {
        const effectiveEnd = Math.min(now, live1.sessionExpiresAt);
        const deltaSec = Math.ceil(Math.max(0, effectiveEnd - live1.lastAccountedAt) / 1000);
        if (deltaSec > 0) {
          await addDailyUsage(ctx, userId, deltaSec, effectiveEnd, dailyQuotaSec);
        }
        await ctx.db.delete(live1._id);
        released = true;
      }
    }

    if (args.queueId || releaseAll) {
      const userQueueEntries = await ctx.db
        .query('liveDuplexQueue')
        .withIndex('by_user_id', (q) => q.eq('userId', userId))
        .collect();
      for (const entry of userQueueEntries) {
        if (!args.queueId || entry.queueId === args.queueId) {
          await ctx.db.delete(entry._id);
          released = true;
        }
      }
    }

    await cleanupAndPromoteInternal(ctx, now, maxConcurrent, maxDurationSec, dailyQuotaSec);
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

    const leases = await ctx.db.query('liveDuplexLeases').collect();
    const activeLeases = leases.filter(
      (l) => now < l.sessionExpiresAt && now < l.leaseExpiresAt
    );

    const queue = await ctx.db
      .query('liveDuplexQueue')
      .withIndex('by_enqueued_at')
      .order('asc')
      .collect();
    const activeQueue = queue.filter((q) => now < q.expiresAt);

    const myLease = activeLeases.find((l) => l.userId === userId) ?? null;
    const myQueueIdx = activeQueue.findIndex((q) => q.userId === userId);
    const dailyQuota = await readDailyQuota(ctx, userId, now, DEFAULT_DAILY_QUOTA_SEC);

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

export const getLiveConfig = query({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query('liveConfig')
      .withIndex('by_key', (q) => q.eq('key', 'default'))
      .unique();
    if (!row) return null;
    return {
      duplexEnabled: row.duplexEnabled,
      maxConcurrentSessions: row.maxConcurrentSessions,
      dailyQuotaSec: row.dailyQuotaSec,
      maxDurationSec: row.maxDurationSec,
      duplexUpstreamModel: row.duplexUpstreamModel,
      standardUpstreamModel: row.standardUpstreamModel,
      updatedAt: row.updatedAt,
      updatedBy: row.updatedBy,
    };
  },
});

export const updateLiveConfig = mutation({
  args: {
    duplexEnabled: v.boolean(),
    maxConcurrentSessions: v.number(),
    dailyQuotaSec: v.number(),
    maxDurationSec: v.number(),
    duplexUpstreamModel: v.string(),
    standardUpstreamModel: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    if (!isAdminRole(auth.role)) {
      throwAppError('FORBIDDEN', 'Réservé aux administrateurs.');
    }

    const maxConcurrentSessions = clampConcurrent(args.maxConcurrentSessions);
    const dailyQuotaSec = clampDailyQuotaSec(args.dailyQuotaSec);
    const maxDurationSec = clampDurationSec(args.maxDurationSec, dailyQuotaSec);
    const duplexUpstreamModel =
      args.duplexUpstreamModel.trim().slice(0, 100) || 'gemini-live-duplex-1';
    const standardUpstreamModel =
      args.standardUpstreamModel.trim().slice(0, 100) || 'gemini-live-1';
    const now = Date.now();

    const existing = await ctx.db
      .query('liveConfig')
      .withIndex('by_key', (q) => q.eq('key', 'default'))
      .unique();

    const doc = {
      key: 'default' as const,
      duplexEnabled: args.duplexEnabled,
      maxConcurrentSessions,
      dailyQuotaSec,
      maxDurationSec,
      duplexUpstreamModel,
      standardUpstreamModel,
      updatedAt: now,
      updatedBy: auth.name,
    };

    if (existing) {
      await ctx.db.patch(existing._id, doc);
    } else {
      await ctx.db.insert('liveConfig', doc);
    }

    return {
      duplexEnabled: doc.duplexEnabled,
      maxConcurrentSessions: doc.maxConcurrentSessions,
      dailyQuotaSec: doc.dailyQuotaSec,
      maxDurationSec: doc.maxDurationSec,
      duplexUpstreamModel: doc.duplexUpstreamModel,
      standardUpstreamModel: doc.standardUpstreamModel,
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
    const leases = await ctx.db.query('liveDuplexLeases').collect();
    const activeDuplexLeases = leases.filter(
      (l) => now < l.sessionExpiresAt && now < l.leaseExpiresAt
    ).length;
    const queue = await ctx.db.query('liveDuplexQueue').collect();
    const queueLength = queue.filter((q) => now < q.expiresAt).length;
    return { activeDuplexLeases, queueLength };
  },
});

export const cleanupExpired = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const envMax = Number.parseInt(
      process.env.DUPLEX_MAX_CONCURRENT_SESSIONS ?? '',
      10
    );
    const envDaily = Number.parseInt(process.env.LIVE_DAILY_QUOTA_SEC ?? '', 10);
    const envDuration = Number.parseInt(
      process.env.DUPLEX_MAX_DURATION_SEC ?? '',
      10
    );
    const dailyQuotaSec = clampDailyQuotaSec(
      Number.isFinite(envDaily) ? envDaily : undefined
    );
    await cleanupAndPromoteInternal(
      ctx,
      now,
      clampConcurrent(Number.isFinite(envMax) ? envMax : undefined),
      clampDurationSec(Number.isFinite(envDuration) ? envDuration : undefined, dailyQuotaSec),
      dailyQuotaSec
    );
  },
});
