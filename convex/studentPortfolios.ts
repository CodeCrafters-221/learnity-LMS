import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { getOptionalAuthUser, requireAuthUser } from './lib/rbac';

export const getMyPortfolio = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;
    const profile = await ctx.db
      .query('studentPortfolios')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .unique();

    const projects = (
      await ctx.db
        .query('projectSubmissions')
        .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
        .collect()
    ).filter((p) => p.publishedToPortfolio);

    const submissions = (
      await ctx.db
        .query('exerciseSubmissions')
        .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
        .collect()
    ).filter((s) => !s.isDraft && s.passed);

    const enrollments = (
      await ctx.db
        .query('enrollments')
        .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
        .collect()
    ).filter((e) => e.status === 'completed');

    return {
      user: {
        name: auth.appUser.name,
        initials: auth.appUser.initials,
        level: auth.appUser.level,
        technologies: auth.appUser.technologies,
      },
      profile,
      publishedProjects: projects,
      passedExercisesCount: submissions.filter((s) => s.targetType === 'exercise').length,
      passedChallengesCount: submissions.filter((s) => s.targetType === 'challenge').length,
      completedCoursesCount: enrollments.length,
    };
  },
});


/**
 * Upsert a portfolio profile from the Next.js API route.
 * Called via fetchAuthMutation — user identity resolved from session.
 */
export const syncFromServer = mutation({
  args: {
    headline: v.string(),
    bio: v.string(),
    location: v.string(),
    githubUrl: v.optional(v.string()),
    linkedinUrl: v.optional(v.string()),
    websiteUrl: v.optional(v.string()),
    availableForWork: v.boolean(),
    customSkills: v.array(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();
    const existing = await ctx.db
      .query('studentPortfolios')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .unique();

    const payload = {
      headline: args.headline.trim().slice(0, 140),
      bio: args.bio.trim().slice(0, 600),
      location: args.location.trim().slice(0, 80),
      githubUrl: (args.githubUrl ?? '').trim().slice(0, 200),
      linkedinUrl: (args.linkedinUrl ?? '').trim().slice(0, 200),
      websiteUrl: (args.websiteUrl ?? '').trim().slice(0, 200),
      availableForWork: args.availableForWork,
      customSkills: args.customSkills.map((s) => s.trim()).filter(Boolean).slice(0, 16),
      updatedAt: now,
    };

    if (existing) {
      await ctx.db.patch(existing._id, payload);
    } else {
      await ctx.db.insert('studentPortfolios', {
        userId: auth.appUser._id,
        ...payload,
      });
    }
    return null;
  },
});

export const updateMyPortfolio = mutation({
  args: {
    headline: v.string(),
    bio: v.string(),
    location: v.string(),
    githubUrl: v.string(),
    linkedinUrl: v.string(),
    websiteUrl: v.string(),
    availableForWork: v.boolean(),
    customSkills: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();
    const existing = await ctx.db
      .query('studentPortfolios')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .unique();

    const payload = {
      headline: args.headline.trim().slice(0, 140),
      bio: args.bio.trim().slice(0, 600),
      location: args.location.trim().slice(0, 80),
      githubUrl: args.githubUrl.trim().slice(0, 200),
      linkedinUrl: args.linkedinUrl.trim().slice(0, 200),
      websiteUrl: args.websiteUrl.trim().slice(0, 200),
      availableForWork: args.availableForWork,
      customSkills: args.customSkills.map((s) => s.trim()).filter(Boolean).slice(0, 16),
      updatedAt: now,
    };

    if (existing) {
      await ctx.db.patch(existing._id, payload);
      return existing._id;
    }

    return await ctx.db.insert('studentPortfolios', {
      userId: auth.appUser._id,
      ...payload,
    });
  },
});
