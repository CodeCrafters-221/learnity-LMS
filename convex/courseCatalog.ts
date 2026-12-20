import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { courseKindValidator, courseStatusValidator } from './schema';
import { getOptionalAuthUser, isAdminRole, requirePermission } from './lib/rbac';
import { throwAppError } from './lib/errors';

const MAX_COURSE_PAYLOAD_BYTES = 950_000;

/**
 * Returns persisted courses for the Next.js server catalog hydration.
 * - Staff (Admin / SuperAdmin / Instructor) receive all entries (including drafts and tombstones).
 * - Public / Students receive tombstones and published courses only.
 */
export const listForServer = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    const isStaff = Boolean(
      auth && (isAdminRole(auth.role) || auth.role === 'Instructor')
    );

    const rows = await ctx.db.query('courseCatalog').collect();

    return rows
      .filter((row) => isStaff || row.isDeleted || row.status === 'Publié')
      .map((row) => ({
        courseId: row.courseId,
        slug: row.slug,
        kind: row.kind,
        status: row.status,
        isDeleted: row.isDeleted,
        payloadJson: row.isDeleted ? '' : row.payloadJson,
        updatedAt: row.updatedAt,
      }));
  },
});

export const upsert = mutation({
  args: {
    courseId: v.string(),
    slug: v.string(),
    kind: courseKindValidator,
    status: courseStatusValidator,
    payloadJson: v.string(),
  },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:create',
      'Accès réservé à l’équipe pédagogique et aux administrateurs.'
    );

    const courseId = args.courseId.trim();
    if (!courseId) {
      throwAppError('VALIDATION_ERROR', 'Identifiant du cours manquant.');
    }
    if (args.payloadJson.length > MAX_COURSE_PAYLOAD_BYTES) {
      throwAppError(
        'VALIDATION_ERROR',
        'Ce cours dépasse la taille maximale autorisée par document Convex (950 Ko).'
      );
    }

    const now = Date.now();
    const existing = await ctx.db
      .query('courseCatalog')
      .withIndex('by_course_id', (q) => q.eq('courseId', courseId))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        slug: args.slug.trim() || existing.slug,
        kind: args.kind,
        status: args.status,
        isDeleted: false,
        payloadJson: args.payloadJson,
        updatedAt: now,
      });
      return existing._id;
    }

    return await ctx.db.insert('courseCatalog', {
      courseId,
      slug: args.slug.trim() || courseId,
      kind: args.kind,
      status: args.status,
      isDeleted: false,
      payloadJson: args.payloadJson,
      updatedAt: now,
    });
  },
});

export const remove = mutation({
  args: {
    courseId: v.string(),
    slug: v.optional(v.string()),
    kind: v.optional(courseKindValidator),
  },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:delete',
      'Seul un administrateur peut supprimer un cours du catalogue.'
    );

    const courseId = args.courseId.trim();
    if (!courseId) {
      throwAppError('VALIDATION_ERROR', 'Identifiant du cours manquant.');
    }

    const now = Date.now();
    const existing = await ctx.db
      .query('courseCatalog')
      .withIndex('by_course_id', (q) => q.eq('courseId', courseId))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        isDeleted: true,
        payloadJson: '',
        updatedAt: now,
      });
      return existing._id;
    }

    return await ctx.db.insert('courseCatalog', {
      courseId,
      slug: args.slug?.trim() || courseId,
      kind: args.kind ?? 'training',
      status: 'Archivé',
      isDeleted: true,
      payloadJson: '',
      updatedAt: now,
    });
  },
});

export const upsertMany = mutation({
  args: {
    items: v.array(
      v.object({
        courseId: v.string(),
        slug: v.string(),
        kind: courseKindValidator,
        status: courseStatusValidator,
        payloadJson: v.string(),
      })
    ),
  },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:create',
      'Accès réservé à l’équipe pédagogique et aux administrateurs.'
    );

    const now = Date.now();
    let count = 0;

    for (const item of args.items) {
      const courseId = item.courseId.trim();
      if (!courseId || item.payloadJson.length > MAX_COURSE_PAYLOAD_BYTES) {
        continue;
      }

      const existing = await ctx.db
        .query('courseCatalog')
        .withIndex('by_course_id', (q) => q.eq('courseId', courseId))
        .unique();

      if (existing) {
        await ctx.db.patch(existing._id, {
          slug: item.slug.trim() || existing.slug,
          kind: item.kind,
          status: item.status,
          isDeleted: false,
          payloadJson: item.payloadJson,
          updatedAt: now,
        });
      } else {
        await ctx.db.insert('courseCatalog', {
          courseId,
          slug: item.slug.trim() || courseId,
          kind: item.kind,
          status: item.status,
          isDeleted: false,
          payloadJson: item.payloadJson,
          updatedAt: now,
        });
      }
      count += 1;
    }

    return { count };
  },
});
