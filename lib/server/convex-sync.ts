import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { ConvexHttpClient } from 'convex/browser';
import { isConvexAuthConfigured, getConvexUrl } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';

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
    await convexServer.fetchAuthMutation(
      api.exerciseSubmissions.syncLegacySubmission,
      params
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
    await convexServer.fetchAuthMutation(
      api.projects.syncLegacyProjectSubmission,
      params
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
}): Promise<void> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return;
    await convexServer.fetchAuthMutation(api.studentPortfolios.syncFromServer, params);
  } catch {
    // best-effort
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
