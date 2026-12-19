import { httpRouter } from 'convex/server';
import { httpAction } from './_generated/server';
import { internal } from './_generated/api';
import { authComponent, createAuth } from './auth';
import { verifyProviderWebhookSignature } from '../lib/core/payment';
import type { PaymentMethod as AnyPaymentMethod } from '../lib/core/types';

type PaymentMethod = Exclude<AnyPaymentMethod, 'whatsapp'>;

const http = httpRouter();

// Register Better Auth HTTP endpoints (/api/auth/*)
authComponent.registerRoutes(http, createAuth, { cors: true });

function getProviderSecret(provider: PaymentMethod): string | undefined {
  switch (provider) {
    case 'paydunya':
      return process.env.PAYDUNYA_MASTER_KEY;
    case 'wave':
      return process.env.WAVE_WEBHOOK_SECRET;
    case 'orange_money':
      return process.env.ORANGE_MONEY_WEBHOOK_SECRET;
    case 'visa':
      return process.env.VISA_WEBHOOK_SECRET;
  }
}

function makeWebhookHandler(provider: PaymentMethod) {
  return httpAction(async (ctx, request) => {
    const rawBody = await request.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return new Response(
        JSON.stringify({ error: 'Payload JSON invalide.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const signatureHeader =
      provider === 'paydunya'
        ? request.headers.get('x-paydunya-hash')
        : provider === 'wave'
          ? request.headers.get('wave-signature')
          : provider === 'orange_money'
            ? request.headers.get('x-orange-signature')
            : request.headers.get('x-visa-signature');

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
      secret: getProviderSecret(provider),
      paydunyaPayloadHash,
    });

    if (!sigCheck.valid) {
      return new Response(
        JSON.stringify({
          error: sigCheck.reason ?? 'Signature webhook invalide.',
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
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
      return new Response(
        JSON.stringify({ error: 'Référence de paiement absente.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const rawStatus = String(
      nestedData.status ?? nestedData.payment_status ?? parsed.status ?? ''
    ).toLowerCase();

    const externalTransactionId =
      typeof nestedData.id === 'string'
        ? nestedData.id
        : typeof nestedData.token === 'string'
          ? nestedData.token
          : undefined;

    if (
      rawStatus === 'completed' ||
      rawStatus === 'succeeded' ||
      rawStatus === 'success' ||
      rawStatus === 'paid'
    ) {
      const amountRaw =
        nestedData.amount ??
        (nestedData.invoice as Record<string, unknown> | undefined)?.total_amount;
      const verifiedAmountFcfa =
        amountRaw !== undefined && !Number.isNaN(Number(amountRaw))
          ? Math.round(Number(amountRaw))
          : undefined;

      const result = await ctx.runMutation(
        internal.payments.confirmVerifiedPaymentInternal,
        {
          reference,
          provider,
          externalTransactionId,
          verifiedAmountFcfa,
          rawPayload: rawBody,
        }
      );
      return new Response(JSON.stringify({ ok: true, ...result }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (rawStatus === 'failed' || rawStatus === 'cancelled' || rawStatus === 'expired') {
      await ctx.runMutation(internal.payments.failPaymentInternal, {
        reference,
        status: rawStatus === 'expired' ? 'expired' : 'failed',
        rawPayload: rawBody,
      });
    }

    return new Response(JSON.stringify({ ok: true, ignored: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
}

http.route({
  path: '/webhooks/paydunya',
  method: 'POST',
  handler: makeWebhookHandler('paydunya'),
});

http.route({
  path: '/webhooks/wave',
  method: 'POST',
  handler: makeWebhookHandler('wave'),
});

http.route({
  path: '/webhooks/orange-money',
  method: 'POST',
  handler: makeWebhookHandler('orange_money'),
});

http.route({
  path: '/webhooks/visa',
  method: 'POST',
  handler: makeWebhookHandler('visa'),
});

export default http;
