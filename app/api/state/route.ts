import { NextResponse } from 'next/server';
import { loadStoreAsync } from '@/lib/server/store';
import { getSessionUser, serializeClientState } from '@/lib/server/session';

export async function GET() {
  const store = await loadStoreAsync();
  const user = await getSessionUser(store);

  const payload = serializeClientState(store, user);
  return NextResponse.json(payload);
}
