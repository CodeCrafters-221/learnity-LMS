import { NextResponse } from 'next/server';
import { isStaffRole } from '@/lib/core/rbac';
import { hydrateStoreCoursesFromConvex } from '@/lib/server/course-catalog-sync';
import { loadStoreAsync } from '@/lib/server/store';
import { getSessionUser, serializeClientState } from '@/lib/server/session';

export async function GET() {
  const store = await loadStoreAsync();
  const user = await getSessionUser(store);

  await hydrateStoreCoursesFromConvex(store, {
    isStaff: isStaffRole(user?.role),
  });

  const payload = serializeClientState(store, user);
  return NextResponse.json(payload);
}
