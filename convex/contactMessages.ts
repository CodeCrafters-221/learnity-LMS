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
const CONTACT_EMAIL_COOLDOWN_MS = 2 * 60_000;
const CONTACT_BURST_WINDOW_MS = 60_000;
const CONTACT_BURST_MAX = 20;

async function performSubmit(
  ctx: MutationCtx,
  args: {
    localId?: string;
    name: string;
    email: string;
    subject: string;
    message: string;
  }
) {
  const name = args.name.trim().slice(0, 120);
  const email = args.email.trim().toLowerCase();
  const subject = (args.subject.trim() || 'Question générale').slice(0, 160);
  const message = args.message.trim().slice(0, 2000);

  if (!name || !email || email.length > 254 || !EMAIL_REGEX.test(email) || message.length < 5) {
    throwAppError(
      'VALIDATION_ERROR',
      'Merci de remplir tous les champs avec un e-mail valide.'
    );
  }

  const now = Date.now();
  // Lightweight server-side dedup & burst guard (protects Brevo quota from direct Convex calls)
  const recentMessages = await ctx.db
    .query('contactMessages')
    .withIndex('by_created_at')
    .order('desc')
    .take(CONTACT_BURST_MAX + 5);

  const duplicateFromSameEmail = recentMessages.some(
    (m) => m.email === email && now - m.createdAt < CONTACT_EMAIL_COOLDOWN_MS
  );
  if (duplicateFromSameEmail) {
    throwAppError(
      'VALIDATION_ERROR',
      'Un message a déjà été envoyé récemment avec cette adresse. Patiente quelques instants.'
    );
  }

  const recentBurstCount = recentMessages.filter(
    (m) => now - m.createdAt < CONTACT_BURST_WINDOW_MS
  ).length;
  if (recentBurstCount >= CONTACT_BURST_MAX) {
    throwAppError(
      'VALIDATION_ERROR',
      'Trop de messages envoyés récemment. Réessaie dans une minute.'
    );
  }

  const id = await ctx.db.insert('contactMessages', {
    localId: args.localId,
    name,
    email,
    subject,
    message,
    status: 'Nouveau',
    createdAt: now,
  });

  await ctx.scheduler.runAfter(0, internal.actions.emails.sendContactEmails, {
    name,
    email,
    subject,
    message,
  });

  return id;
}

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
    return await performSubmit(ctx, args);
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
    const rows = await ctx.db
      .query('contactMessages')
      .withIndex('by_created_at')
      .order('desc')
      .take(1000);

    return rows.map((row) => ({
      _id: row._id,
      localId: row.localId,
      name: row.name,
      email: row.email,
      subject: row.subject,
      message: row.message,
      status: row.status,
      createdAt: row.createdAt,
      treatedBy: row.treatedBy,
      treatedAt: row.treatedAt,
    }));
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
    return await performSubmit(ctx, args);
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
