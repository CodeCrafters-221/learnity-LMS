import type { Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { components } from '../_generated/api';

const ANONYMIZED_NAME = 'Compte supprimé';
const BATCH_SIZE = 200;

export interface AccountDeletionSummary {
  deletedCounts: Record<string, number>;
  anonymizedCounts: Record<string, number>;
  revokedSubscriptions: number;
  authDeleted: boolean;
}

async function deleteBetterAuthModel(
  ctx: MutationCtx,
  input:
    | {
        model: 'session' | 'account' | 'twoFactor';
        where: Array<{ field: 'userId'; operator: 'eq'; value: string }>;
      }
    | {
        model: 'user';
        where: Array<{ field: '_id'; operator: 'eq'; value: string }>;
      }
    | {
        model: 'verification';
        where: Array<{ field: 'identifier'; operator: 'contains'; value: string }>;
      }
): Promise<void> {
  let cursor: string | null = null;
  for (let i = 0; i < 10; i++) {
    const res = (await ctx.runMutation(components.betterAuth.adapter.deleteMany, {
      input,
      paginationOpts: { cursor, numItems: 100 },
    })) as { isDone?: boolean; continueCursor?: string } | null;

    if (!res || res.isDone || !res.continueCursor) {
      break;
    }
    cursor = res.continueCursor;
  }
}

/**
 * Deletes all personal records owned by `userId`, anonymizes public/accounting
 * records that must stay structurally intact, revokes active subscriptions,
 * deletes the Better Auth records, and finally deletes the `users` document.
 *
 * Content authored by staff (courses, quizzes, exercises, blogPosts, seoSettings)
 * is intentionally preserved so the shared catalog is never broken.
 */
export async function cascadeDeleteUserAccount(
  ctx: MutationCtx,
  userId: Id<'users'>,
  authUserId: string,
  email: string
): Promise<AccountDeletionSummary> {
  const deletedCounts: Record<string, number> = {};
  const anonymizedCounts: Record<string, number> = {};

  const drainByIndex = async <T extends { _id: string }>(
    label: string,
    fetchBatch: () => Promise<T[]>,
    removeDoc: (id: T['_id']) => Promise<void>
  ) => {
    let total = 0;
    while (true) {
      const batch = await fetchBatch();
      if (batch.length === 0) break;
      for (const doc of batch) {
        await removeDoc(doc._id);
        total++;
      }
      if (batch.length < BATCH_SIZE) break;
    }
    if (total > 0) deletedCounts[label] = total;
  };

  // 1. Learning & progress
  await drainByIndex(
    'enrollments',
    () =>
      ctx.db
        .query('enrollments')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('enrollments', id)
  );

  await drainByIndex(
    'progress',
    () =>
      ctx.db
        .query('progress')
        .withIndex('by_user_course', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('progress', id)
  );

  await drainByIndex(
    'quizAttempts',
    () =>
      ctx.db
        .query('quizAttempts')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('quizAttempts', id)
  );

  await drainByIndex(
    'notifications',
    () =>
      ctx.db
        .query('notifications')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('notifications', id)
  );

  // 2. IDE, exercises, projects & portfolio
  await drainByIndex(
    'exerciseSubmissions',
    () =>
      ctx.db
        .query('exerciseSubmissions')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('exerciseSubmissions', id)
  );

  await drainByIndex(
    'projectSubmissions',
    () =>
      ctx.db
        .query('projectSubmissions')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('projectSubmissions', id)
  );

  await drainByIndex(
    'studentPortfolios',
    () =>
      ctx.db
        .query('studentPortfolios')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('studentPortfolios', id)
  );

  await drainByIndex(
    'courseWorkspaces',
    () =>
      ctx.db
        .query('courseWorkspaces')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('courseWorkspaces', id)
  );

  // 3. AI ecosystem
  await drainByIndex(
    'aiPreferences',
    () =>
      ctx.db
        .query('aiPreferences')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('aiPreferences', id)
  );

  await drainByIndex(
    'aiMessages',
    () =>
      ctx.db
        .query('aiMessages')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('aiMessages', id)
  );

  await drainByIndex(
    'aiConversations',
    () =>
      ctx.db
        .query('aiConversations')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('aiConversations', id)
  );

  await drainByIndex(
    'aiLearningPaths',
    () =>
      ctx.db
        .query('aiLearningPaths')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('aiLearningPaths', id)
  );

  await drainByIndex(
    'aiRecommendations',
    () =>
      ctx.db
        .query('aiRecommendations')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('aiRecommendations', id)
  );

  await drainByIndex(
    'aiStudentAnalyses',
    () =>
      ctx.db
        .query('aiStudentAnalyses')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('aiStudentAnalyses', id)
  );

  await drainByIndex(
    'aiUsageQuotas',
    () =>
      ctx.db
        .query('aiUsageQuotas')
        .withIndex('by_user_date', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('aiUsageQuotas', id)
  );

  // 4. Gamification & certificates
  await drainByIndex(
    'xpTransactions',
    () =>
      ctx.db
        .query('xpTransactions')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('xpTransactions', id)
  );

  await drainByIndex(
    'achievements',
    () =>
      ctx.db
        .query('achievements')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('achievements', id)
  );

  await drainByIndex(
    'certificates',
    () =>
      ctx.db
        .query('certificates')
        .withIndex('by_user', (q) => q.eq('userId', userId))
        .take(BATCH_SIZE),
    (id) => ctx.db.delete('certificates', id)
  );

  // 5. Revoke active subscriptions (keep record for billing history)
  const subscriptions = await ctx.db
    .query('subscriptions')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .take(BATCH_SIZE);
  let revokedSubscriptions = 0;
  const now = Date.now();
  for (const sub of subscriptions) {
    if (sub.status === 'active' || sub.status === 'grace') {
      await ctx.db.patch('subscriptions', sub._id, {
        status: 'revoked',
        updatedAt: now,
      });
      revokedSubscriptions++;
    }
  }

  // 6. Anonymize payments (accounting retention without PII)
  const payments = await ctx.db
    .query('payments')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .take(BATCH_SIZE);
  for (const payment of payments) {
    await ctx.db.patch('payments', payment._id, {
      userName: ANONYMIZED_NAME,
      phoneOrLast4: '****',
      rawWebhookPayload: undefined,
      updatedAt: now,
    });
  }
  if (payments.length > 0) anonymizedCounts.payments = payments.length;

  // 7. Anonymize public reviews & forum contributions (preserve thread structure)
  const reviews = await ctx.db
    .query('reviews')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .take(BATCH_SIZE);
  for (const review of reviews) {
    await ctx.db.patch('reviews', review._id, {
      authorName: ANONYMIZED_NAME,
      updatedAt: now,
    });
  }
  if (reviews.length > 0) anonymizedCounts.reviews = reviews.length;

  const discussions = await ctx.db
    .query('discussions')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .take(BATCH_SIZE);
  for (const post of discussions) {
    await ctx.db.patch('discussions', post._id, {
      authorName: ANONYMIZED_NAME,
      updatedAt: now,
    });
  }
  if (discussions.length > 0) anonymizedCounts.discussions = discussions.length;

  const replies = await ctx.db
    .query('discussionReplies')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .take(BATCH_SIZE);
  for (const reply of replies) {
    await ctx.db.patch('discussionReplies', reply._id, {
      authorName: ANONYMIZED_NAME,
    });
  }
  if (replies.length > 0) anonymizedCounts.discussionReplies = replies.length;

  // 8. Delete the app `users` record
  await ctx.db.delete('users', userId);
  deletedCounts.users = 1;

  // 9. Delete Better Auth records (sessions, accounts, 2FA, verifications, user)
  let authDeleted = false;
  if (authUserId && authUserId !== 'seed_superadmin_learnity') {
    try {
      await deleteBetterAuthModel(ctx, {
        model: 'session',
        where: [{ field: 'userId', operator: 'eq', value: authUserId }],
      });
      await deleteBetterAuthModel(ctx, {
        model: 'account',
        where: [{ field: 'userId', operator: 'eq', value: authUserId }],
      });
      await deleteBetterAuthModel(ctx, {
        model: 'twoFactor',
        where: [{ field: 'userId', operator: 'eq', value: authUserId }],
      });
      if (email) {
        await deleteBetterAuthModel(ctx, {
          model: 'verification',
          where: [{ field: 'identifier', operator: 'contains', value: email }],
        });
      }
      await deleteBetterAuthModel(ctx, {
        model: 'user',
        where: [{ field: '_id', operator: 'eq', value: authUserId }],
      });
      authDeleted = true;
    } catch {
      // Better Auth record may already be deleted or absent in seed mode
      authDeleted = false;
    }
  }

  return {
    deletedCounts,
    anonymizedCounts,
    revokedSubscriptions,
    authDeleted,
  };
}
