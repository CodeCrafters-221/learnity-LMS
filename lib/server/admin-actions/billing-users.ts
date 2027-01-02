import { NextResponse } from 'next/server';
import { processPaymentWebhook } from '@/lib/core/payment';
import { hasPermission, type PlatformRole } from '@/lib/core/rbac';
import type { User } from '@/lib/core/types';
import {
  hydrateStorePlansFromConvex,
  syncAdminGrantSubscriptionToConvex,
  syncAdminRevokeSubscriptionToConvex,
  syncAssignUserRoleToConvex,
  syncPaymentConfirmToConvex,
  syncPaymentRefundToConvex,
  syncPaymentRejectToConvex,
  syncPlanToConvex,
} from '@/lib/server/convex-sync';
import { serializeClientState } from '@/lib/server/session';
import { saveStoreAsync, type ServerStore } from '@/lib/server/store';

export interface AdminActionContext {
  action: string;
  body: Record<string, unknown>;
  store: ServerStore;
  actor: User;
  actorRole: PlatformRole;
  logAudit: (actionLabel: string, target: string) => void;
}

/**
 * Handles admin actions for plans, payments reconciliation, entitlements, and RBAC user roles.
 * Returns a NextResponse when handled, or null if the action belongs to another domain handler.
 */
export async function handleAdminBillingUsersAction(
  ctx: AdminActionContext
): Promise<NextResponse | null> {
  const { action, body, store, actor, actorRole, logAudit } = ctx;

  if (action === 'update_plan') {
    if (!hasPermission(actorRole, 'course:pricing')) {
      return NextResponse.json({ error: 'Permission course:pricing requise.' }, { status: 403 });
    }
    await hydrateStorePlansFromConvex(store, { force: true });
    const planId = String(body.planId ?? '');
    const plan = store.plans.find((p) => p.id === planId);
    if (!plan) {
      return NextResponse.json({ error: 'Offre introuvable.' }, { status: 404 });
    }
    if (body.name !== undefined && String(body.name).trim()) {
      plan.name = String(body.name).trim();
    }
    if (body.priceFcfa !== undefined) {
      plan.priceFcfa = Math.max(0, Number(body.priceFcfa) || 0);
    }
    if (body.periodLabel !== undefined) {
      plan.periodLabel = String(body.periodLabel).trim();
    }
    if (body.description !== undefined && String(body.description).trim()) {
      plan.description = String(body.description).trim();
    }
    if (body.discountBadge !== undefined) {
      plan.discountBadge = String(body.discountBadge).trim() || undefined;
    }
    if (body.highlighted !== undefined) {
      plan.highlighted = Boolean(body.highlighted);
    }
    logAudit('Modification offre', `${plan.name} · ${plan.priceFcfa} FCFA`);
    await saveStoreAsync(store);
    const convexSynced = await syncPlanToConvex({
      planId: plan.id,
      name: plan.name,
      priceFcfa: plan.priceFcfa,
      originalPriceFcfa: plan.originalPriceFcfa,
      discountBadge: plan.discountBadge,
      durationDays: plan.durationDays,
      periodLabel: plan.periodLabel,
      monthlyEquivalent: plan.monthlyEquivalent,
      description: plan.description,
      features: plan.features,
      scopes: plan.scopes,
      displayOn: plan.displayOn,
      highlighted: plan.highlighted,
      updatedBy: actor.name,
    });
    if (!convexSynced) {
      console.error(`[admin] update_plan: échec de synchronisation Convex pour ${plan.id}`);
    }
    return NextResponse.json({ state: serializeClientState(store, actor), convexSynced });
  }

  if (action === 'verify_payment') {
    if (!hasPermission(actorRole, 'payment:reconcile')) {
      return NextResponse.json({ error: 'Permission payment:reconcile requise.' }, { status: 403 });
    }
    const paymentId = String(body.paymentId ?? '').trim();
    const reference = typeof body.reference === 'string' ? body.reference.trim() : '';
    const idx = store.payments.findIndex(
      (p) => p.id === paymentId || (reference && p.reference === reference)
    );
    if (idx === -1) {
      const convexRes = await syncPaymentConfirmToConvex({
        reference: reference || undefined,
        paymentId: paymentId || undefined,
      });
      if (convexRes.synced) {
        logAudit('Rapprochement paiement', reference || paymentId);
        await saveStoreAsync(store);
        return NextResponse.json({
          state: serializeClientState(store, actor),
          convexSynced: true,
        });
      }
      if (convexRes.reason === 'refunded' || convexRes.reason === 'failed') {
        return NextResponse.json(
          { error: `Paiement ${convexRes.reason} : impossible de le valider.` },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: 'Paiement introuvable.' }, { status: 404 });
    }
    const payment = store.payments[idx];
    if (payment.status === 'refunded' || payment.status === 'failed') {
      return NextResponse.json(
        { error: `Paiement ${payment.status} : impossible de le valider.` },
        { status: 409 }
      );
    }
    if (payment.planId) {
      await hydrateStorePlansFromConvex(store);
    }
    const plan = payment.planId
      ? store.plans.find((p) => p.id === payment.planId)
      : undefined;
    const result = processPaymentWebhook({
      payment,
      existingEntitlements: store.entitlements,
      plan,
    });
    store.payments[idx] = result.alreadyProcessed
      ? result.updatedPayment
      : {
          ...result.updatedPayment,
          validatedBy: actor.id,
          validatedAt: new Date().toISOString(),
        };
    for (const ent of result.createdOrExtendedEntitlements) {
      const entIdx = store.entitlements.findIndex((e) => e.id === ent.id);
      if (entIdx >= 0) store.entitlements[entIdx] = ent;
      else store.entitlements.push(ent);
    }
    logAudit('Rapprochement paiement', payment.reference);
    await saveStoreAsync(store);
    const convexRes = await syncPaymentConfirmToConvex({
      reference: payment.reference,
      paymentId,
      receivedAmountFcfa: payment.amountFcfa,
    });
    return NextResponse.json({
      state: serializeClientState(store, actor),
      convexSynced: convexRes.synced,
    });
  }

  if (action === 'reject_payment') {
    if (!hasPermission(actorRole, 'payment:reconcile')) {
      return NextResponse.json({ error: 'Permission payment:reconcile requise.' }, { status: 403 });
    }
    const paymentId = String(body.paymentId ?? '').trim();
    const reference = typeof body.reference === 'string' ? body.reference.trim() : '';
    const reason = typeof body.reason === 'string' ? body.reason : undefined;
    const payment = store.payments.find(
      (p) => p.id === paymentId || (reference && p.reference === reference)
    );
    if (!payment) {
      const convexRes = await syncPaymentRejectToConvex({
        reference: reference || undefined,
        paymentId: paymentId || undefined,
        reason,
      });
      if (convexRes.synced) {
        logAudit('Rejet paiement', reference || paymentId);
        await saveStoreAsync(store);
        return NextResponse.json({
          state: serializeClientState(store, actor),
          convexSynced: true,
        });
      }
      if (
        convexRes.reason &&
        convexRes.reason !== 'not_found' &&
        convexRes.reason !== 'unauthenticated'
      ) {
        return NextResponse.json(
          { error: 'Seul un paiement en attente peut être rejeté.' },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: 'Paiement introuvable.' }, { status: 404 });
    }
    if (payment.status !== 'pending') {
      return NextResponse.json(
        { error: 'Seul un paiement en attente peut être rejeté.' },
        { status: 409 }
      );
    }
    payment.status = 'failed';
    payment.validatedBy = actor.id;
    payment.validatedAt = new Date().toISOString();
    logAudit('Rejet paiement', payment.reference);
    await saveStoreAsync(store);
    const convexRes = await syncPaymentRejectToConvex({
      reference: payment.reference,
      paymentId,
      reason,
    });
    return NextResponse.json({
      state: serializeClientState(store, actor),
      convexSynced: convexRes.synced,
    });
  }

  if (action === 'refund_payment') {
    if (!hasPermission(actorRole, 'payment:refund')) {
      return NextResponse.json({ error: 'Permission payment:refund requise.' }, { status: 403 });
    }
    const paymentId = String(body.paymentId ?? '').trim();
    const reference = typeof body.reference === 'string' ? body.reference.trim() : '';
    const payment = store.payments.find(
      (p) => p.id === paymentId || (reference && p.reference === reference)
    );
    if (!payment) {
      const convexRes = await syncPaymentRefundToConvex({
        reference: reference || undefined,
        paymentId: paymentId || undefined,
      });
      if (convexRes.synced) {
        logAudit('Remboursement', reference || paymentId);
        await saveStoreAsync(store);
        return NextResponse.json({
          state: serializeClientState(store, actor),
          convexSynced: true,
        });
      }
      if (
        convexRes.reason &&
        convexRes.reason !== 'not_found' &&
        convexRes.reason !== 'unauthenticated'
      ) {
        return NextResponse.json(
          { error: 'Seul un paiement confirmé peut être remboursé.' },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: 'Paiement introuvable.' }, { status: 404 });
    }
    payment.status = 'refunded';
    logAudit('Remboursement', payment.reference);
    await saveStoreAsync(store);
    const convexRes = await syncPaymentRefundToConvex({
      reference: payment.reference,
      paymentId,
    });
    return NextResponse.json({
      state: serializeClientState(store, actor),
      convexSynced: convexRes.synced,
    });
  }

  if (action === 'grant_entitlement') {
    if (!hasPermission(actorRole, 'subscription:manage')) {
      return NextResponse.json({ error: 'Permission subscription:manage requise.' }, { status: 403 });
    }
    const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
    if (!userId) {
      return NextResponse.json({ error: 'userId requis.' }, { status: 400 });
    }
    const scope = (body.scope ?? 'all_courses') as 'all_courses' | 'reinforcement';
    const endsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    store.entitlements.push({
      id: `ent_grant_${Date.now()}`,
      userId,
      scope,
      startsAt: new Date().toISOString(),
      endsAt,
      source: 'admin_grant',
      active: true,
    });
    logAudit('Geste admin (+30j)', `${userId} · ${scope}`);
    await saveStoreAsync(store);
    void syncAdminGrantSubscriptionToConvex({ userId, scope, durationDays: 30 });
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'revoke_entitlement') {
    if (!hasPermission(actorRole, 'subscription:manage')) {
      return NextResponse.json({ error: 'Permission subscription:manage requise.' }, { status: 403 });
    }
    const entitlementId = String(body.entitlementId ?? '');
    const ent = store.entitlements.find((e) => e.id === entitlementId);
    if (ent) {
      ent.active = false;
      logAudit('Révocation accès', `${ent.userId} · ${ent.scope}`);
      await saveStoreAsync(store);
      void syncAdminRevokeSubscriptionToConvex(entitlementId);
    }
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  if (action === 'assign_user_role') {
    if (!hasPermission(actorRole, 'role:manage')) {
      return NextResponse.json({ error: 'Permission role:manage requise.' }, { status: 403 });
    }
    const targetUserId = String(body.userId ?? '');
    const nextRole = String(body.roleName ?? 'Student') as PlatformRole;
    if (!['Student', 'Instructor', 'Admin', 'SuperAdmin'].includes(nextRole)) {
      return NextResponse.json({ error: 'Rôle invalide.' }, { status: 400 });
    }
    const targetUser = store.users.find((u) => u.id === targetUserId);
    if (!targetUser) {
      return NextResponse.json({ error: 'Utilisateur introuvable.' }, { status: 404 });
    }
    targetUser.role = nextRole;
    logAudit('Attribution rôle RBAC', `${targetUser.name} → ${nextRole}`);
    await saveStoreAsync(store);
    void syncAssignUserRoleToConvex({ targetUserId, roleName: nextRole });
    return NextResponse.json({ state: serializeClientState(store, actor) });
  }

  return null;
}
