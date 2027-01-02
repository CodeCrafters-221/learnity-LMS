import { type NextRequest, NextResponse } from 'next/server';
import { isStaffRole } from '@/lib/core/rbac';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import {
  hydrateStorePlansFromConvex,
  hydrateUserAiAndLabStateFromConvex,
  hydrateUserSubscriptionsFromConvex,
} from '@/lib/server/convex-sync';
import { hydrateStoreCoursesFromConvex } from '@/lib/server/course-catalog-sync';
import { hydrateStoreLabFromConvex } from '@/lib/server/lab-catalog-sync';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { loadStoreAsync } from '@/lib/server/store';
import { getSessionUser, serializeClientState } from '@/lib/server/session';

export async function GET(req: NextRequest) {
  const store = await loadStoreAsync();
  const user = await getSessionUser(store);

  const rlKey = user ? `state:u:${user.id}` : `state:ip:${getClientIp(req)}`;
  const rl = checkRateLimit(rlKey, {
    max: 120,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Trop de requêtes d'état. Réessaie dans ${rl.retryAfterSeconds}s.` },
      {
        status: 429,
        headers: {
          'Retry-After': String(rl.retryAfterSeconds),
          'Cache-Control': 'private, no-store',
        },
      }
    );
  }

  // Only authenticated staff/admin may bypass the in-memory TTL cache via ?force=1
  const isStaff = isStaffRole(user?.role);
  const allowUnchk = canAccessUnchk(user);
  const force = isStaff && req.nextUrl.searchParams.get('force') === '1';

  await Promise.all([
    hydrateStoreCoursesFromConvex(store, {
      isStaff,
      canAccessUnchk: allowUnchk,
      force,
    }),
    hydrateStoreLabFromConvex(store, { isStaff, force }),
    hydrateStorePlansFromConvex(store, { force }),
    hydrateUserSubscriptionsFromConvex(store, user),
    hydrateUserAiAndLabStateFromConvex(store, user),
  ]);

  const payload = serializeClientState(store, user);
  return NextResponse.json(payload, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
