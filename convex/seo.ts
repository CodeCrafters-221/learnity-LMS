import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { seoFieldsValidator } from './schema';
import { requirePermission } from './lib/rbac';
import { throwAppError } from './lib/errors';

function cleanOptionalString(value?: string): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function cleanKeywords(keywords?: string[]): string[] | undefined {
  if (!keywords) return undefined;
  const cleaned = Array.from(
    new Set(keywords.map((k) => k.trim()).filter(Boolean))
  ).slice(0, 20);
  return cleaned.length > 0 ? cleaned : undefined;
}

function sanitizeSeoFields(
  seo?: {
    metaTitle?: string;
    metaDescription?: string;
    ogImageUrl?: string;
    canonicalUrl?: string;
    noIndex?: boolean;
    keywords?: string[];
  }
) {
  if (!seo) return undefined;
  const normalized = {
    metaTitle: cleanOptionalString(seo.metaTitle),
    metaDescription: cleanOptionalString(seo.metaDescription),
    ogImageUrl: cleanOptionalString(seo.ogImageUrl),
    canonicalUrl: cleanOptionalString(seo.canonicalUrl),
    noIndex: seo.noIndex === true ? true : undefined,
    keywords: cleanKeywords(seo.keywords),
  };
  const hasAny = Object.values(normalized).some((val) => val !== undefined);
  return hasAny ? normalized : undefined;
}

/**
 * Public read: global SEO settings + optional route-specific override.
 */
export const getPageSeo = query({
  args: {
    routeKey: v.string(),
  },
  handler: async (ctx, args) => {
    const [globalDoc, pageDoc] = await Promise.all([
      ctx.db
        .query('seoSettings')
        .withIndex('by_route_key', (q) => q.eq('routeKey', 'global'))
        .unique(),
      args.routeKey === 'global'
        ? Promise.resolve(null)
        : ctx.db
            .query('seoSettings')
            .withIndex('by_route_key', (q) => q.eq('routeKey', args.routeKey))
            .unique(),
    ]);

    return {
      global: globalDoc,
      page: pageDoc,
    };
  },
});

/**
 * Public read: lightweight SEO payload for a course detail page.
 */
export const getCourseSeoBySlug = query({
  args: {
    slug: v.string(),
  },
  handler: async (ctx, args) => {
    const course = await ctx.db
      .query('courses')
      .withIndex('by_slug', (q) => q.eq('slug', args.slug))
      .unique();
    if (!course) return null;

    const publishedReviews = await ctx.db
      .query('reviews')
      .withIndex('by_course_status', (q) =>
        q.eq('courseId', course._id).eq('status', 'Publié')
      )
      .take(100);
    const reviewCount = publishedReviews.length;
    const ratingValue =
      reviewCount > 0
        ? Number(
            (
              publishedReviews.reduce((acc, r) => acc + r.rating, 0) /
              reviewCount
            ).toFixed(1)
          )
        : null;

    return {
      id: String(course._id),
      slug: course.slug,
      kind: course.kind,
      title: course.title,
      subtitle: course.subtitle,
      domain: course.domain,
      technology: course.technology,
      level: course.level,
      format: course.format,
      status: course.status,
      lifetimePriceFcfa: course.lifetimePriceFcfa,
      lessonCount: course.lessonCount,
      quizCount: course.quizCount,
      totalDuration: course.totalDuration,
      tags: course.tags,
      ueCode: course.ueCode,
      semester: course.semester,
      credits: course.credits,
      seo: course.seo,
      updatedAt: course.updatedAt,
      reviewCount,
      ratingValue,
    };
  },
});

/**
 * Public read: lightweight SEO payload for a reinforcement UE page.
 */
export const getUeSeoByCode = query({
  args: {
    code: v.string(),
  },
  handler: async (ctx, args) => {
    const normalized = args.code.trim().toLowerCase();
    const candidates = await ctx.db
      .query('courses')
      .withIndex('by_kind_status', (q) =>
        q.eq('kind', 'reinforcement').eq('status', 'Publié')
      )
      .take(200);

    const course = candidates.find(
      (c) =>
        (c.ueCode && c.ueCode.toLowerCase() === normalized) ||
        c.slug.toLowerCase() === normalized
    );
    if (!course) return null;

    return {
      id: String(course._id),
      slug: course.slug,
      title: course.title,
      subtitle: course.subtitle,
      ueCode: course.ueCode ?? args.code.toUpperCase(),
      semester: course.semester,
      credits: course.credits,
      level: course.level,
      lessonCount: course.lessonCount,
      totalDuration: course.totalDuration,
      tags: course.tags,
      status: course.status,
      seo: course.seo,
      updatedAt: course.updatedAt,
    };
  },
});

/**
 * Public read: lightweight SEO payload for a lesson page (indexable only if free preview).
 */
export const getLessonSeo = query({
  args: {
    courseSlug: v.string(),
    lessonId: v.string(),
  },
  handler: async (ctx, args) => {
    const course = await ctx.db
      .query('courses')
      .withIndex('by_slug', (q) => q.eq('slug', args.courseSlug))
      .unique();
    if (!course) return null;

    const lessons = await ctx.db
      .query('lessons')
      .withIndex('by_course', (q) => q.eq('courseId', course._id))
      .take(250);

    const lesson = lessons.find((l) => String(l._id) === args.lessonId);
    if (!lesson) return null;

    return {
      courseTitle: course.title,
      courseSlug: course.slug,
      courseStatus: course.status,
      courseDomain: course.domain,
      courseTechnology: course.technology,
      lessonId: String(lesson._id),
      lessonTitle: lesson.title,
      lessonSummary: lesson.summary,
      lessonDuration: lesson.duration,
      lessonType: lesson.type,
      isFreePreview: lesson.isFreePreview || lesson.previewRank === 1,
      updatedAt: lesson.updatedAt,
    };
  },
});

/**
 * Public read: lightweight SEO payload for a blog article.
 */
export const getBlogSeoBySlug = query({
  args: {
    slug: v.string(),
  },
  handler: async (ctx, args) => {
    const post = await ctx.db
      .query('blogPosts')
      .withIndex('by_slug', (q) => q.eq('slug', args.slug))
      .unique();
    if (!post) return null;

    return {
      id: String(post._id),
      slug: post.slug,
      title: post.title,
      category: post.category,
      excerpt: post.excerpt,
      readTime: post.readTime,
      publishedAt: post.publishedAt,
      authorName: post.authorName,
      tags: post.tags,
      status: post.status,
      seo: post.seo,
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
    };
  },
});

/**
 * Public read: lightweight SEO payload for a coding exercise.
 */
export const getExerciseSeoBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const ex = await ctx.db
      .query('codingExercises')
      .withIndex('by_slug', (q) => q.eq('slug', args.slug))
      .unique();
    if (!ex) return null;

    return {
      slug: ex.slug,
      title: ex.title,
      description: ex.description,
      category: ex.category,
      difficulty: ex.difficulty,
      isPublished: ex.isPublished,
      seo: ex.seo,
      updatedAt: ex.updatedAt,
    };
  },
});

/**
 * Public read: lightweight SEO payload for a guided project.
 */
export const getProjectSeoBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const proj = await ctx.db
      .query('projects')
      .withIndex('by_slug', (q) => q.eq('slug', args.slug))
      .unique();
    if (!proj) return null;

    return {
      slug: proj.slug,
      title: proj.title,
      tagline: proj.tagline,
      description: proj.description,
      difficulty: proj.difficulty,
      skills: proj.skills,
      isPublished: proj.isPublished,
      seo: proj.seo,
      updatedAt: proj.updatedAt,
    };
  },
});

/**
 * Public read: lightweight SEO payload for certificate verification page.
 */
export const getCertificateSeo = query({
  args: { certId: v.string() },
  handler: async (ctx, args) => {
    const cert = await ctx.db
      .query('certificates')
      .withIndex('by_number', (q) => q.eq('certificateNumber', args.certId))
      .unique();
    if (!cert) return null;

    return {
      certificateNumber: cert.certificateNumber,
      courseTitle: cert.courseTitle,
      userName: cert.userName,
      level: cert.level,
      issuedAt: cert.issuedAt,
    };
  },
});

/**
 * Public read: all indexable entries for app/sitemap.ts.
 */
export const getSitemapData = query({
  args: {},
  handler: async (ctx) => {
    const [
      publishedTraining,
      publishedReinforcement,
      publishedPosts,
      publishedExercises,
      publishedProjects,
      pageOverrides,
    ] = await Promise.all([
      ctx.db
        .query('courses')
        .withIndex('by_kind_status', (q) =>
          q.eq('kind', 'training').eq('status', 'Publié')
        )
        .take(500),
      ctx.db
        .query('courses')
        .withIndex('by_kind_status', (q) =>
          q.eq('kind', 'reinforcement').eq('status', 'Publié')
        )
        .take(200),
      ctx.db
        .query('blogPosts')
        .withIndex('by_status', (q) => q.eq('status', 'published'))
        .take(500),
      ctx.db
        .query('codingExercises')
        .withIndex('by_published', (q) => q.eq('isPublished', true))
        .take(300),
      ctx.db
        .query('projects')
        .withIndex('by_published', (q) => q.eq('isPublished', true))
        .take(200),
      ctx.db.query('seoSettings').take(100),
    ]);

    return {
      courses: publishedTraining
        .filter((c) => !c.seo?.noIndex)
        .map((c) => ({ slug: c.slug, updatedAt: c.updatedAt })),
      reinforcementUes: publishedReinforcement
        .filter((c) => !c.seo?.noIndex)
        .map((c) => ({
          slug: c.slug,
          ueCode: c.ueCode ?? c.slug,
          updatedAt: c.updatedAt,
        })),
      blogPosts: publishedPosts
        .filter((p) => !p.seo?.noIndex)
        .map((p) => ({ slug: p.slug, updatedAt: p.updatedAt })),
      exercises: publishedExercises
        .filter((e) => !e.seo?.noIndex)
        .map((e) => ({ slug: e.slug, updatedAt: e.updatedAt })),
      projects: publishedProjects
        .filter((p) => !p.seo?.noIndex)
        .map((p) => ({ slug: p.slug, updatedAt: p.updatedAt })),
      pageOverrides: pageOverrides.map((s) => ({
        routeKey: s.routeKey,
        noIndex: Boolean(s.noIndex),
        updatedAt: s.updatedAt,
      })),
    };
  },
});

/**
 * Admin read: all SEO settings & entity summaries for the Admin SEO panel.
 */
export const listAdminSeoOverview = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(
      ctx,
      'course:publish',
      'Accès réservé aux administrateurs.'
    );

    const [settings, courses, blogPosts] = await Promise.all([
      ctx.db.query('seoSettings').take(100),
      ctx.db.query('courses').order('desc').take(250),
      ctx.db.query('blogPosts').order('desc').take(250),
    ]);

    return {
      settings,
      courses: courses.map((c) => ({
        id: c._id,
        slug: c.slug,
        kind: c.kind,
        ueCode: c.ueCode,
        title: c.title,
        subtitle: c.subtitle,
        technology: c.technology,
        level: c.level,
        status: c.status,
        seo: c.seo ?? null,
        updatedAt: c.updatedAt,
      })),
      blogPosts: blogPosts.map((p) => ({
        id: p._id,
        slug: p.slug,
        title: p.title,
        excerpt: p.excerpt,
        category: p.category,
        status: p.status,
        seo: p.seo ?? null,
        updatedAt: p.updatedAt,
      })),
    };
  },
});

/**
 * Admin write: upsert global or static-route SEO configuration.
 */
export const upsertPageSeo = mutation({
  args: {
    routeKey: v.string(),
    label: v.optional(v.string()),
    siteName: v.optional(v.string()),
    titleTemplate: v.optional(v.string()),
    metaTitle: v.optional(v.string()),
    metaDescription: v.optional(v.string()),
    ogImageUrl: v.optional(v.string()),
    canonicalUrl: v.optional(v.string()),
    twitterHandle: v.optional(v.string()),
    keywords: v.optional(v.array(v.string())),
    noIndex: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const actor = await requirePermission(
      ctx,
      'course:publish',
      'Action réservée aux administrateurs.'
    );

    const routeKey = args.routeKey.trim();
    if (!routeKey) {
      throwAppError('VALIDATION_ERROR', 'La clé de route SEO est obligatoire.');
    }

    const existing = await ctx.db
      .query('seoSettings')
      .withIndex('by_route_key', (q) => q.eq('routeKey', routeKey))
      .unique();

    const payload = {
      routeKey,
      label: cleanOptionalString(args.label),
      siteName: cleanOptionalString(args.siteName),
      titleTemplate: cleanOptionalString(args.titleTemplate),
      metaTitle: cleanOptionalString(args.metaTitle),
      metaDescription: cleanOptionalString(args.metaDescription),
      ogImageUrl: cleanOptionalString(args.ogImageUrl),
      canonicalUrl: cleanOptionalString(args.canonicalUrl),
      twitterHandle: cleanOptionalString(args.twitterHandle),
      keywords: cleanKeywords(args.keywords),
      noIndex: args.noIndex === true ? true : undefined,
      updatedBy: actor.appUser._id,
      updatedAt: Date.now(),
    };

    if (existing) {
      await ctx.db.patch('seoSettings', existing._id, payload);
      return existing._id;
    }

    return await ctx.db.insert('seoSettings', payload);
  },
});

/**
 * Admin write: update SEO fields on a course.
 */
export const updateCourseSeo = mutation({
  args: {
    courseId: v.id('courses'),
    seo: seoFieldsValidator,
  },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:publish',
      'Action réservée aux administrateurs.'
    );

    const course = await ctx.db.get('courses', args.courseId);
    if (!course) {
      throwAppError('NOT_FOUND', 'Cours introuvable.');
    }

    await ctx.db.patch('courses', args.courseId, {
      seo: sanitizeSeoFields(args.seo),
      updatedAt: Date.now(),
    });
    return { ok: true };
  },
});

/**
 * Admin write: update SEO fields on a blog post.
 */
export const updateBlogPostSeo = mutation({
  args: {
    postId: v.id('blogPosts'),
    seo: seoFieldsValidator,
  },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:publish',
      'Action réservée aux administrateurs.'
    );

    const post = await ctx.db.get('blogPosts', args.postId);
    if (!post) {
      throwAppError('NOT_FOUND', 'Article introuvable.');
    }

    await ctx.db.patch('blogPosts', args.postId, {
      seo: sanitizeSeoFields(args.seo),
      updatedAt: Date.now(),
    });
    return { ok: true };
  },
});
