import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { throwAppError } from './lib/errors';
import { requirePermission } from './lib/rbac';

const accentVariantValidator = v.union(
  v.literal('orange'),
  v.literal('yellow'),
  v.literal('cream'),
  v.literal('dark'),
  v.literal('peach')
);

const sectionValidator = v.object({
  heading: v.optional(v.string()),
  body: v.string(),
  codeLanguage: v.optional(v.string()),
  code: v.optional(v.string()),
  calloutTitle: v.optional(v.string()),
  calloutBody: v.optional(v.string()),
});

const statusValidator = v.union(v.literal('published'), v.literal('draft'));

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export const listPublishedPosts = query({
  args: {
    category: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const rows = args.category && args.category !== 'Tous'
      ? await ctx.db
          .query('blogPosts')
          .withIndex('by_category', (q) => q.eq('category', args.category!))
          .collect()
      : await ctx.db
          .query('blogPosts')
          .withIndex('by_status', (q) => q.eq('status', 'published'))
          .collect();

    return rows
      .filter((p) => p.status === 'published')
      .sort(
        (a, b) =>
          (b.featured ? 1 : 0) - (a.featured ? 1 : 0) ||
          b.createdAt - a.createdAt
      );
  },
});

export const getPostBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const post = await ctx.db
      .query('blogPosts')
      .withIndex('by_slug', (q) => q.eq('slug', args.slug))
      .unique();
    if (!post || post.status !== 'published') return null;
    return post;
  },
});

export const listAllPosts = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(
      ctx,
      'course:publish',
      'Accès réservé à l’équipe éditoriale et aux administrateurs.'
    );
    const rows = await ctx.db.query('blogPosts').order('desc').take(200);
    return rows.sort(
      (a, b) =>
        (b.featured ? 1 : 0) - (a.featured ? 1 : 0) ||
        b.createdAt - a.createdAt
    );
  },
});

export const createPost = mutation({
  args: {
    title: v.string(),
    slug: v.optional(v.string()),
    category: v.string(),
    excerpt: v.string(),
    readTime: v.string(),
    publishedAt: v.optional(v.string()),
    featured: v.optional(v.boolean()),
    accentVariant: accentVariantValidator,
    iconText: v.string(),
    associatedCourseSlug: v.optional(v.string()),
    tags: v.array(v.string()),
    sections: v.array(sectionValidator),
    status: statusValidator,
  },
  handler: async (ctx, args) => {
    const auth = await requirePermission(
      ctx,
      'course:publish',
      'Accès réservé à l’équipe éditoriale et aux administrateurs.'
    );

    const title = args.title.trim();
    const excerpt = args.excerpt.trim();
    const category = args.category.trim();
    if (!title || !excerpt || !category) {
      throwAppError(
        'VALIDATION_ERROR',
        'Le titre, la catégorie et le résumé sont obligatoires.'
      );
    }

    const baseSlug = slugify(args.slug?.trim() || title);
    if (!baseSlug) {
      throwAppError('VALIDATION_ERROR', 'Le slug de l’article est invalide.');
    }

    const existing = await ctx.db
      .query('blogPosts')
      .withIndex('by_slug', (q) => q.eq('slug', baseSlug))
      .unique();
    if (existing) {
      throwAppError(
        'CONFLICT',
        `Un article avec le slug « ${baseSlug} » existe déjà.`
      );
    }

    const now = Date.now();
    const publishedAt =
      args.publishedAt?.trim() ||
      new Date(now).toLocaleDateString('fr-FR', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });

    const postId = await ctx.db.insert('blogPosts', {
      slug: baseSlug,
      title,
      category,
      excerpt,
      readTime: args.readTime.trim() || 'Lecture 5 min',
      publishedAt,
      featured: Boolean(args.featured),
      accentVariant: args.accentVariant,
      iconText: args.iconText.trim() || '</>',
      associatedCourseSlug: args.associatedCourseSlug?.trim() || '',
      tags: args.tags.map((t) => t.trim()).filter(Boolean),
      sections: args.sections.filter((s) => s.body.trim().length > 0),
      status: args.status,
      authorId: auth.appUser._id,
      authorName: auth.appUser.name || 'Équipe Learnity',
      createdAt: now,
      updatedAt: now,
    });

    return await ctx.db.get(postId);
  },
});

export const updatePost = mutation({
  args: {
    postId: v.id('blogPosts'),
    title: v.optional(v.string()),
    slug: v.optional(v.string()),
    category: v.optional(v.string()),
    excerpt: v.optional(v.string()),
    readTime: v.optional(v.string()),
    publishedAt: v.optional(v.string()),
    featured: v.optional(v.boolean()),
    accentVariant: v.optional(accentVariantValidator),
    iconText: v.optional(v.string()),
    associatedCourseSlug: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    sections: v.optional(v.array(sectionValidator)),
    status: v.optional(statusValidator),
  },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:publish',
      'Accès réservé à l’équipe éditoriale et aux administrateurs.'
    );

    const post = await ctx.db.get(args.postId);
    if (!post) throwAppError('NOT_FOUND', 'Article introuvable.');

    const patch: Record<string, unknown> = { updatedAt: Date.now() };
    if (args.title !== undefined) {
      const title = args.title.trim();
      if (!title) throwAppError('VALIDATION_ERROR', 'Le titre est requis.');
      patch.title = title;
    }
    if (args.slug !== undefined) {
      const nextSlug = slugify(args.slug);
      if (!nextSlug) throwAppError('VALIDATION_ERROR', 'Slug invalide.');
      if (nextSlug !== post.slug) {
        const conflict = await ctx.db
          .query('blogPosts')
          .withIndex('by_slug', (q) => q.eq('slug', nextSlug))
          .unique();
        if (conflict) {
          throwAppError(
            'CONFLICT',
            `Un article avec le slug « ${nextSlug} » existe déjà.`
          );
        }
        patch.slug = nextSlug;
      }
    }
    if (args.category !== undefined) patch.category = args.category.trim();
    if (args.excerpt !== undefined) patch.excerpt = args.excerpt.trim();
    if (args.readTime !== undefined) patch.readTime = args.readTime.trim();
    if (args.publishedAt !== undefined) patch.publishedAt = args.publishedAt.trim();
    if (args.featured !== undefined) patch.featured = args.featured;
    if (args.accentVariant !== undefined) patch.accentVariant = args.accentVariant;
    if (args.iconText !== undefined) patch.iconText = args.iconText.trim() || '</>';
    if (args.associatedCourseSlug !== undefined) {
      patch.associatedCourseSlug = args.associatedCourseSlug.trim();
    }
    if (args.tags !== undefined) {
      patch.tags = args.tags.map((t) => t.trim()).filter(Boolean);
    }
    if (args.sections !== undefined) {
      patch.sections = args.sections.filter((s) => s.body.trim().length > 0);
    }
    if (args.status !== undefined) patch.status = args.status;

    await ctx.db.patch(post._id, patch);
    return await ctx.db.get(post._id);
  },
});

export const togglePublishStatus = mutation({
  args: {
    postId: v.id('blogPosts'),
    status: statusValidator,
  },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:publish',
      'Accès réservé à l’équipe éditoriale et aux administrateurs.'
    );
    const post = await ctx.db.get(args.postId);
    if (!post) throwAppError('NOT_FOUND', 'Article introuvable.');

    await ctx.db.patch(post._id, {
      status: args.status,
      updatedAt: Date.now(),
    });
    return { ok: true, status: args.status };
  },
});

export const deletePost = mutation({
  args: { postId: v.id('blogPosts') },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:publish',
      'Accès réservé à l’équipe éditoriale et aux administrateurs.'
    );
    const post = await ctx.db.get(args.postId);
    if (!post) throwAppError('NOT_FOUND', 'Article introuvable.');

    await ctx.db.delete(post._id);
    return { ok: true };
  },
});
