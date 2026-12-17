import { v } from 'convex/values';
import { query } from './_generated/server';
import { requireAuthUser } from './lib/rbac';
import { codeLanguageValidator } from './schema';

export const getCodeAssistantContext = query({
  args: {
    targetSlug: v.string(),
    language: codeLanguageValidator,
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);

    const exercise = await ctx.db
      .query('codingExercises')
      .withIndex('by_slug', (q) => q.eq('slug', args.targetSlug))
      .unique();

    const challenge = exercise
      ? null
      : await ctx.db
          .query('codingChallenges')
          .withIndex('by_slug', (q) => q.eq('slug', args.targetSlug))
          .unique();

    const project =
      exercise || challenge
        ? null
        : await ctx.db
            .query('projects')
            .withIndex('by_slug', (q) => q.eq('slug', args.targetSlug))
            .unique();

    const target = exercise ?? challenge ?? project;

    const latestSubmissions = await ctx.db
      .query('exerciseSubmissions')
      .withIndex('by_user_target', (q) =>
        q.eq('userId', auth.appUser._id).eq('targetSlug', args.targetSlug)
      )
      .order('desc')
      .take(3);

    return {
      userId: auth.appUser._id,
      language: args.language,
      targetTitle: target?.title ?? args.targetSlug,
      targetDescription: target?.description ?? '',
      objectives: target?.objectives ?? [],
      recentAttemptCount: latestSubmissions.length,
      lastPassed: latestSubmissions[0]?.passed ?? false,
    };
  },
});
