import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { throwAppError } from './lib/errors';
import {
  getOptionalAuthUser,
  isAdminRole,
  requireAuthUser,
  requirePermission,
} from './lib/rbac';
import {
  automatedTestValidator,
  courseLevelValidator,
  scrimCheckpointValidator,
  workspaceFilesValidator,
} from './schema';

export const listPublishedProjects = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db
      .query('projects')
      .withIndex('by_published', (q) => q.eq('isPublished', true))
      .collect();
  },
});

export const getBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const project = await ctx.db
      .query('projects')
      .withIndex('by_slug', (q) => q.eq('slug', args.slug))
      .unique();
    if (!project) return null;
    if (!project.isPublished) {
      const auth = await getOptionalAuthUser(ctx);
      if (!auth || !isAdminRole(auth.role)) {
        return null;
      }
    }
    return project;
  },
});

export const listMyProjectSubmissions = query({
  args: {},
  handler: async (ctx) => {
    const auth = await requireAuthUser(ctx);
    return await ctx.db
      .query('projectSubmissions')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .collect();
  },
});

export const saveProjectProgress = mutation({
  args: {
    projectSlug: v.string(),
    title: v.string(),
    summary: v.string(),
    skills: v.array(v.string()),
    files: workspaceFilesValidator,
    testsPassed: v.number(),
    totalTests: v.number(),
    publishToPortfolio: v.boolean(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const project = await ctx.db
      .query('projects')
      .withIndex('by_slug', (q) => q.eq('slug', args.projectSlug))
      .unique();

    if (!project) {
      throwAppError('NOT_FOUND', 'Projet introuvable.');
    }

    const now = Date.now();
    const existing = await ctx.db
      .query('projectSubmissions')
      .withIndex('by_user_project', (q) =>
        q.eq('userId', auth.appUser._id).eq('projectSlug', args.projectSlug)
      )
      .unique();

    const safeTestsPassed = Math.min(Math.max(0, args.testsPassed), project.tests.length);
    const totalTests = project.tests.length;

    if (existing) {
      await ctx.db.patch(existing._id, {
        title: args.title.trim() || project.title,
        summary: args.summary.trim() || project.tagline,
        skills: args.skills,
        files: args.files,
        testsPassed: safeTestsPassed,
        totalTests,
        publishedToPortfolio: args.publishToPortfolio,
        publishedAt: args.publishToPortfolio ? (existing.publishedAt ?? now) : undefined,
        updatedAt: now,
      });
      return existing._id;
    }

    return await ctx.db.insert('projectSubmissions', {
      userId: auth.appUser._id,
      projectId: project._id,
      projectSlug: project.slug,
      title: args.title.trim() || project.title,
      summary: args.summary.trim() || project.tagline,
      skills: args.skills.length > 0 ? args.skills : project.skills,
      files: args.files,
      testsPassed: safeTestsPassed,
      totalTests,
      publishedToPortfolio: args.publishToPortfolio,
      xpAwarded: 0,
      updatedAt: now,
      publishedAt: args.publishToPortfolio ? now : undefined,
    });
  },
});

export const listAllForAdmin = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth || !isAdminRole(auth.role)) {
      return [];
    }
    return await ctx.db.query('projects').collect();
  },
});

export const deleteProject = mutation({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const auth = await requirePermission(ctx, 'course:create');
    const existing = await ctx.db
      .query('projects')
      .withIndex('by_slug', (q) => q.eq('slug', args.slug))
      .unique();
    if (!existing) {
      throwAppError('NOT_FOUND', 'Projet introuvable.');
    }
    if (!isAdminRole(auth.role) && existing.createdBy !== auth.appUser._id) {
      throwAppError('FORBIDDEN', 'Suppression réservée au créateur ou à un administrateur.');
    }
    await ctx.db.delete(existing._id);
    return { deleted: true, slug: args.slug };
  },
});

export const upsertGuidedProject = mutation({
  args: {
    slug: v.string(),
    title: v.string(),
    tagline: v.string(),
    description: v.string(),
    difficulty: courseLevelValidator,
    estimatedHours: v.string(),
    xpReward: v.number(),
    courseSlug: v.optional(v.string()),
    skills: v.array(v.string()),
    accentVariant: v.union(
      v.literal('dark'),
      v.literal('orange'),
      v.literal('cream'),
      v.literal('yellow'),
      v.literal('peach')
    ),
    objectives: v.array(v.string()),
    instructions: v.array(v.string()),
    validationCriteria: v.array(v.string()),
    starterFiles: workspaceFilesValidator,
    tests: v.array(automatedTestValidator),
    solutionFiles: workspaceFilesValidator,
    solutionExplanation: v.string(),
    scrimSteps: v.optional(v.array(scrimCheckpointValidator)),
    isPublished: v.boolean(),
  },
  handler: async (ctx, args) => {
    const auth = await requirePermission(ctx, 'course:create');
    const now = Date.now();
    const existing = await ctx.db
      .query('projects')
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

    return await ctx.db.insert('projects', {
      ...args,
      createdBy: auth.appUser._id,
      createdAt: now,
      updatedAt: now,
    });
  },
});
