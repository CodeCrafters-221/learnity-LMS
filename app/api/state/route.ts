import { NextRequest, NextResponse } from 'next/server';
import { isConvexAuthConfigured } from '@/lib/convex/config';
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

  // Never auto-login into demo Aminata when Convex Auth is configured
  if (!isConvexAuthConfigured() && ensureMode === 'learner' && !user) {
    user = ensureDemoLearner(store, user);
  }

  const payload = serializeClientState(store, user);
  const response = NextResponse.json(payload);
  if (!isConvexAuthConfigured() && user && ensureMode === 'learner') {
    setSessionCookie(response, req, user.id);
  }
  return response;
}
