import { v } from 'convex/values';
import { internal } from './_generated/api';
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
} from './_generated/server';
import { requireAuthUser } from './lib/rbac';
import { throwAppError } from './lib/errors';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const subscribeResultValidator = v.object({
  alreadySubscribed: v.boolean(),
  status: v.union(
    v.literal('subscribed'),
    v.literal('resubscribed'),
    v.literal('already_subscribed')
  ),
});

function generateUnsubscribeToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return email;
  if (local.length <= 2) return `${local[0] ?? '*'}***@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

const NEWSLETTER_BURST_WINDOW_MS = 60_000;
const NEWSLETTER_BURST_MAX = 25;
const RESUBSCRIBE_EMAIL_COOLDOWN_MS = 10 * 60_000;

async function performSubscribe(
  ctx: MutationCtx,
  args: { email: string; source?: string }
): Promise<{
  alreadySubscribed: boolean;
  status: 'subscribed' | 'resubscribed' | 'already_subscribed';
}> {
  const email = args.email.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
    throwAppError('VALIDATION_ERROR', 'Indique une adresse e-mail valide.');
  }

  const source = args.source?.trim().slice(0, 64) || 'newsletter_form';
  const now = Date.now();

  const existing = await ctx.db
    .query('newsletterSubscribers')
    .withIndex('by_email', (q) => q.eq('email', email))
    .unique();

  if (existing) {
    const currentStatus = existing.status ?? 'active';
    if (currentStatus === 'active') {
      if (!existing.unsubscribeToken) {
        await ctx.db.patch('newsletterSubscribers', existing._id, {
          unsubscribeToken: generateUnsubscribeToken(),
          status: 'active',
          updatedAt: now,
        });
      }
      return { alreadySubscribed: true, status: 'already_subscribed' };
    }

    const recentlySent = now - (existing.subscribedAt ?? 0) < RESUBSCRIBE_EMAIL_COOLDOWN_MS;
    const unsubscribeToken = existing.unsubscribeToken || generateUnsubscribeToken();
    await ctx.db.patch('newsletterSubscribers', existing._id, {
      status: 'active',
      subscribedAt: now,
      updatedAt: now,
      unsubscribedAt: undefined,
      source,
      unsubscribeToken,
    });
    if (!recentlySent) {
      await ctx.scheduler.runAfter(0, internal.actions.emails.sendNewsletterWelcome, {
        toEmail: email,
        unsubscribeToken,
      });
    }
    return { alreadySubscribed: false, status: 'resubscribed' };
  }

  // Lightweight global burst guard against direct Convex mutation spam (protects Brevo quota)
  const recentSubs = await ctx.db
    .query('newsletterSubscribers')
    .withIndex('by_subscribed_at')
    .order('desc')
    .take(NEWSLETTER_BURST_MAX);
  const recentCount = recentSubs.filter((s) => now - s.subscribedAt < NEWSLETTER_BURST_WINDOW_MS).length;
  if (recentCount >= NEWSLETTER_BURST_MAX) {
    throwAppError('VALIDATION_ERROR', 'Trop d’inscriptions simultanées. Réessaie dans une minute.');
  }

  const unsubscribeToken = generateUnsubscribeToken();
  await ctx.db.insert('newsletterSubscribers', {
    email,
    subscribedAt: now,
    updatedAt: now,
    source,
    status: 'active',
    unsubscribeToken,
  });

  await ctx.scheduler.runAfter(0, internal.actions.emails.sendNewsletterWelcome, {
    toEmail: email,
    unsubscribeToken,
  });

  return { alreadySubscribed: false, status: 'subscribed' };
}

// ─── Public ──────────────────────────────────────────────────────────────────

/** Subscribe an email address to the newsletter. Idempotent. */
export const subscribe = mutation({
  args: {
    email: v.string(),
    source: v.optional(v.string()),
  },
  returns: subscribeResultValidator,
  handler: async (ctx, args) => {
    return await performSubscribe(ctx, args);
  },
});

/** Unsubscribe an email address in one click using its opaque token. */
export const unsubscribeByToken = mutation({
  args: {
    token: v.string(),
  },
  returns: v.object({
    ok: v.boolean(),
    status: v.union(
      v.literal('unsubscribed'),
      v.literal('already_unsubscribed'),
      v.literal('not_found')
    ),
    maskedEmail: v.optional(v.string()),
  }),
  handler: async (ctx, args) => {
    const token = args.token.trim();
    if (!token) {
      return { ok: false, status: 'not_found' as const };
    }

    const existing = await ctx.db
      .query('newsletterSubscribers')
      .withIndex('by_unsubscribe_token', (q) => q.eq('unsubscribeToken', token))
      .unique();

    if (!existing) {
      return { ok: false, status: 'not_found' as const };
    }

    const maskedEmail = maskEmail(existing.email);

    if (existing.status === 'unsubscribed') {
      return {
        ok: true,
        status: 'already_unsubscribed' as const,
        maskedEmail,
      };
    }

    const now = Date.now();
    await ctx.db.patch('newsletterSubscribers', existing._id, {
      status: 'unsubscribed',
      unsubscribedAt: now,
      updatedAt: now,
    });

    return {
      ok: true,
      status: 'unsubscribed' as const,
      maskedEmail,
    };
  },
});

// ─── Admin ────────────────────────────────────────────────────────────────────

/** List all subscribers (Admin/SuperAdmin only). */
export const listSubscribers = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id('newsletterSubscribers'),
      email: v.string(),
      subscribedAt: v.number(),
      source: v.optional(v.string()),
      status: v.union(v.literal('active'), v.literal('unsubscribed')),
      unsubscribedAt: v.optional(v.number()),
    })
  ),
  handler: async (ctx) => {
    const auth = await requireAuthUser(ctx);
    const role = auth.role;
    if (role !== 'Admin' && role !== 'SuperAdmin') {
      throwAppError('FORBIDDEN', 'Droits Admin requis.');
    }
    const rows = await ctx.db
      .query('newsletterSubscribers')
      .withIndex('by_subscribed_at')
      .order('desc')
      .take(5000);

    return rows.map((row) => ({
      _id: row._id,
      email: row.email,
      subscribedAt: row.subscribedAt,
      source: row.source,
      status: row.status ?? 'active',
      unsubscribedAt: row.unsubscribedAt,
    }));
  },
});

// ─── Internal ─────────────────────────────────────────────────────────────────

/** Subscribe from the server-side route (no auth check — trusted caller). */
export const internalSubscribe = internalMutation({
  args: {
    email: v.string(),
    source: v.optional(v.string()),
  },
  returns: subscribeResultValidator,
  handler: async (ctx, args) => {
    return await performSubscribe(ctx, args);
  },
});

export const internalListSubscribers = internalQuery({
  args: {},
  returns: v.array(v.any()),
  handler: async (ctx) => {
    return ctx.db
      .query('newsletterSubscribers')
      .withIndex('by_subscribed_at')
      .order('desc')
      .take(5000);
  },
});
