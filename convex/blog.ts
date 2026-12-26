import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { seoFieldsValidator } from './schema';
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

const EDITORIAL_ACCESS_MESSAGE = 'Accès réservé à l’équipe éditoriale et aux administrateurs.';
const UNTITLED_DRAFT_FALLBACK = 'Brouillon sans titre';

type SectionInput = {
  heading?: string;
  body: string;
  codeLanguage?: string;
  code?: string;
  calloutTitle?: string;
  calloutBody?: string;
};

type SeoInput = {
  metaTitle?: string;
  metaDescription?: string;
  ogImageUrl?: string;
  canonicalUrl?: string;
  noIndex?: boolean;
  keywords?: string[];
};

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function cleanSeoInput(seo: SeoInput | undefined): SeoInput | undefined {
  if (!seo) return undefined;
  const metaTitle = seo.metaTitle?.trim();
  const metaDescription = seo.metaDescription?.trim();
  const ogImageUrl = seo.ogImageUrl?.trim();
  const canonicalUrl = seo.canonicalUrl?.trim();
  const keywords = seo.keywords?.map((k) => k.trim()).filter(Boolean);
  return {
    ...(metaTitle ? { metaTitle } : {}),
    ...(metaDescription ? { metaDescription } : {}),
    ...(ogImageUrl ? { ogImageUrl } : {}),
    ...(canonicalUrl ? { canonicalUrl } : {}),
    ...(seo.noIndex !== undefined ? { noIndex: seo.noIndex } : {}),
    ...(keywords && keywords.length > 0 ? { keywords } : {}),
  };
}

function cleanSections(sections: SectionInput[], status: 'draft' | 'published') {
  return sections
    .map((s) => ({
      ...(s.heading?.trim() ? { heading: s.heading.trim() } : {}),
      body: s.body.trim(),
      ...(s.code?.trim()
        ? { code: s.code, codeLanguage: s.codeLanguage?.trim() || 'JAVASCRIPT' }
        : {}),
      ...(s.calloutBody?.trim()
        ? {
            calloutTitle: s.calloutTitle?.trim() || 'MÉTHODE',
            calloutBody: s.calloutBody.trim(),
          }
        : {}),
    }))
    .filter((s) =>
      status === 'published'
        ? s.body.length > 0
        : Boolean(s.body.length > 0 || s.heading || s.code || s.calloutBody)
    );
}

function assertPublishablePost(doc: {
  title: string;
  category: string;
  excerpt: string;
  sections: Array<{ body: string }>;
}) {
  const missing: string[] = [];
  const title = doc.title.trim();
  if (!title || title === UNTITLED_DRAFT_FALLBACK) missing.push('un titre');
  if (!doc.category.trim()) missing.push('une catégorie');
  if (!doc.excerpt.trim()) missing.push('un résumé');
  if (!doc.sections.some((s) => s.body.trim().length > 0)) {
    missing.push('au moins une section rédigée');
  }
  if (missing.length > 0) {
    throwAppError(
      'VALIDATION_ERROR',
      `Impossible de publier : ajoutez ${missing.join(', ')}.`
    );
  }
}

export const listPublishedPosts = query({
  args: {
    category: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const rows =
      args.category && args.category !== 'Tous'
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
          (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || b.createdAt - a.createdAt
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

export const getPostForAdmin = query({
  args: { postId: v.id('blogPosts') },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'course:publish', EDITORIAL_ACCESS_MESSAGE);
    return await ctx.db.get('blogPosts', args.postId);
  },
});

export const listAllPosts = query({
  args: {},
  handler: async (ctx) => {
    await requirePermission(ctx, 'course:publish', EDITORIAL_ACCESS_MESSAGE);
    const rows = await ctx.db.query('blogPosts').order('desc').take(200);
    return rows.sort(
      (a, b) =>
        (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || b.createdAt - a.createdAt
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
    seo: v.optional(seoFieldsValidator),
  },
  handler: async (ctx, args) => {
    const auth = await requirePermission(ctx, 'course:publish', EDITORIAL_ACCESS_MESSAGE);

    const now = Date.now();
    const isDraft = args.status === 'draft';
    const title = args.title.trim() || (isDraft ? UNTITLED_DRAFT_FALLBACK : '');
    const category = args.category.trim() || (isDraft ? 'Tutoriels' : '');
    const excerpt = args.excerpt.trim();
    const sections = cleanSections(args.sections, args.status);

    if (!isDraft) {
      assertPublishablePost({ title, category, excerpt, sections });
    }

    let slug = slugify(args.slug?.trim() || title);
    if (!slug) {
      if (!isDraft) throwAppError('VALIDATION_ERROR', 'Le slug de l’article est invalide.');
      slug = `brouillon-${now.toString(36)}`;
    }

    const slugTaken = async (candidate: string) =>
      Boolean(
        await ctx.db
          .query('blogPosts')
          .withIndex('by_slug', (q) => q.eq('slug', candidate))
          .unique()
      );

    if (await slugTaken(slug)) {
      if (!isDraft) {
        throwAppError('CONFLICT', `Un article avec le slug « ${slug} » existe déjà.`);
      }
      // Autosave de brouillon : dédoublonnage automatique plutôt qu'une erreur bloquante
      const base = slug.slice(0, 108);
      const stamp = now.toString(36).slice(-4);
      let attempt = 0;
      let candidate = `${base}-${stamp}`;
      while (await slugTaken(candidate)) {
        attempt += 1;
        candidate = `${base}-${stamp}${attempt}`;
      }
      slug = candidate;
    }

    const publishedAt =
      args.publishedAt?.trim() ||
      new Date(now).toLocaleDateString('fr-FR', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });

    const seo = cleanSeoInput(args.seo);

    const postId = await ctx.db.insert('blogPosts', {
      slug,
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
      sections,
      status: args.status,
      ...(seo && Object.keys(seo).length > 0 ? { seo } : {}),
      authorId: auth.appUser._id,
      authorName: auth.appUser.name || 'Équipe Learnity',
      createdAt: now,
      updatedAt: now,
    });

    return await ctx.db.get('blogPosts', postId);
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
    seo: v.optional(seoFieldsValidator),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'course:publish', EDITORIAL_ACCESS_MESSAGE);

    const post = await ctx.db.get('blogPosts', args.postId);
    if (!post) throwAppError('NOT_FOUND', 'Article introuvable.');

    const effectiveStatus = args.status ?? post.status;
    const isDraft = effectiveStatus === 'draft';
    const patch: Record<string, unknown> = { updatedAt: Date.now() };

    if (args.title !== undefined) {
      const title = args.title.trim();
      if (!title && !isDraft) throwAppError('VALIDATION_ERROR', 'Le titre est requis.');
      patch.title = title || UNTITLED_DRAFT_FALLBACK;
    }
    if (args.slug !== undefined && args.slug.trim()) {
      const nextSlug = slugify(args.slug);
      if (!nextSlug) {
        if (!isDraft) throwAppError('VALIDATION_ERROR', 'Slug invalide.');
      } else if (nextSlug !== post.slug) {
        const conflict = await ctx.db
          .query('blogPosts')
          .withIndex('by_slug', (q) => q.eq('slug', nextSlug))
          .unique();
        if (conflict && conflict._id !== post._id) {
          throwAppError('CONFLICT', `Un article avec le slug « ${nextSlug} » existe déjà.`);
        }
        patch.slug = nextSlug;
      }
    }
    if (args.category !== undefined) {
      patch.category = args.category.trim() || (isDraft ? 'Tutoriels' : '');
    }
    if (args.excerpt !== undefined) patch.excerpt = args.excerpt.trim();
    if (args.readTime !== undefined) patch.readTime = args.readTime.trim() || 'Lecture 1 min';
    if (args.publishedAt !== undefined) patch.publishedAt = args.publishedAt.trim();
    if (args.featured !== undefined) patch.featured = args.featured;
    if (args.accentVariant !== undefined) patch.accentVariant = args.accentVariant;
    if (args.iconText !== undefined) patch.iconText = args.iconText.trim() || '</>';
    if (args.associatedCourseSlug !== undefined) {
      patch.associatedCourseSlug = args.associatedCourseSlug.trim();
    }
    if (args.tags !== undefined) patch.tags = args.tags.map((t) => t.trim()).filter(Boolean);
    if (args.sections !== undefined) patch.sections = cleanSections(args.sections, effectiveStatus);
    if (args.status !== undefined) patch.status = args.status;
    if (args.seo !== undefined) patch.seo = cleanSeoInput(args.seo);

    // Validation sur le document effectif fusionné (mutations partielles depuis BlogPanel)
    if (effectiveStatus === 'published') {
      assertPublishablePost({
        title: (patch.title as string | undefined) ?? post.title,
        category: (patch.category as string | undefined) ?? post.category,
        excerpt: (patch.excerpt as string | undefined) ?? post.excerpt,
        sections: (patch.sections as Array<{ body: string }> | undefined) ?? post.sections,
      });
    }

    await ctx.db.patch('blogPosts', post._id, patch);
    return await ctx.db.get('blogPosts', post._id);
  },
});

export const togglePublishStatus = mutation({
  args: {
    postId: v.id('blogPosts'),
    status: statusValidator,
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'course:publish', EDITORIAL_ACCESS_MESSAGE);
    const post = await ctx.db.get('blogPosts', args.postId);
    if (!post) throwAppError('NOT_FOUND', 'Article introuvable.');

    if (args.status === 'published') assertPublishablePost(post);

    await ctx.db.patch('blogPosts', post._id, {
      status: args.status,
      updatedAt: Date.now(),
    });
    return { ok: true, status: args.status };
  },
});

export const deletePost = mutation({
  args: { postId: v.id('blogPosts') },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'course:publish', EDITORIAL_ACCESS_MESSAGE);
    const post = await ctx.db.get('blogPosts', args.postId);
    if (!post) throwAppError('NOT_FOUND', 'Article introuvable.');

    await ctx.db.delete('blogPosts', post._id);
    return { ok: true };
  },
});
