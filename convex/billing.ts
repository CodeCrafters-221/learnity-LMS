import { v } from 'convex/values';
import { internalMutation, query } from './_generated/server';
import { internal } from './_generated/api';
import { requireAuthUser, requirePermission } from './lib/rbac';
import { findPlanById } from '../lib/core/plans';

const DAY_MS = 24 * 60 * 60 * 1000;
const GRACE_DAYS = 5;
const REMINDER_DAYS_BEFORE = 3;
const PENDING_EXPIRY_DAYS = 7;

/**
 * Student billing overview: active subscriptions, lifetime purchased courses
 * with price paid & date, and sanitized payment history.
 */
export const myOverview = query({
  args: {
    nowMs: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = args.nowMs ?? Date.now();

    const [subs, payments] = await Promise.all([
      ctx.db
        .query('subscriptions')
        .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
        .collect(),
      ctx.db
        .query('payments')
        .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
        .collect(),
    ]);

    const paymentById = new Map(payments.map((p) => [p._id, p]));

    const activeSubscriptions = subs
      .filter((s) => {
        if (s.scope === 'course') return false;
        if (s.status === 'revoked' || s.status === 'expired') return false;
        if (s.endsAt === null) return true;
        return now <= s.endsAt + GRACE_DAYS * DAY_MS;
      })
      .map((s) => {
        const plan = findPlanById(s.planId);
        const linkedPayment = s.paymentId ? paymentById.get(s.paymentId) : undefined;
        const inGrace = s.endsAt !== null && now > s.endsAt;
        const daysRemaining =
          s.endsAt === null
            ? null
            : inGrace
              ? 0
              : Math.max(0, Math.ceil((s.endsAt - now) / DAY_MS));
        const graceDaysRemaining =
          s.endsAt !== null && inGrace
            ? Math.max(
                0,
                Math.ceil((s.endsAt + GRACE_DAYS * DAY_MS - now) / DAY_MS)
              )
            : 0;
        return {
          _id: s._id,
          scope: s.scope,
          planId: s.planId,
          planName: plan?.name ?? (s.scope === 'reinforcement' ? 'Pass Renforcement' : 'Premium'),
          status: inGrace ? ('grace' as const) : ('active' as const),
          startsAt: s.startsAt,
          endsAt: s.endsAt,
          daysRemaining,
          graceDaysRemaining,
          lastAmountPaidFcfa: linkedPayment?.amountFcfa ?? null,
          source: s.source,
        };
      });

    const lifetimeSubs = subs.filter((s) => s.scope === 'course' && s.courseId && s.status !== 'revoked');
    const lifetimeCourses = (
      await Promise.all(
        lifetimeSubs.map(async (s) => {
          const course = await ctx.db.get('courses', s.courseId!);
          if (!course) return null;
          const linkedPayment = s.paymentId ? paymentById.get(s.paymentId) : undefined;
          return {
            subscriptionId: s._id,
            courseId: course._id,
            slug: course.slug,
            title: course.title,
            iconText: course.iconText,
            purchasedAt: s.startsAt,
            amountPaidFcfa: linkedPayment?.amountFcfa ?? null,
            source: s.source,
          };
        })
      )
    ).filter((c): c is NonNullable<typeof c> => c !== null);

    const history = payments
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(({ rawWebhookPayload: _stripped, ...rest }) => rest);

    const totalPaidFcfa = payments
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + (p.receivedAmountFcfa ?? p.amountFcfa), 0);

    return {
      activeSubscriptions,
      lifetimeCourses,
      payments: history,
      totalPaidFcfa,
    };
  },
});

/**
 * Admin overview grouped per student: active plans, lifetime courses bought,
 * total amount paid, and pending payment count.
 */
export const adminStudentOverview = query({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'payment:read_all');
    const maxUsers = Math.min(Math.max(args.limit ?? 100, 1), 500);

    const [users, subs, payments] = await Promise.all([
      ctx.db.query('users').take(maxUsers),
      ctx.db.query('subscriptions').collect(),
      ctx.db.query('payments').collect(),
    ]);

    const subsByUser = new Map<string, typeof subs>();
    for (const s of subs) {
      const list = subsByUser.get(s.userId) ?? [];
      list.push(s);
      subsByUser.set(s.userId, list);
    }

    const paymentsByUser = new Map<string, typeof payments>();
    for (const p of payments) {
      const list = paymentsByUser.get(p.userId) ?? [];
      list.push(p);
      paymentsByUser.set(p.userId, list);
    }

    return users.map((u) => {
      const uSubs = subsByUser.get(u._id) ?? [];
      const uPayments = paymentsByUser.get(u._id) ?? [];

      const activePlans = uSubs
        .filter((s) => s.scope !== 'course' && (s.status === 'active' || s.status === 'grace'))
        .map((s) => {
          const plan = findPlanById(s.planId);
          return {
            subscriptionId: s._id,
            scope: s.scope,
            planId: s.planId,
            planName: plan?.name ?? s.scope,
            status: s.status,
            endsAt: s.endsAt,
          };
        });

      const lifetimeCourseCount = uSubs.filter(
        (s) => s.scope === 'course' && s.status !== 'revoked'
      ).length;

      const totalPaidFcfa = uPayments
        .filter((p) => p.status === 'paid')
        .reduce((sum, p) => sum + (p.receivedAmountFcfa ?? p.amountFcfa), 0);

      const pendingCount = uPayments.filter((p) => p.status === 'pending').length;
      const lastPayment = uPayments
        .sort((a, b) => b.createdAt - a.createdAt)
        .find((p) => p.status === 'paid');

      return {
        userId: u._id,
        name: u.name,
        email: u.email,
        activePlans,
        lifetimeCourseCount,
        totalPaidFcfa,
        pendingCount,
        lastPaidLabel: lastPayment?.label ?? null,
        lastPaidAmountFcfa: lastPayment
          ? (lastPayment.receivedAmountFcfa ?? lastPayment.amountFcfa)
          : null,
        lastPaidAt: lastPayment ? (lastPayment.verifiedAt ?? lastPayment.updatedAt) : null,
      };
    });
  },
});

/**
 * Daily billing lifecycle job (invoked by convex/crons.ts):
 * 1. Expires pending payments older than 7 days.
 * 2. Transitions subscriptions active -> grace -> expired.
 * 3. Sends J-3 reminders once per expiring subscription window.
 */
export const runDailyLifecycle = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const pendingCutoff = now - PENDING_EXPIRY_DAYS * DAY_MS;

    // 1. Expire stale pending payments
    const pendingPayments = await ctx.db
      .query('payments')
      .withIndex('by_status', (q) => q.eq('status', 'pending'))
      .collect();

    let expiredPayments = 0;
    for (const payment of pendingPayments) {
      if (payment.createdAt < pendingCutoff) {
        await ctx.db.patch('payments', payment._id, {
          status: 'expired',
          updatedAt: now,
        });
        expiredPayments += 1;
      }
    }

    // 2. Transition subscriptions active -> grace -> expired and send J-3 reminders
    const [activeSubs, graceSubs] = await Promise.all([
      ctx.db
        .query('subscriptions')
        .withIndex('by_status', (q) => q.eq('status', 'active'))
        .collect(),
      ctx.db
        .query('subscriptions')
        .withIndex('by_status', (q) => q.eq('status', 'grace'))
        .collect(),
    ]);

    let movedToGrace = 0;
    let movedToExpired = 0;
    let remindersSent = 0;

    for (const sub of activeSubs) {
      if (sub.endsAt === null) continue;
      const graceEnd = sub.endsAt + GRACE_DAYS * DAY_MS;

      if (now > graceEnd) {
        await ctx.db.patch('subscriptions', sub._id, {
          status: 'expired',
          updatedAt: now,
        });
        const expiredMsg =
          'Ton accès est maintenant expiré. Renouvelle-le via WhatsApp pour retrouver tous tes cours.';
        await ctx.db.insert('notifications', {
          userId: sub.userId,
          type: 'subscription',
          title: 'Abonnement expiré',
          message: expiredMsg,
          linkUrl: '/abonnement',
          read: false,
          createdAt: now,
        });
        const subscriber = await ctx.db.get(sub.userId);
        if (subscriber?.email) {
          await ctx.scheduler.runAfter(
            0,
            internal.actions.emails.sendSubscriptionStatus,
            {
              toEmail: subscriber.email,
              toName: subscriber.name,
              status: 'expired',
              message: expiredMsg,
            }
          );
        }
        movedToExpired += 1;
      } else if (now > sub.endsAt) {
        await ctx.db.patch('subscriptions', sub._id, {
          status: 'grace',
          updatedAt: now,
        });
        const graceMsg =
          'Ton abonnement est arrivé à échéance. Tu gardes ton accès pendant 5 jours pour renouveler.';
        await ctx.db.insert('notifications', {
          userId: sub.userId,
          type: 'subscription',
          title: 'Période de grâce activée',
          message: graceMsg,
          linkUrl: '/abonnement',
          read: false,
          createdAt: now,
        });
        const subscriber = await ctx.db.get(sub.userId);
        if (subscriber?.email) {
          await ctx.scheduler.runAfter(
            0,
            internal.actions.emails.sendSubscriptionStatus,
            {
              toEmail: subscriber.email,
              toName: subscriber.name,
              status: 'grace',
              message: graceMsg,
            }
          );
        }
        movedToGrace += 1;
      } else {
        const daysRemaining = Math.ceil((sub.endsAt - now) / DAY_MS);
        if (daysRemaining <= REMINDER_DAYS_BEFORE) {
          const recentNotifs = await ctx.db
            .query('notifications')
            .withIndex('by_user', (q) => q.eq('userId', sub.userId))
            .collect();
          const alreadyReminded = recentNotifs.some(
            (n) =>
              n.type === 'subscription' &&
              n.title === 'Échéance dans moins de 3 jours' &&
              now - n.createdAt < 5 * DAY_MS
          );
          if (!alreadyReminded) {
            await ctx.db.insert('notifications', {
              userId: sub.userId,
              type: 'subscription',
              title: 'Échéance dans moins de 3 jours',
              message: `Ton abonnement expire dans ${daysRemaining} jour${daysRemaining > 1 ? 's' : ''}. Pense à le renouveler via WhatsApp.`,
              linkUrl: '/abonnement',
              read: false,
              createdAt: now,
            });
            const subscriber = await ctx.db.get(sub.userId);
            if (subscriber?.email && subscriber.notifications?.emailReminders !== false) {
              await ctx.scheduler.runAfter(
                0,
                internal.actions.emails.sendSubscriptionReminder,
                {
                  toEmail: subscriber.email,
                  toName: subscriber.name,
                  daysRemaining,
                }
              );
            }
            remindersSent += 1;
          }
        }
      }
    }

    for (const sub of graceSubs) {
      if (sub.endsAt === null) continue;
      if (now > sub.endsAt + GRACE_DAYS * DAY_MS) {
        await ctx.db.patch('subscriptions', sub._id, {
          status: 'expired',
          updatedAt: now,
        });
        const expiredMsg =
          'Ta période de grâce est terminée. Renouvelle ton accès via WhatsApp quand tu veux.';
        await ctx.db.insert('notifications', {
          userId: sub.userId,
          type: 'subscription',
          title: 'Abonnement expiré',
          message: expiredMsg,
          linkUrl: '/abonnement',
          read: false,
          createdAt: now,
        });
        const subscriber = await ctx.db.get(sub.userId);
        if (subscriber?.email) {
          await ctx.scheduler.runAfter(
            0,
            internal.actions.emails.sendSubscriptionStatus,
            {
              toEmail: subscriber.email,
              toName: subscriber.name,
              status: 'expired',
              message: expiredMsg,
            }
          );
        }
        movedToExpired += 1;
      }
    }

    return {
      expiredPayments,
      movedToGrace,
      movedToExpired,
      remindersSent,
    };
  },
});
