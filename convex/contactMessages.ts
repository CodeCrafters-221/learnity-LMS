import { v } from 'convex/values';
import { internalMutation, internalQuery, mutation, query } from './_generated/server';
import { requireAuthUser } from './lib/rbac';
import { throwAppError } from './lib/errors';

// ─── Public ──────────────────────────────────────────────────────────────────

/** Submit a contact message from the public contact form. */
export const submit = mutation({
  args: {
    localId: v.optional(v.string()),
    name: v.string(),
    email: v.string(),
    subject: v.string(),
    message: v.string(),
  },
  returns: v.id('contactMessages'),
  handler: async (ctx, args) => {
    return ctx.db.insert('contactMessages', {
      localId: args.localId,
      name: args.name.slice(0, 120),
      email: args.email.trim().toLowerCase(),
      subject: args.subject.slice(0, 160),
      message: args.message.slice(0, 2000),
      status: 'Nouveau',
      createdAt: Date.now(),
    });
  },
});

// ─── Admin ────────────────────────────────────────────────────────────────────

/** List contact messages, most recent first (Admin/SuperAdmin only). */
export const listAll = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id('contactMessages'),
      localId: v.optional(v.string()),
      name: v.string(),
      email: v.string(),
      subject: v.string(),
      message: v.string(),
      status: v.union(v.literal('Nouveau'), v.literal('Traité')),
      createdAt: v.number(),
      treatedBy: v.optional(v.string()),
      treatedAt: v.optional(v.number()),
    })
  ),
  handler: async (ctx) => {
    const auth = await requireAuthUser(ctx);
    const role = auth.role;
    if (role !== 'Admin' && role !== 'SuperAdmin') {
      throwAppError('FORBIDDEN', 'Droits Admin requis.');
    }
    return ctx.db
      .query('contactMessages')
      .withIndex('by_created_at')
      .order('desc')
      .take(1000);
  },
});

/** Mark a contact message as Nouveau or Traité (Admin/SuperAdmin only). */
export const updateStatus = mutation({
  args: {
    id: v.id('contactMessages'),
    status: v.union(v.literal('Nouveau'), v.literal('Traité')),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const role = auth.role;
    if (role !== 'Admin' && role !== 'SuperAdmin') {
      throwAppError('FORBIDDEN', 'Droits Admin requis.');
    }
    await ctx.db.patch('contactMessages', args.id, {
      status: args.status,
      treatedBy: auth.appUser.name,
      treatedAt: Date.now(),
    });
    return null;
  },
});

/**
 * Mark status by legacy localId (used by the Next.js admin route which only knows
 * the store ID, not the Convex document ID). Admin/SuperAdmin only.
 */
export const updateStatusByLocalId = mutation({
  args: {
    localId: v.string(),
    status: v.union(v.literal('Nouveau'), v.literal('Traité')),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const role = auth.role;
    if (role !== 'Admin' && role !== 'SuperAdmin') {
      throwAppError('FORBIDDEN', 'Droits Admin requis.');
    }
    const docs = await ctx.db
      .query('contactMessages')
      .withIndex('by_created_at')
      .order('desc')
      .take(500);
    const doc = docs.find((d) => d.localId === args.localId);
    if (!doc) return null;
    await ctx.db.patch('contactMessages', doc._id, {
      status: args.status,
      treatedBy: auth.appUser.name,
      treatedAt: Date.now(),
    });
    return null;
  },
});

// ─── Internal ─────────────────────────────────────────────────────────────────

/** Submit from the server-side route (no auth check — trusted caller). */
export const internalSubmit = internalMutation({
  args: {
    localId: v.optional(v.string()),
    name: v.string(),
    email: v.string(),
    subject: v.string(),
    message: v.string(),
  },
  returns: v.id('contactMessages'),
  handler: async (ctx, args) => {
    return ctx.db.insert('contactMessages', {
      localId: args.localId,
      name: args.name.slice(0, 120),
      email: args.email.trim().toLowerCase(),
      subject: args.subject.slice(0, 160),
      message: args.message.slice(0, 2000),
      status: 'Nouveau',
      createdAt: Date.now(),
    });
  },
});

/** Mark status from the server-side admin route (no auth check — trusted caller). */
export const internalUpdateStatus = internalMutation({
  args: {
    localId: v.string(),
    status: v.union(v.literal('Nouveau'), v.literal('Traité')),
    treatedBy: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    // Find by localId (the legacy store ID written by the admin route)
    const docs = await ctx.db
      .query('contactMessages')
      .withIndex('by_created_at')
      .order('desc')
      .take(500);
    const doc = docs.find((d) => d.localId === args.localId);
    if (!doc) return null;
    await ctx.db.patch('contactMessages', doc._id, {
      status: args.status,
      treatedBy: args.treatedBy,
      treatedAt: Date.now(),
    });
    return null;
  },
});

export const internalListAll = internalQuery({
  args: {},
  returns: v.array(v.any()),
  handler: async (ctx) => {
    return ctx.db
      .query('contactMessages')
      .withIndex('by_created_at')
      .order('desc')
      .take(1000);
  },
});
