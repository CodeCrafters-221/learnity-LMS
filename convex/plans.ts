import { v } from 'convex/values';
import { internalMutation, internalQuery, mutation, query } from './_generated/server';
import { canAuthAccessUnchk, getOptionalAuthUser, requireAuthUser } from './lib/rbac';
import { throwAppError } from './lib/errors';
import { isReinforcementPlan } from '../lib/core/unchk-access';

// ─── Public ──────────────────────────────────────────────────────────────────

/** All plans ordered by price (used by PremiumClient / AbonnementClient). */
export const listAll = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id('plans'),
      _creationTime: v.number(),
      planId: v.string(),
      name: v.string(),
      priceFcfa: v.number(),
      originalPriceFcfa: v.optional(v.number()),
      discountBadge: v.optional(v.string()),
      durationDays: v.number(),
      periodLabel: v.string(),
      monthlyEquivalent: v.optional(v.string()),
      description: v.string(),
      features: v.array(v.string()),
      scopes: v.array(v.union(v.literal('all_courses'), v.literal('reinforcement'))),
      displayOn: v.union(v.literal('public'), v.literal('reinforcement')),
      highlighted: v.optional(v.boolean()),
      updatedAt: v.number(),
      updatedBy: v.optional(v.string()),
    })
  ),
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    const allowUnchk = canAuthAccessUnchk(auth);
    const plans = await ctx.db.query('plans').withIndex('by_plan_id').order('asc').collect();
    if (allowUnchk) return plans;
    return plans.filter(
      (p) =>
        !isReinforcementPlan({
          id: p.planId,
          scopes: p.scopes,
          displayOn: p.displayOn,
        })
    );
  },
});

/** Single plan by planId string key. */
export const getByPlanId = query({
  args: { planId: v.string() },
  returns: v.union(
    v.object({
      _id: v.id('plans'),
      _creationTime: v.number(),
      planId: v.string(),
      name: v.string(),
      priceFcfa: v.number(),
      originalPriceFcfa: v.optional(v.number()),
      discountBadge: v.optional(v.string()),
      durationDays: v.number(),
      periodLabel: v.string(),
      monthlyEquivalent: v.optional(v.string()),
      description: v.string(),
      features: v.array(v.string()),
      scopes: v.array(v.union(v.literal('all_courses'), v.literal('reinforcement'))),
      displayOn: v.union(v.literal('public'), v.literal('reinforcement')),
      highlighted: v.optional(v.boolean()),
      updatedAt: v.number(),
      updatedBy: v.optional(v.string()),
    }),
    v.null()
  ),
  handler: async (ctx, args) => {
    const plan = await ctx.db
      .query('plans')
      .withIndex('by_plan_id', (q) => q.eq('planId', args.planId))
      .unique();
    if (!plan) return null;
    if (
      isReinforcementPlan({
        id: plan.planId,
        scopes: plan.scopes,
        displayOn: plan.displayOn,
      })
    ) {
      const auth = await getOptionalAuthUser(ctx);
      if (!canAuthAccessUnchk(auth)) return null;
    }
    return plan;
  },
});

// ─── Admin ────────────────────────────────────────────────────────────────────

/** Create or update a plan (upsert by planId). Admin/SuperAdmin only. */
export const upsertPlan = mutation({
  args: {
    planId: v.string(),
    name: v.string(),
    priceFcfa: v.number(),
    originalPriceFcfa: v.optional(v.number()),
    discountBadge: v.optional(v.string()),
    durationDays: v.number(),
    periodLabel: v.string(),
    monthlyEquivalent: v.optional(v.string()),
    description: v.string(),
    features: v.array(v.string()),
    scopes: v.array(v.union(v.literal('all_courses'), v.literal('reinforcement'))),
    displayOn: v.union(v.literal('public'), v.literal('reinforcement')),
    highlighted: v.optional(v.boolean()),
    updatedBy: v.optional(v.string()),
  },
  returns: v.id('plans'),
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const role = auth.role;
    if (role !== 'Admin' && role !== 'SuperAdmin') {
      throwAppError('FORBIDDEN', 'Droits Admin requis pour modifier les offres.');
    }

    const existing = await ctx.db
      .query('plans')
      .withIndex('by_plan_id', (q) => q.eq('planId', args.planId))
      .unique();

    const payload = {
      ...args,
      updatedAt: Date.now(),
      updatedBy: args.updatedBy ?? auth.appUser.name,
    };

    if (existing) {
      await ctx.db.patch('plans', existing._id, payload);
      return existing._id;
    }
    return ctx.db.insert('plans', payload);
  },
});

// ─── Internal (called from server-side sync) ──────────────────────────────────

/** Upsert a plan from the legacy admin API route (no auth check — caller is trusted server). */
export const internalUpsertPlan = internalMutation({
  args: {
    planId: v.string(),
    name: v.string(),
    priceFcfa: v.number(),
    originalPriceFcfa: v.optional(v.number()),
    discountBadge: v.optional(v.string()),
    durationDays: v.number(),
    periodLabel: v.string(),
    monthlyEquivalent: v.optional(v.string()),
    description: v.string(),
    features: v.array(v.string()),
    scopes: v.array(v.union(v.literal('all_courses'), v.literal('reinforcement'))),
    displayOn: v.union(v.literal('public'), v.literal('reinforcement')),
    highlighted: v.optional(v.boolean()),
    updatedBy: v.optional(v.string()),
  },
  returns: v.id('plans'),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query('plans')
      .withIndex('by_plan_id', (q) => q.eq('planId', args.planId))
      .unique();

    const payload = { ...args, updatedAt: Date.now() };

    if (existing) {
      await ctx.db.patch('plans', existing._id, payload);
      return existing._id;
    }
    return ctx.db.insert('plans', payload);
  },
});

export const internalListAll = internalQuery({
  args: {},
  returns: v.array(v.any()),
  handler: async (ctx) => {
    return ctx.db.query('plans').withIndex('by_plan_id').order('asc').collect();
  },
});
