'use node';

import { v } from 'convex/values';
import { action, internalAction, type ActionCtx } from '../_generated/server';
import { internal } from '../_generated/api';
import { paymentProviderValidator } from '../schema';
import { generatePaymentReference } from '../../lib/core/payment';
import { throwAppError } from '../lib/errors';

function generateReference(): string {
  return generatePaymentReference();
}

function resolveSafeReturnUrl(returnUrl: string | undefined, baseSiteUrl: string, fallback: string): string {
  if (!returnUrl) return fallback;
  try {
    const base = new URL(baseSiteUrl);
    const parsed = new URL(returnUrl, base);
    if (parsed.origin === base.origin) {
      return parsed.toString();
    }
  } catch {
    // Ignore malformed returnUrl and fall back to default
  }
  return fallback;
}

export const initiateCheckout = action({
  args: {
    provider: paymentProviderValidator,
    planId: v.optional(v.string()),
    courseId: v.optional(v.id('courses')),
    phoneOrLast4: v.string(),
    returnUrl: v.optional(v.string()),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    paymentId: string;
    reference: string;
    provider: 'paydunya' | 'wave' | 'orange_money' | 'visa' | 'whatsapp';
    amountFcfa: number;
    label: string;
    status: 'pending';
    checkoutUrl: string | null;
    providerConfigured: boolean;
  }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throwAppError(
        'UNAUTHENTICATED',
        'Connecte-toi avant de lancer un paiement.'
      );
    }

    const phoneClean = args.phoneOrLast4.trim();
    if (phoneClean.length < 4 || phoneClean.length > 24) {
      throwAppError(
        'VALIDATION_ERROR',
        'Renseigne un numéro Mobile Money ou les 4 derniers chiffres Visa.'
      );
    }

    // Read canonical price strictly from Convex DB / server catalog
    const target = await ctx.runQuery(
      internal.payments.getCheckoutTargetInternal,
      {
        authUserId: identity.subject,
        planId: args.planId,
        courseId: args.courseId,
      }
    );

    const reference = generateReference();
    const paymentId = await ctx.runMutation(
      internal.payments.createPendingInternal,
      {
        reference,
        userId: target.user._id,
        userName: target.user.name,
        planId: target.planId,
        courseId: target.courseId,
        label: target.label,
        provider: args.provider,
        amountFcfa: target.amountFcfa,
        phoneOrLast4: phoneClean,
      }
    );

    const baseSiteUrl =
      process.env.SITE_URL ?? process.env.APP_URL ?? 'http://localhost:3000';
    const callbackBase =
      process.env.CONVEX_SITE_URL ?? process.env.NEXT_PUBLIC_CONVEX_SITE_URL;
    const defaultSuccessUrl = `${baseSiteUrl}/paiement?reference=${reference}&status=return`;
    const successUrl = resolveSafeReturnUrl(args.returnUrl, baseSiteUrl, defaultSuccessUrl);
    const cancelUrl = `${baseSiteUrl}/paiement?reference=${reference}&status=cancelled`;

    let checkoutUrl: string | null = null;
    let externalTransactionId: string | undefined;
    let providerConfigured = false;

    if (args.provider === 'paydunya') {
      const masterKey = process.env.PAYDUNYA_MASTER_KEY?.trim();
      const privateKey = process.env.PAYDUNYA_PRIVATE_KEY?.trim();
      const token = process.env.PAYDUNYA_TOKEN?.trim();
      if (masterKey && privateKey && token) {
        providerConfigured = true;
        const isLive = process.env.PAYDUNYA_MODE === 'live';
        const endpoint = isLive
          ? 'https://app.paydunya.com/api/v1/checkout-invoice/create'
          : 'https://app.paydunya.com/sandbox-api/v1/checkout-invoice/create';

        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'PAYDUNYA-MASTER-KEY': masterKey,
            'PAYDUNYA-PRIVATE-KEY': privateKey,
            'PAYDUNYA-TOKEN': token,
          },
          body: JSON.stringify({
            invoice: {
              total_amount: target.amountFcfa,
              description: `Learnity — ${target.label}`,
            },
            store: {
              name: 'Learnity',
              website_url: baseSiteUrl,
            },
            custom_data: {
              reference,
              userId: target.user._id,
            },
            actions: {
              cancel_url: cancelUrl,
              return_url: successUrl,
              ...(callbackBase
                ? { callback_url: `${callbackBase}/webhooks/paydunya` }
                : {}),
            },
          }),
        });

        const data = (await resp.json().catch(() => ({}))) as {
          response_code?: string;
          response_text?: string;
          token?: string;
        };
        if (resp.ok && data.response_code === '00' && data.response_text) {
          checkoutUrl = data.response_text;
          externalTransactionId = data.token;
        }
      }
    } else if (args.provider === 'wave') {
      const waveApiKey = process.env.WAVE_API_KEY?.trim();
      if (waveApiKey) {
        providerConfigured = true;
        const resp = await fetch('https://api.wave.com/v1/checkout/sessions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${waveApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: String(target.amountFcfa),
            currency: 'XOF',
            client_reference: reference,
            success_url: successUrl,
            error_url: cancelUrl,
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          id?: string;
          wave_launch_url?: string;
        };
        if (resp.ok && data.wave_launch_url) {
          checkoutUrl = data.wave_launch_url;
          externalTransactionId = data.id;
        }
      }
    } else if (args.provider === 'orange_money') {
      const omMerchantKey = process.env.ORANGE_MONEY_MERCHANT_KEY?.trim();
      const omToken = process.env.ORANGE_MONEY_ACCESS_TOKEN?.trim();
      if (omMerchantKey && omToken) {
        providerConfigured = true;
        const endpoint =
          process.env.ORANGE_MONEY_WEB_PAY_URL ??
          'https://api.orange.com/orange-money-webpay/sn/v1/webpayment';
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${omToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            merchant_key: omMerchantKey,
            currency: 'XOF',
            order_id: reference,
            amount: target.amountFcfa,
            return_url: successUrl,
            cancel_url: cancelUrl,
            notif_url: callbackBase
              ? `${callbackBase}/webhooks/orange-money`
              : `${baseSiteUrl}/api/payments/webhook/orange_money`,
            lang: 'fr',
            reference: 'Learnity',
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          payment_url?: string;
          pay_token?: string;
        };
        if (resp.ok && data.payment_url) {
          checkoutUrl = data.payment_url;
          externalTransactionId = data.pay_token;
        }
      }
    } else if (args.provider === 'visa') {
      const visaApiKey = process.env.VISA_API_KEY?.trim();
      const visaEndpoint = process.env.VISA_CHECKOUT_API_URL?.trim();
      if (visaApiKey && visaEndpoint) {
        providerConfigured = true;
        const resp = await fetch(visaEndpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${visaApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: target.amountFcfa,
            currency: 'XOF',
            reference,
            success_url: successUrl,
            cancel_url: cancelUrl,
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          id?: string;
          checkout_url?: string;
        };
        if (resp.ok && data.checkout_url) {
          checkoutUrl = data.checkout_url;
          externalTransactionId = data.id;
        }
      }
    }

    if (checkoutUrl || externalTransactionId) {
      await ctx.runMutation(internal.payments.attachCheckoutDetailsInternal, {
        paymentId,
        externalTransactionId,
        checkoutUrl: checkoutUrl ?? undefined,
      });
    }

    return {
      paymentId,
      reference,
      provider: args.provider,
      amountFcfa: target.amountFcfa,
      label: target.label,
      status: 'pending',
      checkoutUrl,
      providerConfigured,
    };
  },
});

type ProviderPayment = {
  reference: string;
  provider: 'paydunya' | 'wave' | 'orange_money' | 'visa' | 'whatsapp';
  status: string;
  externalTransactionId?: string;
  amountFcfa: number;
};

/**
 * Server-to-server transaction verification against the upstream payment
 * provider API. Shared by the client-triggered check and the 15-minute
 * reconciliation cron; NEVER trusts client assertions.
 */
async function verifyWithProvider(
  ctx: ActionCtx,
  payment: ProviderPayment
): Promise<{
  verified: boolean;
  status: string;
  message: string;
}> {
    if (payment.status === 'paid') {
      return {
        verified: true,
        status: 'paid',
        message: 'Paiement déjà confirmé côté serveur.',
      };
    }

    if (payment.provider === 'paydunya' && payment.externalTransactionId) {
      const masterKey = process.env.PAYDUNYA_MASTER_KEY?.trim();
      const privateKey = process.env.PAYDUNYA_PRIVATE_KEY?.trim();
      const token = process.env.PAYDUNYA_TOKEN?.trim();
      if (!masterKey || !privateKey || !token) {
        return {
          verified: false,
          status: payment.status,
          message:
            'Configuration PayDunya absente côté serveur. En attente du webhook IPN.',
        };
      }
      const isLive = process.env.PAYDUNYA_MODE === 'live';
      const endpoint = isLive
        ? `https://app.paydunya.com/api/v1/checkout-invoice/confirm/${payment.externalTransactionId}`
        : `https://app.paydunya.com/sandbox-api/v1/checkout-invoice/confirm/${payment.externalTransactionId}`;

      const resp = await fetch(endpoint, {
        headers: {
          'PAYDUNYA-MASTER-KEY': masterKey,
          'PAYDUNYA-PRIVATE-KEY': privateKey,
          'PAYDUNYA-TOKEN': token,
        },
      });
      const data = (await resp.json().catch(() => ({}))) as {
        status?: string;
        invoice?: { total_amount?: number };
      };
      if (resp.ok && data.status === 'completed') {
        await ctx.runMutation(internal.payments.confirmVerifiedPaymentInternal, {
          reference: payment.reference,
          provider: 'paydunya',
          externalTransactionId: payment.externalTransactionId,
          verifiedAmountFcfa: Number(
            data.invoice?.total_amount ?? payment.amountFcfa
          ),
          rawPayload: JSON.stringify(data),
        });
        return {
          verified: true,
          status: 'paid',
          message: 'Paiement PayDunya vérifié côté serveur.',
        };
      }
      return {
        verified: false,
        status: data.status ?? payment.status,
        message: 'Paiement PayDunya pas encore finalisé.',
      };
    }

    if (payment.provider === 'wave' && payment.externalTransactionId) {
      const waveApiKey = process.env.WAVE_API_KEY?.trim();
      if (!waveApiKey) {
        return {
          verified: false,
          status: payment.status,
          message: 'Configuration Wave absente côté serveur. En attente du webhook.',
        };
      }
      const resp = await fetch(
        `https://api.wave.com/v1/checkout/sessions/${payment.externalTransactionId}`,
        {
          headers: { Authorization: `Bearer ${waveApiKey}` },
        }
      );
      const data = (await resp.json().catch(() => ({}))) as {
        payment_status?: string;
        amount?: string;
      };
      if (resp.ok && data.payment_status === 'succeeded') {
        await ctx.runMutation(internal.payments.confirmVerifiedPaymentInternal, {
          reference: payment.reference,
          provider: 'wave',
          externalTransactionId: payment.externalTransactionId,
          verifiedAmountFcfa: data.amount ? Number(data.amount) : undefined,
          rawPayload: JSON.stringify(data),
        });
        return {
          verified: true,
          status: 'paid',
          message: 'Paiement Wave vérifié côté serveur.',
        };
      }
    }

    return {
      verified: false,
      status: payment.status,
      message:
        'En attente de confirmation serveur par le fournisseur de paiement (webhook signé).',
    };
}

export const verifyProviderTransaction = action({
  args: {
    reference: v.string(),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    verified: boolean;
    status: string;
    message: string;
  }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throwAppError('UNAUTHENTICATED', 'Authentification requise.');
    }

    const payment = await ctx.runQuery(
      internal.payments.getPaymentForVerificationInternal,
      { reference: args.reference, authUserId: identity.subject }
    );
    if (!payment) {
      throwAppError('NOT_FOUND', 'Transaction introuvable.');
    }

    return await verifyWithProvider(ctx, payment);
  },
});

/**
 * Reconciliation cron (every 15 minutes, see convex/crons.ts): re-verifies
 * each pending PayDunya/Wave payment directly with the provider, so a lost
 * webhook or a closed browser tab never leaves a paid learner without access.
 * Idempotent: already-paid payments are skipped by verifyWithProvider and
 * confirmVerifiedPaymentInternal.
 */
export const reconcilePendingPayments = internalAction({
  args: {},
  handler: async (
    ctx
  ): Promise<{
    checked: number;
    confirmed: number;
    stillPending: number;
    errors: number;
  }> => {
    const pending: ProviderPayment[] = await ctx.runQuery(
      internal.payments.listPendingForReconciliationInternal,
      {}
    );

    let confirmed = 0;
    let stillPending = 0;
    let errors = 0;

    for (const payment of pending) {
      try {
        const result = await verifyWithProvider(ctx, payment);
        if (result.verified) {
          confirmed += 1;
        } else {
          stillPending += 1;
        }
      } catch {
        errors += 1;
      }
    }

    return { checked: pending.length, confirmed, stillPending, errors };
  },
});
