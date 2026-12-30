import type { Course, Entitlement, PaymentMethod, PaymentRecord, Plan } from './types';
import { computeRenewalEndsAt } from './subscription';

export const PAYMENT_PROVIDERS: Record<
  PaymentMethod,
  {
    id: PaymentMethod;
    displayName: string;
    currency: 'XOF';
    webhookHeader: string;
    signatureMode: 'sha512_master_key' | 'hmac_sha256';
  }
> = {
  paydunya: {
    id: 'paydunya',
    displayName: 'PayDunya',
    currency: 'XOF',
    webhookHeader: 'x-paydunya-hash',
    signatureMode: 'sha512_master_key',
  },
  wave: {
    id: 'wave',
    displayName: 'Wave',
    currency: 'XOF',
    webhookHeader: 'wave-signature',
    signatureMode: 'hmac_sha256',
  },
  orange_money: {
    id: 'orange_money',
    displayName: 'Orange Money',
    currency: 'XOF',
    webhookHeader: 'x-orange-signature',
    signatureMode: 'hmac_sha256',
  },
  visa: {
    id: 'visa',
    displayName: 'Carte Visa',
    currency: 'XOF',
    webhookHeader: 'x-visa-signature',
    signatureMode: 'hmac_sha256',
  },
  whatsapp: {
    id: 'whatsapp',
    displayName: 'WhatsApp (Wave / Orange Money)',
    currency: 'XOF',
    webhookHeader: '',
    signatureMode: 'hmac_sha256',
  },
};

/**
 * Manual payment flow: the learner pays via Wave / Orange Money and sends the proof on WhatsApp.
 * An admin then validates the pending payment from the back-office.
 */
export function buildWhatsAppPaymentUrl(params: {
  phoneNumber: string;
  reference: string;
  userName: string;
  userEmail?: string;
  label: string;
  amountFcfa: number;
}): string {
  const digits = params.phoneNumber.replace(/\D/g, '');
  const lines = [
    'Bonjour Learnity, je souhaite régler mon accès.',
    `Référence : ${params.reference}`,
    `Offre : ${params.label}`,
    `Montant : ${params.amountFcfa.toLocaleString('fr-FR')} FCFA`,
    `Nom : ${params.userName}`,
    ...(params.userEmail ? [`Email : ${params.userEmail}`] : []),
    'Je vous envoie la preuve de paiement (Wave / Orange Money) ci-dessous.',
  ];
  return `https://wa.me/${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export interface PaymentProviderStatus {
  provider: PaymentMethod;
  displayName: string;
  apiConfigured: boolean;
  webhookConfigured: boolean;
  mode: 'optional_sandbox' | 'live_api';
}

/**
 * External payment APIs (Wave, Orange Money, PayDunya, Visa) are optional:
 * when credentials are omitted, Learnity runs in server-side sandbox mode.
 */
export function getPaymentProviderStatus(
  provider: PaymentMethod,
  env: Record<string, string | undefined> = process.env
): PaymentProviderStatus {
  let apiConfigured = false;
  let webhookConfigured = false;

  if (provider === 'paydunya') {
    const hasMaster = Boolean(env.PAYDUNYA_MASTER_KEY?.trim());
    const hasPrivate = Boolean(env.PAYDUNYA_PRIVATE_KEY?.trim());
    const hasToken = Boolean(env.PAYDUNYA_TOKEN?.trim());
    apiConfigured = hasMaster && hasPrivate && hasToken;
    webhookConfigured = hasMaster;
  } else if (provider === 'wave') {
    apiConfigured = Boolean(env.WAVE_API_KEY?.trim());
    webhookConfigured = Boolean(env.WAVE_WEBHOOK_SECRET?.trim());
  } else if (provider === 'orange_money') {
    apiConfigured = Boolean(
      env.ORANGE_MONEY_MERCHANT_KEY?.trim() && env.ORANGE_MONEY_ACCESS_TOKEN?.trim()
    );
    webhookConfigured = Boolean(env.ORANGE_MONEY_WEBHOOK_SECRET?.trim());
  } else if (provider === 'visa') {
    apiConfigured = Boolean(
      env.VISA_API_KEY?.trim() && env.VISA_CHECKOUT_API_URL?.trim()
    );
    webhookConfigured = Boolean(env.VISA_WEBHOOK_SECRET?.trim());
  } else if (provider === 'whatsapp') {
    apiConfigured = false;
    webhookConfigured = false;
  }

  return {
    provider,
    displayName: PAYMENT_PROVIDERS[provider].displayName,
    apiConfigured,
    webhookConfigured,
    mode: apiConfigured ? 'live_api' : 'optional_sandbox',
  };
}

export function isOptionalSandboxPaymentAllowed(
  env: Record<string, string | undefined> = process.env
): boolean {
  return env.ALLOW_DEMO_PAYMENT_SIMULATION?.trim().toLowerCase() === 'true';
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (normA.length === 0 || normA.length !== normB.length) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i++) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

export async function computeHmacSha256Hex(secret: string, payload: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return toHex(sig);
}

export async function computeSha512Hex(value: string): Promise<string> {
  const encoder = new TextEncoder();
  const digest = await crypto.subtle.digest('SHA-512', encoder.encode(value));
  return toHex(digest);
}

/**
 * Server-only webhook signature verifier compatible with both Node.js & Convex V8 isolate (WebCrypto).
 * Never validate a payment from client code: webhooks must prove authenticity via secret HMAC or PayDunya master hash.
 */
export async function verifyProviderWebhookSignature(params: {
  provider: PaymentMethod;
  rawBody: string;
  signatureHeader: string | null | undefined;
  secret: string | undefined;
  paydunyaPayloadHash?: string;
}): Promise<{ valid: boolean; reason?: string }> {
  const secret = params.secret?.trim();
  if (!secret) {
    return { valid: false, reason: 'Webhook secret not configured on server.' };
  }

  if (params.provider === 'paydunya') {
    const providedHash = (params.paydunyaPayloadHash ?? params.signatureHeader ?? '').trim();
    if (!providedHash) {
      return { valid: false, reason: 'Missing PayDunya IPN hash.' };
    }
    const expected = await computeSha512Hex(secret);
    return constantTimeEqualHex(providedHash, expected)
      ? { valid: true }
      : { valid: false, reason: 'Invalid PayDunya SHA-512 hash.' };
  }

  const rawSig = (params.signatureHeader ?? '').trim();
  if (!rawSig) {
    return { valid: false, reason: `Missing ${PAYMENT_PROVIDERS[params.provider].displayName} signature header.` };
  }

  if (params.provider === 'wave') {
    // Wave-Signature format: "t=<unix_seconds>,v1=<hex>" signing `${timestamp}${rawBody}`
    const parts = rawSig.split(',').map((p) => p.trim());
    const tPart = parts.find((p) => p.startsWith('t='))?.slice(2);
    const v1Part = parts.find((p) => p.startsWith('v1='))?.slice(3);

    if (tPart && v1Part) {
      const tsSeconds = Number(tPart);
      const nowSeconds = Math.floor(Date.now() / 1000);
      if (!Number.isFinite(tsSeconds) || Math.abs(nowSeconds - tsSeconds) > 300) {
        return { valid: false, reason: 'Wave webhook timestamp expired or invalid.' };
      }
      const expected = await computeHmacSha256Hex(secret, `${tPart}${params.rawBody}`);
      return constantTimeEqualHex(v1Part, expected)
        ? { valid: true }
        : { valid: false, reason: 'Invalid Wave HMAC signature.' };
    }
  }

  // Generic HMAC-SHA256 fallback ("v1=<hex>", "sha256=<hex>", or bare "<hex>")
  const normalizedHex = rawSig.includes('=')
    ? rawSig
        .split(',')
        .map((part) => part.trim())
        .find((part) => part.startsWith('v1=') || part.startsWith('sha256='))
        ?.split('=')[1] ?? rawSig
    : rawSig;

  const expected = await computeHmacSha256Hex(secret, params.rawBody);
  return constantTimeEqualHex(normalizedHex, expected)
    ? { valid: true }
    : { valid: false, reason: `Invalid ${PAYMENT_PROVIDERS[params.provider].displayName} HMAC signature.` };
}

/**
 * Generates a collision-resistant, human-readable payment reference (e.g. LRN-2026-K8M4P9X2)
 * using Web Crypto (works in Node.js, Convex V8 runtime, and browsers).
 */
export function generatePaymentReference(date: Date = new Date()): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let token = '';
  for (let i = 0; i < 8; i++) {
    token += alphabet.charAt(bytes[i] % alphabet.length);
  }
  return `LRN-${date.getFullYear()}-${token}`;
}

/**
 * BR-04 & BR-05: Prices are always read from server catalog (integer FCFA), never trusted from client.
 */
export function resolveCheckoutPrice(params: {
  plan?: Plan | null;
  course?: Course | null;
}): { amountFcfa: number; label: string; scopes: ('all_courses' | 'reinforcement' | 'course')[] } {
  if (params.plan) {
    return {
      amountFcfa: Math.round(params.plan.priceFcfa),
      label: params.plan.name,
      scopes: params.plan.scopes,
    };
  }
  if (params.course) {
    return {
      amountFcfa: Math.round(params.course.lifetimePriceFcfa),
      label: `${params.course.title} (à vie)`,
      scopes: ['course'],
    };
  }
  throw new Error('Offre ou cours introuvable pour le paiement.');
}

/**
 * PAY-04: Idempotent webhook processor.
 * Receiving the same payment confirmation twice never duplicates entitlements.
 */
export function processPaymentWebhook(params: {
  payment: PaymentRecord;
  existingEntitlements: Entitlement[];
  plan?: Plan;
  now?: Date;
}): {
  alreadyProcessed: boolean;
  updatedPayment: PaymentRecord;
  createdOrExtendedEntitlements: Entitlement[];
} {
  if (params.payment.status === 'paid') {
    return {
      alreadyProcessed: true,
      updatedPayment: params.payment,
      createdOrExtendedEntitlements: [],
    };
  }

  const now = params.now ?? new Date();
  const updatedPayment: PaymentRecord = {
    ...params.payment,
    status: 'paid',
  };

  const results: Entitlement[] = [];

  if (params.payment.courseId) {
    const alreadyOwned = params.existingEntitlements.some(
      (e) =>
        e.userId === params.payment.userId &&
        e.scope === 'course' &&
        e.courseId === params.payment.courseId &&
        e.active
    );
    if (!alreadyOwned) {
      results.push({
        id: `ent_${params.payment.id}_course`,
        userId: params.payment.userId,
        scope: 'course',
        courseId: params.payment.courseId,
        startsAt: now.toISOString(),
        endsAt: null,
        source: 'payment',
        active: true,
      });
    }
  } else if (params.plan) {
    for (const scope of params.plan.scopes) {
      const existing = params.existingEntitlements.find(
        (e) => e.userId === params.payment.userId && e.scope === scope && e.active
      );
      const nextEndsAt = computeRenewalEndsAt(
        existing?.endsAt ?? null,
        params.plan.durationDays,
        now
      );
      results.push({
        id: existing ? existing.id : `ent_${params.payment.id}_${scope}`,
        userId: params.payment.userId,
        scope,
        planId: params.plan.id,
        startsAt: existing ? existing.startsAt : now.toISOString(),
        endsAt: nextEndsAt,
        source: 'payment',
        active: true,
      });
    }
  }

  return {
    alreadyProcessed: false,
    updatedPayment,
    createdOrExtendedEntitlements: results,
  };
}
