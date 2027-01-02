import { v } from 'convex/values';
import { internalMutation, mutation, query } from './_generated/server';
import { throwAppError } from './lib/errors';
import { getOptionalAuthUser, requireAuthUser } from './lib/rbac';
import {
  buildExerciseAttestationPayload,
  verifySandboxAttestation,
} from '../lib/core/sandbox-attestation';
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
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return [];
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
    const existingNonDrafts = (
      await ctx.db
        .query('exerciseSubmissions')
        .withIndex('by_user_target', (q) =>
          q.eq('userId', args.userId).eq('targetSlug', args.targetSlug)
        )
        .collect()
    )
      .filter((s) => !s.isDraft)
      .sort((a, b) => b.updatedAt - a.updatedAt);

    if (existingNonDrafts.length > 0) {
      const [primary, ...duplicates] = existingNonDrafts;
      for (const dup of duplicates) {
        await ctx.db.delete(dup._id);
      }
      await ctx.db.patch(primary._id, {
        targetType: args.targetType,
        targetId: args.targetId,
        language: args.language,
        files: args.files,
        passed: primary.passed || args.passed,
        passedTests: args.passedTests,
        totalTests: args.totalTests,
        durationMs: args.durationMs,
        testResults: args.testResults,
        xpAwarded: primary.xpAwarded + args.xpAwarded,
        submittedAt: now,
        updatedAt: now,
      });
      return primary._id;
    }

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

/**
 * Bridge mutation utilisée par /api/sandbox/execute pour persister
 * les soumissions vérifiées d'exercices/défis et créditer l'XP de manière
 * idempotente dans xpTransactions (synchronisé en temps réel avec le classement).
 */
export const syncLegacySubmission = mutation({
  args: {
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
    xpReward: v.number(),
    attestation: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();

    const attestationOk = await verifySandboxAttestation(
      args.attestation,
      (timestamp) =>
        buildExerciseAttestationPayload({
          targetType: args.targetType,
          targetSlug: args.targetSlug,
          passed: args.passed,
          passedTests: args.passedTests,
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

    // Resolve canonical metadata strictly from Convex catalog (never mint XP for unknown slugs)
    let resolvedTitle = args.targetSlug;
    let resolvedXp = 0;
    let resolvedCourseId = undefined;

    if (args.targetType === 'exercise') {
      const ex = await ctx.db
        .query('codingExercises')
        .withIndex('by_slug', (q) => q.eq('slug', args.targetSlug))
        .unique();
      if (ex) {
        resolvedTitle = ex.title;
        resolvedXp = Math.max(0, Math.min(500, Math.round(ex.xpReward)));
        if (ex.courseSlug) {
          const course = await ctx.db
            .query('courses')
            .withIndex('by_slug', (q) => q.eq('slug', ex.courseSlug!))
            .unique();
          if (course) resolvedCourseId = course._id;
        }
      }
    } else {
      const ch = await ctx.db
        .query('codingChallenges')
        .withIndex('by_slug', (q) => q.eq('slug', args.targetSlug))
        .unique();
      if (ch) {
        resolvedTitle = ch.title;
        resolvedXp = Math.max(0, Math.min(500, Math.round(ch.xpReward)));
      }
    }

    const reason = args.targetType === 'challenge' ? 'challenge_done' : 'exercise_done';
    let xpAdded = 0;

    if (args.passed && resolvedXp > 0) {
      const existingTxs = await ctx.db
        .query('xpTransactions')
        .withIndex('by_user_reason', (q) =>
          q.eq('userId', auth.appUser._id).eq('reason', reason)
        )
        .collect();

      const alreadyAwarded = existingTxs.some(
        (tx) =>
          tx.targetId === args.targetSlug ||
          tx.targetId === `lab_${args.targetId}` ||
          tx.targetId === args.targetId
      );

      if (!alreadyAwarded) {
        await ctx.db.insert('xpTransactions', {
          userId: auth.appUser._id,
          reason,
          targetId: args.targetSlug,
          courseId: resolvedCourseId,
          amount: resolvedXp,
          createdAt: now,
        });
        xpAdded = resolvedXp;

        await ctx.db.insert('notifications', {
          userId: auth.appUser._id,
          type: 'system',
          title:
            args.targetType === 'challenge'
              ? `Défi réussi : ${resolvedTitle}`
              : `Exercice validé : ${resolvedTitle}`,
          message: `Bravo ! Tous les tests sont validés · +${xpAdded} XP ajoutés au classement.`,
          linkUrl: `/pratique/${args.targetSlug}`,
          read: false,
          createdAt: now,
        });
      }
    }

    const existingNonDrafts = (
      await ctx.db
        .query('exerciseSubmissions')
        .withIndex('by_user_target', (q) =>
          q.eq('userId', auth.appUser._id).eq('targetSlug', args.targetSlug)
        )
        .collect()
    )
      .filter((s) => !s.isDraft)
      .sort((a, b) => b.updatedAt - a.updatedAt);

    let submissionId;
    if (existingNonDrafts.length > 0) {
      const [primary, ...duplicates] = existingNonDrafts;
      for (const dup of duplicates) {
        await ctx.db.delete(dup._id);
      }
      await ctx.db.patch(primary._id, {
        targetType: args.targetType,
        targetId: args.targetId,
        language: args.language,
        files: args.files,
        passed: primary.passed || args.passed,
        passedTests: Math.max(0, Math.round(args.passedTests)),
        totalTests: Math.max(0, Math.round(args.totalTests)),
        durationMs: Math.max(0, Math.round(args.durationMs)),
        testResults: args.testResults,
        xpAwarded: primary.xpAwarded + xpAdded,
        submittedAt: now,
        updatedAt: now,
      });
      submissionId = primary._id;
    } else {
      submissionId = await ctx.db.insert('exerciseSubmissions', {
        userId: auth.appUser._id,
        targetType: args.targetType,
        targetId: args.targetId,
        targetSlug: args.targetSlug,
        language: args.language,
        files: args.files,
        isDraft: false,
        passed: args.passed,
        passedTests: Math.max(0, Math.round(args.passedTests)),
        totalTests: Math.max(0, Math.round(args.totalTests)),
        durationMs: Math.max(0, Math.round(args.durationMs)),
        testResults: args.testResults,
        xpAwarded: xpAdded,
        submittedAt: now,
        updatedAt: now,
      });
    }

    return { synced: true, submissionId, xpAdded };
  },
});
