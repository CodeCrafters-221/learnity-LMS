import { NextResponse } from 'next/server';
import { getLiveDailyQuota } from '@/lib/live/server-session';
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

  const dailyQuota = await getLiveDailyQuota(actor.id);
  return NextResponse.json(
    { dailyQuota },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
