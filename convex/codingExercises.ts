import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { throwAppError } from './lib/errors';
import { getOptionalAuthUser, isAdminRole, requirePermission } from './lib/rbac';
import {
  automatedTestValidator,
  codeLanguageValidator,
  courseLevelValidator,
  scrimCheckpointValidator,
  workspaceFilesValidator,
} from './schema';

export const listPublishedExercises = query({
  args: {
    language: v.optional(codeLanguageValidator),
  },
  handler: async (ctx, args) => {
    const all = await ctx.db
      .query('codingExercises')
      .withIndex('by_published', (q) => q.eq('isPublished', true))
      .collect();

    if (args.language) {
      return all.filter((e) => e.primaryLanguage === args.language);
    }
    return all;
  },
});

export const getBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const ex = await ctx.db
      .query('codingExercises')
      .withIndex('by_slug', (q) => q.eq('slug', args.slug))
      .unique();

    if (!ex) return null;
    if (!ex.isPublished) {
      const auth = await getOptionalAuthUser(ctx);
      if (!auth || !isAdminRole(auth.role)) {
        return null;
      }
    }
    return ex;
  },
});

export const listAllForAdmin = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth || !isAdminRole(auth.role)) {
      return [];
    }
    return await ctx.db.query('codingExercises').collect();
  },
});

export const deleteExercise = mutation({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const auth = await requirePermission(ctx, 'course:create');
    const existing = await ctx.db
      .query('codingExercises')
      .withIndex('by_slug', (q) => q.eq('slug', args.slug))
      .unique();
    if (!existing) {
      throwAppError('NOT_FOUND', 'Exercice introuvable.');
    }
    if (!isAdminRole(auth.role) && existing.createdBy !== auth.appUser._id) {
      throwAppError('FORBIDDEN', 'Suppression réservée au créateur ou à un administrateur.');
    }
    await ctx.db.delete(existing._id);
    return { deleted: true, slug: args.slug };
  },
});

export const upsertExercise = mutation({
  args: {
    slug: v.string(),
    title: v.string(),
    description: v.string(),
    category: v.union(
      v.literal('HTML/CSS'),
      v.literal('JavaScript'),
      v.literal('TypeScript'),
      v.literal('DOM'),
      v.literal('React'),
      v.literal('Next.js')
    ),
    primaryLanguage: codeLanguageValidator,
    difficulty: courseLevelValidator,
    durationMinutes: v.number(),
    xpReward: v.number(),
    courseSlug: v.optional(v.string()),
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
      .query('codingExercises')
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

    return await ctx.db.insert('codingExercises', {
      ...args,
      createdBy: auth.appUser._id,
      createdAt: now,
      updatedAt: now,
    });
  },
});
