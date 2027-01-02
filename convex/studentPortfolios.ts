import { v } from 'convex/values';
import { mutation, query, type MutationCtx } from './_generated/server';
import type { Id } from './_generated/dataModel';
import { throwAppError } from './lib/errors';
import { getOptionalAuthUser, requireAuthUser } from './lib/rbac';

const RESERVED_PUBLIC_SLUGS = new Set([
  'admin',
  'api',
  'portfolio',
  'profil',
  'connexion',
  'inscription',
  'cours',
  'projets',
  'verifier',
  'u',
]);

export function normalizePublicSlug(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
}

async function generateUniquePublicSlug(
  ctx: MutationCtx,
  name: string,
  userId: Id<'users'>
): Promise<string> {
  const baseRaw = normalizePublicSlug(name);
  const base =
    baseRaw.length >= 3 && !RESERVED_PUBLIC_SLUGS.has(baseRaw)
      ? baseRaw.slice(0, 40).replace(/-+$/g, '')
      : 'apprenant';

  const idChars = String(userId)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const baseSuffix = idChars.slice(-4) || '1001';

  for (let attempt = 0; attempt < 10; attempt++) {
    const suffix = attempt === 0 ? baseSuffix : `${baseSuffix}${attempt}`;
    const candidate = `${base}-${suffix}`.slice(0, 48).replace(/-+$/g, '');
    if (candidate.length < 3 || RESERVED_PUBLIC_SLUGS.has(candidate)) continue;
    const taken = await ctx.db
      .query('studentPortfolios')
      .withIndex('by_public_slug', (q) => q.eq('publicSlug', candidate))
      .first();
    if (!taken || taken.userId === userId) {
      return candidate;
    }
  }

  return `membre-${Date.now().toString(36).slice(-6)}`;
}

async function resolvePublicSharingFields(
  ctx: MutationCtx,
  params: {
    userId: Id<'users'>;
    userName: string;
    existingPublicSlug?: string;
    existingIsPublic?: boolean;
    requestedPublicSlug?: string;
    requestedIsPublic?: boolean;
  }
): Promise<{ publicSlug: string | undefined; isPublic: boolean }> {
  const isPublic =
    params.requestedIsPublic !== undefined
      ? params.requestedIsPublic
      : Boolean(params.existingIsPublic);

  if (params.requestedPublicSlug !== undefined) {
    const trimmed = params.requestedPublicSlug.trim();
    if (!trimmed) {
      if (isPublic) {
        const generated =
          params.existingPublicSlug ||
          (await generateUniquePublicSlug(ctx, params.userName, params.userId));
        return { publicSlug: generated, isPublic };
      }
      return { publicSlug: undefined, isPublic };
    }

    const normalized = normalizePublicSlug(trimmed);
    if (normalized.length < 3 || normalized.length > 48) {
      throwAppError(
        'VALIDATION_ERROR',
        'Le lien public doit contenir entre 3 et 48 caractères (lettres, chiffres et tirets).'
      );
    }
    if (RESERVED_PUBLIC_SLUGS.has(normalized)) {
      throwAppError(
        'VALIDATION_ERROR',
        'Ce lien public est réservé par la plateforme. Choisis un autre identifiant.'
      );
    }

    const taken = await ctx.db
      .query('studentPortfolios')
      .withIndex('by_public_slug', (q) => q.eq('publicSlug', normalized))
      .first();
    if (taken && taken.userId !== params.userId) {
      throwAppError(
        'CONFLICT',
        'Ce lien public est déjà utilisé par un autre apprenant.'
      );
    }

    return { publicSlug: normalized, isPublic };
  }

  if (params.existingPublicSlug) {
    return { publicSlug: params.existingPublicSlug, isPublic };
  }

  if (isPublic) {
    const generated = await generateUniquePublicSlug(
      ctx,
      params.userName,
      params.userId
    );
    return { publicSlug: generated, isPublic };
  }

  return { publicSlug: undefined, isPublic };
}

function validateOptionalHttpUrl(raw: string | undefined, fieldLabel: string): string {
  const trimmed = (raw ?? '').trim().slice(0, 200);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throwAppError(
        'VALIDATION_ERROR',
        `${fieldLabel} doit utiliser le protocole http:// ou https://.`
      );
    }
    return parsed.toString().slice(0, 200);
  } catch (err) {
    if (err instanceof Error && err.message.includes('protocole')) {
      throw err;
    }
    throwAppError(
      'VALIDATION_ERROR',
      `${fieldLabel} invalide (http:// ou https:// requis).`
    );
  }
}

export const getMyPortfolio = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;

    const [profile, allProjects, allSubmissions, allEnrollments, rawCertificates] =
      await Promise.all([
        ctx.db
          .query('studentPortfolios')
          .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
          .unique(),
        ctx.db
          .query('projectSubmissions')
          .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
          .collect(),
        ctx.db
          .query('exerciseSubmissions')
          .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
          .collect(),
        ctx.db
          .query('enrollments')
          .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
          .collect(),
        ctx.db
          .query('certificates')
          .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
          .collect(),
      ]);

    const publishedProjects = allProjects.filter((p) => p.publishedToPortfolio);
    const passedSubmissions = allSubmissions.filter((s) => !s.isDraft && s.passed);
    const completedEnrollments = allEnrollments.filter((e) => e.status === 'completed');

    const certificates = rawCertificates
      .sort((a, b) => b.issuedAt - a.issuedAt)
      .map((cert) => ({
        id: String(cert._id),
        courseTitle: cert.courseTitle,
        verificationCode: cert.certificateNumber,
        issuedAt: cert.issuedAt,
        score: cert.finalScorePercent,
        level: cert.level,
        instructorName: 'Équipe Learnity',
      }));

    return {
      user: {
        name: auth.appUser.name,
        initials: auth.appUser.initials,
        avatarColor: auth.appUser.avatarColor,
        avatarUrl: auth.appUser.avatarUrl,
        level: auth.appUser.level,
        technologies: auth.appUser.technologies,
      },
      profile: profile
        ? {
            ...profile,
            publicSlug: profile.publicSlug,
            isPublic: Boolean(profile.isPublic),
            viewCount: profile.viewCount ?? 0,
          }
        : null,
      publishedProjects,
      certificates,
      passedExercisesCount: passedSubmissions.filter((s) => s.targetType === 'exercise')
        .length,
      passedChallengesCount: passedSubmissions.filter((s) => s.targetType === 'challenge')
        .length,
      completedCoursesCount: completedEnrollments.length,
    };
  },
});

export const getPublicPortfolioBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const normalizedSlug = normalizePublicSlug(args.slug);
    if (
      normalizedSlug.length < 3 ||
      normalizedSlug.length > 48 ||
      RESERVED_PUBLIC_SLUGS.has(normalizedSlug)
    ) {
      return null;
    }

    const profile = await ctx.db
      .query('studentPortfolios')
      .withIndex('by_public_slug', (q) => q.eq('publicSlug', normalizedSlug))
      .first();

    if (!profile || !profile.isPublic) {
      return null;
    }

    const user = await ctx.db.get('users', profile.userId);
    if (!user || !user.isActive) {
      return null;
    }

    const [allProjects, allSubmissions, allEnrollments, rawCertificates, rawAchievements] =
      await Promise.all([
        ctx.db
          .query('projectSubmissions')
          .withIndex('by_user', (q) => q.eq('userId', user._id))
          .collect(),
        ctx.db
          .query('exerciseSubmissions')
          .withIndex('by_user', (q) => q.eq('userId', user._id))
          .collect(),
        ctx.db
          .query('enrollments')
          .withIndex('by_user', (q) => q.eq('userId', user._id))
          .collect(),
        ctx.db
          .query('certificates')
          .withIndex('by_user', (q) => q.eq('userId', user._id))
          .collect(),
        ctx.db
          .query('achievements')
          .withIndex('by_user', (q) => q.eq('userId', user._id))
          .collect(),
      ]);

    const publishedProjects = allProjects
      .filter((p) => p.publishedToPortfolio)
      .sort((a, b) => (b.publishedAt ?? b.updatedAt) - (a.publishedAt ?? a.updatedAt))
      .map((p) => ({
        id: String(p._id),
        projectSlug: p.projectSlug,
        title: p.title,
        summary: p.summary,
        skills: p.skills,
        files: p.files,
        testsPassed: p.testsPassed,
        totalTests: p.totalTests,
        publishedToPortfolio: true as const,
        xpAwarded: p.xpAwarded,
        updatedAt: p.updatedAt,
        publishedAt: p.publishedAt,
      }));

    const passedSubmissions = allSubmissions.filter((s) => !s.isDraft && s.passed);
    const passedExercisesCount = new Set(
      passedSubmissions
        .filter((s) => s.targetType === 'exercise')
        .map((s) => s.targetSlug || s.targetId)
    ).size;
    const passedChallengesCount = new Set(
      passedSubmissions
        .filter((s) => s.targetType === 'challenge')
        .map((s) => s.targetSlug || s.targetId)
    ).size;

    const completedEnrollments = allEnrollments.filter((e) => e.status === 'completed');
    const courseDocs = await Promise.all(
      completedEnrollments.map((e) => ctx.db.get('courses', e.courseId))
    );
    const completedCourses = courseDocs
      .filter((c): c is NonNullable<typeof c> => Boolean(c && c.status === 'Publié'))
      .map((c) => ({
        title: c.title,
        slug: c.slug,
      }));

    const certificates = rawCertificates
      .sort((a, b) => b.issuedAt - a.issuedAt)
      .map((cert) => ({
        id: String(cert._id),
        courseTitle: cert.courseTitle,
        verificationCode: cert.certificateNumber,
        issuedAt: cert.issuedAt,
        score: cert.finalScorePercent,
        level: cert.level,
        instructorName: 'Équipe Learnity',
      }));

    const badgeDocs = await Promise.all(
      rawAchievements.map((a) =>
        ctx.db
          .query('badges')
          .withIndex('by_slug', (q) => q.eq('slug', a.badgeSlug))
          .unique()
      )
    );
    const achievements = rawAchievements
      .map((a, idx) => {
        const badge = badgeDocs[idx];
        return {
          id: String(a._id),
          badgeSlug: a.badgeSlug,
          title: badge?.title ?? a.badgeSlug,
          description: badge?.description ?? '',
          category: badge?.category ?? 'achievement',
          earnedAt: a.earnedAt,
        };
      })
      .sort((a, b) => b.earnedAt - a.earnedAt);

    return {
      user: {
        name: user.name,
        initials: user.initials,
        avatarColor: user.avatarColor,
        avatarUrl: user.avatarUrl,
        level: user.level,
        technologies: user.technologies,
      },
      profile: {
        headline: profile.headline,
        bio: profile.bio,
        location: profile.location,
        githubUrl: profile.githubUrl,
        linkedinUrl: profile.linkedinUrl,
        websiteUrl: profile.websiteUrl,
        availableForWork: profile.availableForWork,
        customSkills: profile.customSkills,
        publicSlug: profile.publicSlug ?? normalizedSlug,
        viewCount: profile.viewCount ?? 0,
        updatedAt: profile.updatedAt,
      },
      publishedProjects,
      certificates,
      completedCourses,
      achievements,
      stats: {
        publishedProjectsCount: publishedProjects.length,
        passedExercisesCount,
        passedChallengesCount,
        completedCoursesCount: completedCourses.length,
      },
    };
  },
});

export const incrementPublicView = mutation({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const normalizedSlug = normalizePublicSlug(args.slug);
    if (
      normalizedSlug.length < 3 ||
      normalizedSlug.length > 48 ||
      RESERVED_PUBLIC_SLUGS.has(normalizedSlug)
    ) {
      return null;
    }

    const profile = await ctx.db
      .query('studentPortfolios')
      .withIndex('by_public_slug', (q) => q.eq('publicSlug', normalizedSlug))
      .first();

    if (!profile || !profile.isPublic) {
      return null;
    }

    const nextViewCount = (profile.viewCount ?? 0) + 1;
    await ctx.db.patch('studentPortfolios', profile._id, {
      viewCount: nextViewCount,
    });

    return { viewCount: nextViewCount };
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
    publicSlug: v.optional(v.string()),
    isPublic: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();
    const existing = await ctx.db
      .query('studentPortfolios')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .unique();

    const sharing = await resolvePublicSharingFields(ctx, {
      userId: auth.appUser._id,
      userName: auth.appUser.name,
      existingPublicSlug: existing?.publicSlug,
      existingIsPublic: existing?.isPublic,
      requestedPublicSlug: args.publicSlug,
      requestedIsPublic: args.isPublic,
    });

    const payload = {
      headline: args.headline.trim().slice(0, 140),
      bio: args.bio.trim().slice(0, 600),
      location: args.location.trim().slice(0, 80),
      githubUrl: validateOptionalHttpUrl(args.githubUrl, 'URL GitHub'),
      linkedinUrl: validateOptionalHttpUrl(args.linkedinUrl, 'URL LinkedIn'),
      websiteUrl: validateOptionalHttpUrl(args.websiteUrl, 'URL du site web'),
      availableForWork: args.availableForWork,
      customSkills: args.customSkills.map((s) => s.trim()).filter(Boolean).slice(0, 16),
      publicSlug: sharing.publicSlug,
      isPublic: sharing.isPublic,
      updatedAt: now,
    };

    if (existing) {
      await ctx.db.patch('studentPortfolios', existing._id, payload);
    } else {
      await ctx.db.insert('studentPortfolios', {
        userId: auth.appUser._id,
        ...payload,
        viewCount: 0,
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
    publicSlug: v.optional(v.string()),
    isPublic: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();
    const existing = await ctx.db
      .query('studentPortfolios')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .unique();

    const sharing = await resolvePublicSharingFields(ctx, {
      userId: auth.appUser._id,
      userName: auth.appUser.name,
      existingPublicSlug: existing?.publicSlug,
      existingIsPublic: existing?.isPublic,
      requestedPublicSlug: args.publicSlug,
      requestedIsPublic: args.isPublic,
    });

    const payload = {
      headline: args.headline.trim().slice(0, 140),
      bio: args.bio.trim().slice(0, 600),
      location: args.location.trim().slice(0, 80),
      githubUrl: validateOptionalHttpUrl(args.githubUrl, 'URL GitHub'),
      linkedinUrl: validateOptionalHttpUrl(args.linkedinUrl, 'URL LinkedIn'),
      websiteUrl: validateOptionalHttpUrl(args.websiteUrl, 'URL du site web'),
      availableForWork: args.availableForWork,
      customSkills: args.customSkills.map((s) => s.trim()).filter(Boolean).slice(0, 16),
      publicSlug: sharing.publicSlug,
      isPublic: sharing.isPublic,
      updatedAt: now,
    };

    if (existing) {
      await ctx.db.patch('studentPortfolios', existing._id, payload);
      return {
        portfolioId: existing._id,
        publicSlug: sharing.publicSlug,
        isPublic: sharing.isPublic,
      };
    }

    const portfolioId = await ctx.db.insert('studentPortfolios', {
      userId: auth.appUser._id,
      ...payload,
      viewCount: 0,
    });

    return {
      portfolioId,
      publicSlug: sharing.publicSlug,
      isPublic: sharing.isPublic,
    };
  },
});
