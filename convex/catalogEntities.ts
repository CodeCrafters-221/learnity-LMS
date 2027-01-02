import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import {
  canAuthAccessUnchk,
  getOptionalAuthUser,
  isAdminRole,
  isStaffRole,
  requireCourseManager,
  requirePermission,
} from './lib/rbac';
import { throwAppError } from './lib/errors';

const MAX_ENTITY_PAYLOAD_BYTES = 950_000;
const UNCHK_ONLY_ENTITY_TYPES = new Set<string>([
  'filiere',
  'ue',
  'probable_question',
  'flashcard',
  'live_session',
]);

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
    const auth = await getOptionalAuthUser(ctx);
    const isStaff = Boolean(auth && isStaffRole(auth.role));
    const allowUnchk = canAuthAccessUnchk(auth);

    const rows = await ctx.db.query('catalogEntities').collect();

    const hasQuizzes = rows.some((row) => row.entityType === 'quiz' && !row.isDeleted);
    const courseById = new Map<string, { kind: 'training' | 'reinforcement'; status: string }>();
    if (hasQuizzes && (!isStaff || !allowUnchk)) {
      const [nativeCourses, catalogCourses] = await Promise.all([
        ctx.db.query('courses').collect(),
        ctx.db.query('courseCatalog').collect(),
      ]);
      for (const c of nativeCourses) {
        courseById.set(c._id.toString(), { kind: c.kind, status: c.status });
        courseById.set(c.slug, { kind: c.kind, status: c.status });
      }
      for (const c of catalogCourses) {
        if (!courseById.has(c.courseId)) {
          courseById.set(c.courseId, { kind: c.kind, status: c.status });
        }
        if (!courseById.has(c.slug)) {
          courseById.set(c.slug, { kind: c.kind, status: c.status });
        }
      }
    }

    const result: Array<{
      entityType: (typeof rows)[number]['entityType'];
      entityId: string;
      isDeleted: boolean;
      payloadJson: string;
      updatedAt: number;
    }> = [];

    for (const row of rows) {
      if (row.entityType === 'ai_quiz_draft' && !isStaff) {
        continue;
      }
      if (UNCHK_ONLY_ENTITY_TYPES.has(row.entityType) && !allowUnchk) {
        continue;
      }

      if (row.entityType === 'quiz' && !row.isDeleted && row.payloadJson) {
        if (!isStaff || !allowUnchk) {
          let parsed: Record<string, unknown> | null = null;
          try {
            parsed = JSON.parse(row.payloadJson) as Record<string, unknown>;
          } catch {
            parsed = null;
          }
          if (!parsed) continue;

          const cid = typeof parsed.courseId === 'string' ? parsed.courseId : '';
          const matchedCourse = cid ? courseById.get(cid) : undefined;
          const isReinforcementQuiz =
            matchedCourse?.kind === 'reinforcement' ||
            cid.toLowerCase().startsWith('ue_');

          if (isReinforcementQuiz && !allowUnchk) {
            continue;
          }
          if (!isStaff && matchedCourse && matchedCourse.status !== 'Publié') {
            continue;
          }

          if (!isStaff) {
            const safeQuestions = Array.isArray(parsed.questions)
              ? parsed.questions.map((qn: unknown) => {
                  if (!qn || typeof qn !== 'object') return qn;
                  return {
                    ...(qn as Record<string, unknown>),
                    correctChoiceIds: [],
                    explanation: '',
                  };
                })
              : [];
            result.push({
              entityType: row.entityType,
              entityId: row.entityId,
              isDeleted: false,
              payloadJson: JSON.stringify({ ...parsed, questions: safeQuestions }),
              updatedAt: row.updatedAt,
            });
            continue;
          }
        }
      }

      result.push({
        entityType: row.entityType,
        entityId: row.entityId,
        isDeleted: row.isDeleted,
        payloadJson: row.isDeleted ? '' : row.payloadJson,
        updatedAt: row.updatedAt,
      });
    }

    return result;
  },
});

export const upsert = mutation({
  args: {
    entityType: catalogEntityTypeValidator,
    entityId: v.string(),
    payloadJson: v.string(),
  },
  handler: async (ctx, args) => {
    const auth = await requirePermission(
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

    if (!isAdminRole(auth.role)) {
      if (args.entityType !== 'quiz' && args.entityType !== 'ai_quiz_draft') {
        throwAppError(
          'FORBIDDEN',
          'Seuls les administrateurs peuvent modifier les entités globales du catalogue.'
        );
      }
      let rawCourseId: string | undefined;
      try {
        const parsed = JSON.parse(args.payloadJson) as { courseId?: string };
        rawCourseId = typeof parsed.courseId === 'string' ? parsed.courseId : undefined;
      } catch {
        rawCourseId = undefined;
      }
      const normalizedCourseId = rawCourseId
        ? ctx.db.normalizeId('courses', rawCourseId)
        : null;
      if (!normalizedCourseId) {
        throwAppError(
          'FORBIDDEN',
          "Un formateur ne peut modifier que les quiz rattachés à l'une de ses formations."
        );
      }
      await requireCourseManager(ctx, normalizedCourseId, 'quiz:manage');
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
    const auth = await requirePermission(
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

    if (!isAdminRole(auth.role)) {
      if (args.entityType !== 'quiz' && args.entityType !== 'ai_quiz_draft') {
        throwAppError(
          'FORBIDDEN',
          'Seuls les administrateurs peuvent supprimer les entités globales du catalogue.'
        );
      }
      let rawCourseId: string | undefined;
      if (existing?.payloadJson) {
        try {
          const parsed = JSON.parse(existing.payloadJson) as { courseId?: string };
          rawCourseId = typeof parsed.courseId === 'string' ? parsed.courseId : undefined;
        } catch {
          rawCourseId = undefined;
        }
      }
      const normalizedCourseId = rawCourseId
        ? ctx.db.normalizeId('courses', rawCourseId)
        : null;
      if (!normalizedCourseId) {
        throwAppError(
          'FORBIDDEN',
          "Un formateur ne peut supprimer que les quiz rattachés à l'une de ses formations."
        );
      }
      await requireCourseManager(ctx, normalizedCourseId, 'quiz:manage');
    }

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
    const auth = await requirePermission(
      ctx,
      'course:create',
      'Accès réservé à l’équipe pédagogique et aux administrateurs.'
    );
    if (!isAdminRole(auth.role)) {
      throwAppError(
        'FORBIDDEN',
        'La synchronisation globale des entités du catalogue est réservée aux administrateurs.'
      );
    }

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
