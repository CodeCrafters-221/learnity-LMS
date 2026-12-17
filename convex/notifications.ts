import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { notificationTypeValidator } from './schema';
import { requireAuthUser, requirePermission } from './lib/rbac';
import { throwAppError } from './lib/errors';

export const myNotifications = query({
  args: {
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const limit = args.limit ? Math.max(1, Math.min(100, args.limit)) : 30;

    // Use the composite index to get pre-sorted results without a JS sort on a full collect.
    const items = await ctx.db
      .query('notifications')
      .withIndex('by_user_created', (q) => q.eq('userId', auth.appUser._id))
      .order('desc')
      .take(limit);

    return items;
  },
});

export const unreadCount = query({
  args: {},
  handler: async (ctx) => {
    const auth = await requireAuthUser(ctx);
    const unread = await ctx.db
      .query('notifications')
      .withIndex('by_user_read', (q) =>
        q.eq('userId', auth.appUser._id).eq('read', false)
      )
      .collect();
    return unread.length;
  },
});

export const markAsRead = mutation({
  args: {
    notificationId: v.id('notifications'),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const notif = await ctx.db.get(args.notificationId);
    if (!notif || notif.userId !== auth.appUser._id) {
      throwAppError('NOT_FOUND', 'Notification introuvable.');
    }
    if (!notif.read) {
      await ctx.db.patch(notif._id, {
        read: true,
        readAt: Date.now(),
      });
    }
    return { notificationId: notif._id, read: true };
  },
});

export const markAllAsRead = mutation({
  args: {},
  handler: async (ctx) => {
    const auth = await requireAuthUser(ctx);
    const unread = await ctx.db
      .query('notifications')
      .withIndex('by_user_read', (q) =>
        q.eq('userId', auth.appUser._id).eq('read', false)
      )
      .collect();

    const now = Date.now();
    await Promise.all(
      unread.map((n) =>
        ctx.db.patch(n._id, {
          read: true,
          readAt: now,
        })
      )
    );
    return { updatedCount: unread.length };
  },
});

export const adminBroadcast = mutation({
  args: {
    title: v.string(),
    message: v.string(),
    type: notificationTypeValidator,
    linkUrl: v.optional(v.string()),
    targetUserId: v.optional(v.id('users')),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'notification:broadcast');
    const title = args.title.trim();
    const message = args.message.trim();
    if (!title || !message) {
      throwAppError('VALIDATION_ERROR', 'Titre et message requis.');
    }

    const now = Date.now();
    if (args.targetUserId) {
      const user = await ctx.db.get(args.targetUserId);
      if (!user) {
        throwAppError('NOT_FOUND', 'Utilisateur cible introuvable.');
      }
      await ctx.db.insert('notifications', {
        userId: user._id,
        type: args.type,
        title,
        message,
        linkUrl: args.linkUrl,
        read: false,
        createdAt: now,
      });
      return { sentCount: 1 };
    }

    const activeUsers = (await ctx.db.query('users').collect()).filter(
      (u) => u.isActive
    );
    await Promise.all(
      activeUsers.map((u) =>
        ctx.db.insert('notifications', {
          userId: u._id,
          type: args.type,
          title,
          message,
          linkUrl: args.linkUrl,
          read: false,
          createdAt: now,
        })
      )
    );
    return { sentCount: activeUsers.length };
  },
});
