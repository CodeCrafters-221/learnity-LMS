import { v } from 'convex/values';
import { internalMutation, mutation, query } from './_generated/server';
import { courseLevelValidator } from './schema';
import { throwAppError } from './lib/errors';
import { getOptionalAuthUser, requireAuthUser } from './lib/rbac';

const stepValidator = v.object({
  id: v.string(),
  order: v.number(),
  kind: v.union(
    v.literal('course'),
    v.literal('lesson'),
    v.literal('quiz'),
    v.literal('exercise'),
    v.literal('project')
  ),
  targetId: v.string(),
  targetSlug: v.optional(v.string()),
  title: v.string(),
  reason: v.string(),
  estimatedMinutes: v.number(),
  priority: v.union(
    v.literal('critique'),
    v.literal('recommandé'),
    v.literal('consolidation')
  ),
  status: v.union(v.literal('todo'), v.literal('in_progress'), v.literal('done')),
  href: v.string(),
});

export const getMyLearningPath = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;
    return await ctx.db
      .query('aiLearningPaths')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .unique();
  },
});

export const updateStepStatus = mutation({
  args: {
    stepId: v.string(),
    status: v.union(v.literal('todo'), v.literal('in_progress'), v.literal('done')),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const path = await ctx.db
      .query('aiLearningPaths')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .unique();
    if (!path) {
      throwAppError('NOT_FOUND', 'Aucun parcours personnalisé généré.');
    }

    const updatedSteps = path.steps.map((step) =>
      step.id === args.stepId ? { ...step, status: args.status } : step
    );
    await ctx.db.patch(path._id, {
      steps: updatedSteps,
      updatedAt: Date.now(),
    });
    return await ctx.db.get(path._id);
  },
});


/**
 * Upsert a learning path from the Next.js API route.
 * Called via fetchAuthMutation.
 */
export const syncFromServer = mutation({
  args: {
    goal: v.string(),
    currentLevel: courseLevelValidator,
    summary: v.string(),
    focusSkills: v.array(v.string()),
    steps: v.array(stepValidator),
    generatedBy: v.union(v.literal('ai_gemini'), v.literal('adaptive_engine')),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();
    const existing = await ctx.db
      .query('aiLearningPaths')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, { ...args, updatedAt: now });
    } else {
      await ctx.db.insert('aiLearningPaths', {
        userId: auth.appUser._id,
        ...args,
        createdAt: now,
        updatedAt: now,
      });
    }
    return null;
  },
});

export const upsertLearningPathInternal = internalMutation({
  args: {
    userId: v.id('users'),
    goal: v.string(),
    currentLevel: courseLevelValidator,
    summary: v.string(),
    focusSkills: v.array(v.string()),
    steps: v.array(stepValidator),
    generatedBy: v.union(v.literal('ai_gemini'), v.literal('adaptive_engine')),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const existing = await ctx.db
      .query('aiLearningPaths')
      .withIndex('by_user', (q) => q.eq('userId', args.userId))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        goal: args.goal,
        currentLevel: args.currentLevel,
        summary: args.summary,
        focusSkills: args.focusSkills,
        steps: args.steps,
        generatedBy: args.generatedBy,
        updatedAt: now,
      });
      return await ctx.db.get(existing._id);
    }

    const id = await ctx.db.insert('aiLearningPaths', {
      userId: args.userId,
      goal: args.goal,
      currentLevel: args.currentLevel,
      summary: args.summary,
      focusSkills: args.focusSkills,
      steps: args.steps,
      generatedBy: args.generatedBy,
      createdAt: now,
      updatedAt: now,
    });
    return await ctx.db.get(id);
  },
});
