import { v } from 'convex/values';
import { internalMutation, mutation, query } from './_generated/server';
import { requireAuthUser } from './lib/rbac';
import {
  codeLanguageValidator,
  testCaseResultValidator,
  workspaceFilesValidator,
} from './schema';

/**
 * NOTE SÉCURITÉ :
 * Aucun code utilisateur n'est jamais exécuté dans Convex.
 * Convex persiste uniquement les brouillons de travail et les résultats
 * vérifiés par la sandbox isolée (worker_threads + vm).
 */

export const listMySubmissions = query({
  args: {
    targetSlug: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    if (args.targetSlug) {
      return await ctx.db
        .query('exerciseSubmissions')
        .withIndex('by_user_target', (q) =>
          q.eq('userId', auth.appUser._id).eq('targetSlug', args.targetSlug!)
        )
        .collect();
    }
    return await ctx.db
      .query('exerciseSubmissions')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .collect();
  },
});

export const saveWorkspaceDraft = mutation({
  args: {
    targetType: v.union(v.literal('exercise'), v.literal('challenge')),
    targetId: v.string(),
    targetSlug: v.string(),
    language: codeLanguageValidator,
    files: workspaceFilesValidator,
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();
    const existing = (
      await ctx.db
        .query('exerciseSubmissions')
        .withIndex('by_user_target', (q) =>
          q.eq('userId', auth.appUser._id).eq('targetSlug', args.targetSlug)
        )
        .collect()
    ).find((s) => s.isDraft);

    if (existing) {
      await ctx.db.patch(existing._id, {
        language: args.language,
        files: args.files,
        updatedAt: now,
      });
      return existing._id;
    }

    return await ctx.db.insert('exerciseSubmissions', {
      userId: auth.appUser._id,
      targetType: args.targetType,
      targetId: args.targetId,
      targetSlug: args.targetSlug,
      language: args.language,
      files: args.files,
      isDraft: true,
      passed: false,
      passedTests: 0,
      totalTests: 0,
      durationMs: 0,
      testResults: [],
      xpAwarded: 0,
      submittedAt: now,
      updatedAt: now,
    });
  },
});

/**
 * Persistance interne des résultats vérifiés côté serveur après passage dans la sandbox isolée.
 */
export const recordVerifiedSubmission = internalMutation({
  args: {
    userId: v.id('users'),
    targetType: v.union(v.literal('exercise'), v.literal('challenge')),
    targetId: v.string(),
    targetSlug: v.string(),
    language: codeLanguageValidator,
    files: workspaceFilesValidator,
    passed: v.boolean(),
    passedTests: v.number(),
    totalTests: v.number(),
    durationMs: v.number(),
    testResults: v.array(testCaseResultValidator),
    xpAwarded: v.number(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    return await ctx.db.insert('exerciseSubmissions', {
      userId: args.userId,
      targetType: args.targetType,
      targetId: args.targetId,
      targetSlug: args.targetSlug,
      language: args.language,
      files: args.files,
      isDraft: false,
      passed: args.passed,
      passedTests: args.passedTests,
      totalTests: args.totalTests,
      durationMs: args.durationMs,
      testResults: args.testResults,
      xpAwarded: args.xpAwarded,
      submittedAt: now,
      updatedAt: now,
    });
  },
});
