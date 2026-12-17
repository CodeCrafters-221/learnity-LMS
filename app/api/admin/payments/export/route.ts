import { NextRequest, NextResponse } from 'next/server';
import { buildPaymentsCsv } from '@/lib/core/admin';
import { isAdminRole } from '@/lib/core/rbac';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';

export async function GET(req: NextRequest) {
  const statusFilter = req.nextUrl.searchParams.get('status') ?? 'all';
  const store = await loadStoreAsync();
  const sessionUser = await getSessionUser(store);
  if (!sessionUser || !isAdminRole(sessionUser.role)) {
    return NextResponse.json(
      { error: 'Accès administrateur requis.' },
      { status: sessionUser ? 403 : 401 }
    );
  }

  const payments =
    statusFilter === 'all'
      ? store.payments
      : store.payments.filter((p) => p.status === statusFilter);

  const csv = buildPaymentsCsv(payments);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="learnity-paiements.csv"',
      'Cache-Control': 'no-store',
    },
  });
}
