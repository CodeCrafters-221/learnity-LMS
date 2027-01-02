import { NextResponse } from 'next/server';
import {
  getLiveDailyQuota,
  getPublicLiveConfig,
  LiveBackendError,
} from '@/lib/live/server-session';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';

export async function GET() {
  const store = await loadStoreAsync();
  const actor = await getSessionUser(store);
  if (!actor) {
    return NextResponse.json(
      { error: 'Authentification requise.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const [dailyQuota, liveConfig] = await Promise.all([
      getLiveDailyQuota(actor.id),
      getPublicLiveConfig(),
    ]);
    return NextResponse.json(
      {
        dailyQuota,
        liveConfig: {
          duplexEnabled: liveConfig.duplexEnabled,
          maxDurationSec: liveConfig.maxDurationSec,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    if (err instanceof LiveBackendError) {
      const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
      if (err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        headers['Retry-After'] = String(err.retryAfterSeconds);
      }
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          retryable: err.retryable,
        },
        { status: err.httpStatus, headers }
      );
    }
    throw err;
  }
}
