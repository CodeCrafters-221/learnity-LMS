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
    if (course) {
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
    }

    const catalogRows = await ctx.db
      .query('courseCatalog')
      .withIndex('by_slug', (q) => q.eq('slug', args.slug))
      .take(10);
    const activeRow = catalogRows.find((r) => !r.isDeleted && r.payloadJson);
    if (!activeRow || !activeRow.payloadJson) return null;

    try {
      const parsed = JSON.parse(activeRow.payloadJson) as {
        id?: string;
        slug?: string;
        kind?: 'training' | 'reinforcement';
        title?: string;
        subtitle?: string;
        domain?: string;
        technology?: string;
        level?: string;
        format?: string;
        status?: string;
        lifetimePriceFcfa?: number;
        lessonCount?: number;
        quizCount?: number;
        totalDuration?: string;
        tags?: string[];
        ueCode?: string;
        semester?: string;
        credits?: number;
      };

      return {
        id: parsed.id ?? activeRow.courseId,
        slug: parsed.slug ?? activeRow.slug,
        kind: parsed.kind ?? activeRow.kind,
        title: parsed.title ?? activeRow.slug,
        subtitle: parsed.subtitle ?? '',
        domain: parsed.domain ?? 'Développement',
        technology: parsed.technology ?? 'Web',
        level: parsed.level ?? 'Débutant',
        format: parsed.format ?? 'Vidéo + texte',
        status: parsed.status ?? activeRow.status,
        lifetimePriceFcfa: parsed.lifetimePriceFcfa ?? 0,
        lessonCount: parsed.lessonCount ?? 0,
        quizCount: parsed.quizCount ?? 0,
        totalDuration: parsed.totalDuration ?? '',
        tags: Array.isArray(parsed.tags) ? parsed.tags : [],
        ueCode: parsed.ueCode,
        semester: parsed.semester,
        credits: parsed.credits,
        seo: undefined,
        updatedAt: activeRow.updatedAt,
        reviewCount: 0,
        ratingValue: null,
      };
    } catch {
      return null;
    }
  },
});

/**
 * Public read: lightweight SEO payload for a reinforcement UE page.
 * Reads relational `courses` first, then falls back to `courseCatalog` mirror
 * so UEs created via the admin panel always expose accurate metadata.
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
    if (course) {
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
    }

    const catalogRows = await ctx.db
      .query('courseCatalog')
      .withIndex('by_kind', (q) => q.eq('kind', 'reinforcement'))
      .take(200);

    for (const row of catalogRows) {
      if (row.isDeleted || row.status !== 'Publié' || !row.payloadJson) continue;
      let parsed: {
        id?: string;
        slug?: string;
        title?: string;
        subtitle?: string;
        ueCode?: string;
        semester?: string;
        credits?: number;
        level?: string;
        lessonCount?: number;
        totalDuration?: string;
        tags?: string[];
        status?: string;
      };
      try {
        parsed = JSON.parse(row.payloadJson) as typeof parsed;
      } catch {
        continue;
      }
      const matches =
        (parsed.ueCode && parsed.ueCode.toLowerCase() === normalized) ||
        (parsed.slug && parsed.slug.toLowerCase() === normalized) ||
        row.slug.toLowerCase() === normalized;
      if (!matches) continue;

      return {
        id: parsed.id ?? row.courseId,
        slug: parsed.slug ?? row.slug,
        title: parsed.title ?? args.code.toUpperCase(),
        subtitle: parsed.subtitle ?? '',
        ueCode: parsed.ueCode ?? args.code.toUpperCase(),
        semester: parsed.semester,
        credits: parsed.credits,
        level: parsed.level ?? 'Intermédiaire',
        lessonCount: parsed.lessonCount ?? 0,
        totalDuration: parsed.totalDuration ?? '',
        tags: Array.isArray(parsed.tags) ? parsed.tags : [],
        status: parsed.status ?? row.status,
        seo: undefined,
        updatedAt: row.updatedAt,
      };
    }

    return null;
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
      catalogTraining,
      catalogReinforcement,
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
        .query('courseCatalog')
        .withIndex('by_kind', (q) => q.eq('kind', 'training'))
        .take(500),
      ctx.db
        .query('courseCatalog')
        .withIndex('by_kind', (q) => q.eq('kind', 'reinforcement'))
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

    const noIndexCourseSlugs = new Set<string>();
    const coursesBySlug = new Map<string, { slug: string; updatedAt: number }>();
    for (const c of publishedTraining) {
      if (c.seo?.noIndex) {
        noIndexCourseSlugs.add(c.slug);
        continue;
      }
      coursesBySlug.set(c.slug, { slug: c.slug, updatedAt: c.updatedAt });
    }
    for (const row of catalogTraining) {
      if (row.isDeleted) {
        coursesBySlug.delete(row.slug);
        continue;
      }
      if (row.status !== 'Publié' || noIndexCourseSlugs.has(row.slug)) continue;
      const existing = coursesBySlug.get(row.slug);
      if (!existing || row.updatedAt > existing.updatedAt) {
        coursesBySlug.set(row.slug, { slug: row.slug, updatedAt: row.updatedAt });
      }
    }

    const noIndexUeCodes = new Set<string>();
    const uesByCode = new Map<
      string,
      { slug: string; ueCode: string; updatedAt: number }
    >();
    for (const c of publishedReinforcement) {
      const code = (c.ueCode ?? c.slug).toUpperCase();
      if (c.seo?.noIndex) {
        noIndexUeCodes.add(code);
        continue;
      }
      uesByCode.set(code, {
        slug: c.slug,
        ueCode: c.ueCode ?? c.slug,
        updatedAt: c.updatedAt,
      });
    }
    for (const row of catalogReinforcement) {
      if (row.isDeleted) {
        if (row.payloadJson) {
          try {
            const p = JSON.parse(row.payloadJson) as { ueCode?: string };
            if (p.ueCode) uesByCode.delete(p.ueCode.toUpperCase());
          } catch {
            // ignore
          }
        }
        uesByCode.delete(row.slug.toUpperCase());
        continue;
      }
      if (row.status !== 'Publié' || !row.payloadJson) continue;
      let ueCode = row.slug;
      try {
        const parsed = JSON.parse(row.payloadJson) as { ueCode?: string };
        if (parsed.ueCode) ueCode = parsed.ueCode;
      } catch {
        continue;
      }
      const key = ueCode.toUpperCase();
      if (noIndexUeCodes.has(key)) continue;
      const existing = uesByCode.get(key);
      if (!existing || row.updatedAt > existing.updatedAt) {
        uesByCode.set(key, {
          slug: row.slug,
          ueCode,
          updatedAt: row.updatedAt,
        });
      }
    }

    return {
      courses: Array.from(coursesBySlug.values()),
      reinforcementUes: Array.from(uesByCode.values()),
      blogPosts: publishedPosts
        .filter((p) => !p.seo?.noIndex)
        .map((p) => ({
          slug: p.slug,
          updatedAt: p.updatedAt,
        })),
      exercises: publishedExercises
        .filter((e) => !e.seo?.noIndex)
        .map((e) => ({
          slug: e.slug,
          updatedAt: e.updatedAt,
        })),
      projects: publishedProjects
        .filter((p) => !p.seo?.noIndex)
        .map((p) => ({
          slug: p.slug,
          updatedAt: p.updatedAt,
        })),
    };
  },
});
