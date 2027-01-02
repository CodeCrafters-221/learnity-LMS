import { v } from 'convex/values';
import { internalMutation, internalQuery, mutation, query } from './_generated/server';
import { requireAuthUser } from './lib/rbac';
import { throwAppError } from './lib/errors';

// ─── Admin ────────────────────────────────────────────────────────────────────

/** List the most recent audit log entries (Admin/SuperAdmin only). */
export const listRecent = query({
  args: { limit: v.optional(v.number()) },
  returns: v.array(
    v.object({
      _id: v.id('auditLogs'),
      actor: v.string(),
      action: v.string(),
      target: v.string(),
      createdAt: v.number(),
    })
  ),
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const role = auth.role;
    if (role !== 'Admin' && role !== 'SuperAdmin') {
      throwAppError('FORBIDDEN', 'Droits Admin requis pour lire les logs d\'audit.');
    }
    const limit = Math.min(args.limit ?? 200, 1000);
    return ctx.db
      .query('auditLogs')
      .withIndex('by_created_at')
      .order('desc')
      .take(limit);
  },
});

/**
 * Insert an audit log entry. Called from server-side admin routes via
 * fetchAuthMutation — requires an authenticated admin/superadmin session.
 */
export const insertEntry = mutation({
  args: {
    actor: v.optional(v.string()),
    action: v.string(),
    target: v.string(),
  },
  returns: v.id('auditLogs'),
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const role = auth.role;
    if (role !== 'Admin' && role !== 'SuperAdmin') {
      throwAppError('FORBIDDEN', 'Droits Admin requis pour écrire des logs d\'audit.');
    }
    return ctx.db.insert('auditLogs', {
      actor: auth.appUser.name,
      action: args.action,
      target: args.target,
      createdAt: Date.now(),
    });
  },
});

// ─── Internal ─────────────────────────────────────────────────────────────────

/** Record an audit log entry from server-side admin routes (trusted caller). */
export const internalInsert = internalMutation({
  args: {
    actor: v.string(),
    action: v.string(),
    target: v.string(),
  },
  returns: v.id('auditLogs'),
  handler: async (ctx, args) => {
    return ctx.db.insert('auditLogs', {
      actor: args.actor,
      action: args.action,
      target: args.target,
      createdAt: Date.now(),
    });
  },
});

export const internalListRecent = internalQuery({
  args: { limit: v.optional(v.number()) },
  returns: v.array(v.any()),
  handler: async (ctx, args) => {
    const limit = Math.min(args.limit ?? 200, 1000);
    return ctx.db
      .query('auditLogs')
      .withIndex('by_created_at')
      .order('desc')
      .take(limit);
  },
});
