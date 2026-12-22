import { type NextRequest, NextResponse } from 'next/server';
import { isStaffRole } from '@/lib/core/rbac';
import { hydrateStoreCoursesFromConvex } from '@/lib/server/course-catalog-sync';
import { loadStoreAsync } from '@/lib/server/store';
import { getSessionUser, serializeClientState } from '@/lib/server/session';

export async function GET(req: NextRequest) {
  const store = await loadStoreAsync();
  const user = await getSessionUser(store);

  // ?force=1 bypasses the in-memory TTL cache so a fresh Convex read is forced
  // (used by the PDF import workspace when switching to the "stored PDFs" tab)
  const force = req.nextUrl.searchParams.get('force') === '1';

  await hydrateStoreCoursesFromConvex(store, {
    isStaff: isStaffRole(user?.role),
    force,
  });

  const payload = serializeClientState(store, user);
  return NextResponse.json(payload);
}
