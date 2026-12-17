import { NextRequest, NextResponse } from 'next/server';
import { loadStoreAsync } from '@/lib/server/store';
import {
  ensureDemoLearner,
  getSessionUser,
  serializeClientState,
  setSessionCookie,
} from '@/lib/server/session';

export async function GET(req: NextRequest) {
  const store = await loadStoreAsync();
  let user = await getSessionUser(store);

  const ensureMode = req.nextUrl.searchParams.get('ensureDemo');

  // Never allow unauthenticated elevation to admin via query parameter.
  if (ensureMode === 'learner' && !user) {
    user = ensureDemoLearner(store, user);
  }

  const payload = serializeClientState(store, user);
  const response = NextResponse.json(payload);
  if (user && ensureMode === 'learner') {
    setSessionCookie(response, req, user.id);
  }
  return response;
}
