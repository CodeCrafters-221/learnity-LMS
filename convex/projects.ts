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
  buildProjectAttestationPayload,
  verifySandboxAttestation,
} from '../lib/core/sandbox-attestation';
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
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return [];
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

    // Never trust client-supplied testsPassed; preserve server-verified count from existing record.
    const safeTestsPassed = existing
      ? Math.min(Math.max(0, existing.testsPassed), project.tests.length)
      : 0;
    const totalTests = project.tests.length;

    if (existing) {
      await ctx.db.patch('projectSubmissions', existing._id, {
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

export const setProjectPortfolioVisibility = mutation({
  args: {
    projectSlug: v.string(),
    publishedToPortfolio: v.boolean(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const existing = await ctx.db
      .query('projectSubmissions')
      .withIndex('by_user_project', (q) =>
        q.eq('userId', auth.appUser._id).eq('projectSlug', args.projectSlug)
      )
      .unique();

    if (!existing) {
      throwAppError('NOT_FOUND', 'Soumission de projet introuvable.');
    }

    const now = Date.now();
    const nextPublishedAt = args.publishedToPortfolio
      ? (existing.publishedAt ?? now)
      : undefined;

    await ctx.db.patch('projectSubmissions', existing._id, {
      publishedToPortfolio: args.publishedToPortfolio,
      publishedAt: nextPublishedAt,
      updatedAt: now,
    });

    return {
      submissionId: existing._id,
      projectSlug: existing.projectSlug,
      publishedToPortfolio: args.publishedToPortfolio,
      publishedAt: nextPublishedAt,
    };
  },
});

/**
 * Bridge mutation utilisée par /api/sandbox/execute et /api/lab pour
 * persister l'avancement d'un projet guidé et créditer l'XP de manière
 * idempotente dans xpTransactions (synchronisé avec le classement).
 */
export const syncLegacyProjectSubmission = mutation({
  args: {
    projectSlug: v.string(),
    title: v.string(),
    summary: v.string(),
    skills: v.array(v.string()),
    files: workspaceFilesValidator,
    testsPassed: v.number(),
    totalTests: v.number(),
    allPassed: v.boolean(),
    xpReward: v.number(),
    publishToPortfolio: v.optional(v.boolean()),
    attestation: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();

    const attestationOk = await verifySandboxAttestation(
      args.attestation,
      (timestamp) =>
        buildProjectAttestationPayload({
          projectSlug: args.projectSlug,
          allPassed: args.allPassed,
          testsPassed: args.testsPassed,
          totalTests: args.totalTests,
          timestamp,
        }),
      now
    );
    if (!attestationOk) {
      throwAppError(
        'FORBIDDEN',
        'Attestation serveur sandbox manquante ou invalide.'
      );
    }

    const project = await ctx.db
      .query('projects')
      .withIndex('by_slug', (q) => q.eq('slug', args.projectSlug))
      .unique();

    let xpAdded = 0;
    // Only award XP for real catalog projects using canonical server-side xpReward
    const resolvedXp =
      project && project.xpReward > 0
        ? Math.min(500, Math.round(project.xpReward))
        : 0;

    let resolvedCourseId = undefined;
    if (project?.courseSlug) {
      const course = await ctx.db
        .query('courses')
        .withIndex('by_slug', (q) => q.eq('slug', project.courseSlug!))
        .unique();
      if (course) resolvedCourseId = course._id;
    }

    if (args.allPassed && resolvedXp > 0) {
      const existingTxs = await ctx.db
        .query('xpTransactions')
        .withIndex('by_user_reason', (q) =>
          q.eq('userId', auth.appUser._id).eq('reason', 'project_done')
        )
        .collect();

      const alreadyAwarded = existingTxs.some(
        (tx) =>
          tx.targetId === args.projectSlug ||
          tx.targetId === `proj_${args.projectSlug}`
      );

      if (!alreadyAwarded) {
        await ctx.db.insert('xpTransactions', {
          userId: auth.appUser._id,
          reason: 'project_done',
          targetId: args.projectSlug,
          courseId: resolvedCourseId,
          amount: resolvedXp,
          createdAt: now,
        });
        xpAdded = resolvedXp;

        await ctx.db.insert('notifications', {
          userId: auth.appUser._id,
          type: 'system',
          title: `Projet validé : ${project?.title ?? args.title}`,
          message: `Bravo ! Tous les critères du projet sont validés · +${xpAdded} XP ajoutés au classement.`,
          linkUrl: `/projets/${args.projectSlug}`,
          read: false,
          createdAt: now,
        });
      }
    }

    if (!project) {
      return { synced: true, submissionId: null, xpAdded };
    }

    const existing = await ctx.db
      .query('projectSubmissions')
      .withIndex('by_user_project', (q) =>
        q.eq('userId', auth.appUser._id).eq('projectSlug', args.projectSlug)
      )
      .unique();

    const safeTotal =
      project.tests.length > 0 ? project.tests.length : Math.max(0, args.totalTests);
    const safePassed = Math.min(Math.max(0, args.testsPassed), safeTotal);
    const nextPublished =
      args.publishToPortfolio !== undefined
        ? args.publishToPortfolio
        : (existing?.publishedToPortfolio ?? false);

    if (existing) {
      await ctx.db.patch(existing._id, {
        title: args.title.trim() || existing.title,
        summary: args.summary.trim() || existing.summary,
        skills: args.skills.length > 0 ? args.skills : existing.skills,
        files: args.files,
        testsPassed: Math.max(existing.testsPassed, safePassed),
        totalTests: safeTotal,
        publishedToPortfolio: nextPublished,
        publishedAt: nextPublished ? (existing.publishedAt ?? now) : undefined,
        xpAwarded: existing.xpAwarded + xpAdded,
        updatedAt: now,
      });
      return { synced: true, submissionId: existing._id, xpAdded };
    }

    const submissionId = await ctx.db.insert('projectSubmissions', {
      userId: auth.appUser._id,
      projectId: project._id,
      projectSlug: project.slug,
      title: args.title.trim() || project.title,
      summary: args.summary.trim() || project.tagline,
      skills: args.skills.length > 0 ? args.skills : project.skills,
      files: args.files,
      testsPassed: safePassed,
      totalTests: safeTotal,
      publishedToPortfolio: nextPublished,
      xpAwarded: xpAdded,
      updatedAt: now,
      publishedAt: nextPublished ? now : undefined,
    });

    return { synced: true, submissionId, xpAdded };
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
