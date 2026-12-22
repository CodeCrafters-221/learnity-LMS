import { v } from 'convex/values';
import { internalMutation, internalQuery, mutation, query } from './_generated/server';
import { requireAuthUser } from './lib/rbac';
import { throwAppError } from './lib/errors';

// ─── Public ──────────────────────────────────────────────────────────────────

/** Subscribe an email address to the newsletter. Idempotent. */
export const subscribe = mutation({
  args: {
    email: v.string(),
    source: v.optional(v.string()),
  },
  returns: v.object({ alreadySubscribed: v.boolean() }),
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    const existing = await ctx.db
      .query('newsletterSubscribers')
      .withIndex('by_email', (q) => q.eq('email', email))
      .unique();

    if (existing) return { alreadySubscribed: true };

    await ctx.db.insert('newsletterSubscribers', {
      email,
      subscribedAt: Date.now(),
      source: args.source,
    });
    return { alreadySubscribed: false };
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
    })
  ),
  handler: async (ctx) => {
    const auth = await requireAuthUser(ctx);
    const role = auth.role;
    if (role !== 'Admin' && role !== 'SuperAdmin') {
      throwAppError('FORBIDDEN', 'Droits Admin requis.');
    }
    return ctx.db
      .query('newsletterSubscribers')
      .withIndex('by_subscribed_at')
      .order('desc')
      .take(5000);
  },
});

// ─── Internal ─────────────────────────────────────────────────────────────────

/** Subscribe from the server-side route (no auth check — trusted caller). */
export const internalSubscribe = internalMutation({
  args: {
    email: v.string(),
    source: v.optional(v.string()),
  },
  returns: v.object({ alreadySubscribed: v.boolean() }),
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    const existing = await ctx.db
      .query('newsletterSubscribers')
      .withIndex('by_email', (q) => q.eq('email', email))
      .unique();

    if (existing) return { alreadySubscribed: true };

    await ctx.db.insert('newsletterSubscribers', {
      email,
      subscribedAt: Date.now(),
      source: args.source,
    });
    return { alreadySubscribed: false };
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
