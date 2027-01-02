import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { ConvexHttpClient } from 'convex/browser';
import { consumeAiQuotaUsage, getTodayDateKey } from '@/lib/core/ai-quota';
import type { AiPreferences } from '@/lib/core/ai-types';
import type { CodeLanguage, WorkspaceFiles } from '@/lib/core/lab-types';
import { LEARNITY_PLANS } from '@/lib/core/plans';
import {
  buildExerciseAttestationPayload,
  buildProjectAttestationPayload,
  signSandboxAttestation,
} from '@/lib/core/sandbox-attestation';
import type { Entitlement, Plan, PlanId, User } from '@/lib/core/types';
import { isConvexAuthConfigured, getConvexUrl } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';
import { saveStoreAsync, type ServerStore } from './store';

/**
 * Returns an anonymous ConvexHttpClient for internal server→Convex calls that
 * don't need a user session (newsletter, contact, audit, plans sync).
 * Returns null when NEXT_PUBLIC_CONVEX_URL is not configured.
 */
function getAnonymousClient(): ConvexHttpClient | null {
  const url = getConvexUrl();
  return url ? new ConvexHttpClient(url) : null;
}

async function getAuthedServer() {
  if (!isConvexAuthConfigured()) return null;
  const convexServer = getConvexAuthNextServer();
  if (!convexServer) return null;
  const isAuthed = await convexServer.isAuthenticated().catch(() => false);
  return isAuthed ? convexServer : null;
}

export async function syncPaymentPendingToConvex(params: {
  reference: string;
  planId?: string;
  courseSlug?: string;
  label: string;
  amountFcfa: number;
  phoneOrLast4?: string;
}): Promise<boolean> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.payments.syncPendingByReference, params);
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncPaymentPendingToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

export interface ConvexPaymentActionResult {
  synced: boolean;
  reason?: string;
  error?: string;
}

function isConvexPaymentId(id?: string): id is Id<'payments'> {
  return Boolean(id && !id.startsWith('pay_'));
}

export async function syncPaymentConfirmToConvex(params: {
  reference?: string;
  paymentId?: string;
  receivedAmountFcfa?: number;
  operatorTxId?: string;
}): Promise<ConvexPaymentActionResult> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return { synced: false, reason: 'unauthenticated' };

    const reference = params.reference?.trim();
    if (reference) {
      const res = (await convexServer.fetchAuthMutation(
        api.payments.adminConfirmByReference,
        {
          reference,
          receivedAmountFcfa: params.receivedAmountFcfa,
          operatorTxId: params.operatorTxId,
        }
      )) as { synced?: boolean; reason?: string };
      if (res?.synced) return { synced: true };
      if (res?.reason && res.reason !== 'not_found') {
        return { synced: false, reason: res.reason };
      }
    }

    if (isConvexPaymentId(params.paymentId)) {
      await convexServer.fetchAuthMutation(api.payments.adminConfirm, {
        paymentId: params.paymentId,
        receivedAmountFcfa: params.receivedAmountFcfa,
        operatorTxId: params.operatorTxId,
      });
      return { synced: true };
    }

    return { synced: false, reason: 'not_found' };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[convex-sync] Échec syncPaymentConfirmToConvex:', message);
    return { synced: false, error: message };
  }
}

export async function syncPaymentRejectToConvex(params: {
  reference?: string;
  paymentId?: string;
  reason?: string;
}): Promise<ConvexPaymentActionResult> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return { synced: false, reason: 'unauthenticated' };

    const reference = params.reference?.trim();
    if (reference) {
      const res = (await convexServer.fetchAuthMutation(
        api.payments.adminRejectByReference,
        {
          reference,
          reason: params.reason,
        }
      )) as { synced?: boolean; reason?: string };
      if (res?.synced) return { synced: true };
      if (res?.reason && res.reason !== 'not_found') {
        return { synced: false, reason: res.reason };
      }
    }

    if (isConvexPaymentId(params.paymentId)) {
      await convexServer.fetchAuthMutation(api.payments.adminReject, {
        paymentId: params.paymentId,
        reason: params.reason,
      });
      return { synced: true };
    }

    return { synced: false, reason: 'not_found' };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[convex-sync] Échec syncPaymentRejectToConvex:', message);
    return { synced: false, error: message };
  }
}

export async function syncPaymentRefundToConvex(
  referenceOrParams: string | { reference?: string; paymentId?: string }
): Promise<ConvexPaymentActionResult> {
  const params =
    typeof referenceOrParams === 'string'
      ? { reference: referenceOrParams }
      : referenceOrParams;
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return { synced: false, reason: 'unauthenticated' };

    const reference = params.reference?.trim();
    if (reference) {
      const res = (await convexServer.fetchAuthMutation(
        api.payments.adminRefundByReference,
        { reference }
      )) as { synced?: boolean; reason?: string };
      if (res?.synced) return { synced: true };
      if (res?.reason && res.reason !== 'not_found') {
        return { synced: false, reason: res.reason };
      }
    }

    if (isConvexPaymentId(params.paymentId)) {
      await convexServer.fetchAuthMutation(api.payments.adminRefund, {
        paymentId: params.paymentId,
      });
      return { synced: true };
    }

    return { synced: false, reason: 'not_found' };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[convex-sync] Échec syncPaymentRefundToConvex:', message);
    return { synced: false, error: message };
  }
}

export async function syncReviewModerationToConvex(params: {
  reviewId: string;
  status: 'Publié' | 'En attente' | 'Masqué';
}): Promise<boolean> {
  // Only attempt Convex mutation for Convex document IDs (skip legacy IDs like rev_1)
  if (!params.reviewId || params.reviewId.startsWith('rev_')) return false;
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.reviews.moderate, {
      reviewId: params.reviewId as Id<'reviews'>,
      status: params.status,
    });
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncReviewModerationToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

export async function syncPrepaChecklistToConvex(params: {
  ueCode: string;
  itemId: string;
}): Promise<boolean> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(
      api.learning.markPrepaChecklistChecked,
      params
    );
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncPrepaChecklistToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

export async function syncQuizAttemptToConvex(params: {
  courseSlug: string;
  legacyQuizId: string;
  quizTitle: string;
  courseTitle: string;
  scorePercent: number;
  correctCount: number;
  totalQuestions: number;
  passed: boolean;
  isPerfect: boolean;
  xpEarned: number;
  weakChapters: string[];
  answersJson: string;
}): Promise<boolean> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(
      api.quizAttempts.syncLegacyAttemptBySlug,
      params
    );
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncQuizAttemptToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

export async function syncExerciseSubmissionToConvex(params: {
  targetType: 'exercise' | 'challenge';
  targetId: string;
  targetSlug: string;
  language: 'html' | 'css' | 'javascript' | 'typescript';
  files: { html: string; css: string; js: string; ts: string };
  passed: boolean;
  passedTests: number;
  totalTests: number;
  durationMs: number;
  testResults: Array<{
    id: string;
    label: string;
    passed: boolean;
    message: string;
    hint?: string;
  }>;
  xpReward: number;
}): Promise<boolean> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    const attestation = await signSandboxAttestation((timestamp) =>
      buildExerciseAttestationPayload({
        targetType: params.targetType,
        targetSlug: params.targetSlug,
        passed: params.passed,
        passedTests: params.passedTests,
        totalTests: params.totalTests,
        timestamp,
      })
    );
    if (!attestation) {
      console.warn('[convex-sync] SANDBOX_ATTESTATION_SECRET / AUTH_SESSION_SECRET / BETTER_AUTH_SECRET manquant.');
      return false;
    }
    await convexServer.fetchAuthMutation(
      api.exerciseSubmissions.syncLegacySubmission,
      { ...params, attestation }
    );
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncExerciseSubmissionToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

export async function syncProjectSubmissionToConvex(params: {
  projectSlug: string;
  title: string;
  summary: string;
  skills: string[];
  files: { html: string; css: string; js: string; ts: string };
  testsPassed: number;
  totalTests: number;
  allPassed: boolean;
  xpReward: number;
  publishToPortfolio?: boolean;
}): Promise<boolean> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    const attestation = await signSandboxAttestation((timestamp) =>
      buildProjectAttestationPayload({
        projectSlug: params.projectSlug,
        allPassed: params.allPassed,
        testsPassed: params.testsPassed,
        totalTests: params.totalTests,
        timestamp,
      })
    );
    if (!attestation) {
      console.warn('[convex-sync] SANDBOX_ATTESTATION_SECRET / AUTH_SESSION_SECRET / BETTER_AUTH_SECRET manquant.');
      return false;
    }
    await convexServer.fetchAuthMutation(
      api.projects.syncLegacyProjectSubmission,
      { ...params, attestation }
    );
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncProjectSubmissionToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

// ─── Plans ────────────────────────────────────────────────────────────────────

const PLANS_HYDRATE_TTL_MS = 60_000;

interface PlansSyncCache {
  lastSyncedAt: number;
}

const globalForPlansSync = globalThis as unknown as {
  __learnityPlansSyncCache?: PlansSyncCache;
};

function getPlansSyncCache(): PlansSyncCache {
  if (!globalForPlansSync.__learnityPlansSyncCache) {
    globalForPlansSync.__learnityPlansSyncCache = { lastSyncedAt: 0 };
  }
  return globalForPlansSync.__learnityPlansSyncCache;
}

export function invalidatePlansCache(): void {
  getPlansSyncCache().lastSyncedAt = 0;
}

export function mergeConvexPlansWithCatalog(
  remotePlans: ReadonlyArray<{
    planId: string;
    name: string;
    priceFcfa: number;
    originalPriceFcfa?: number;
    discountBadge?: string;
    durationDays: number;
    periodLabel: string;
    monthlyEquivalent?: string;
    description: string;
    features: string[];
    scopes: ('all_courses' | 'reinforcement')[];
    displayOn: 'public' | 'reinforcement';
    highlighted?: boolean;
  }>
): Plan[] {
  const byId = new Map<string, Plan>();
  for (const base of LEARNITY_PLANS) {
    byId.set(base.id, {
      ...base,
      features: [...base.features],
      scopes: [...base.scopes],
    });
  }
  for (const row of remotePlans) {
    byId.set(row.planId, {
      id: row.planId as PlanId,
      name: row.name,
      priceFcfa: row.priceFcfa,
      ...(row.originalPriceFcfa !== undefined
        ? { originalPriceFcfa: row.originalPriceFcfa }
        : {}),
      ...(row.discountBadge !== undefined ? { discountBadge: row.discountBadge } : {}),
      durationDays: row.durationDays,
      periodLabel: row.periodLabel,
      ...(row.monthlyEquivalent !== undefined
        ? { monthlyEquivalent: row.monthlyEquivalent }
        : {}),
      description: row.description,
      features: [...row.features],
      scopes: [...row.scopes],
      displayOn: row.displayOn,
      ...(row.highlighted !== undefined ? { highlighted: row.highlighted } : {}),
    });
  }
  return Array.from(byId.values());
}

/**
 * Hydrates `store.plans` from the Convex `plans` table so serverless instances
 * always serve the admin-configured pricing instead of falling back to the
 * static LEARNITY_PLANS defaults in `/tmp`.
 */
export async function hydrateStorePlansFromConvex(
  store: ServerStore,
  options?: { force?: boolean }
): Promise<boolean> {
  const client = getAnonymousClient();
  if (!client) return false;

  const cache = getPlansSyncCache();
  const now = Date.now();
  if (!options?.force && now - cache.lastSyncedAt < PLANS_HYDRATE_TTL_MS && store.plans.length > 0) {
    return false;
  }

  try {
    const remotePlans = await client.query(api.plans.listAll, {});
    cache.lastSyncedAt = now;
    if (!Array.isArray(remotePlans) || remotePlans.length === 0) {
      return false;
    }

    const merged = mergeConvexPlansWithCatalog(remotePlans);
    if (JSON.stringify(store.plans) !== JSON.stringify(merged)) {
      store.plans = merged;
      await saveStoreAsync(store);
      return true;
    }
    return false;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec hydrateStorePlansFromConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

/**
 * Hydrates the authenticated user's active Convex subscriptions into
 * `store.entitlements` so server-side access checks (`serializeClientState`,
 * `/cours/[slug]`, `/renforcement/ue/[code]`) unlock paid lessons in
 * serverless production.
 */
export async function hydrateUserSubscriptionsFromConvex(
  store: ServerStore,
  user: User | null
): Promise<boolean> {
  if (!user) return false;
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;

    const summary = await convexServer.fetchAuthQuery(api.subscriptions.mySummary, {});
    if (!summary) return false;

    const allCourses = [
      ...(store.courses ?? []),
      ...(store.renforcementCourses ?? []),
    ];
    const courseIdBySlug = new Map<string, string>();
    for (const course of allCourses) {
      if (course.slug) courseIdBySlug.set(course.slug, course.id);
    }

    const nextUserEntitlements: Entitlement[] = (summary.activeSubscriptions ?? []).map(
      (sub) => {
        const resolvedCourseId =
          sub.scope === 'course'
            ? (sub.courseSlug ? courseIdBySlug.get(sub.courseSlug) : undefined) ??
              sub.courseId
            : undefined;
        return {
          id: sub.id,
          userId: user.id,
          scope: sub.scope,
          ...(resolvedCourseId ? { courseId: resolvedCourseId } : {}),
          ...(sub.planId ? { planId: sub.planId as PlanId } : {}),
          startsAt: new Date(sub.startsAt).toISOString(),
          endsAt: sub.endsAt !== null ? new Date(sub.endsAt).toISOString() : null,
          source: sub.source,
          active: sub.status === 'active' || sub.status === 'grace',
        };
      }
    );

    const otherEntitlements = (store.entitlements ?? []).filter(
      (e) => e.userId !== user.id
    );
    const prevUserEntitlements = (store.entitlements ?? []).filter(
      (e) => e.userId === user.id
    );

    if (JSON.stringify(prevUserEntitlements) !== JSON.stringify(nextUserEntitlements)) {
      store.entitlements = [...otherEntitlements, ...nextUserEntitlements];
      await saveStoreAsync(store);
      return true;
    }
    return false;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec hydrateUserSubscriptionsFromConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

export async function syncPlanToConvex(params: {
  planId: string;
  name: string;
  priceFcfa: number;
  originalPriceFcfa?: number;
  discountBadge?: string;
  durationDays: number;
  periodLabel: string;
  monthlyEquivalent?: string;
  description: string;
  features: string[];
  scopes: ('all_courses' | 'reinforcement')[];
  displayOn: 'public' | 'reinforcement';
  highlighted?: boolean;
  updatedBy?: string;
}): Promise<boolean> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.plans.upsertPlan, params);
    invalidatePlansCache();
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncPlanToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

// ─── Newsletter ───────────────────────────────────────────────────────────────

export type NewsletterSubscribeSyncResult = {
  ok: boolean;
  configured: boolean;
  alreadySubscribed?: boolean;
  status?: 'subscribed' | 'resubscribed' | 'already_subscribed';
  error?: string;
};

/**
 * Subscribe an email to the newsletter in Convex.
 * Uses an anonymous client because no user session is required.
 */
export async function syncNewsletterSubscribeToConvex(params: {
  email: string;
  source?: string;
}): Promise<NewsletterSubscribeSyncResult> {
  try {
    const client = getAnonymousClient();
    if (!client) return { ok: false, configured: false };
    const result = await client.mutation(api.newsletter.subscribe, params);
    return {
      ok: true,
      configured: true,
      alreadySubscribed: result.alreadySubscribed,
      status: result.status,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[convex-sync] Échec syncNewsletterSubscribeToConvex:', message);
    return { ok: false, configured: true, error: message };
  }
}

export type NewsletterUnsubscribeSyncResult = {
  ok: boolean;
  configured: boolean;
  status?: 'unsubscribed' | 'already_unsubscribed' | 'not_found';
  maskedEmail?: string;
  error?: string;
};

/**
 * Unsubscribe an email from the newsletter in Convex using its opaque token.
 */
export async function syncNewsletterUnsubscribeToConvex(
  token: string
): Promise<NewsletterUnsubscribeSyncResult> {
  try {
    const client = getAnonymousClient();
    if (!client) return { ok: false, configured: false };
    const result = await client.mutation(api.newsletter.unsubscribeByToken, { token });
    return {
      ok: result.ok,
      configured: true,
      status: result.status,
      maskedEmail: result.maskedEmail,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[convex-sync] Échec syncNewsletterUnsubscribeToConvex:', message);
    return { ok: false, configured: true, error: message };
  }
}

// ─── Contact messages ─────────────────────────────────────────────────────────

export type ContactSubmitSyncResult = {
  ok: boolean;
  configured: boolean;
  id?: string;
  error?: string;
};

/**
 * Save a contact form submission to Convex.
 * Uses an anonymous client (public route, no session required).
 */
export async function syncContactMessageToConvex(params: {
  localId: string;
  name: string;
  email: string;
  subject: string;
  message: string;
}): Promise<ContactSubmitSyncResult> {
  try {
    const client = getAnonymousClient();
    if (!client) return { ok: false, configured: false };
    const id = await client.mutation(api.contactMessages.submit, params);
    return { ok: true, configured: true, id: String(id) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[convex-sync] Échec syncContactMessageToConvex:', message);
    return { ok: false, configured: true, error: message };
  }
}

/**
 * Update the status of a contact message in Convex by its legacy localId.
 * Requires an authenticated admin server.
 */
export async function syncContactMessageStatusToConvex(params: {
  localId: string;
  status: 'Nouveau' | 'Traité';
}): Promise<boolean> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(
      api.contactMessages.updateStatusByLocalId,
      params
    );
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncContactMessageStatusToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

// ─── Audit logs ───────────────────────────────────────────────────────────────

/**
 * Write an audit log entry to Convex.
 * Best-effort: failures are silently ignored so they never block admin actions.
 * Uses the authenticated server so the admin session doubles as proof of identity.
 */
export async function syncAuditLogToConvex(params: {
  actor: string;
  action: string;
  target: string;
}): Promise<void> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return;
    await convexServer.fetchAuthMutation(api.auditLogs.insertEntry, params);
  } catch {
    // Best-effort only — never block admin actions.
  }
}

// ─── AI Conversations (Tutor) ─────────────────────────────────────────────────

export async function syncAiTurnToConvex(params: {
  legacyConvId: string;
  module: 'aiTutor' | 'aiCodeAssistant';
  title: string;
  mode: 'explain' | 'simplify' | 'example' | 'exercise' | 'socratic';
  userContent: string;
  assistantContent: string;
  tokensEstimated: number;
}): Promise<void> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return;
    await convexServer.fetchAuthMutation(api.aiConversations.syncTurnFromServer, params);
  } catch {
    // best-effort
  }
}

export async function syncAiConversationArchiveToConvex(legacyConvId: string): Promise<void> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return;
    await convexServer.fetchAuthMutation(api.aiConversations.syncArchiveFromServer, { legacyConvId });
  } catch {
    // best-effort
  }
}

// ─── AI Quotas & Preferences ──────────────────────────────────────────────────

function upsertStoreAiQuotaEntry(
  store: ServerStore,
  userId: string,
  dateKey: string,
  requestsUsed: number,
  tokensUsed: number,
  updatedAtIso: string
): void {
  if (!Array.isArray(store.aiUsageQuotas)) {
    store.aiUsageQuotas = [];
  }
  const existing = store.aiUsageQuotas.find(
    (item) => item.userId === userId && item.dateKey === dateKey
  );
  if (existing) {
    existing.requestsUsed = requestsUsed;
    existing.tokensUsed = tokensUsed;
    existing.updatedAt = updatedAtIso;
  } else {
    store.aiUsageQuotas.push({
      userId,
      dateKey,
      requestsUsed,
      tokensUsed,
      updatedAt: updatedAtIso,
    });
  }
}

/**
 * Hydrates the authenticated user's daily AI quota counter from Convex into `store.aiUsageQuotas`.
 * Ensures `buildAiQuotaSummary` reflects durable Convex state across serverless instances.
 */
export async function hydrateUserAiQuotaFromConvex(
  store: ServerStore,
  user: User | null
): Promise<boolean> {
  if (!user) return false;
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    const remote = await convexServer.fetchAuthQuery(
      api.aiConversations.getQuotaStatus,
      {}
    );
    if (!remote) return false;
    upsertStoreAiQuotaEntry(
      store,
      user.id,
      remote.dateKey || getTodayDateKey(),
      remote.requestsUsed,
      remote.tokensUsed,
      new Date().toISOString()
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Durably consumes 1 AI request + estimated tokens in Convex `aiUsageQuotas`
 * and updates `store.aiUsageQuotas` with the authoritative Convex counters.
 * Falls back to local `consumeAiQuotaUsage` only when Convex is not configured.
 */
export async function syncAiQuotaUsageToConvex(
  store: ServerStore,
  user: User,
  tokensEstimated: number
): Promise<boolean> {
  const safeTokens = Math.max(1, Math.round(tokensEstimated));
  try {
    const convexServer = await getAuthedServer();
    if (convexServer) {
      const updated = await convexServer.fetchAuthMutation(
        api.aiConversations.consumeQuotaFromServer,
        { tokensEstimated: safeTokens }
      );
      if (updated) {
        upsertStoreAiQuotaEntry(
          store,
          user.id,
          updated.dateKey,
          updated.requestsUsed,
          updated.tokensUsed,
          new Date(updated.updatedAt).toISOString()
        );
        return true;
      }
    }
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncAiQuotaUsageToConvex:',
      err instanceof Error ? err.message : String(err)
    );
  }
  consumeAiQuotaUsage(store.aiUsageQuotas, {
    userId: user.id,
    tokensUsed: safeTokens,
  });
  return false;
}

export async function syncAiPreferencesToConvex(params: {
  tutorTone: AiPreferences['tutorTone'];
  defaultHintLevel: AiPreferences['defaultHintLevel'];
  neverRevealFullSolutionFirst: boolean;
}): Promise<boolean> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.aiConversations.updatePreferences, {
      tutorTone: params.tutorTone,
      defaultHintLevel: params.defaultHintLevel,
      neverRevealFullSolutionFirst: params.neverRevealFullSolutionFirst,
    });
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncAiPreferencesToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

// ─── Lab Drafts ───────────────────────────────────────────────────────────────

export async function syncLabDraftSaveToConvex(params: {
  targetId: string;
  language: CodeLanguage;
  files: WorkspaceFiles;
}): Promise<boolean> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.labDrafts.saveMyDraft, params);
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncLabDraftSaveToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

export async function syncLabDraftDeleteToConvex(params: {
  targetId: string;
}): Promise<boolean> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.labDrafts.deleteMyDraft, params);
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncLabDraftDeleteToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

/**
 * Hydrates user-scoped AI & Lab state (quota, preferences, learning path, lab drafts,
 * course workspaces) from Convex into `store` so `/api/state` never depends on `/tmp`.
 */
export async function hydrateUserAiAndLabStateFromConvex(
  store: ServerStore,
  user: User | null
): Promise<boolean> {
  if (!user) return false;
  const convexServer = await getAuthedServer();
  if (!convexServer) return false;

  const [
    quotaRes,
    prefsRes,
    pathRes,
    draftsRes,
    workspacesRes,
    projectSubsRes,
    portfolioRes,
  ] = await Promise.all([
    convexServer.fetchAuthQuery(api.aiConversations.getQuotaStatus, {}).catch(() => null),
    convexServer.fetchAuthQuery(api.aiConversations.getPreferences, {}).catch(() => null),
    convexServer.fetchAuthQuery(api.aiLearningPaths.getMyLearningPath, {}).catch(() => null),
    convexServer.fetchAuthQuery(api.labDrafts.listMyDrafts, {}).catch(() => null),
    convexServer.fetchAuthQuery(api.courseWorkspaces.listMyWorkspaces, {}).catch(() => null),
    convexServer.fetchAuthQuery(api.projects.listMyProjectSubmissions, {}).catch(() => null),
    convexServer.fetchAuthQuery(api.studentPortfolios.getMyPortfolio, {}).catch(() => null),
  ]);

  if (quotaRes) {
    upsertStoreAiQuotaEntry(
      store,
      user.id,
      quotaRes.dateKey || getTodayDateKey(),
      quotaRes.requestsUsed,
      quotaRes.tokensUsed,
      new Date().toISOString()
    );
  }

  if (prefsRes) {
    if (!store.aiPreferences) store.aiPreferences = {};
    store.aiPreferences[user.id] = {
      userId: user.id,
      tutorTone: prefsRes.tutorTone,
      defaultHintLevel: prefsRes.defaultHintLevel,
      preferredLanguage: 'fr',
      neverRevealFullSolutionFirst: prefsRes.neverRevealFullSolutionFirst,
      updatedAt: new Date(prefsRes.updatedAt).toISOString(),
    };
  }

  if (pathRes) {
    if (!store.aiLearningPaths) store.aiLearningPaths = {};
    store.aiLearningPaths[user.id] = {
      id: String(pathRes._id),
      userId: user.id,
      goal: pathRes.goal,
      currentLevel: pathRes.currentLevel,
      summary: pathRes.summary,
      focusSkills: pathRes.focusSkills,
      steps: pathRes.steps,
      generatedBy: pathRes.generatedBy,
      createdAt: new Date(pathRes.createdAt).toISOString(),
      updatedAt: new Date(pathRes.updatedAt).toISOString(),
    };
  }

  if (Array.isArray(draftsRes)) {
    if (!store.labDrafts) store.labDrafts = {};
    store.labDrafts[user.id] = draftsRes.map((d) => ({
      targetId: d.targetId,
      language: d.language,
      files: d.files,
      updatedAt: new Date(d.updatedAt).toISOString(),
    }));
  }

  if (Array.isArray(workspacesRes)) {
    if (!store.courseWorkspaces) store.courseWorkspaces = {};
    store.courseWorkspaces[user.id] = workspacesRes.map((w) => ({
      courseId: w.courseId,
      courseSlug: w.courseSlug,
      projectFolder: w.projectFolder,
      files: w.files,
      activeFilePath: w.activeFilePath,
      previewEntryPath: w.previewEntryPath,
      useTailwind: w.useTailwind,
      lastLessonId: w.lastLessonId,
      previousSnapshot: w.previousSnapshot ?? null,
      version: w.version,
      updatedAt: new Date(w.updatedAt).toISOString(),
    }));
  }

  if (Array.isArray(projectSubsRes)) {
    if (!Array.isArray(store.projectSubmissions)) store.projectSubmissions = [];
    const otherSubs = store.projectSubmissions.filter((s) => s.userId !== user.id);
    const localBySlug = new Map(
      store.projectSubmissions
        .filter((s) => s.userId === user.id)
        .map((s) => [s.projectSlug, s])
    );

    for (const row of projectSubsRes) {
      const existing = localBySlug.get(row.projectSlug);
      const incomingUpdatedAt = new Date(row.updatedAt).toISOString();
      localBySlug.set(row.projectSlug, {
        id: String(row._id),
        userId: user.id,
        projectId: String(row.projectId),
        projectSlug: row.projectSlug,
        title: row.title,
        summary: row.summary,
        skills: row.skills,
        files: row.files,
        testsPassed: Math.max(existing?.testsPassed ?? 0, row.testsPassed),
        totalTests: Math.max(existing?.totalTests ?? 0, row.totalTests),
        publishedToPortfolio: row.publishedToPortfolio,
        xpAwarded: Math.max(existing?.xpAwarded ?? 0, row.xpAwarded),
        updatedAt:
          existing && existing.updatedAt > incomingUpdatedAt
            ? existing.updatedAt
            : incomingUpdatedAt,
        publishedAt: row.publishedToPortfolio
          ? row.publishedAt
            ? new Date(row.publishedAt).toISOString()
            : existing?.publishedAt
          : undefined,
      });
    }

    store.projectSubmissions = [...otherSubs, ...Array.from(localBySlug.values())];
  }

  if (portfolioRes?.profile) {
    if (!store.portfolioProfiles) store.portfolioProfiles = {};
    store.portfolioProfiles[user.id] = {
      userId: user.id,
      headline: portfolioRes.profile.headline,
      bio: portfolioRes.profile.bio,
      location: portfolioRes.profile.location,
      githubUrl: portfolioRes.profile.githubUrl,
      linkedinUrl: portfolioRes.profile.linkedinUrl,
      websiteUrl: portfolioRes.profile.websiteUrl,
      availableForWork: portfolioRes.profile.availableForWork,
      customSkills: portfolioRes.profile.customSkills,
      publicSlug: portfolioRes.profile.publicSlug,
      isPublic: portfolioRes.profile.isPublic,
      viewCount: portfolioRes.profile.viewCount,
      updatedAt: new Date(portfolioRes.profile.updatedAt).toISOString(),
    };
  }

  return true;
}

// ─── AI Learning Paths ────────────────────────────────────────────────────────

export async function syncLearningPathToConvex(params: {
  goal: string;
  currentLevel: 'Débutant' | 'Intermédiaire' | 'Avancé';
  summary: string;
  focusSkills: string[];
  steps: Array<{
    id: string;
    order: number;
    kind: 'course' | 'lesson' | 'quiz' | 'exercise' | 'project';
    targetId: string;
    targetSlug?: string;
    title: string;
    reason: string;
    estimatedMinutes: number;
    priority: 'critique' | 'recommandé' | 'consolidation';
    status: 'todo' | 'in_progress' | 'done';
    href: string;
  }>;
  generatedBy: 'ai_gemini' | 'adaptive_engine';
}): Promise<void> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return;
    await convexServer.fetchAuthMutation(api.aiLearningPaths.syncFromServer, params);
  } catch {
    // best-effort
  }
}

// ─── AI Student Analysis ──────────────────────────────────────────────────────

export async function syncStudentAnalysisSummaryToConvex(params: {
  pedagogicalSummary?: string;
}): Promise<void> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return;
    await convexServer.fetchAuthMutation(api.aiStudentAnalysis.syncSummaryFromServer, params);
  } catch {
    // best-effort
  }
}

// ─── Student Portfolio ────────────────────────────────────────────────────────

export async function syncPortfolioToConvex(params: {
  headline: string;
  bio: string;
  location: string;
  githubUrl?: string;
  linkedinUrl?: string;
  websiteUrl?: string;
  availableForWork: boolean;
  customSkills: string[];
  publicSlug?: string;
  isPublic?: boolean;
}): Promise<boolean> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.studentPortfolios.syncFromServer, params);
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncPortfolioToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

// ─── Admin Subscriptions, Roles & Practice Lab Deletions ─────────────────────

export async function syncAdminGrantSubscriptionToConvex(params: {
  userId: string;
  scope: 'all_courses' | 'reinforcement';
  durationDays?: number;
}): Promise<boolean> {
  if (!params.userId || params.userId.startsWith('user_')) return false;
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.subscriptions.adminGrant, {
      userId: params.userId as Id<'users'>,
      scope: params.scope,
      durationDays: params.durationDays ?? 30,
    });
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncAdminGrantSubscriptionToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

export async function syncAdminRevokeSubscriptionToConvex(
  subscriptionId: string
): Promise<boolean> {
  if (!subscriptionId || subscriptionId.startsWith('ent_') || subscriptionId.startsWith('sub_')) {
    return false;
  }
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.subscriptions.adminRevoke, {
      subscriptionId: subscriptionId as Id<'subscriptions'>,
    });
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncAdminRevokeSubscriptionToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

export async function syncAssignUserRoleToConvex(params: {
  targetUserId: string;
  roleName: 'Student' | 'Instructor' | 'Admin' | 'SuperAdmin';
}): Promise<boolean> {
  if (!params.targetUserId || params.targetUserId.startsWith('user_')) return false;
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.users.assignRole, {
      targetUserId: params.targetUserId as Id<'users'>,
      roleName: params.roleName,
    });
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncAssignUserRoleToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

export async function syncDeleteCodingExerciseToConvex(slug: string): Promise<boolean> {
  if (!slug) return false;
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.codingExercises.deleteExercise, { slug });
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncDeleteCodingExerciseToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

export async function syncDeleteCodingChallengeToConvex(slug: string): Promise<boolean> {
  if (!slug) return false;
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.codingChallenges.deleteChallenge, { slug });
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncDeleteCodingChallengeToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

export async function syncDeleteGuidedProjectToConvex(slug: string): Promise<boolean> {
  if (!slug) return false;
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.projects.deleteProject, { slug });
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncDeleteGuidedProjectToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

export async function syncAnswerLessonQuestionToConvex(params: {
  questionId: string;
  reply: string;
  authorName?: string;
}): Promise<boolean> {
  // Skip legacy local IDs (e.g. lq_123456)
  if (!params.questionId || params.questionId.startsWith('lq_')) return false;
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.learning.answerLessonQuestion, {
      questionId: params.questionId as Id<'lessonQuestions'>,
      reply: params.reply,
      authorName: params.authorName,
    });
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncAnswerLessonQuestionToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}
