import crypto from 'node:crypto';
import {
  DEFAULT_DUPLEX_MAX_CONCURRENT_SESSIONS,
  DEFAULT_DUPLEX_MAX_DURATION_SEC,
  DEFAULT_LIVE_DAILY_QUOTA_SEC,
  LIVE_HEARTBEAT_GRACE_SEC,
  LIVE_HEARTBEAT_INTERVAL_SEC,
  LIVE_MODELS,
  LIVE_QUEUE_ENTRY_TTL_SEC,
  LIVE_QUEUE_POLL_INTERVAL_SEC,
  type LiveDailyQuotaSummary,
} from './types';

export interface DuplexLeaseRecord {
  sessionId: string;
  userId: string;
  language: string;
  startedAt: number;
  lastHeartbeatAt: number;
  lastAccountedAt: number;
  leaseExpiresAt: number;
  sessionExpiresAt: number;
  maxDurationSec: number;
  promotedFromQueue: boolean;
  claimedAt?: number;
}

export interface Live1SessionRecord {
  sessionId: string;
  userId: string;
  language: string;
  startedAt: number;
  lastAccountedAt: number;
  leaseExpiresAt: number;
  sessionExpiresAt: number;
  maxDurationSec: number;
}

export interface DuplexQueueRecord {
  queueId: string;
  userId: string;
  language: string;
  enqueuedAt: number;
  lastPolledAt: number;
  expiresAt: number;
}

export interface SchedulerConfig {
  maxConcurrentSessions: number;
  maxConcurrentLive1Sessions?: number;
  maxDurationSec: number;
  dailyQuotaSec: number;
  heartbeatGraceSec: number;
  queueEntryTtlSec: number;
}

export type SchedulerRequestResult =
  | {
      status: 'granted';
      lease: DuplexLeaseRecord;
      dailyQuota: LiveDailyQuotaSummary;
    }
  | {
      status: 'queued';
      entry: DuplexQueueRecord;
      position: number;
      queueLength: number;
      estimatedWaitSec: number;
      dailyQuota: LiveDailyQuotaSummary;
    }
  | {
      status: 'quota_exceeded';
      reason: string;
      dailyQuota: LiveDailyQuotaSummary;
    };

export type SchedulerPollResult =
  | {
      status: 'granted';
      lease: DuplexLeaseRecord;
      dailyQuota: LiveDailyQuotaSummary;
    }
  | {
      status: 'queued';
      entry: DuplexQueueRecord;
      position: number;
      queueLength: number;
      estimatedWaitSec: number;
      dailyQuota: LiveDailyQuotaSummary;
    }
  | {
      status: 'expired' | 'not_found';
      reason: string;
    };

export type SchedulerHeartbeatResult =
  | {
      ok: true;
      lease: DuplexLeaseRecord;
      remainingSec: number;
      dailyQuota: LiveDailyQuotaSummary;
    }
  | {
      ok: false;
      code: 'NOT_FOUND' | 'FORBIDDEN' | 'EXPIRED' | 'QUOTA_EXCEEDED';
      reason: string;
      dailyQuota?: LiveDailyQuotaSummary;
    };

export function getLiveDateKey(now: number = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

const DEFAULT_LIVE1_MAX_CONCURRENT_SESSIONS = 10;

export function readSchedulerConfigFromEnv(): SchedulerConfig {
  const parsedMax = Number.parseInt(
    process.env.DUPLEX_MAX_CONCURRENT_SESSIONS ?? '',
    10
  );
  const parsedMaxLive1 = Number.parseInt(
    process.env.LIVE1_MAX_CONCURRENT_SESSIONS ?? '',
    10
  );
  const parsedDailyQuota = Number.parseInt(
    process.env.LIVE_DAILY_QUOTA_SEC ?? '',
    10
  );
  const parsedDuration = Number.parseInt(
    process.env.DUPLEX_MAX_DURATION_SEC ?? '',
    10
  );

  const maxConcurrentSessions =
    Number.isFinite(parsedMax) && parsedMax >= 1 && parsedMax <= 100
      ? parsedMax
      : DEFAULT_DUPLEX_MAX_CONCURRENT_SESSIONS;

  const maxConcurrentLive1Sessions =
    Number.isFinite(parsedMaxLive1) && parsedMaxLive1 >= 1 && parsedMaxLive1 <= 200
      ? parsedMaxLive1
      : Math.max(DEFAULT_LIVE1_MAX_CONCURRENT_SESSIONS, maxConcurrentSessions);

  const dailyQuotaSec =
    Number.isFinite(parsedDailyQuota) && parsedDailyQuota >= 60 && parsedDailyQuota <= 86400
      ? parsedDailyQuota
      : DEFAULT_LIVE_DAILY_QUOTA_SEC;

  const rawMaxDuration =
    Number.isFinite(parsedDuration) && parsedDuration >= 60 && parsedDuration <= 3600
      ? parsedDuration
      : DEFAULT_DUPLEX_MAX_DURATION_SEC;

  const maxDurationSec = Math.min(rawMaxDuration, dailyQuotaSec);

  return {
    maxConcurrentSessions,
    maxConcurrentLive1Sessions,
    maxDurationSec,
    dailyQuotaSec,
    heartbeatGraceSec: LIVE_HEARTBEAT_GRACE_SEC,
    queueEntryTtlSec: LIVE_QUEUE_ENTRY_TTL_SEC,
  };
}

function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(12).toString('hex')}`;
}

/**
 * In-process atomic lease + FIFO queue + daily 9-min quota scheduler.
 * Used directly in local dev / unit tests, and mirrored by Convex mutations in production.
 */
export class InMemoryLiveScheduler {
  private readonly leases = new Map<string, DuplexLeaseRecord>();
  private readonly live1Sessions = new Map<string, Live1SessionRecord>();
  private readonly queue: DuplexQueueRecord[] = [];
  private readonly dailyUsageSec = new Map<string, number>();
  private readonly getConfig: () => SchedulerConfig;

  constructor(config?: Partial<SchedulerConfig> | (() => SchedulerConfig)) {
    if (typeof config === 'function') {
      this.getConfig = config;
    } else {
      const merged: SchedulerConfig = {
        ...readSchedulerConfigFromEnv(),
        ...(config ?? {}),
      };
      merged.maxDurationSec = Math.min(merged.maxDurationSec, merged.dailyQuotaSec);
      this.getConfig = () => merged;
    }
  }

  private usageKey(userId: string, now: number): string {
    return `${userId}:${getLiveDateKey(now)}`;
  }

  public getDailyQuota(userId: string, now: number = Date.now()): LiveDailyQuotaSummary {
    const cfg = this.getConfig();
    const dateKey = getLiveDateKey(now);
    const usedSec = Math.min(
      cfg.dailyQuotaSec,
      Math.max(0, Math.round(this.dailyUsageSec.get(`${userId}:${dateKey}`) ?? 0))
    );
    return {
      dateKey,
      limitSec: cfg.dailyQuotaSec,
      usedSec,
      remainingSec: Math.max(0, cfg.dailyQuotaSec - usedSec),
    };
  }

  private addDailyUsage(userId: string, deltaSec: number, now: number): LiveDailyQuotaSummary {
    const cfg = this.getConfig();
    const key = this.usageKey(userId, now);
    const prev = this.dailyUsageSec.get(key) ?? 0;
    const next = Math.min(cfg.dailyQuotaSec, prev + Math.max(0, Math.ceil(deltaSec)));
    this.dailyUsageSec.set(key, next);
    return this.getDailyQuota(userId, now);
  }

  private resolveLive1ConcurrencyCap(cfg: SchedulerConfig): number {
    if (
      typeof cfg.maxConcurrentLive1Sessions === 'number' &&
      Number.isFinite(cfg.maxConcurrentLive1Sessions)
    ) {
      return Math.max(1, Math.min(200, Math.floor(cfg.maxConcurrentLive1Sessions)));
    }
    return Math.max(DEFAULT_LIVE1_MAX_CONCURRENT_SESSIONS, cfg.maxConcurrentSessions);
  }

  private isUnclaimedPromotedLease(lease: DuplexLeaseRecord): boolean {
    return lease.promotedFromQueue && lease.claimedAt === undefined;
  }

  private settleLeaseUsage(lease: DuplexLeaseRecord, effectiveEndMs: number): LiveDailyQuotaSummary {
    if (this.isUnclaimedPromotedLease(lease)) {
      return this.getDailyQuota(lease.userId, effectiveEndMs);
    }
    const clampedEnd = Math.min(effectiveEndMs, lease.sessionExpiresAt, lease.leaseExpiresAt);
    const elapsedMs = Math.max(0, clampedEnd - lease.lastAccountedAt);
    const deltaSec = Math.ceil(elapsedMs / 1000);
    lease.lastAccountedAt = Math.max(lease.lastAccountedAt, clampedEnd);
    return this.addDailyUsage(lease.userId, deltaSec, clampedEnd);
  }

  private settleLive1Usage(session: Live1SessionRecord, effectiveEndMs: number): LiveDailyQuotaSummary {
    const clampedEnd = Math.min(effectiveEndMs, session.sessionExpiresAt, session.leaseExpiresAt);
    const elapsedMs = Math.max(0, clampedEnd - session.lastAccountedAt);
    const deltaSec = Math.ceil(elapsedMs / 1000);
    session.lastAccountedAt = Math.max(session.lastAccountedAt, clampedEnd);
    return this.addDailyUsage(session.userId, deltaSec, clampedEnd);
  }

  private evictUserActiveSessions(
    userId: string,
    now: number,
    options: { evictDuplex?: boolean; evictLive1?: boolean }
  ): { evictedDuplex: boolean; evictedLive1: boolean } {
    let evictedDuplex = false;
    let evictedLive1 = false;

    if (options.evictLive1) {
      for (const [sid, session] of this.live1Sessions.entries()) {
        if (session.userId === userId) {
          this.settleLive1Usage(session, now);
          this.live1Sessions.delete(sid);
          evictedLive1 = true;
        }
      }
    }

    if (options.evictDuplex) {
      for (const [sid, lease] of this.leases.entries()) {
        if (lease.userId === userId) {
          this.settleLeaseUsage(lease, now);
          this.leases.delete(sid);
          evictedDuplex = true;
        }
      }
    }

    return { evictedDuplex, evictedLive1 };
  }

  /**
   * Evicts expired leases (TTL or missed heartbeat) and stale queue entries,
   * settles their consumed seconds against the 9-min daily quota,
   * then promotes active FIFO candidates into newly freed slots.
   */
  public cleanupAndPromote(now: number = Date.now()): {
    evictedLeases: number;
    evictedQueue: number;
    promotedSessionIds: string[];
  } {
    const cfg = this.getConfig();
    let evictedLeases = 0;
    let evictedQueue = 0;
    const promotedSessionIds: string[] = [];

    for (const [sessionId, lease] of this.leases.entries()) {
      if (now >= lease.sessionExpiresAt || now >= lease.leaseExpiresAt) {
        this.settleLeaseUsage(lease, now);
        this.leases.delete(sessionId);
        evictedLeases += 1;
      }
    }

    for (const [sessionId, s] of this.live1Sessions.entries()) {
      if (now >= s.sessionExpiresAt || now >= s.leaseExpiresAt) {
        this.settleLive1Usage(s, now);
        this.live1Sessions.delete(sessionId);
      }
    }

    for (let i = this.queue.length - 1; i >= 0; i -= 1) {
      if (now >= this.queue[i].expiresAt) {
        this.queue.splice(i, 1);
        evictedQueue += 1;
      }
    }

    while (this.leases.size < cfg.maxConcurrentSessions && this.queue.length > 0) {
      const next = this.queue.shift();
      if (!next) break;
      if (this.findLeaseByUser(next.userId)) continue;

      const quota = this.getDailyQuota(next.userId, now);
      if (quota.remainingSec <= 0) continue;

      const lease = this.createLease({
        userId: next.userId,
        language: next.language,
        now,
        cfg,
        remainingDailySec: quota.remainingSec,
        promotedFromQueue: true,
      });
      this.leases.set(lease.sessionId, lease);
      promotedSessionIds.push(lease.sessionId);
    }

    return { evictedLeases, evictedQueue, promotedSessionIds };
  }

  private createLease(params: {
    userId: string;
    language: string;
    now: number;
    cfg: SchedulerConfig;
    remainingDailySec: number;
    promotedFromQueue: boolean;
  }): DuplexLeaseRecord {
    const { userId, language, now, cfg, remainingDailySec, promotedFromQueue } = params;
    const effectiveDurationSec = Math.max(1, Math.min(cfg.maxDurationSec, remainingDailySec));
    const sessionExpiresAt = now + effectiveDurationSec * 1000;
    const initialGraceSec = promotedFromQueue
      ? Math.min(cfg.queueEntryTtlSec, cfg.heartbeatGraceSec)
      : cfg.heartbeatGraceSec;
    const leaseExpiresAt = Math.min(sessionExpiresAt, now + initialGraceSec * 1000);

    return {
      sessionId: generateId('duplex'),
      userId,
      language,
      startedAt: now,
      lastHeartbeatAt: now,
      lastAccountedAt: now,
      leaseExpiresAt,
      sessionExpiresAt,
      maxDurationSec: effectiveDurationSec,
      promotedFromQueue,
      ...(promotedFromQueue ? {} : { claimedAt: now }),
    };
  }

  private findLeaseByUser(userId: string): DuplexLeaseRecord | null {
    for (const lease of this.leases.values()) {
      if (lease.userId === userId) return lease;
    }
    return null;
  }

  private computeEstimatedWaitSec(position: number, now: number, cfg: SchedulerConfig): number {
    const activeLeases = Array.from(this.leases.values()).sort(
      (a, b) => a.sessionExpiresAt - b.sessionExpiresAt
    );
    if (activeLeases.length === 0) return LIVE_QUEUE_POLL_INTERVAL_SEC;

    const earliestRemaining = Math.max(
      15,
      Math.ceil((activeLeases[0].sessionExpiresAt - now) / 1000)
    );
    const waveIndex = Math.floor(Math.max(0, position - 1) / cfg.maxConcurrentSessions);
    const avgTurnSec = Math.round(cfg.maxDurationSec * 0.5);
    return Math.min(3600, earliestRemaining + waveIndex * avgTurnSec);
  }

  /**
   * Starts a tracked `gemini-live-1` session capped by the user's remaining 9-min daily quota
   * and the global Live-1 concurrency cap. Enforces 1 active session per user (Live-1 + Duplex).
   */
  public startLive1Session(
    userId: string,
    language: string,
    now: number = Date.now()
  ):
    | { ok: true; session: Live1SessionRecord; dailyQuota: LiveDailyQuotaSummary }
    | {
        ok: false;
        code?: 'QUOTA_EXCEEDED' | 'CONCURRENCY_LIMIT';
        reason: string;
        dailyQuota: LiveDailyQuotaSummary;
      } {
    this.cleanupAndPromote(now);

    const { evictedDuplex } = this.evictUserActiveSessions(userId, now, {
      evictDuplex: true,
      evictLive1: true,
    });
    if (evictedDuplex) {
      this.cleanupAndPromote(now);
    }

    const quota = this.getDailyQuota(userId, now);
    if (quota.remainingSec <= 0) {
      return {
        ok: false,
        code: 'QUOTA_EXCEEDED',
        reason: `Quota vocal Live atteint (${Math.round(quota.limitSec / 60)} min / jour). Revenez demain ou utilisez le Tuteur IA texte.`,
        dailyQuota: quota,
      };
    }

    const cfg = this.getConfig();
    const maxConcurrentLive1 = this.resolveLive1ConcurrencyCap(cfg);
    if (this.live1Sessions.size >= maxConcurrentLive1) {
      return {
        ok: false,
        code: 'CONCURRENCY_LIMIT',
        reason:
          'Trop de sessions vocales Live sont actuellement actives. Réessayez dans quelques instants.',
        dailyQuota: quota,
      };
    }

    const effectiveDurationSec = Math.max(1, Math.min(cfg.maxDurationSec, quota.remainingSec));
    const sessionExpiresAt = now + effectiveDurationSec * 1000;
    const leaseExpiresAt = Math.min(sessionExpiresAt, now + cfg.heartbeatGraceSec * 1000);
    const session: Live1SessionRecord = {
      sessionId: generateId('live1'),
      userId,
      language,
      startedAt: now,
      lastAccountedAt: now,
      leaseExpiresAt,
      sessionExpiresAt,
      maxDurationSec: effectiveDurationSec,
    };
    this.live1Sessions.set(session.sessionId, session);
    return { ok: true, session: { ...session }, dailyQuota: quota };
  }

  public heartbeatLive1(
    userId: string,
    sessionId: string,
    now: number = Date.now()
  ):
    | {
        ok: true;
        remainingSec: number;
        leaseExpiresAt: number;
        sessionExpiresAt: number;
        dailyQuota: LiveDailyQuotaSummary;
      }
    | { ok: false; code: 'FORBIDDEN' | 'EXPIRED' | 'QUOTA_EXCEEDED'; reason: string } {
    this.cleanupAndPromote(now);
    const session = this.live1Sessions.get(sessionId);
    if (!session) {
      return { ok: false, code: 'EXPIRED', reason: 'La session Live 1 a expiré.' };
    }
    if (session.userId !== userId) {
      return { ok: false, code: 'FORBIDDEN', reason: 'Session appartenant à un autre utilisateur.' };
    }

    const quota = this.settleLive1Usage(session, now);
    if (quota.remainingSec <= 0) {
      this.live1Sessions.delete(sessionId);
      return {
        ok: false,
        code: 'QUOTA_EXCEEDED',
        reason: `Quota journalier atteint (${Math.round(quota.limitSec / 60)} min / jour).`,
      };
    }
    if (now >= session.sessionExpiresAt || now >= session.leaseExpiresAt) {
      this.live1Sessions.delete(sessionId);
      return {
        ok: false,
        code: 'EXPIRED',
        reason: 'La session Live 1 a expiré.',
      };
    }

    const cfg = this.getConfig();
    session.leaseExpiresAt = Math.min(session.sessionExpiresAt, now + cfg.heartbeatGraceSec * 1000);

    const remainingSec = Math.min(
      quota.remainingSec,
      Math.max(0, Math.ceil((session.sessionExpiresAt - now) / 1000))
    );
    return {
      ok: true,
      remainingSec,
      leaseExpiresAt: session.leaseExpiresAt,
      sessionExpiresAt: now + remainingSec * 1000,
      dailyQuota: quota,
    };
  }

  public requestSlot(
    userId: string,
    language: string,
    now: number = Date.now()
  ): SchedulerRequestResult {
    const cfg = this.getConfig();
    this.cleanupAndPromote(now);

    const quota = this.getDailyQuota(userId, now);
    if (quota.remainingSec <= 0) {
      return {
        status: 'quota_exceeded',
        reason: `Quota vocal Live atteint (${Math.round(quota.limitSec / 60)} min / jour). Revenez demain ou continuez avec le Tuteur IA texte.`,
        dailyQuota: quota,
      };
    }

    // 1. Idempotent: user already holds an active Duplex lease
    const existingLease = this.findLeaseByUser(userId);
    if (existingLease) {
      this.evictUserActiveSessions(userId, now, { evictLive1: true });
      if (this.isUnclaimedPromotedLease(existingLease)) {
        const freshQuota = this.getDailyQuota(userId, now);
        if (freshQuota.remainingSec <= 0) {
          this.leases.delete(existingLease.sessionId);
          this.cleanupAndPromote(now);
          return {
            status: 'quota_exceeded',
            reason: `Quota vocal Live atteint (${Math.round(freshQuota.limitSec / 60)} min / jour).`,
            dailyQuota: freshQuota,
          };
        }
        const effectiveDurationSec = Math.max(
          1,
          Math.min(cfg.maxDurationSec, freshQuota.remainingSec)
        );
        existingLease.startedAt = now;
        existingLease.claimedAt = now;
        existingLease.lastHeartbeatAt = now;
        existingLease.lastAccountedAt = now;
        existingLease.maxDurationSec = effectiveDurationSec;
        existingLease.sessionExpiresAt = now + effectiveDurationSec * 1000;
        existingLease.leaseExpiresAt = Math.min(
          existingLease.sessionExpiresAt,
          now + cfg.heartbeatGraceSec * 1000
        );
        return { status: 'granted', lease: { ...existingLease }, dailyQuota: freshQuota };
      }

      const updatedQuota = this.settleLeaseUsage(existingLease, now);
      if (updatedQuota.remainingSec <= 0) {
        this.leases.delete(existingLease.sessionId);
        this.cleanupAndPromote(now);
        return {
          status: 'quota_exceeded',
          reason: `Quota vocal Live atteint (${Math.round(updatedQuota.limitSec / 60)} min / jour).`,
          dailyQuota: updatedQuota,
        };
      }
      existingLease.lastHeartbeatAt = now;
      existingLease.leaseExpiresAt = Math.min(
        existingLease.sessionExpiresAt,
        now + cfg.heartbeatGraceSec * 1000
      );
      return { status: 'granted', lease: { ...existingLease }, dailyQuota: updatedQuota };
    }

    // 2. Idempotent: user is already waiting in FIFO queue
    const existingQueueIdx = this.queue.findIndex((q) => q.userId === userId);
    if (existingQueueIdx >= 0) {
      const entry = this.queue[existingQueueIdx];
      entry.lastPolledAt = now;
      entry.expiresAt = now + cfg.queueEntryTtlSec * 1000;
      const position = existingQueueIdx + 1;
      return {
        status: 'queued',
        entry: { ...entry },
        position,
        queueLength: this.queue.length,
        estimatedWaitSec: this.computeEstimatedWaitSec(position, now, cfg),
        dailyQuota: quota,
      };
    }

    // 3. Slot immediately available and no one waiting ahead
    if (this.leases.size < cfg.maxConcurrentSessions && this.queue.length === 0) {
      this.evictUserActiveSessions(userId, now, { evictLive1: true });
      const freshQuota = this.getDailyQuota(userId, now);
      if (freshQuota.remainingSec <= 0) {
        return {
          status: 'quota_exceeded',
          reason: `Quota vocal Live atteint (${Math.round(freshQuota.limitSec / 60)} min / jour). Revenez demain ou continuez avec le Tuteur IA texte.`,
          dailyQuota: freshQuota,
        };
      }
      const lease = this.createLease({
        userId,
        language,
        now,
        cfg,
        remainingDailySec: freshQuota.remainingSec,
        promotedFromQueue: false,
      });
      this.leases.set(lease.sessionId, lease);
      return { status: 'granted', lease: { ...lease }, dailyQuota: freshQuota };
    }

    // 4. Enqueue FIFO
    const entry: DuplexQueueRecord = {
      queueId: generateId('q'),
      userId,
      language,
      enqueuedAt: now,
      lastPolledAt: now,
      expiresAt: now + cfg.queueEntryTtlSec * 1000,
    };
    this.queue.push(entry);
    const position = this.queue.length;

    return {
      status: 'queued',
      entry: { ...entry },
      position,
      queueLength: this.queue.length,
      estimatedWaitSec: this.computeEstimatedWaitSec(position, now, cfg),
      dailyQuota: quota,
    };
  }

  public pollQueue(
    userId: string,
    queueId?: string,
    now: number = Date.now()
  ): SchedulerPollResult {
    const cfg = this.getConfig();
    this.cleanupAndPromote(now);

    const existingLease = this.findLeaseByUser(userId);
    if (existingLease) {
      this.evictUserActiveSessions(userId, now, { evictLive1: true });
      const freshQuota = this.getDailyQuota(userId, now);
      if (this.isUnclaimedPromotedLease(existingLease)) {
        if (freshQuota.remainingSec <= 0) {
          this.leases.delete(existingLease.sessionId);
          this.cleanupAndPromote(now);
          return {
            status: 'expired',
            reason: `Quota vocal Live atteint (${Math.round(freshQuota.limitSec / 60)} min / jour).`,
          };
        }
        const effectiveDurationSec = Math.max(
          1,
          Math.min(cfg.maxDurationSec, freshQuota.remainingSec)
        );
        existingLease.startedAt = now;
        existingLease.claimedAt = now;
        existingLease.lastHeartbeatAt = now;
        existingLease.lastAccountedAt = now;
        existingLease.maxDurationSec = effectiveDurationSec;
        existingLease.sessionExpiresAt = now + effectiveDurationSec * 1000;
        existingLease.leaseExpiresAt = Math.min(
          existingLease.sessionExpiresAt,
          now + cfg.heartbeatGraceSec * 1000
        );
      } else {
        existingLease.lastHeartbeatAt = now;
        existingLease.leaseExpiresAt = Math.min(
          existingLease.sessionExpiresAt,
          now + cfg.heartbeatGraceSec * 1000
        );
      }
      return {
        status: 'granted',
        lease: { ...existingLease },
        dailyQuota: freshQuota,
      };
    }

    const idx = this.queue.findIndex(
      (q) => q.userId === userId && (!queueId || q.queueId === queueId)
    );
    if (idx < 0) {
      return {
        status: queueId ? 'expired' : 'not_found',
        reason: queueId
          ? 'Votre place en file d’attente a expiré ou a été libérée.'
          : 'Aucune demande en file d’attente active.',
      };
    }

    const quota = this.getDailyQuota(userId, now);
    if (quota.remainingSec <= 0) {
      this.queue.splice(idx, 1);
      return {
        status: 'expired',
        reason: `Quota vocal Live atteint (${Math.round(quota.limitSec / 60)} min / jour).`,
      };
    }

    const entry = this.queue[idx];
    entry.lastPolledAt = now;
    entry.expiresAt = now + cfg.queueEntryTtlSec * 1000;
    const position = idx + 1;

    return {
      status: 'queued',
      entry: { ...entry },
      position,
      queueLength: this.queue.length,
      estimatedWaitSec: this.computeEstimatedWaitSec(position, now, cfg),
      dailyQuota: quota,
    };
  }

  public heartbeat(
    userId: string,
    sessionId: string,
    now: number = Date.now()
  ): SchedulerHeartbeatResult {
    const cfg = this.getConfig();
    this.cleanupAndPromote(now);

    const lease = this.leases.get(sessionId);
    if (!lease) {
      return {
        ok: false,
        code: 'EXPIRED',
        reason: 'La session Duplex a expiré ou a déjà été fermée.',
      };
    }

    if (lease.userId !== userId) {
      return {
        ok: false,
        code: 'FORBIDDEN',
        reason: 'Vous ne pouvez pas prolonger la session d’un autre utilisateur.',
      };
    }

    if (this.isUnclaimedPromotedLease(lease)) {
      lease.claimedAt = now;
      lease.lastAccountedAt = now;
    }

    const quota = this.settleLeaseUsage(lease, now);
    if (quota.remainingSec <= 0) {
      this.leases.delete(sessionId);
      this.cleanupAndPromote(now);
      return {
        ok: false,
        code: 'QUOTA_EXCEEDED',
        reason: `Quota journalier atteint (${Math.round(quota.limitSec / 60)} min / jour).`,
        dailyQuota: quota,
      };
    }

    if (now >= lease.sessionExpiresAt) {
      this.leases.delete(sessionId);
      this.cleanupAndPromote(now);
      return {
        ok: false,
        code: 'EXPIRED',
        reason: 'Durée maximale de session atteinte.',
        dailyQuota: quota,
      };
    }

    lease.lastHeartbeatAt = now;
    lease.leaseExpiresAt = Math.min(
      lease.sessionExpiresAt,
      now + cfg.heartbeatGraceSec * 1000
    );

    const remainingSec = Math.min(
      quota.remainingSec,
      Math.max(0, Math.ceil((lease.sessionExpiresAt - now) / 1000))
    );
    return {
      ok: true,
      lease: { ...lease },
      remainingSec,
      dailyQuota: quota,
    };
  }

  public release(
    userId: string,
    params: { sessionId?: string; queueId?: string },
    now: number = Date.now()
  ): { released: boolean; promotedSessionIds: string[]; dailyQuota: LiveDailyQuotaSummary } {
    let released = false;
    const releaseAll = !params.sessionId && !params.queueId;

    if (params.sessionId) {
      const lease = this.leases.get(params.sessionId);
      if (lease && lease.userId === userId) {
        this.settleLeaseUsage(lease, now);
        this.leases.delete(params.sessionId);
        released = true;
      }
      const live1 = this.live1Sessions.get(params.sessionId);
      if (live1 && live1.userId === userId) {
        this.settleLive1Usage(live1, now);
        this.live1Sessions.delete(params.sessionId);
        released = true;
      }
    } else if (releaseAll) {
      const existingLease = this.findLeaseByUser(userId);
      if (existingLease) {
        this.settleLeaseUsage(existingLease, now);
        this.leases.delete(existingLease.sessionId);
        released = true;
      }
      for (const [sid, live1] of this.live1Sessions.entries()) {
        if (live1.userId === userId) {
          this.settleLive1Usage(live1, now);
          this.live1Sessions.delete(sid);
          released = true;
        }
      }
    }

    if (params.queueId || releaseAll) {
      for (let i = this.queue.length - 1; i >= 0; i -= 1) {
        const entry = this.queue[i];
        if (entry.userId === userId && (!params.queueId || entry.queueId === params.queueId)) {
          this.queue.splice(i, 1);
          released = true;
        }
      }
    }

    const { promotedSessionIds } = this.cleanupAndPromote(now);
    return {
      released,
      promotedSessionIds,
      dailyQuota: this.getDailyQuota(userId, now),
    };
  }

  public getStats(now: number = Date.now()): {
    activeLeases: number;
    activeLive1Sessions: number;
    queueLength: number;
    maxConcurrentSessions: number;
    dailyQuotaSec: number;
    model: typeof LIVE_MODELS.DUPLEX;
    heartbeatIntervalSec: number;
  } {
    this.cleanupAndPromote(now);
    const cfg = this.getConfig();
    return {
      activeLeases: this.leases.size,
      activeLive1Sessions: this.live1Sessions.size,
      queueLength: this.queue.length,
      maxConcurrentSessions: cfg.maxConcurrentSessions,
      dailyQuotaSec: cfg.dailyQuotaSec,
      model: LIVE_MODELS.DUPLEX,
      heartbeatIntervalSec: LIVE_HEARTBEAT_INTERVAL_SEC,
    };
  }
}

const globalForLiveScheduler = globalThis as unknown as {
  __learnityLiveScheduler?: InMemoryLiveScheduler;
  __learnityLiveConfigOverride?: Partial<SchedulerConfig> | null;
};

export function setInMemoryLiveConfigOverride(
  override: Partial<SchedulerConfig> | null
): void {
  globalForLiveScheduler.__learnityLiveConfigOverride = override;
}

export function getInMemoryLiveScheduler(): InMemoryLiveScheduler {
  if (!globalForLiveScheduler.__learnityLiveScheduler) {
    globalForLiveScheduler.__learnityLiveScheduler = new InMemoryLiveScheduler(() => {
      const base = readSchedulerConfigFromEnv();
      const override = globalForLiveScheduler.__learnityLiveConfigOverride;
      if (!override) return base;
      const dailyQuotaSec = override.dailyQuotaSec ?? base.dailyQuotaSec;
      const maxDurationSec = Math.min(
        override.maxDurationSec ?? base.maxDurationSec,
        dailyQuotaSec
      );
      return {
        ...base,
        ...override,
        dailyQuotaSec,
        maxDurationSec,
      };
    });
  }
  return globalForLiveScheduler.__learnityLiveScheduler;
}
