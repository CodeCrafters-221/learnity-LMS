import { v } from 'convex/values';
import { internalMutation, mutation, query } from './_generated/server';
import { roleNameValidator } from './schema';
import { ROLE_DEFINITIONS, requirePermission, type PlatformRole } from './lib/rbac';

const ROLE_ORDER: PlatformRole[] = ['Student', 'Instructor', 'Admin', 'SuperAdmin'];

export const list = query({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db.query('roles').collect();
    if (existing.length > 0) {
      return existing.sort((a, b) => a.rank - b.rank);
    }
    return ROLE_ORDER.map((name) => ({
      ...ROLE_DEFINITIONS[name],
      isSystem: true,
      updatedAt: 0,
    }));
  },
});

export const ensureSystemRolesInternal = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    for (const name of ROLE_ORDER) {
      const def = ROLE_DEFINITIONS[name];
      const existing = await ctx.db
        .query('roles')
        .withIndex('by_name', (q) => q.eq('name', name))
        .unique();
      if (!existing) {
        await ctx.db.insert('roles', {
          name: def.name,
          label: def.label,
          description: def.description,
          permissions: def.permissions,
          rank: def.rank,
          isSystem: true,
          updatedAt: now,
        });
      }
    }
  },
});

export const updateRolePermissions = mutation({
  args: {
    name: roleNameValidator,
    label: v.optional(v.string()),
    description: v.optional(v.string()),
    permissions: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'role:manage',
      'Seul un SuperAdmin peut modifier la matrice des rôles.'
    );
    const existing = await ctx.db
      .query('roles')
      .withIndex('by_name', (q) => q.eq('name', args.name))
      .unique();
    const now = Date.now();
    const def = ROLE_DEFINITIONS[args.name];
    if (!existing) {
      return await ctx.db.insert('roles', {
        name: args.name,
        label: args.label?.trim() || def.label,
        description: args.description?.trim() || def.description,
        permissions: args.permissions,
        rank: def.rank,
        isSystem: true,
        updatedAt: now,
      });
    }
    await ctx.db.patch(existing._id, {
      label: args.label?.trim() || existing.label,
      description: args.description?.trim() || existing.description,
      permissions: args.permissions,
      updatedAt: now,
    });
    return existing._id;
  },
});
