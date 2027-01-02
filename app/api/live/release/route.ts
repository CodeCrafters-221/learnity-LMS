import { NextRequest, NextResponse } from 'next/server';
import { releaseLiveSlot } from '@/lib/live/server-session';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';

async function parseReleaseBody(
  req: NextRequest
): Promise<{ sessionId?: string; queueId?: string }> {
  try {
    // Supports both standard fetch(application/json) and navigator.sendBeacon(text/plain or Blob)
    const raw = await req.text();
    if (!raw.trim()) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      sessionId:
        typeof parsed.sessionId === 'string' && parsed.sessionId.trim()
          ? parsed.sessionId.trim().slice(0, 100)
          : undefined,
      queueId:
        typeof parsed.queueId === 'string' && parsed.queueId.trim()
          ? parsed.queueId.trim().slice(0, 100)
          : undefined,
    };
  } catch {
    return {};
  }
}

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json(
      { error: 'Origine de requête non autorisée.' },
      { status: 403 }
    );
  }

  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }

  const rl = checkRateLimit(`live-release:${actor.id}:${getClientIp(req)}`, {
    max: 30,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Trop de requêtes de libération.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(rl.retryAfterSeconds),
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  const { sessionId, queueId } = await parseReleaseBody(req);
  const result = await releaseLiveSlot({
    userId: actor.id,
    sessionId,
    queueId,
  });

  if (result.httpStatus) {
    return NextResponse.json(
      {
        released: false,
        error: result.error,
        ...(result.code ? { code: result.code } : {}),
        ...(typeof result.retryable === 'boolean' ? { retryable: result.retryable } : {}),
      },
      { status: result.httpStatus, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  return NextResponse.json(result, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
