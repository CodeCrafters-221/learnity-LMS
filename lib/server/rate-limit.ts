import type { NextRequest } from 'next/server';

interface BucketEntry {
  timestamps: number[];
}

const MAX_KEYS = 2_000;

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
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return 'unknown';
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * In-memory sliding-window rate limiter with bounded key storage.
 */
export function checkRateLimit(
  key: string,
  options: { max: number; windowMs: number }
): RateLimitResult {
  const buckets = getBuckets();
  const now = Date.now();
  const cutoff = now - options.windowMs;

  // Periodic eviction to prevent unbounded memory growth
  if (buckets.size > MAX_KEYS) {
    for (const [k, entry] of buckets) {
      if (entry.timestamps.length === 0 || entry.timestamps[entry.timestamps.length - 1] <= cutoff) {
        buckets.delete(k);
      }
      if (buckets.size <= MAX_KEYS * 0.75) break;
    }
  }

  const existing = buckets.get(key);
  const recent = existing ? existing.timestamps.filter((t) => t > cutoff) : [];

  if (recent.length >= options.max) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
    buckets.set(key, { timestamps: recent });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  recent.push(now);
  buckets.set(key, { timestamps: recent });
  return {
    allowed: true,
    remaining: Math.max(0, options.max - recent.length),
    retryAfterSeconds: 0,
  };
}
