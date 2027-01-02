import type { NextRequest } from 'next/server';

interface BucketEntry {
  timestamps: number[];
}

const MAX_KEYS = 4_000;
const EXPIRED_SWEEP_BUDGET = 32;

const globalForRateLimit = globalThis as unknown as {
  __learnityRateLimits?: Map<string, BucketEntry>;
};

function getBuckets(): Map<string, BucketEntry> {
  if (!globalForRateLimit.__learnityRateLimits) {
    globalForRateLimit.__learnityRateLimits = new Map();
  }
  return globalForRateLimit.__learnityRateLimits;
}

export function getClientIp(req: NextRequest): string {
  const vercelXff = req.headers.get('x-vercel-forwarded-for');
  if (vercelXff) {
    const first = vercelXff.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }

  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);

  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp.slice(0, 64);

  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }

  return 'unknown';
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * In-memory sliding-window rate limiter with strict O(1) bounded LRU key storage.
 */
export function checkRateLimit(
  key: string,
  options: { max: number; windowMs: number }
): RateLimitResult {
  const buckets = getBuckets();
  const now = Date.now();
  const cutoff = now - options.windowMs;

  const existing = buckets.get(key);
  const recent = existing ? existing.timestamps.filter((t) => t > cutoff) : [];

  // Enforce hard upper bound even if all keys are active within windowMs:
  // sweep a small bounded batch of oldest keys, then evict oldest unconditionally (FIFO/LRU).
  if (!existing && buckets.size >= MAX_KEYS) {
    let scanned = 0;
    for (const [k, entry] of buckets) {
      scanned += 1;
      if (
        entry.timestamps.length === 0 ||
        entry.timestamps[entry.timestamps.length - 1] <= cutoff
      ) {
        buckets.delete(k);
      }
      if (buckets.size < MAX_KEYS || scanned >= EXPIRED_SWEEP_BUDGET) {
        break;
      }
    }
    while (buckets.size >= MAX_KEYS) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey === undefined) break;
      buckets.delete(oldestKey);
    }
  }

  if (recent.length >= options.max) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
    // Refresh key position for LRU ordering
    buckets.delete(key);
    buckets.set(key, { timestamps: recent });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  recent.push(now);
  buckets.delete(key);
  buckets.set(key, { timestamps: recent });
  return {
    allowed: true,
    remaining: Math.max(0, options.max - recent.length),
    retryAfterSeconds: 0,
  };
}
