import { NextRequest, NextResponse } from 'next/server';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { isAdminRole } from '@/lib/core/rbac';
import {
  getPaymentProviderStatus,
  isOptionalSandboxPaymentAllowed,
  processPaymentWebhook,
  resolveCheckoutPrice,
} from '@/lib/core/payment';
import type { PaymentMethod, PaymentRecord, PlanId } from '@/lib/core/types';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import { verifySameOriginRequest } from '@/lib/server/security';
import {
  ensureDemoLearner,
  getSessionUser,
  serializeClientState,
  setSessionCookie,
} from '@/lib/server/session';

const VALID_METHODS = new Set<PaymentMethod>([
  'paydunya',
  'wave',
  'orange_money',
  'visa',
]);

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
  let user = await getSessionUser(store);
  if (!user) {
    if (isConvexAuthConfigured()) {
      return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
    }
    user = ensureDemoLearner(store, user);
  }

  const action = String(body.action ?? '');

  if (action === 'initiate') {
    const planId = body.planId as PlanId | undefined;
    const courseId = body.courseId as string | undefined;
    const rawMethod = String(body.method ?? 'wave') as PaymentMethod;
    const method: PaymentMethod = VALID_METHODS.has(rawMethod) ? rawMethod : 'wave';
    const phoneOrLast4 = String(body.phoneOrLast4 ?? '').trim();

    if (!phoneOrLast4) {
      return NextResponse.json(
        { error: 'Merci de saisir ton numéro ou référence de paiement.' },
        { status: 400 }
      );
    }

    const plan = planId ? store.plans.find((p) => p.id === planId) : null;
    const course = courseId
      ? store.courses.find((c) => c.id === courseId)
      : null;

    if (!plan && !course) {
      return NextResponse.json(
        { error: 'Offre ou cours introuvable.' },
        { status: 404 }
      );
    }

    // BR-04 & BR-05: Always resolve price server-side
    const resolved = resolveCheckoutPrice({ plan, course });

    const payment: PaymentRecord = {
      id: `pay_${Date.now()}`,
      reference: `LRN-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
      userId: user.id,
      userName: user.name,
      planId: plan?.id,
      courseId: course?.id,
      label: resolved.label,
      method,
      amountFcfa: resolved.amountFcfa,
      status: 'pending',
      date: "Aujourd'hui",
      phoneOrLast4,
    };

    store.payments.unshift(payment);
    await saveStoreAsync(store);

    const providerStatus = getPaymentProviderStatus(method);

    const res = NextResponse.json({
      payment,
      providerConfigured: providerStatus.apiConfigured,
      paymentMode: providerStatus.mode,
      state: serializeClientState(store, user),
    });
    setSessionCookie(res, req, user.id);
    return res;
  }

  if (action === 'confirm_webhook') {
    const paymentId = String(body.paymentId ?? '');
    const simulateFail = Boolean(body.simulateFail);
    const idx = store.payments.findIndex((p) => p.id === paymentId);
    if (idx === -1) {
      return NextResponse.json(
        { error: 'Paiement introuvable.' },
        { status: 404 }
      );
    }

    const payment = store.payments[idx];
    if (payment.userId !== user.id && !isAdminRole(user.role)) {
      return NextResponse.json(
        { error: 'Transaction non autorisée pour cet utilisateur.' },
        { status: 403 }
      );
    }

    // Security check: if payment already paid via real server webhook, return idempotently
    if (payment.status === 'paid') {
      return NextResponse.json({
        status: 'paid',
        alreadyProcessed: true,
        payment,
        state: serializeClientState(store, user),
      });
    }

    // When strict production webhooks are enforced (ALLOW_DEMO_PAYMENT_SIMULATION=false),
    // never let client code self-confirm a pending transaction.
    if (!isOptionalSandboxPaymentAllowed()) {
      return NextResponse.json(
        {
          status: payment.status,
          pendingWebhook: true,
          error:
            'Validation côté serveur requise : en attente du webhook signé du fournisseur.',
        },
        { status: 202 }
      );
    }

    if (simulateFail) {
      store.payments[idx] = { ...payment, status: 'failed' };
      await saveStoreAsync(store);
      return NextResponse.json({
        status: 'failed',
        payment: store.payments[idx],
        state: serializeClientState(store, user),
      });
    }

    const plan = payment.planId
      ? store.plans.find((p) => p.id === payment.planId)
      : undefined;

    const result = processPaymentWebhook({
      payment,
      existingEntitlements: store.entitlements,
      plan,
    });

    store.payments[idx] = {
      ...result.updatedPayment,
      rawWebhookPayload: JSON.stringify({
        provider: payment.method,
        verificationMode: 'server_sandbox',
        reference: payment.reference,
        confirmedAt: new Date().toISOString(),
      }),
    };

    for (const ent of result.createdOrExtendedEntitlements) {
      const existingIdx = store.entitlements.findIndex((e) => e.id === ent.id);
      if (existingIdx >= 0) {
        store.entitlements[existingIdx] = ent;
      } else {
        store.entitlements.push(ent);
      }
    }

    await saveStoreAsync(store);
    return NextResponse.json({
      status: 'paid',
      alreadyProcessed: result.alreadyProcessed,
      payment: store.payments[idx],
      state: serializeClientState(store, user),
    });
  }

  return NextResponse.json({ error: 'Action inconnue.' }, { status: 400 });
}
