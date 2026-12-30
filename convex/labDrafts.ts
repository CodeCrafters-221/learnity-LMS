import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { getOptionalAuthUser, requireAuthUser } from './lib/rbac';
import { codeLanguageValidator, workspaceFilesValidator } from './schema';

const MAX_DRAFT_FIELD_CHARS = 120_000;

export const listMyDrafts = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return [];
    return await ctx.db
      .query('labDrafts')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .take(100);
  },
});

export const saveMyDraft = mutation({
  args: {
    targetId: v.string(),
    language: codeLanguageValidator,
    files: workspaceFilesValidator,
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const targetId = args.targetId.trim().slice(0, 160);
    if (!targetId) return null;

    const files = {
      html: args.files.html.slice(0, MAX_DRAFT_FIELD_CHARS),
      css: args.files.css.slice(0, MAX_DRAFT_FIELD_CHARS),
      js: args.files.js.slice(0, MAX_DRAFT_FIELD_CHARS),
      ts: args.files.ts.slice(0, MAX_DRAFT_FIELD_CHARS),
    };
    const now = Date.now();

    const existing = await ctx.db
      .query('labDrafts')
      .withIndex('by_user_target', (q) =>
        q.eq('userId', auth.appUser._id).eq('targetId', targetId)
      )
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        language: args.language,
        files,
        updatedAt: now,
      });
      return existing._id;
    }

    return await ctx.db.insert('labDrafts', {
      userId: auth.appUser._id,
      targetId,
      language: args.language,
      files,
      updatedAt: now,
    });
  },
});

export const deleteMyDraft = mutation({
  args: {
    targetId: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const targetId = args.targetId.trim();
    if (!targetId) return false;

    const existing = await ctx.db
      .query('labDrafts')
      .withIndex('by_user_target', (q) =>
        q.eq('userId', auth.appUser._id).eq('targetId', targetId)
      )
      .unique();

    if (!existing) return false;
    await ctx.db.delete(existing._id);
    return true;
  },
});
