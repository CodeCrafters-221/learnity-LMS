import { NextRequest, NextResponse } from 'next/server';
import { sendDuplexHeartbeat } from '@/lib/live/server-session';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';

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
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }

  const rl = checkRateLimit(`live-hb:${actor.id}:${getClientIp(req)}`, {
    max: 12,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Trop de signaux heartbeat envoyés.' },
      {
        status: 429,
        headers: {
          'Retry-After': String(rl.retryAfterSeconds),
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
  if (!sessionId || sessionId.length > 100) {
    return NextResponse.json({ error: 'Identifiant de session invalide.' }, { status: 400 });
  }

  const result = await sendDuplexHeartbeat({
    userId: actor.id,
    sessionId,
  });

  if (!result.ok) {
    const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
    if (result.retryAfterSeconds && result.retryAfterSeconds > 0) {
      headers['Retry-After'] = String(result.retryAfterSeconds);
    }
    return NextResponse.json(
      {
        error: result.error,
        ...(result.code ? { code: result.code } : {}),
        ...(typeof result.retryable === 'boolean' ? { retryable: result.retryable } : {}),
      },
      { status: result.status, headers }
    );
  }

  return NextResponse.json(result.payload, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
