import { NextRequest, NextResponse } from 'next/server';
import {
  getNextUtcMidnightIso,
  resolveAiSubscriptionTier,
} from '@/lib/core/ai-quota';
import { hydrateUserSubscriptionsFromConvex } from '@/lib/server/convex-sync';
import {
  LIVE_VOICES,
  isDuplexLanguageSupported,
  normalizeLiveLanguage,
  type FallbackReason,
  type LiveCoachingMode,
  type LiveDailyQuotaSummary,
  type LiveSessionContext,
  type LiveVoiceName,
} from '@/lib/live/types';
import {
  acquireDuplexSlotOrQueue,
  buildLive1GrantedResponse,
  getEffectiveLiveConfig,
  releaseLiveSlot,
} from '@/lib/live/server-session';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';

function parseContext(raw: unknown): LiveSessionContext | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const surface =
    obj.surface === 'lab' || obj.surface === 'prepa' ? obj.surface : 'tutor';
  return {
    surface,
    courseId: typeof obj.courseId === 'string' ? obj.courseId.trim().slice(0, 80) : undefined,
    lessonId: typeof obj.lessonId === 'string' ? obj.lessonId.trim().slice(0, 80) : undefined,
    exerciseSlug:
      typeof obj.exerciseSlug === 'string' ? obj.exerciseSlug.trim().slice(0, 80) : undefined,
    title: typeof obj.title === 'string' ? obj.title.trim().slice(0, 120) : undefined,
  };
}

function parseCoachingMode(raw: unknown): LiveCoachingMode | undefined {
  if (raw === 'socratic' || raw === 'direct' || raw === 'oral_exam') {
    return raw;
  }
  return undefined;
}

function parseVoiceName(raw: unknown): LiveVoiceName | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return (LIVE_VOICES as readonly string[]).includes(trimmed)
    ? (trimmed as LiveVoiceName)
    : undefined;
}

function parseFallbackReason(raw: unknown): Exclude<FallbackReason, null> | undefined {
  if (
    raw === 'opt_in_disabled' ||
    raw === 'unsupported_language' ||
    raw === 'user_requested_fallback' ||
    raw === 'duplex_connect_timeout' ||
    raw === 'duplex_connect_error' ||
    raw === 'slot_unavailable'
  ) {
    return raw;
  }
  return undefined;
}

function liveQuotaExceededResponse(params: {
  reason: string;
  code: string;
  dailyQuota: LiveDailyQuotaSummary;
  upgradeAvailable: boolean;
}) {
  const resetAt = getNextUtcMidnightIso();
  const retryAfterSeconds = Math.max(1, Math.ceil((Date.parse(resetAt) - Date.now()) / 1000));
  const resetEpochSec = Math.floor(Date.parse(resetAt) / 1000);
  return NextResponse.json(
    {
      error: params.reason,
      code: params.code,
      retryAfterSeconds,
      resetAt,
      upgradeAvailable: params.upgradeAvailable,
      dailyQuota: params.dailyQuota,
    },
    {
      status: 429,
      headers: {
        'Cache-Control': 'no-store',
        'Retry-After': String(retryAfterSeconds),
        'X-RateLimit-Limit': String(params.dailyQuota.limitSec),
        'X-RateLimit-Remaining': String(params.dailyQuota.remainingSec),
        'X-RateLimit-Reset': String(resetEpochSec),
      },
    }
  );
}

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json(
      { error: 'Origine de requête non autorisée.' },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Requête JSON invalide.' }, { status: 400 });
  }

  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor) {
    return NextResponse.json(
      { error: 'Authentification requise pour démarrer une session Live.' },
      { status: 401 }
    );
  }

  const rl = checkRateLimit(`live-request:${actor.id}:${getClientIp(req)}`, {
    max: 20,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Trop de demandes de session Live. Réessayez dans ${rl.retryAfterSeconds}s.`,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(rl.retryAfterSeconds),
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  const optInDuplex = body.optInDuplex === true;
  const forceFallback = body.forceFallback === true;
  const language = normalizeLiveLanguage(
    typeof body.language === 'string' ? body.language : 'fr'
  );
  const context = parseContext(body.context);
  const requestedReason = parseFallbackReason(body.fallbackReason);
  const coachingMode = parseCoachingMode(body.coachingMode);
  const voiceName = parseVoiceName(body.voiceName);

  const resolveFallbackUpgradeAvailable = async (explicit?: boolean): Promise<boolean> => {
    if (typeof explicit === 'boolean') return explicit;
    await hydrateUserSubscriptionsFromConvex(store, actor);
    return resolveAiSubscriptionTier(actor, store.entitlements) === 'free';
  };

  // 1. Immediate fallback requested by user or by client timeout/error handler
  if (forceFallback) {
    await releaseLiveSlot({ userId: actor.id });
    const granted = await buildLive1GrantedResponse({
      userId: actor.id,
      language,
      fallbackReason: requestedReason ?? 'user_requested_fallback',
      context,
      coachingMode,
      voiceName,
    });
    if (granted.status === 'quota_exceeded') {
      return liveQuotaExceededResponse({
        reason: granted.reason,
        code: granted.code,
        dailyQuota: granted.dailyQuota,
        upgradeAvailable: await resolveFallbackUpgradeAvailable(granted.upgradeAvailable),
      });
    }
    return NextResponse.json(granted, {
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  // 2. Duplex not opted in OR disabled globally by admin -> standard gemini-live-1
  const liveConfig = await getEffectiveLiveConfig();
  if (!optInDuplex || !liveConfig.duplexEnabled) {
    const granted = await buildLive1GrantedResponse({
      userId: actor.id,
      language,
      fallbackReason: !liveConfig.duplexEnabled ? 'slot_unavailable' : 'opt_in_disabled',
      context,
      coachingMode,
      voiceName,
    });
    if (granted.status === 'quota_exceeded') {
      return liveQuotaExceededResponse({
        reason: granted.reason,
        code: granted.code,
        dailyQuota: granted.dailyQuota,
        upgradeAvailable: await resolveFallbackUpgradeAvailable(granted.upgradeAvailable),
      });
    }
    return NextResponse.json(granted, {
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  // 3. Language check -> automatic fallback to gemini-live-1 for non-English sessions
  if (!isDuplexLanguageSupported(language)) {
    const granted = await buildLive1GrantedResponse({
      userId: actor.id,
      language,
      fallbackReason: 'unsupported_language',
      context,
      coachingMode,
      voiceName,
    });
    if (granted.status === 'quota_exceeded') {
      return liveQuotaExceededResponse({
        reason: granted.reason,
        code: granted.code,
        dailyQuota: granted.dailyQuota,
        upgradeAvailable: await resolveFallbackUpgradeAvailable(granted.upgradeAvailable),
      });
    }
    return NextResponse.json(granted, {
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  // 4. Try acquiring an atomic Duplex slot or enqueue FIFO
  const result = await acquireDuplexSlotOrQueue({
    userId: actor.id,
    language,
    context,
    coachingMode,
    voiceName,
  });

  if (result.status === 'quota_exceeded') {
    return liveQuotaExceededResponse({
      reason: result.reason,
      code: result.code,
      dailyQuota: result.dailyQuota,
      upgradeAvailable: await resolveFallbackUpgradeAvailable(result.upgradeAvailable),
    });
  }

  return NextResponse.json(result, {
    status: result.status === 'queued' ? 202 : 200,
    headers: { 'Cache-Control': 'no-store' },
  });
}
