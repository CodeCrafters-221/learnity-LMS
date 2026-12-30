import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { requirePermission } from './lib/rbac';
import { throwAppError } from './lib/errors';

const MAX_ENTITY_PAYLOAD_BYTES = 950_000;

export const catalogEntityTypeValidator = v.union(
  v.literal('quiz'),
  v.literal('filiere'),
  v.literal('ue'),
  v.literal('probable_question'),
  v.literal('flashcard'),
  v.literal('live_session'),
  v.literal('ai_quiz_draft')
);

/**
 * Returns all persisted catalog entities (quizzes, filieres, UEs, probable questions,
 * flashcards, live sessions) including deletion tombstones for server hydration.
 */
export const listForServer = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query('catalogEntities').collect();
    return rows.map((row) => ({
      entityType: row.entityType,
      entityId: row.entityId,
      isDeleted: row.isDeleted,
      payloadJson: row.isDeleted ? '' : row.payloadJson,
      updatedAt: row.updatedAt,
    }));
  },
});

export const upsert = mutation({
  args: {
    entityType: catalogEntityTypeValidator,
    entityId: v.string(),
    payloadJson: v.string(),
  },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:create',
      'Accès réservé à l’équipe pédagogique et aux administrateurs.'
    );

    const entityId = args.entityId.trim();
    if (!entityId) {
      throwAppError('VALIDATION_ERROR', "Identifiant d'entité manquant.");
    }
    if (args.payloadJson.length > MAX_ENTITY_PAYLOAD_BYTES) {
      throwAppError(
        'VALIDATION_ERROR',
        'Cette entité dépasse la taille maximale autorisée par document Convex (950 Ko).'
      );
    }

    const now = Date.now();
    const existing = await ctx.db
      .query('catalogEntities')
      .withIndex('by_type_and_id', (q) =>
        q.eq('entityType', args.entityType).eq('entityId', entityId)
      )
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        isDeleted: false,
        payloadJson: args.payloadJson,
        updatedAt: now,
      });
      return existing._id;
    }

    return await ctx.db.insert('catalogEntities', {
      entityType: args.entityType,
      entityId,
      isDeleted: false,
      payloadJson: args.payloadJson,
      updatedAt: now,
    });
  },
});

export const remove = mutation({
  args: {
    entityType: catalogEntityTypeValidator,
    entityId: v.string(),
  },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:create',
      'Accès réservé à l’équipe pédagogique et aux administrateurs.'
    );

    const entityId = args.entityId.trim();
    if (!entityId) {
      throwAppError('VALIDATION_ERROR', "Identifiant d'entité manquant.");
    }

    const now = Date.now();
    const existing = await ctx.db
      .query('catalogEntities')
      .withIndex('by_type_and_id', (q) =>
        q.eq('entityType', args.entityType).eq('entityId', entityId)
      )
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        isDeleted: true,
        payloadJson: '',
        updatedAt: now,
      });
      return existing._id;
    }

    return await ctx.db.insert('catalogEntities', {
      entityType: args.entityType,
      entityId,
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
        entityType: catalogEntityTypeValidator,
        entityId: v.string(),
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
      const entityId = item.entityId.trim();
      if (!entityId || item.payloadJson.length > MAX_ENTITY_PAYLOAD_BYTES) {
        continue;
      }

      const existing = await ctx.db
        .query('catalogEntities')
        .withIndex('by_type_and_id', (q) =>
          q.eq('entityType', item.entityType).eq('entityId', entityId)
        )
        .unique();

      if (existing) {
        await ctx.db.patch(existing._id, {
          isDeleted: false,
          payloadJson: item.payloadJson,
          updatedAt: now,
        });
      } else {
        await ctx.db.insert('catalogEntities', {
          entityType: item.entityType,
          entityId,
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
