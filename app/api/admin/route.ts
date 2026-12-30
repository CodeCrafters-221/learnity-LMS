import { NextRequest, NextResponse } from 'next/server';
import { isStaffRole, normalizeRole } from '@/lib/core/rbac';
import { handleAdminBillingUsersAction } from '@/lib/server/admin-actions/billing-users';
import { handleAdminCourseAction } from '@/lib/server/admin-actions/courses';
import { handleAdminModerationAction } from '@/lib/server/admin-actions/moderation';
import { handleAdminPracticeLabAction } from '@/lib/server/admin-actions/practice-lab';
import { handleAdminQuizAction } from '@/lib/server/admin-actions/quizzes';
import { handleAdminRenforcementAction } from '@/lib/server/admin-actions/renforcement';
import { syncAuditLogToConvex } from '@/lib/server/convex-sync';
import { hydrateStoreCoursesFromConvex } from '@/lib/server/course-catalog-sync';
import { verifySameOriginRequest } from '@/lib/server/security';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: 'Origine de requête non autorisée.' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Requête JSON invalide.' }, { status: 400 });
  }

  const store = await loadStoreAsync();
  const sessionUser = await getSessionUser(store);

  if (!sessionUser || !isStaffRole(sessionUser.role)) {
    return NextResponse.json(
      { error: 'Accès réservé à l’équipe pédagogique et aux administrateurs.' },
      { status: sessionUser ? 403 : 401 }
    );
  }

  const actor = sessionUser;
  const actorRole = normalizeRole(actor.role);

  await hydrateStoreCoursesFromConvex(store, { isStaff: true });

  const action = String(body.action ?? '');

  const logAudit = (act: string, target: string) => {
    store.auditLogs.unshift({
      id: `audit_${Date.now()}`,
      actor: actor.name,
      action: act,
      target,
      date: "Aujourd'hui",
    });
    void syncAuditLogToConvex({ actor: actor.name, action: act, target });
  };

  const actionCtx = { action, body, store, actor, actorRole, logAudit };

  const handlers = [
    handleAdminCourseAction,
    handleAdminQuizAction,
    handleAdminBillingUsersAction,
    handleAdminModerationAction,
    handleAdminRenforcementAction,
    handleAdminPracticeLabAction,
  ];

  for (const handler of handlers) {
    const res = await handler(actionCtx);
    if (res) return res;
  }

  return NextResponse.json({ error: 'Action admin inconnue.' }, { status: 400 });
}
