import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { requirePermission } from './lib/rbac';
import { throwAppError } from './lib/errors';

function slugifyDomain(domain: string): string {
  return domain
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export const list = query({
  args: { includeInactive: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const items = await ctx.db.query('categories').withIndex('by_order').collect();
    if (args.includeInactive) return items;
    return items.filter((c) => c.isActive);
  },
});

export const create = mutation({
  args: {
    domain: v.string(),
    description: v.optional(v.string()),
    technologies: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'category:manage');
    const domain = args.domain.trim();
    if (!domain) {
      throwAppError('VALIDATION_ERROR', 'Le nom de la catégorie est requis.');
    }
    const slug = slugifyDomain(domain);
    const existing = await ctx.db
      .query('categories')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique();
    if (existing) {
      const mergedTech = Array.from(
        new Set([...existing.technologies, ...args.technologies.map((t) => t.trim()).filter(Boolean)])
      );
      await ctx.db.patch(existing._id, {
        technologies: mergedTech,
        isActive: true,
        updatedAt: Date.now(),
      });
      return existing._id;
    }

    const count = (await ctx.db.query('categories').collect()).length;
    const now = Date.now();
    return await ctx.db.insert('categories', {
      domain,
      slug,
      description: args.description?.trim(),
      technologies: args.technologies.map((t) => t.trim()).filter(Boolean),
      order: count + 1,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    categoryId: v.id('categories'),
    domain: v.optional(v.string()),
    description: v.optional(v.string()),
    technologies: v.optional(v.array(v.string())),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'category:manage');
    const cat = await ctx.db.get(args.categoryId);
    if (!cat) {
      throwAppError('NOT_FOUND', 'Catégorie introuvable.');
    }
    const domain = args.domain?.trim();
    await ctx.db.patch(cat._id, {
      ...(domain ? { domain, slug: slugifyDomain(domain) } : {}),
      ...(args.description !== undefined ? { description: args.description.trim() } : {}),
      ...(args.technologies !== undefined
        ? { technologies: args.technologies.map((t) => t.trim()).filter(Boolean) }
        : {}),
      ...(args.isActive !== undefined ? { isActive: args.isActive } : {}),
      updatedAt: Date.now(),
    });
    return cat._id;
  },
});

export const remove = mutation({
  args: { categoryId: v.id('categories') },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'category:manage');
    const cat = await ctx.db.get(args.categoryId);
    if (!cat) {
      throwAppError('NOT_FOUND', 'Catégorie introuvable.');
    }
    await ctx.db.delete(cat._id);
    return { deleted: true };
  },
});
