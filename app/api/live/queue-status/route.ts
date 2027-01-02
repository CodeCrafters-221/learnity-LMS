import { NextRequest, NextResponse } from 'next/server';
import { pollDuplexQueueStatus } from '@/lib/live/server-session';
import {
  type LiveCoachingMode,
  type LiveSessionContext,
} from '@/lib/live/types';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { getSessionUser, hasActiveSession } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';

export async function GET(req: NextRequest) {
  if (!(await hasActiveSession())) {
    return NextResponse.json(
      { error: 'Authentification requise.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor) {
    return NextResponse.json(
      { error: 'Authentification requise.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const rl = checkRateLimit(`live-queue:${actor.id}:${getClientIp(req)}`, {
    max: 45,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Trop de vérifications de file. Réessayez dans ${rl.retryAfterSeconds}s.` },
      {
        status: 429,
        headers: {
          'Retry-After': String(rl.retryAfterSeconds),
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  const queueId = req.nextUrl.searchParams.get('queueId')?.trim() || undefined;
  const surfaceParam = req.nextUrl.searchParams.get('surface');
  const titleParam = req.nextUrl.searchParams.get('title')?.trim().slice(0, 120);
  const modeParam = req.nextUrl.searchParams.get('coachingMode');

  const coachingMode: LiveCoachingMode | undefined =
    modeParam === 'socratic' || modeParam === 'direct' || modeParam === 'oral_exam'
      ? modeParam
      : undefined;

  const context: LiveSessionContext | undefined =
    surfaceParam === 'lab' || surfaceParam === 'prepa' || surfaceParam === 'tutor'
      ? {
          surface: surfaceParam,
          ...(titleParam ? { title: titleParam } : {}),
        }
      : undefined;

  const result = await pollDuplexQueueStatus({
    userId: actor.id,
    queueId,
    context,
    coachingMode,
  });

  if (result.status === 'service_error') {
    const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
    if (result.retryAfterSeconds && result.retryAfterSeconds > 0) {
      headers['Retry-After'] = String(result.retryAfterSeconds);
    }
    return NextResponse.json(
      {
        error: result.error,
        code: result.code,
        retryable: result.retryable,
        ...(result.retryAfterSeconds !== undefined
          ? { retryAfterSeconds: result.retryAfterSeconds }
          : {}),
      },
      { status: result.httpStatus, headers }
    );
  }

  const status =
    result.status === 'granted'
      ? 200
      : result.status === 'queued'
        ? 202
        : result.status === 'expired'
          ? 410
          : 404;

  return NextResponse.json(result, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}
