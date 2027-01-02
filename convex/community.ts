import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { throwAppError } from './lib/errors';
import {
  canAuthAccessUnchk,
  getOptionalAuthUser,
  isAdminRole,
  requireAuthUser,
  requirePermission,
} from './lib/rbac';

const categoryValidator = v.union(
  v.literal('Général'),
  v.literal('Entraide'),
  v.literal('Projet'),
  v.literal('Bug'),
  v.literal('Ressources')
);

export const listDiscussions = query({
  args: {
    category: v.optional(categoryValidator),
    courseId: v.optional(v.id('courses')),
  },
  handler: async (ctx, args) => {
    const auth = await getOptionalAuthUser(ctx);
    const allowUnchk = canAuthAccessUnchk(auth);

    if (args.courseId) {
      const targetCourse = await ctx.db.get(args.courseId);
      if (!targetCourse) return [];
      if (targetCourse.kind === 'reinforcement' && !allowUnchk) {
        return [];
      }
    }

    // Use the by_category index when a category filter is provided to avoid a full scan.
    // A courseId-only filter still needs a full scan (no composite index) but stays bounded
    // by the category index when both args are supplied.
    let rows = args.category
      ? await ctx.db
          .query('discussions')
          .withIndex('by_category', (q) => q.eq('category', args.category!))
          .collect()
      : args.courseId
        ? await ctx.db
            .query('discussions')
            .withIndex('by_course', (q) => q.eq('courseId', args.courseId!))
            .collect()
        : await ctx.db.query('discussions').order('desc').take(100);

    if (args.courseId && args.category) {
      rows = rows.filter((d) => d.courseId === args.courseId);
    }

    if (!allowUnchk) {
      const courseKindCache = new Map<string, string | null>();
      const visibleRows = [];
      for (const d of rows) {
        if (!d.courseId) {
          visibleRows.push(d);
          continue;
        }
        const key = String(d.courseId);
        if (!courseKindCache.has(key)) {
          const course = await ctx.db.get(d.courseId);
          courseKindCache.set(key, course?.kind ?? null);
        }
        if (courseKindCache.get(key) !== 'reinforcement') {
          visibleRows.push(d);
        }
      }
      rows = visibleRows;
    }

    return rows.sort(
      (a, b) =>
        (b.status === 'pinned' ? 1 : 0) - (a.status === 'pinned' ? 1 : 0) ||
        b.createdAt - a.createdAt
    );
  },
});

export const getDiscussionWithReplies = query({
  args: { discussionId: v.id('discussions') },
  handler: async (ctx, args) => {
    const post = await ctx.db.get(args.discussionId);
    if (!post) throwAppError('NOT_FOUND', 'Discussion introuvable.');

    if (post.courseId) {
      const course = await ctx.db.get(post.courseId);
      if (course?.kind === 'reinforcement') {
        const auth = await getOptionalAuthUser(ctx);
        if (!canAuthAccessUnchk(auth)) {
          throwAppError('NOT_FOUND', 'Discussion introuvable.');
        }
      }
    }

    const replies = await ctx.db
      .query('discussionReplies')
      .withIndex('by_post', (q) => q.eq('postId', post._id))
      .collect();

    return {
      post,
      replies: replies.sort((a, b) => a.createdAt - b.createdAt),
    };
  },
});

export const createDiscussion = mutation({
  args: {
    title: v.string(),
    content: v.string(),
    category: categoryValidator,
    courseId: v.optional(v.id('courses')),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const title = args.title.trim();
    const content = args.content.trim();
    if (!title || !content) {
      throwAppError('VALIDATION_ERROR', 'Le titre et le contenu de la discussion sont requis.');
    }

    const course = args.courseId ? await ctx.db.get(args.courseId) : null;
    if (args.courseId) {
      if (
        !course ||
        (course.status !== 'Publié' &&
          !isAdminRole(auth.role) &&
          course.ownerId !== auth.appUser._id)
      ) {
        throwAppError('NOT_FOUND', 'Formation associée introuvable.');
      }
      if (course.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
        throwAppError(
          'FORBIDDEN',
          'Cette formation UNCHK est réservée aux étudiants UNCHK vérifiés.'
        );
      }
    }
    const now = Date.now();

    const postId = await ctx.db.insert('discussions', {
      userId: auth.appUser._id,
      authorName: auth.appUser.name,
      authorRole: auth.role,
      courseId: course?._id,
      courseTitle: course?.title,
      title,
      content,
      category: args.category,
      upvotesCount: 0,
      upvotedUserIds: [],
      repliesCount: 0,
      status: 'published',
      createdAt: now,
      updatedAt: now,
    });

    return await ctx.db.get(postId);
  },
});

export const createReply = mutation({
  args: {
    postId: v.id('discussions'),
    content: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const content = args.content.trim();
    if (!content) {
      throwAppError('VALIDATION_ERROR', 'Le contenu de la réponse est requis.');
    }

    const post = await ctx.db.get(args.postId);
    if (!post) throwAppError('NOT_FOUND', 'Discussion introuvable.');
    if (post.courseId) {
      const course = await ctx.db.get(post.courseId);
      if (course?.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
        throwAppError(
          'FORBIDDEN',
          'Cette discussion UNCHK est réservée aux étudiants UNCHK vérifiés.'
        );
      }
    }
    if (post.status === 'locked') {
      throwAppError('FORBIDDEN', 'Cette discussion est verrouillée.');
    }

    const now = Date.now();
    await ctx.db.insert('discussionReplies', {
      postId: post._id,
      userId: auth.appUser._id,
      authorName: auth.appUser.name,
      authorRole: auth.role,
      content,
      upvotesCount: 0,
      createdAt: now,
    });

    await ctx.db.patch(post._id, {
      repliesCount: post.repliesCount + 1,
      updatedAt: now,
    });

    return { ok: true };
  },
});

export const upvoteDiscussion = mutation({
  args: { discussionId: v.id('discussions') },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const post = await ctx.db.get(args.discussionId);
    if (!post) throwAppError('NOT_FOUND', 'Discussion introuvable.');
    if (post.courseId) {
      const course = await ctx.db.get(post.courseId);
      if (course?.kind === 'reinforcement' && !canAuthAccessUnchk(auth)) {
        throwAppError(
          'FORBIDDEN',
          'Cette discussion UNCHK est réservée aux étudiants UNCHK vérifiés.'
        );
      }
    }

    const userIdStr = String(auth.appUser._id);
    const hasUpvoted = post.upvotedUserIds.includes(userIdStr);
    const nextUpvoted = hasUpvoted
      ? post.upvotedUserIds.filter((id) => id !== userIdStr)
      : [...post.upvotedUserIds, userIdStr];
    const nextCount = hasUpvoted ? post.upvotesCount - 1 : post.upvotesCount + 1;

    await ctx.db.patch(post._id, {
      upvotesCount: Math.max(0, nextCount),
      upvotedUserIds: nextUpvoted,
      updatedAt: Date.now(),
    });

    return { upvotesCount: Math.max(0, nextCount), hasUpvoted: !hasUpvoted };
  },
});

export const setDiscussionStatus = mutation({
  args: {
    discussionId: v.id('discussions'),
    status: v.union(v.literal('published'), v.literal('pinned'), v.literal('locked')),
  },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'review:moderate',
      'Seuls les modérateurs et administrateurs peuvent changer le statut d’une discussion.'
    );
    const post = await ctx.db.get(args.discussionId);
    if (!post) throwAppError('NOT_FOUND', 'Discussion introuvable.');

    await ctx.db.patch(post._id, {
      status: args.status,
      updatedAt: Date.now(),
    });
    return { ok: true, status: args.status };
  },
});

export const deleteDiscussion = mutation({
  args: { discussionId: v.id('discussions') },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const post = await ctx.db.get(args.discussionId);
    if (!post) throwAppError('NOT_FOUND', 'Discussion introuvable.');

    const isOwner = post.userId === auth.appUser._id;
    const isModerator =
      auth.role === 'Admin' || auth.role === 'SuperAdmin';
    if (!isOwner && !isModerator) {
      throwAppError(
        'FORBIDDEN',
        'Tu n’as pas la permission de supprimer cette discussion.'
      );
    }

    const replies = await ctx.db
      .query('discussionReplies')
      .withIndex('by_post', (q) => q.eq('postId', post._id))
      .collect();
    for (const reply of replies) {
      await ctx.db.delete(reply._id);
    }
    await ctx.db.delete(post._id);
    return { ok: true };
  },
});

export const deleteReply = mutation({
  args: { replyId: v.id('discussionReplies') },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const reply = await ctx.db.get(args.replyId);
    if (!reply) throwAppError('NOT_FOUND', 'Réponse introuvable.');

    const isOwner = reply.userId === auth.appUser._id;
    const isModerator =
      auth.role === 'Admin' || auth.role === 'SuperAdmin';
    if (!isOwner && !isModerator) {
      throwAppError(
        'FORBIDDEN',
        'Tu n’as pas la permission de supprimer cette réponse.'
      );
    }

    const post = await ctx.db.get(reply.postId);
    await ctx.db.delete(reply._id);
    if (post) {
      await ctx.db.patch(post._id, {
        repliesCount: Math.max(0, post.repliesCount - 1),
        updatedAt: Date.now(),
      });
    }
    return { ok: true };
  },
});
