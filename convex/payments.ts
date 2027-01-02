import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import {
  paymentProviderValidator,
  paymentStatusValidator,
} from './schema';
import { generatePaymentReference } from '../lib/core/payment';
import { authComponent } from './auth';
import {
  canAuthAccessUnchk,
  getOptionalAuthUser,
  isAdminRole,
  normalizeRole,
  requireAuthUser,
  requirePermission,
} from './lib/rbac';
import { throwAppError } from './lib/errors';
import { findPlanById } from '../lib/core/plans';
import { canAccessUnchk, isReinforcementPlan } from '../lib/core/unchk-access';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Resolves the authoritative price for a plan: the admin-managed `plans`
 * table first (kept in sync by the admin UI), then the static bootstrap
 * catalog. Returns null when the plan is missing or not payable.
 */
async function resolvePayablePlan(
  ctx: QueryCtx | MutationCtx,
  planId: string
): Promise<{
  id: string;
  name: string;
  priceFcfa: number;
  durationDays: number;
  scopes: readonly ('all_courses' | 'reinforcement')[];
  displayOn: 'public' | 'reinforcement';
} | null> {
  const row = await ctx.db
    .query('plans')
    .withIndex('by_plan_id', (q) => q.eq('planId', planId))
    .unique();
  if (row) {
    if (row.priceFcfa <= 0) return null;
    return {
      id: row.planId,
      name: row.name,
      priceFcfa: Math.round(row.priceFcfa),
      durationDays: row.durationDays,
      scopes: row.scopes,
      displayOn: row.displayOn,
    };
  }
  const plan = findPlanById(planId);
  if (!plan || plan.priceFcfa <= 0) return null;
  return {
    id: plan.id,
    name: plan.name,
    priceFcfa: Math.round(plan.priceFcfa),
    durationDays: plan.durationDays,
    scopes: plan.scopes,
    displayOn: plan.displayOn,
  };
}

async function applyVerifiedPayment(
  ctx: MutationCtx,
  payment: Doc<'payments'>,
  options: {
    externalTransactionId?: string;
    rawPayload?: string;
    validatedBy?: Id<'users'>;
    receivedAmountFcfa?: number;
    operatorTxId?: string;
  } = {}
) {
  const now = Date.now();
  await ctx.db.patch('payments', payment._id, {
    status: 'paid',
    webhookVerified: true,
    externalTransactionId:
      options.externalTransactionId ?? payment.externalTransactionId,
    rawWebhookPayload: options.rawPayload,
    verifiedAt: now,
    ...(options.validatedBy ? { validatedBy: options.validatedBy, validatedAt: now } : {}),
    ...(options.receivedAmountFcfa !== undefined
      ? { receivedAmountFcfa: Math.round(options.receivedAmountFcfa) }
      : {}),
    ...(options.operatorTxId ? { operatorTxId: options.operatorTxId.trim() } : {}),
    updatedAt: now,
  });

  const createdSubscriptionIds: string[] = [];

  if (payment.courseId) {
    const existingSubs = await ctx.db
      .query('subscriptions')
      .withIndex('by_user_scope', (q) =>
        q.eq('userId', payment.userId).eq('scope', 'course')
      )
      .collect();
    const alreadyOwned = existingSubs.find(
      (s) => s.courseId === payment.courseId && s.status !== 'revoked'
    );

    if (!alreadyOwned) {
      const subId = await ctx.db.insert('subscriptions', {
        userId: payment.userId,
        scope: 'course',
        courseId: payment.courseId,
        status: 'active',
        startsAt: now,
        endsAt: null,
        source: 'payment',
        paymentId: payment._id,
        createdAt: now,
        updatedAt: now,
      });
      createdSubscriptionIds.push(subId);
    }

    const existingEnrollment = await ctx.db
      .query('enrollments')
      .withIndex('by_user_course', (q) =>
        q.eq('userId', payment.userId).eq('courseId', payment.courseId!)
      )
      .unique();
    if (!existingEnrollment) {
      await ctx.db.insert('enrollments', {
        userId: payment.userId,
        courseId: payment.courseId,
        status: 'active',
        accessSource: 'lifetime_purchase',
        enrolledAt: now,
        lastAccessedAt: now,
      });
    }
  } else if (payment.planId) {
    const plan = await resolvePayablePlan(ctx, payment.planId);
    if (plan) {
      for (const scope of plan.scopes) {
        const existingSubs = await ctx.db
          .query('subscriptions')
          .withIndex('by_user_scope', (q) =>
            q.eq('userId', payment.userId).eq('scope', scope)
          )
          .collect();
        const current = existingSubs.find((s) => s.status !== 'revoked');
        const nextEndsAt =
          plan.durationDays > 0
            ? Math.max(now, current?.endsAt ?? now) +
              plan.durationDays * DAY_MS
            : null;

        if (current) {
          await ctx.db.patch('subscriptions', current._id, {
            planId: plan.id,
            status: 'active',
            endsAt: nextEndsAt,
            paymentId: payment._id,
            updatedAt: now,
          });
          createdSubscriptionIds.push(current._id);
        } else {
          const subId = await ctx.db.insert('subscriptions', {
            userId: payment.userId,
            planId: plan.id,
            scope,
            status: 'active',
            startsAt: now,
            endsAt: nextEndsAt,
            source: 'payment',
            paymentId: payment._id,
            createdAt: now,
            updatedAt: now,
          });
          createdSubscriptionIds.push(subId);
        }
      }
    }
  }

  await ctx.db.insert('notifications', {
    userId: payment.userId,
    type: 'payment',
    title: 'Paiement confirmé',
    message: `${payment.label} (${payment.amountFcfa.toLocaleString('fr-FR')} FCFA) validé côté serveur.`,
    linkUrl: '/tableau-de-bord',
    read: false,
    createdAt: now,
  });

  const payer = await ctx.db.get(payment.userId);
  if (payer?.email) {
    await ctx.scheduler.runAfter(
      0,
      internal.actions.emails.sendPaymentConfirmed,
      {
        toEmail: payer.email,
        toName: payer.name,
        label: payment.label,
        amountFcfa: payment.amountFcfa,
        reference: payment.externalTransactionId ?? String(payment._id),
      }
    );
  }

  return {
    alreadyProcessed: false,
    paymentId: payment._id,
    subscriptionIds: createdSubscriptionIds,
  };
}

function sanitizePaymentForClient<
  T extends {
    rawWebhookPayload?: string;
  },
>(payment: T): Omit<T, 'rawWebhookPayload'> {
  const { rawWebhookPayload: _stripped, ...rest } = payment;
  return rest;
}

export const myPayments = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return [];
    const rows = await ctx.db
      .query('payments')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .collect();
    return rows
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(sanitizePaymentForClient);
  },
});

export const listAllForAdmin = query({
  args: {
    status: v.optional(paymentStatusValidator),
    provider: v.optional(paymentProviderValidator),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'payment:read_all');
    const max = Math.min(Math.max(Math.floor(args.limit ?? 500), 1), 1000);
    const rows =
      args.provider && args.status
        ? await ctx.db
            .query('payments')
            .withIndex('by_provider_status', (q) =>
              q.eq('provider', args.provider!).eq('status', args.status!)
            )
            .order('desc')
            .take(max)
        : args.status
          ? await ctx.db
              .query('payments')
              .withIndex('by_status', (q) => q.eq('status', args.status!))
              .order('desc')
              .take(max)
          : await ctx.db.query('payments').order('desc').take(max);

    return rows
      .filter((p) => (args.provider ? p.provider === args.provider : true))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(sanitizePaymentForClient);
  },
});

export const getCheckoutTargetInternal = internalQuery({
  args: {
    authUserId: v.string(),
    planId: v.optional(v.string()),
    courseId: v.optional(v.id('courses')),
  },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query('users')
      .withIndex('by_auth_user_id', (q) => q.eq('authUserId', args.authUserId))
      .unique();
    if (!user || !user.isActive) {
      throwAppError('UNAUTHENTICATED', 'Profil utilisateur Learnity introuvable.');
    }

    if (args.planId) {
      const plan = await resolvePayablePlan(ctx, args.planId);
      if (!plan) {
        throwAppError(
          'VALIDATION_ERROR',
          'Plan payant introuvable dans le catalogue serveur.'
        );
      }
      let liveEmailVerified = Boolean(user.emailVerified);
      if (!liveEmailVerified) {
        try {
          const baUser = await authComponent.getAnyUserById(ctx, args.authUserId);
          if (baUser && Boolean(baUser.emailVerified)) {
            liveEmailVerified = true;
          }
        } catch {
          // ignore missing Better Auth record
        }
      }
      if (
        isReinforcementPlan(plan) &&
        !canAccessUnchk({
          email: user.email,
          emailVerified: liveEmailVerified,
          roleName: user.roleName,
        })
      ) {
        throwAppError(
          'FORBIDDEN',
          'Les offres Renforcement UNCHK sont réservées aux étudiants UNCHK vérifiés (@unchk.edu.sn).'
        );
      }
      return {
        user,
        amountFcfa: plan.priceFcfa,
        label: plan.name,
        planId: plan.id,
        courseId: undefined,
      };
    }

    if (args.courseId) {
      const course = await ctx.db.get(args.courseId);
      if (!course || course.status === 'Archivé') {
        throwAppError('NOT_FOUND', 'Formation introuvable.');
      }
      if (course.kind === 'reinforcement') {
        throwAppError(
          'VALIDATION_ERROR',
          'Le renforcement UNCHK est accessible uniquement via le Pass Renforcement.'
        );
      }
      if (course.lifetimePriceFcfa <= 0) {
        throwAppError(
          'VALIDATION_ERROR',
          'Cette formation est gratuite, aucun paiement requis.'
        );
      }
      return {
        user,
        amountFcfa: Math.round(course.lifetimePriceFcfa),
        label: `${course.title} (à vie)`,
        planId: undefined,
        courseId: course._id,
      };
    }

    throwAppError('VALIDATION_ERROR', 'Précise planId ou courseId pour payer.');
  },
});

export const getByReferenceInternal = internalQuery({
  args: {
    reference: v.string(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query('payments')
      .withIndex('by_reference', (q) => q.eq('reference', args.reference))
      .unique();
  },
});

export const getPaymentForVerificationInternal = internalQuery({
  args: {
    reference: v.string(),
    authUserId: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query('users')
      .withIndex('by_auth_user_id', (q) => q.eq('authUserId', args.authUserId))
      .unique();
    if (!user || !user.isActive) {
      throwAppError('UNAUTHENTICATED', 'Authentification requise.');
    }

    const payment = await ctx.db
      .query('payments')
      .withIndex('by_reference', (q) => q.eq('reference', args.reference.trim()))
      .unique();
    if (!payment) {
      return null;
    }

    const isOwner = payment.userId === user._id;
    const isAdmin = isAdminRole(normalizeRole(user.roleName));
    if (!isOwner && !isAdmin) {
      return null;
    }

    return payment;
  },
});

/**
 * Pending payments eligible for the 15-minute reconciliation cron:
 * providers with a server-to-server verification API (PayDunya, Wave),
 * an external transaction id, younger than the 7-day pending expiry.
 * Oldest first so nothing starves when the batch is capped.
 */
export const listPendingForReconciliationInternal = internalQuery({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const max = Math.min(Math.max(args.limit ?? 50, 1), 200);
    const cutoff = Date.now() - 7 * DAY_MS;
    const [paydunyaRows, waveRows] = await Promise.all([
      ctx.db
        .query('payments')
        .withIndex('by_provider_status', (q) =>
          q.eq('provider', 'paydunya').eq('status', 'pending')
        )
        .take(max),
      ctx.db
        .query('payments')
        .withIndex('by_provider_status', (q) =>
          q.eq('provider', 'wave').eq('status', 'pending')
        )
        .take(max),
    ]);
    return [...paydunyaRows, ...waveRows]
      .filter(
        (p) =>
          p.externalTransactionId !== undefined &&
          p.createdAt >= cutoff
      )
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, max)
      .map((p) => ({
        reference: p.reference,
        provider: p.provider,
        status: p.status,
        externalTransactionId: p.externalTransactionId,
        amountFcfa: p.amountFcfa,
      }));
  },
});

export const createPendingInternal = internalMutation({
  args: {
    reference: v.string(),
    userId: v.id('users'),
    userName: v.string(),
    planId: v.optional(v.string()),
    courseId: v.optional(v.id('courses')),
    label: v.string(),
    provider: paymentProviderValidator,
    amountFcfa: v.number(),
    phoneOrLast4: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('payments')
      .withIndex('by_reference', (q) => q.eq('reference', args.reference))
      .unique();
    if (existing) {
      return existing._id;
    }

    const now = Date.now();
    return await ctx.db.insert('payments', {
      reference: args.reference,
      userId: args.userId,
      userName: args.userName,
      planId: args.planId,
      courseId: args.courseId,
      label: args.label,
      provider: args.provider,
      amountFcfa: Math.round(args.amountFcfa),
      currency: 'XOF',
      status: 'pending',
      phoneOrLast4: args.phoneOrLast4,
      webhookVerified: false,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const attachCheckoutDetailsInternal = internalMutation({
  args: {
    paymentId: v.id('payments'),
    externalTransactionId: v.optional(v.string()),
    checkoutUrl: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.paymentId, {
      ...(args.externalTransactionId
        ? { externalTransactionId: args.externalTransactionId }
        : {}),
      ...(args.checkoutUrl ? { checkoutUrl: args.checkoutUrl } : {}),
      updatedAt: Date.now(),
    });
  },
});

/**
 * Server-only internal mutation called exclusively after webhook HMAC/SHA-512 signature verification
 * or verified server-to-server provider API confirmation.
 */
export const confirmVerifiedPaymentInternal = internalMutation({
  args: {
    reference: v.string(),
    provider: paymentProviderValidator,
    externalTransactionId: v.optional(v.string()),
    verifiedAmountFcfa: v.optional(v.number()),
    rawPayload: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const payment = await ctx.db
      .query('payments')
      .withIndex('by_reference', (q) => q.eq('reference', args.reference))
      .unique();

    if (!payment) {
      throwAppError(
        'NOT_FOUND',
        `Transaction introuvable pour la référence ${args.reference}.`
      );
    }

    if (payment.provider !== args.provider) {
      throwAppError(
        'VALIDATION_ERROR',
        `Fournisseur incohérent (${args.provider} reçu, ${payment.provider} attendu).`
      );
    }

    // Strict idempotency: already paid payments are never re-applied
    if (payment.status === 'paid') {
      return { alreadyProcessed: true, paymentId: payment._id };
    }

    if (
      args.verifiedAmountFcfa !== undefined &&
      Math.round(args.verifiedAmountFcfa) < payment.amountFcfa
    ) {
      await ctx.db.patch(payment._id, {
        status: 'failed',
        rawWebhookPayload: args.rawPayload,
        updatedAt: Date.now(),
      });
      throwAppError(
        'ANTI_FRAUD_BLOCKED',
        'Montant confirmé inférieur au tarif serveur.'
      );
    }

    return await applyVerifiedPayment(ctx, payment, {
      externalTransactionId: args.externalTransactionId,
      rawPayload: args.rawPayload,
    });
  },
});

/**
 * Manual WhatsApp checkout request: always computes canonical price server-side.
 * Admin validates once payment proof (Wave / Orange Money) is verified.
 */
export const requestWhatsApp = mutation({
  args: {
    planId: v.optional(v.string()),
    courseId: v.optional(v.id('courses')),
    phoneOrLast4: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);

    let amountFcfa = 0;
    let label = '';
    let planId: string | undefined;
    let courseId: Id<'courses'> | undefined;

    if (args.planId) {
      const plan = await resolvePayablePlan(ctx, args.planId);
      if (!plan) {
        throwAppError(
          'VALIDATION_ERROR',
          'Plan payant introuvable dans le catalogue serveur.'
        );
      }
      if (isReinforcementPlan(plan) && !canAuthAccessUnchk(auth)) {
        throwAppError(
          'FORBIDDEN',
          'Les offres Renforcement UNCHK sont réservées aux étudiants UNCHK vérifiés (@unchk.edu.sn).'
        );
      }
      amountFcfa = plan.priceFcfa;
      label = plan.name;
      planId = plan.id;
    } else if (args.courseId) {
      const course = await ctx.db.get('courses', args.courseId);
      if (!course || course.status === 'Archivé') {
        throwAppError('NOT_FOUND', 'Formation introuvable.');
      }
      if (course.kind === 'reinforcement') {
        throwAppError(
          'VALIDATION_ERROR',
          'Le renforcement UNCHK est accessible uniquement via le Pass Renforcement.'
        );
      }
      if (course.lifetimePriceFcfa <= 0) {
        throwAppError(
          'VALIDATION_ERROR',
          'Cette formation est gratuite, aucun paiement requis.'
        );
      }
      amountFcfa = Math.round(course.lifetimePriceFcfa);
      label = `${course.title} (à vie)`;
      courseId = course._id;
    } else {
      throwAppError('VALIDATION_ERROR', 'Précise planId ou courseId pour payer.');
    }

    const reference = generatePaymentReference();
    const now = Date.now();
    const paymentId = await ctx.db.insert('payments', {
      reference,
      userId: auth.appUser._id,
      userName: auth.appUser.name,
      planId,
      courseId,
      label,
      provider: 'whatsapp',
      amountFcfa,
      currency: 'XOF',
      status: 'pending',
      phoneOrLast4: (args.phoneOrLast4 ?? '').trim().slice(0, 24),
      webhookVerified: false,
      createdAt: now,
      updatedAt: now,
    });

    return {
      paymentId,
      reference,
      amountFcfa,
      label,
      status: 'pending' as const,
      userName: auth.appUser.name,
      userEmail: auth.appUser.email,
    };
  },
});

/**
 * Admin confirmation for manual WhatsApp payments (Wave / Orange Money).
 * Idempotent: confirming an already paid payment is a safe no-op.
 */
export const adminConfirm = mutation({
  args: {
    paymentId: v.id('payments'),
    receivedAmountFcfa: v.optional(v.number()),
    operatorTxId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await requirePermission(ctx, 'payment:reconcile');
    const payment = await ctx.db.get('payments', args.paymentId);
    if (!payment) {
      throwAppError('NOT_FOUND', 'Paiement introuvable.');
    }
    if (payment.status === 'paid') {
      return { alreadyProcessed: true, paymentId: payment._id };
    }
    if (payment.status === 'refunded' || payment.status === 'failed') {
      throwAppError(
        'VALIDATION_ERROR',
        `Paiement ${payment.status} : impossible de le valider.`
      );
    }

    return await applyVerifiedPayment(ctx, payment, {
      validatedBy: admin.appUser._id,
      receivedAmountFcfa: args.receivedAmountFcfa ?? payment.amountFcfa,
      operatorTxId: args.operatorTxId,
    });
  },
});

/**
 * Admin rejection for a pending manual WhatsApp payment.
 */
export const adminReject = mutation({
  args: {
    paymentId: v.id('payments'),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await requirePermission(ctx, 'payment:reconcile');
    const payment = await ctx.db.get('payments', args.paymentId);
    if (!payment) {
      throwAppError('NOT_FOUND', 'Paiement introuvable.');
    }
    if (payment.status !== 'pending') {
      throwAppError(
        'VALIDATION_ERROR',
        'Seul un paiement en attente peut être rejeté.'
      );
    }

    const now = Date.now();
    const reason = args.reason?.trim() || undefined;
    await ctx.db.patch('payments', payment._id, {
      status: 'failed',
      rejectedReason: reason,
      validatedBy: admin.appUser._id,
      validatedAt: now,
      updatedAt: now,
    });

    await ctx.db.insert('notifications', {
      userId: payment.userId,
      type: 'payment',
      title: 'Paiement non validé',
      message: reason
        ? `Ta demande ${payment.reference} n'a pas été validée : ${reason}`
        : `Ta demande ${payment.reference} n'a pas été validée. Contacte-nous sur WhatsApp.`,
      linkUrl: '/abonnement',
      read: false,
      createdAt: now,
    });

    return { paymentId: payment._id, status: 'failed' as const };
  },
});

export const failPaymentInternal = internalMutation({
  args: {
    reference: v.string(),
    status: v.union(v.literal('failed'), v.literal('expired')),
    rawPayload: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const payment = await ctx.db
      .query('payments')
      .withIndex('by_reference', (q) => q.eq('reference', args.reference))
      .unique();
    if (!payment || payment.status === 'paid') {
      return { updated: false };
    }
    await ctx.db.patch(payment._id, {
      status: args.status,
      rawWebhookPayload: args.rawPayload,
      updatedAt: Date.now(),
    });
    return { updated: true, paymentId: payment._id };
  },
});

/**
 * SuperAdmin / Finance Admin refund mutation — revokes linked payment subscriptions safely.
 */
export const adminRefund = mutation({
  args: {
    paymentId: v.id('payments'),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'payment:refund');
    const payment = await ctx.db.get(args.paymentId);
    if (!payment) {
      throwAppError('NOT_FOUND', 'Paiement introuvable.');
    }
    if (payment.status !== 'paid') {
      throwAppError(
        'VALIDATION_ERROR',
        'Seul un paiement confirmé peut être remboursé.'
      );
    }

    const now = Date.now();
    await ctx.db.patch(payment._id, {
      status: 'refunded',
      updatedAt: now,
    });

    const userSubs = await ctx.db
      .query('subscriptions')
      .withIndex('by_user', (q) => q.eq('userId', payment.userId))
      .collect();
    for (const sub of userSubs) {
      if (sub.paymentId === payment._id) {
        await ctx.db.patch(sub._id, { status: 'revoked', updatedAt: now });
      }
    }

    await ctx.db.insert('notifications', {
      userId: payment.userId,
      type: 'payment',
      title: 'Paiement remboursé',
      message: `La transaction ${payment.reference} a été remboursée.`,
      linkUrl: '/paiement',
      read: false,
      createdAt: now,
    });

    return { paymentId: payment._id, status: 'refunded' as const };
  },
});

/**
 * Bridge mutation used by Next.js /api/payments to mirror a pending WhatsApp
 * request into Convex using canonical reference + optional course slug.
 */
export const syncPendingByReference = mutation({
  args: {
    reference: v.string(),
    planId: v.optional(v.string()),
    courseSlug: v.optional(v.string()),
    label: v.string(),
    amountFcfa: v.number(),
    phoneOrLast4: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const reference = args.reference.trim();
    if (!reference) {
      throwAppError('VALIDATION_ERROR', 'Référence de paiement manquante.');
    }

    const existing = await ctx.db
      .query('payments')
      .withIndex('by_reference', (q) => q.eq('reference', reference))
      .unique();
    if (existing) {
      if (existing.userId !== auth.appUser._id && !isAdminRole(auth.role)) {
        throwAppError(
          'FORBIDDEN',
          'Cette référence de paiement n’est pas accessible depuis ce compte.'
        );
      }
      return { paymentId: existing._id, alreadyExists: true };
    }

    let courseId: Id<'courses'> | undefined;
    let amountFcfa: number | null = null;
    let label: string | null = null;
    const planId = args.planId;

    if (planId) {
      const plan = await resolvePayablePlan(ctx, planId);
      if (plan) {
        if (isReinforcementPlan(plan) && !canAuthAccessUnchk(auth)) {
          throwAppError(
            'FORBIDDEN',
            'Les offres Renforcement UNCHK sont réservées aux étudiants UNCHK vérifiés (@unchk.edu.sn).'
          );
        }
        amountFcfa = plan.priceFcfa;
        label = plan.name;
      }
    } else if (args.courseSlug) {
      const course = await ctx.db
        .query('courses')
        .withIndex('by_slug', (q) => q.eq('slug', args.courseSlug!))
        .unique();
      if (course?.kind === 'reinforcement') {
        throwAppError(
          'FORBIDDEN',
          'Le renforcement UNCHK est accessible uniquement via le Pass Renforcement réservé aux étudiants UNCHK vérifiés.'
        );
      }
      if (course && course.lifetimePriceFcfa > 0) {
        courseId = course._id;
        amountFcfa = Math.round(course.lifetimePriceFcfa);
        label = `${course.title} (à vie)`;
      }
    }

    if (amountFcfa === null || amountFcfa <= 0 || !label) {
      throwAppError(
        'VALIDATION_ERROR',
        'Offre ou formation payante introuvable dans le catalogue.'
      );
    }

    const now = Date.now();
    const paymentId = await ctx.db.insert('payments', {
      reference,
      userId: auth.appUser._id,
      userName: auth.appUser.name,
      planId,
      courseId,
      label,
      provider: 'whatsapp',
      amountFcfa,
      currency: 'XOF',
      status: 'pending',
      phoneOrLast4: (args.phoneOrLast4 ?? '').trim().slice(0, 24),
      webhookVerified: false,
      createdAt: now,
      updatedAt: now,
    });

    return { paymentId, alreadyExists: false };
  },
});

export const adminConfirmByReference = mutation({
  args: {
    reference: v.string(),
    receivedAmountFcfa: v.optional(v.number()),
    operatorTxId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await requirePermission(ctx, 'payment:reconcile');
    const payment = await ctx.db
      .query('payments')
      .withIndex('by_reference', (q) => q.eq('reference', args.reference.trim()))
      .unique();
    if (!payment) {
      return { synced: false, reason: 'not_found' as const };
    }
    if (payment.status === 'paid') {
      return { synced: true, alreadyProcessed: true, paymentId: payment._id };
    }
    if (payment.status === 'refunded' || payment.status === 'failed') {
      return { synced: false, reason: payment.status };
    }
    const result = await applyVerifiedPayment(ctx, payment, {
      validatedBy: admin.appUser._id,
      receivedAmountFcfa: args.receivedAmountFcfa ?? payment.amountFcfa,
      operatorTxId: args.operatorTxId,
    });
    return { synced: true, ...result };
  },
});

export const adminRejectByReference = mutation({
  args: {
    reference: v.string(),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await requirePermission(ctx, 'payment:reconcile');
    const payment = await ctx.db
      .query('payments')
      .withIndex('by_reference', (q) => q.eq('reference', args.reference.trim()))
      .unique();
    if (!payment) {
      return { synced: false, reason: 'not_found' as const };
    }
    if (payment.status !== 'pending') {
      return { synced: false, reason: payment.status };
    }
    const now = Date.now();
    const reason = args.reason?.trim() || undefined;
    await ctx.db.patch('payments', payment._id, {
      status: 'failed',
      rejectedReason: reason,
      validatedBy: admin.appUser._id,
      validatedAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('notifications', {
      userId: payment.userId,
      type: 'payment',
      title: 'Paiement non validé',
      message: reason
        ? `Ta demande ${payment.reference} n'a pas été validée : ${reason}`
        : `Ta demande ${payment.reference} n'a pas été validée. Contacte-nous sur WhatsApp.`,
      linkUrl: '/abonnement',
      read: false,
      createdAt: now,
    });
    return { synced: true, paymentId: payment._id, status: 'failed' as const };
  },
});

export const adminRefundByReference = mutation({
  args: {
    reference: v.string(),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'payment:refund');
    const payment = await ctx.db
      .query('payments')
      .withIndex('by_reference', (q) => q.eq('reference', args.reference.trim()))
      .unique();
    if (!payment) {
      return { synced: false, reason: 'not_found' as const };
    }
    if (payment.status !== 'paid') {
      return { synced: false, reason: payment.status };
    }
    const now = Date.now();
    await ctx.db.patch('payments', payment._id, {
      status: 'refunded',
      updatedAt: now,
    });
    const userSubs = await ctx.db
      .query('subscriptions')
      .withIndex('by_user', (q) => q.eq('userId', payment.userId))
      .collect();
    for (const sub of userSubs) {
      if (sub.paymentId === payment._id) {
        await ctx.db.patch('subscriptions', sub._id, { status: 'revoked', updatedAt: now });
      }
    }
    await ctx.db.insert('notifications', {
      userId: payment.userId,
      type: 'payment',
      title: 'Paiement remboursé',
      message: `La transaction ${payment.reference} a été remboursée.`,
      linkUrl: '/paiement',
      read: false,
      createdAt: now,
    });
    return { synced: true, paymentId: payment._id, status: 'refunded' as const };
  },
});
