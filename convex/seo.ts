import { v } from 'convex/values';
import { query } from './_generated/server';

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
    ]);

    return {
      courses: publishedTraining.map((c) => ({
        slug: c.slug,
        updatedAt: c.updatedAt,
      })),
      reinforcementUes: publishedReinforcement.map((c) => ({
        slug: c.slug,
        ueCode: c.ueCode ?? c.slug,
        updatedAt: c.updatedAt,
      })),
      blogPosts: publishedPosts.map((p) => ({
        slug: p.slug,
        updatedAt: p.updatedAt,
      })),
      exercises: publishedExercises.map((e) => ({
        slug: e.slug,
        updatedAt: e.updatedAt,
      })),
      projects: publishedProjects.map((p) => ({
        slug: p.slug,
        updatedAt: p.updatedAt,
      })),
    };
  },
});
