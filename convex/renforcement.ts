import { v } from 'convex/values';
import { mutation, query, type MutationCtx } from './_generated/server';
import { courseLevelValidator } from './schema';
import {
  canAuthAccessUnchk,
  getOptionalAuthUser,
  isAdminRole,
  requireAuthUser,
  requirePermission,
} from './lib/rbac';
import { throwAppError } from './lib/errors';

async function requireRenforcementAdmin(ctx: MutationCtx) {
  const auth = await requireAuthUser(ctx);
  if (!isAdminRole(auth.role)) {
    throwAppError(
      'FORBIDDEN',
      'Accès réservé aux administrateurs pour la gestion du renforcement UNCHK.'
    );
  }
  return auth;
}

export const listForState = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!canAuthAccessUnchk(auth)) {
      return {
        universities: [],
        filieres: [],
        semesters: [],
        ues: [],
        matieres: [],
        probableQuestions: [],
        flashcards: [],
        liveSessions: [],
      };
    }

    const [
      universities,
      filieres,
      semesters,
      ues,
      matieres,
      probableQuestions,
      flashcards,
      liveSessions,
    ] = await Promise.all([
      ctx.db.query('universities').collect(),
      ctx.db.query('filieres').collect(),
      ctx.db.query('semesters').collect(),
      ctx.db.query('ues').collect(),
      ctx.db.query('matieres').collect(),
      ctx.db.query('probableQuestions').collect(),
      ctx.db.query('flashcards').collect(),
      ctx.db.query('liveSessions').collect(),
    ]);

    return {
      universities: universities.sort((a, b) => a.order - b.order),
      filieres: filieres.sort((a, b) => a.order - b.order),
      semesters: semesters.sort((a, b) => a.order - b.order),
      ues: ues.sort((a, b) => a.order - b.order),
      matieres: matieres.sort((a, b) => a.order - b.order),
      probableQuestions,
      flashcards,
      liveSessions,
    };
  },
});

export const upsertFiliere = mutation({
  args: {
    id: v.optional(v.string()),
    code: v.string(),
    name: v.string(),
    description: v.string(),
    semesters: v.array(v.string()),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireRenforcementAdmin(ctx);
    const code = args.code.trim().toUpperCase();
    const name = args.name.trim();
    if (!code || !name) {
      throwAppError('VALIDATION_ERROR', 'Code et nom de la filière requis.');
    }

    const now = Date.now();
    const existingByCode = await ctx.db
      .query('filieres')
      .withIndex('by_code', (q) => q.eq('code', code))
      .unique();

    let existing = existingByCode;
    if (!existing && args.id) {
      const normalized = ctx.db.normalizeId('filieres', args.id);
      if (normalized) {
        existing = await ctx.db.get('filieres', normalized);
      }
    }

    if (existing) {
      await ctx.db.patch('filieres', existing._id, {
        code,
        name,
        description: args.description.trim(),
        semesters: args.semesters,
        isActive: args.isActive ?? existing.isActive,
        updatedAt: now,
      });
      return existing._id;
    }

    const university = await ctx.db
      .query('universities')
      .withIndex('by_code', (q) => q.eq('code', 'UNCHK'))
      .unique();
    const count = (await ctx.db.query('filieres').collect()).length;

    return await ctx.db.insert('filieres', {
      universityId: university?._id,
      code,
      name,
      description: args.description.trim(),
      semesters: args.semesters,
      isActive: args.isActive ?? true,
      order: count + 1,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const deleteFiliere = mutation({
  args: { idOrCode: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:delete',
      'Seul un administrateur peut supprimer une filière.'
    );
    const normalized = ctx.db.normalizeId('filieres', args.idOrCode);
    const existing = normalized
      ? await ctx.db.get('filieres', normalized)
      : await ctx.db
          .query('filieres')
          .withIndex('by_code', (q) => q.eq('code', args.idOrCode.trim().toUpperCase()))
          .unique();
    if (!existing) return { deleted: false };

    const linkedUes = await ctx.db
      .query('ues')
      .withIndex('by_filiere', (q) => q.eq('filiereId', existing._id))
      .collect();
    if (linkedUes.length > 0) {
      throwAppError(
        'VALIDATION_ERROR',
        `Impossible de supprimer cette filière : ${linkedUes.length} UE y sont encore rattachées.`
      );
    }

    const semesters = await ctx.db
      .query('semesters')
      .withIndex('by_filiere', (q) => q.eq('filiereId', existing._id))
      .collect();
    for (const sem of semesters) {
      await ctx.db.delete('semesters', sem._id);
    }
    await ctx.db.delete('filieres', existing._id);
    return { deleted: true };
  },
});

export const upsertUe = mutation({
  args: {
    code: v.string(),
    title: v.string(),
    credits: v.number(),
    semester: v.string(),
    filiere: v.string(),
    academicYear: v.optional(v.string()),
    description: v.string(),
    isPublished: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireRenforcementAdmin(ctx);
    const code = args.code.trim().toUpperCase();
    const title = args.title.trim();
    if (!code || !title) {
      throwAppError('VALIDATION_ERROR', 'Code et intitulé de l’UE requis.');
    }

    const now = Date.now();
    const existing = await ctx.db
      .query('ues')
      .withIndex('by_code', (q) => q.eq('code', code))
      .unique();

    const filCode = (args.filiere.split('·')[0] ?? args.filiere).trim().toUpperCase();
    const filiereDoc = filCode
      ? await ctx.db
          .query('filieres')
          .withIndex('by_code', (q) => q.eq('code', filCode))
          .unique()
      : null;

    if (existing) {
      await ctx.db.patch('ues', existing._id, {
        title,
        credits: Math.max(1, args.credits),
        semester: args.semester.trim(),
        filiere: args.filiere.trim(),
        filiereId: filiereDoc?._id ?? existing.filiereId,
        academicYear: args.academicYear?.trim() || existing.academicYear,
        description: args.description.trim(),
        isPublished: args.isPublished ?? existing.isPublished,
        updatedAt: now,
      });
      return existing._id;
    }

    const university = await ctx.db
      .query('universities')
      .withIndex('by_code', (q) => q.eq('code', 'UNCHK'))
      .unique();
    const count = (await ctx.db.query('ues').collect()).length;

    return await ctx.db.insert('ues', {
      universityId: university?._id,
      filiereId: filiereDoc?._id,
      code,
      title,
      credits: Math.max(1, args.credits),
      semester: args.semester.trim(),
      filiere: args.filiere.trim(),
      academicYear: args.academicYear?.trim(),
      description: args.description.trim(),
      isPublished: args.isPublished ?? true,
      order: count + 1,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const deleteUe = mutation({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(
      ctx,
      'course:delete',
      'Seul un administrateur peut supprimer une UE.'
    );
    const code = args.code.trim().toUpperCase();
    const existing = await ctx.db
      .query('ues')
      .withIndex('by_code', (q) => q.eq('code', code))
      .unique();
    if (!existing) return { deleted: false };

    const matieres = await ctx.db
      .query('matieres')
      .withIndex('by_ue', (q) => q.eq('ueId', existing._id))
      .collect();
    for (const m of matieres) {
      await ctx.db.delete('matieres', m._id);
    }
    await ctx.db.delete('ues', existing._id);
    return { deleted: true };
  },
});

export const upsertMatiere = mutation({
  args: {
    ueCode: v.string(),
    code: v.string(),
    title: v.string(),
    description: v.optional(v.string()),
    credits: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireRenforcementAdmin(ctx);
    const ue = await ctx.db
      .query('ues')
      .withIndex('by_code', (q) => q.eq('code', args.ueCode.trim().toUpperCase()))
      .unique();
    if (!ue) throwAppError('NOT_FOUND', 'UE introuvable.');

    const code = args.code.trim().toUpperCase();
    const existing = await ctx.db
      .query('matieres')
      .withIndex('by_code', (q) => q.eq('code', code))
      .unique();
    const now = Date.now();
    if (existing) {
      await ctx.db.patch('matieres', existing._id, {
        title: args.title.trim(),
        description: args.description?.trim(),
        credits: args.credits,
        updatedAt: now,
      });
      return existing._id;
    }

    const count = (
      await ctx.db
        .query('matieres')
        .withIndex('by_ue', (q) => q.eq('ueId', ue._id))
        .collect()
    ).length;

    return await ctx.db.insert('matieres', {
      ueId: ue._id,
      code,
      title: args.title.trim(),
      description: args.description?.trim(),
      credits: args.credits,
      order: count + 1,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const upsertProbableQuestion = mutation({
  args: {
    id: v.optional(v.string()),
    ueCode: v.string(),
    chapterTitle: v.string(),
    question: v.string(),
    answerOutline: v.string(),
    frequency: v.union(
      v.literal('Très fréquent'),
      v.literal('Fréquent'),
      v.literal('Classique')
    ),
    difficulty: courseLevelValidator,
  },
  handler: async (ctx, args) => {
    await requireRenforcementAdmin(ctx);
    const now = Date.now();
    const normalized = args.id ? ctx.db.normalizeId('probableQuestions', args.id) : null;
    const ue = await ctx.db
      .query('ues')
      .withIndex('by_code', (q) => q.eq('code', args.ueCode.trim().toUpperCase()))
      .unique();

    if (normalized) {
      const existing = await ctx.db.get('probableQuestions', normalized);
      if (existing) {
        await ctx.db.patch('probableQuestions', existing._id, {
          ueId: ue?._id,
          ueCode: args.ueCode.trim().toUpperCase(),
          chapterTitle: args.chapterTitle.trim(),
          question: args.question.trim(),
          answerOutline: args.answerOutline.trim(),
          frequency: args.frequency,
          difficulty: args.difficulty,
          updatedAt: now,
        });
        return existing._id;
      }
    }

    return await ctx.db.insert('probableQuestions', {
      ueId: ue?._id,
      ueCode: args.ueCode.trim().toUpperCase(),
      chapterTitle: args.chapterTitle.trim(),
      question: args.question.trim(),
      answerOutline: args.answerOutline.trim(),
      frequency: args.frequency,
      difficulty: args.difficulty,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const deleteProbableQuestion = mutation({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'course:delete');
    const normalized = ctx.db.normalizeId('probableQuestions', args.id);
    if (!normalized) return { deleted: false };
    const existing = await ctx.db.get('probableQuestions', normalized);
    if (!existing) return { deleted: false };
    await ctx.db.delete('probableQuestions', existing._id);
    return { deleted: true };
  },
});

export const upsertFlashcard = mutation({
  args: {
    id: v.optional(v.string()),
    ueCode: v.string(),
    front: v.string(),
    back: v.string(),
    topic: v.string(),
  },
  handler: async (ctx, args) => {
    await requireRenforcementAdmin(ctx);
    const now = Date.now();
    const normalized = args.id ? ctx.db.normalizeId('flashcards', args.id) : null;
    const ue = await ctx.db
      .query('ues')
      .withIndex('by_code', (q) => q.eq('code', args.ueCode.trim().toUpperCase()))
      .unique();

    if (normalized) {
      const existing = await ctx.db.get('flashcards', normalized);
      if (existing) {
        await ctx.db.patch('flashcards', existing._id, {
          ueId: ue?._id,
          ueCode: args.ueCode.trim().toUpperCase(),
          front: args.front.trim(),
          back: args.back.trim(),
          topic: args.topic.trim(),
          updatedAt: now,
        });
        return existing._id;
      }
    }

    return await ctx.db.insert('flashcards', {
      ueId: ue?._id,
      ueCode: args.ueCode.trim().toUpperCase(),
      front: args.front.trim(),
      back: args.back.trim(),
      topic: args.topic.trim(),
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const deleteFlashcard = mutation({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'course:delete');
    const normalized = ctx.db.normalizeId('flashcards', args.id);
    if (!normalized) return { deleted: false };
    const existing = await ctx.db.get('flashcards', normalized);
    if (!existing) return { deleted: false };
    await ctx.db.delete('flashcards', existing._id);
    return { deleted: true };
  },
});

export const upsertLiveSession = mutation({
  args: {
    id: v.optional(v.string()),
    ueCode: v.string(),
    title: v.string(),
    description: v.string(),
    instructorName: v.string(),
    scheduledAt: v.string(),
    durationMinutes: v.number(),
    meetUrl: v.optional(v.string()),
    replayUrl: v.optional(v.string()),
    status: v.union(
      v.literal('À venir'),
      v.literal('En direct'),
      v.literal('Replay disponible')
    ),
  },
  handler: async (ctx, args) => {
    await requireRenforcementAdmin(ctx);
    const now = Date.now();
    const normalized = args.id ? ctx.db.normalizeId('liveSessions', args.id) : null;
    const ue = await ctx.db
      .query('ues')
      .withIndex('by_code', (q) => q.eq('code', args.ueCode.trim().toUpperCase()))
      .unique();

    if (normalized) {
      const existing = await ctx.db.get('liveSessions', normalized);
      if (existing) {
        await ctx.db.patch('liveSessions', existing._id, {
          ueId: ue?._id,
          ueCode: args.ueCode.trim().toUpperCase(),
          title: args.title.trim(),
          description: args.description.trim(),
          instructorName: args.instructorName.trim(),
          scheduledAt: args.scheduledAt,
          durationMinutes: Math.max(15, args.durationMinutes),
          meetUrl: args.meetUrl?.trim() || undefined,
          replayUrl: args.replayUrl?.trim() || undefined,
          status: args.status,
          updatedAt: now,
        });
        return existing._id;
      }
    }

    return await ctx.db.insert('liveSessions', {
      ueId: ue?._id,
      ueCode: args.ueCode.trim().toUpperCase(),
      title: args.title.trim(),
      description: args.description.trim(),
      instructorName: args.instructorName.trim(),
      scheduledAt: args.scheduledAt,
      durationMinutes: Math.max(15, args.durationMinutes),
      meetUrl: args.meetUrl?.trim() || undefined,
      replayUrl: args.replayUrl?.trim() || undefined,
      status: args.status,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const deleteLiveSession = mutation({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    await requirePermission(ctx, 'course:delete');
    const normalized = ctx.db.normalizeId('liveSessions', args.id);
    if (!normalized) return { deleted: false };
    const existing = await ctx.db.get('liveSessions', normalized);
    if (!existing) return { deleted: false };
    await ctx.db.delete('liveSessions', existing._id);
    return { deleted: true };
  },
});
