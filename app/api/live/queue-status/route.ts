import { NextRequest, NextResponse } from 'next/server';
import { pollDuplexQueueStatus } from '@/lib/live/server-session';
import {
  LIVE_VOICES,
  type LiveCoachingMode,
  type LiveSessionContext,
  type LiveVoiceName,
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
  const voiceParam = req.nextUrl.searchParams.get('voiceName')?.trim();

  const coachingMode: LiveCoachingMode | undefined =
    modeParam === 'socratic' || modeParam === 'direct' || modeParam === 'oral_exam'
      ? modeParam
      : undefined;
  const voiceName: LiveVoiceName | undefined =
    voiceParam && (LIVE_VOICES as readonly string[]).includes(voiceParam)
      ? (voiceParam as LiveVoiceName)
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
    voiceName,
  });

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
