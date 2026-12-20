import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';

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

export async function syncPaymentConfirmToConvex(params: {
  reference: string;
  receivedAmountFcfa?: number;
  operatorTxId?: string;
}): Promise<boolean> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.payments.adminConfirmByReference, params);
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncPaymentConfirmToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

export async function syncPaymentRejectToConvex(params: {
  reference: string;
  reason?: string;
}): Promise<boolean> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.payments.adminRejectByReference, params);
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncPaymentRejectToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
  }
}

export async function syncPaymentRefundToConvex(reference: string): Promise<boolean> {
  try {
    const convexServer = await getAuthedServer();
    if (!convexServer) return false;
    await convexServer.fetchAuthMutation(api.payments.adminRefundByReference, {
      reference,
    });
    return true;
  } catch (err) {
    console.warn(
      '[convex-sync] Échec syncPaymentRefundToConvex:',
      err instanceof Error ? err.message : String(err)
    );
    return false;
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
