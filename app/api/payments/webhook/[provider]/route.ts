import { NextRequest, NextResponse } from 'next/server';
import {
  processPaymentWebhook,
  verifyProviderWebhookSignature,
} from '@/lib/core/payment';
import type { PaymentMethod } from '@/lib/core/types';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import { hydrateStorePlansFromConvex } from '@/lib/server/convex-sync';

function normalizeProvider(raw: string): PaymentMethod | null {
  const cleaned = raw.trim().toLowerCase().replace(/-/g, '_');
  if (
    cleaned === 'paydunya' ||
    cleaned === 'wave' ||
    cleaned === 'orange_money' ||
    cleaned === 'visa'
  ) {
    return cleaned;
  }
  return null;
}

function getWebhookSecret(provider: PaymentMethod): string | undefined {
  switch (provider) {
    case 'paydunya':
      return process.env.PAYDUNYA_MASTER_KEY;
    case 'wave':
      return process.env.WAVE_WEBHOOK_SECRET;
    case 'orange_money':
      return process.env.ORANGE_MONEY_WEBHOOK_SECRET;
    case 'visa':
      return process.env.VISA_WEBHOOK_SECRET;
    default:
      return undefined;
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider: rawProvider } = await context.params;
  const provider = normalizeProvider(rawProvider);
  if (!provider) {
    return NextResponse.json(
      { error: 'Fournisseur de paiement inconnu.' },
      { status: 400 }
    );
  }

  const rawBody = await req.text();
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Payload JSON invalide.' }, { status: 400 });
  }

  const signatureHeader =
    provider === 'paydunya'
      ? req.headers.get('x-paydunya-hash')
      : provider === 'wave'
        ? req.headers.get('wave-signature')
        : provider === 'orange_money'
          ? req.headers.get('x-orange-signature')
          : req.headers.get('x-visa-signature');

  const paydunyaPayloadHash =
    provider === 'paydunya'
      ? String(
          (parsed.data as Record<string, unknown> | undefined)?.hash ??
            parsed.hash ??
            ''
        )
      : undefined;

  const sigCheck = await verifyProviderWebhookSignature({
    provider,
    rawBody,
    signatureHeader,
    secret: getWebhookSecret(provider),
    paydunyaPayloadHash,
  });

  if (!sigCheck.valid) {
    return NextResponse.json(
      { error: sigCheck.reason ?? 'Signature webhook invalide.' },
      { status: 401 }
    );
  }

  const nestedData = (parsed.data ?? parsed) as Record<string, unknown>;
  const customData = (nestedData.custom_data ?? {}) as Record<string, unknown>;

  const reference = String(
    customData.reference ??
      nestedData.client_reference ??
      nestedData.order_id ??
      nestedData.reference ??
      ''
  ).trim();

  if (!reference) {
    return NextResponse.json(
      { error: 'Référence de paiement absente.' },
      { status: 400 }
    );
  }

  const store = await loadStoreAsync();
  const idx = store.payments.findIndex((p) => p.reference === reference);
  if (idx === -1) {
    return NextResponse.json(
      { error: `Paiement introuvable (${reference}).` },
      { status: 404 }
    );
  }

  const payment = store.payments[idx];
  if (payment.method !== provider) {
    return NextResponse.json(
      { error: 'Fournisseur incohérent avec la transaction.' },
      { status: 400 }
    );
  }

  const rawStatus = String(
    nestedData.status ?? nestedData.payment_status ?? parsed.status ?? ''
  ).toLowerCase();

  if (
    rawStatus === 'failed' ||
    rawStatus === 'cancelled' ||
    rawStatus === 'expired'
  ) {
    if (payment.status !== 'paid') {
      store.payments[idx] = {
        ...payment,
        status: 'failed',
        rawWebhookPayload: rawBody,
      };
      await saveStoreAsync(store);
    }
    return NextResponse.json({ ok: true, status: 'failed' });
  }

  if (
    rawStatus !== 'completed' &&
    rawStatus !== 'succeeded' &&
    rawStatus !== 'success' &&
    rawStatus !== 'paid'
  ) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const amountRaw =
    nestedData.amount ??
    (nestedData.invoice as Record<string, unknown> | undefined)?.total_amount;
  if (
    amountRaw !== undefined &&
    !Number.isNaN(Number(amountRaw)) &&
    Math.round(Number(amountRaw)) < payment.amountFcfa
  ) {
    return NextResponse.json(
      { error: 'Montant webhook inférieur au tarif serveur.' },
      { status: 422 }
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

  store.payments[idx] = {
    ...result.updatedPayment,
    rawWebhookPayload: rawBody,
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
    ok: true,
    status: 'paid',
    alreadyProcessed: result.alreadyProcessed,
    reference,
  });
}
