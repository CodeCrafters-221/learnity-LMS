import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { throwAppError } from './lib/errors';
import { getOptionalAuthUser, isAdminRole, requirePermission } from './lib/rbac';
import {
  automatedTestValidator,
  courseLevelValidator,
  scrimCheckpointValidator,
  workspaceFilesValidator,
} from './schema';

export const listPublishedChallenges = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db
      .query('codingChallenges')
      .withIndex('by_published', (q) => q.eq('isPublished', true))
      .collect();
  },
});

export const getBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const challenge = await ctx.db
      .query('codingChallenges')
      .withIndex('by_slug', (q) => q.eq('slug', args.slug))
      .unique();
    if (!challenge) return null;
    if (!challenge.isPublished) {
      const auth = await getOptionalAuthUser(ctx);
      if (!auth || !isAdminRole(auth.role)) {
        return null;
      }
    }
    return challenge;
  },
});

export const listAllForAdmin = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth || !isAdminRole(auth.role)) {
      return [];
    }
    return await ctx.db.query('codingChallenges').collect();
  },
});

export const deleteChallenge = mutation({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const auth = await requirePermission(ctx, 'course:create');
    const existing = await ctx.db
      .query('codingChallenges')
      .withIndex('by_slug', (q) => q.eq('slug', args.slug))
      .unique();
    if (!existing) {
      throwAppError('NOT_FOUND', 'Défi introuvable.');
    }
    if (!isAdminRole(auth.role) && existing.createdBy !== auth.appUser._id) {
      throwAppError('FORBIDDEN', 'Suppression réservée au créateur ou à un administrateur.');
    }
    await ctx.db.delete(existing._id);
    return { deleted: true, slug: args.slug };
  },
});

export const upsertChallenge = mutation({
  args: {
    slug: v.string(),
    title: v.string(),
    description: v.string(),
    primaryLanguage: v.union(v.literal('javascript'), v.literal('typescript')),
    difficulty: courseLevelValidator,
    estimatedMinutes: v.number(),
    xpReward: v.number(),
    tags: v.array(v.string()),
    objectives: v.array(v.string()),
    instructions: v.array(v.string()),
    validationCriteria: v.array(v.string()),
    starterFiles: workspaceFilesValidator,
    tests: v.array(automatedTestValidator),
    solutionFiles: workspaceFilesValidator,
    solutionExplanation: v.string(),
    sandboxUrl: v.optional(v.string()),
    scrimSteps: v.optional(v.array(scrimCheckpointValidator)),
    isPublished: v.boolean(),
  },
  handler: async (ctx, args) => {
    const auth = await requirePermission(ctx, 'course:create');
    const now = Date.now();
    const existing = await ctx.db
      .query('codingChallenges')
      .withIndex('by_slug', (q) => q.eq('slug', args.slug))
      .unique();

    if (existing) {
      if (!isAdminRole(auth.role) && existing.createdBy !== auth.appUser._id) {
        throwAppError('FORBIDDEN', 'Modification réservée au créateur ou à un administrateur.');
      }
      await ctx.db.patch(existing._id, {
        ...args,
        updatedAt: now,
      });
      return existing._id;
    }

    return await ctx.db.insert('codingChallenges', {
      ...args,
      createdBy: auth.appUser._id,
      createdAt: now,
      updatedAt: now,
    });
  },
});
