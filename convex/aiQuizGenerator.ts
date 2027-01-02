import { v } from 'convex/values';
import { internalMutation, internalQuery, mutation, query } from './_generated/server';
import { questionTypeValidator } from './schema';
import { throwAppError } from './lib/errors';
import {
  hasPermission,
  isAdminRole,
  normalizeRole,
  requireCourseManager,
  requirePermission,
} from './lib/rbac';

const draftQuestionValidator = v.object({
  id: v.string(),
  prompt: v.string(),
  code: v.optional(v.string()),
  type: questionTypeValidator,
  choices: v.array(
    v.object({
      id: v.string(),
      label: v.string(),
      text: v.string(),
    })
  ),
  correctChoiceIds: v.array(v.string()),
  explanation: v.string(),
  hint: v.optional(v.string()),
  chapterTitle: v.optional(v.string()),
  verified: v.boolean(),
  verifiedBy: v.optional(v.id('users')),
  verifiedAt: v.optional(v.number()),
  reviewNote: v.optional(v.string()),
});

export const listQuizDrafts = query({
  args: { courseId: v.optional(v.id('courses')) },
  handler: async (ctx, args) => {
    const auth = await requirePermission(
      ctx,
      'quiz:manage',
      'Accès réservé aux formateurs et administrateurs.'
    );
    const all = args.courseId
      ? await ctx.db
          .query('aiQuizDrafts')
          .withIndex('by_course', (q) => q.eq('courseId', args.courseId!))
          .collect()
      : await ctx.db.query('aiQuizDrafts').collect();

    if (isAdminRole(auth.role)) {
      const validDrafts = [];
      for (const draft of all) {
        const course = await ctx.db.get('courses', draft.courseId);
        if (course) validDrafts.push(draft);
      }
      return validDrafts.sort((a, b) => b.createdAt - a.createdAt);
    }
    const ownValidDrafts = [];
    for (const draft of all) {
      if (draft.createdBy !== auth.appUser._id) continue;
      const course = await ctx.db.get('courses', draft.courseId);
      if (course) ownValidDrafts.push(draft);
    }
    return ownValidDrafts.sort((a, b) => b.createdAt - a.createdAt);
  },
});

export const createQuizDraft = mutation({
  args: {
    courseId: v.id('courses'),
    chapterId: v.optional(v.id('chapters')),
    title: v.string(),
    focus: v.optional(v.string()),
    targetQuizId: v.optional(v.id('quizzes')),
    questions: v.array(
      v.object({
        id: v.string(),
        prompt: v.string(),
        code: v.optional(v.string()),
        type: questionTypeValidator,
        choices: v.array(
          v.object({
            id: v.string(),
            label: v.string(),
            text: v.string(),
          })
        ),
        correctChoiceIds: v.array(v.string()),
        explanation: v.string(),
        hint: v.optional(v.string()),
        chapterTitle: v.optional(v.string()),
      })
    ),
  },
  handler: async (ctx, args) => {
    const { auth, course } = await requireCourseManager(
      ctx,
      args.courseId,
      'quiz:manage'
    );
    if (args.questions.length === 0) {
      throwAppError('VALIDATION_ERROR', 'Un brouillon de quiz doit contenir au moins une question.');
    }

    const chapter = args.chapterId ? await ctx.db.get(args.chapterId) : null;
    if (args.chapterId && (!chapter || chapter.courseId !== course._id)) {
      throwAppError('NOT_FOUND', 'Chapitre introuvable dans cette formation.');
    }

    const now = Date.now();
    const id = await ctx.db.insert('aiQuizDrafts', {
      courseId: course._id,
      courseTitle: course.title,
      chapterId: chapter?._id,
      chapterTitle: chapter?.title,
      title: args.title.trim(),
      focus: args.focus?.trim(),
      targetQuizId: args.targetQuizId,
      status: 'pending_review',
      createdBy: auth.appUser._id,
      questions: args.questions.map((q) => ({
        ...q,
        verified: false,
      })),
      createdAt: now,
      updatedAt: now,
    });

    return await ctx.db.get(id);
  },
});

export const verifyQuizDraftManagerInternal = internalQuery({
  args: {
    authUserId: v.string(),
    courseId: v.id('courses'),
    chapterId: v.optional(v.id('chapters')),
  },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query('users')
      .withIndex('by_auth_user_id', (q) => q.eq('authUserId', args.authUserId))
      .unique();
    if (!user || !user.isActive) {
      throwAppError('UNAUTHENTICATED', 'Authentification requise.');
    }

    const role = normalizeRole(user.roleName);
    if (!hasPermission(role, 'quiz:manage')) {
      throwAppError(
        'FORBIDDEN',
        'Accès refusé : la génération de quiz IA est réservée aux formateurs et administrateurs.'
      );
    }

    const course = await ctx.db.get('courses', args.courseId);
    if (!course) {
      throwAppError('NOT_FOUND', 'Formation introuvable.');
    }

    if (!isAdminRole(role) && course.ownerId !== user._id) {
      throwAppError(
        'FORBIDDEN',
        "Un formateur ne peut générer un quiz IA que pour les formations dont il est propriétaire."
      );
    }

    if (args.chapterId) {
      const chapter = await ctx.db.get('chapters', args.chapterId);
      if (!chapter || chapter.courseId !== course._id) {
        throwAppError('NOT_FOUND', 'Chapitre introuvable dans cette formation.');
      }
    }

    return {
      userId: user._id,
      courseTitle: course.title,
    };
  },
});

export const createQuizDraftInternal = internalMutation({
  args: {
    courseId: v.id('courses'),
    courseTitle: v.string(),
    chapterId: v.optional(v.id('chapters')),
    chapterTitle: v.optional(v.string()),
    title: v.string(),
    focus: v.optional(v.string()),
    createdBy: v.id('users'),
    questions: v.array(draftQuestionValidator),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const id = await ctx.db.insert('aiQuizDrafts', {
      courseId: args.courseId,
      courseTitle: args.courseTitle,
      chapterId: args.chapterId,
      chapterTitle: args.chapterTitle,
      title: args.title,
      focus: args.focus,
      status: 'pending_review',
      createdBy: args.createdBy,
      questions: args.questions.map((q) => ({ ...q, verified: false })),
      createdAt: now,
      updatedAt: now,
    });
    return await ctx.db.get(id);
  },
});

export const verifyDraftQuestion = mutation({
  args: {
    draftId: v.id('aiQuizDrafts'),
    questionId: v.string(),
    verified: v.boolean(),
    prompt: v.optional(v.string()),
    explanation: v.optional(v.string()),
    hint: v.optional(v.string()),
    reviewNote: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const draft = await ctx.db.get(args.draftId);
    if (!draft) throwAppError('NOT_FOUND', 'Brouillon de quiz IA introuvable.');
    const { auth } = await requireCourseManager(ctx, draft.courseId, 'quiz:manage');

    const now = Date.now();
    let found = false;
    const updatedQuestions = draft.questions.map((q) => {
      if (q.id !== args.questionId) return q;
      found = true;
      return {
        ...q,
        prompt: args.prompt !== undefined ? args.prompt.trim() : q.prompt,
        explanation:
          args.explanation !== undefined ? args.explanation.trim() : q.explanation,
        hint: args.hint !== undefined ? args.hint.trim() : q.hint,
        reviewNote: args.reviewNote?.trim(),
        verified: args.verified,
        verifiedBy: args.verified ? auth.appUser._id : undefined,
        verifiedAt: args.verified ? now : undefined,
      };
    });

    if (!found) {
      throwAppError('NOT_FOUND', 'Question introuvable dans ce brouillon.');
    }

    const allVerified = updatedQuestions.every((q) => q.verified);
    await ctx.db.patch(draft._id, {
      questions: updatedQuestions,
      status: allVerified ? 'verified' : 'pending_review',
      updatedAt: now,
    });

    return await ctx.db.get(draft._id);
  },
});

export const approveAndPublishDraft = mutation({
  args: {
    draftId: v.id('aiQuizDrafts'),
    durationSeconds: v.optional(v.number()),
    passScorePercent: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const draft = await ctx.db.get(args.draftId);
    if (!draft) throwAppError('NOT_FOUND', 'Brouillon introuvable.');
    const { auth, course } = await requireCourseManager(
      ctx,
      draft.courseId,
      'quiz:manage'
    );

    if (draft.status === 'published' && draft.publishedQuizId) {
      return { publishedQuizId: draft.publishedQuizId, alreadyPublished: true };
    }

    const verifiedQuestions = draft.questions.filter((q) => q.verified);
    if (verifiedQuestions.length === 0) {
      throwAppError(
        'VALIDATION_ERROR',
        'Vérification obligatoire : coche au moins une question vérifiée avant publication.'
      );
    }

    const now = Date.now();
    let targetQuizId = draft.targetQuizId;

    if (targetQuizId) {
      const existingQuiz = await ctx.db.get(targetQuizId);
      if (!existingQuiz || existingQuiz.courseId !== course._id) {
        throwAppError('NOT_FOUND', 'Quiz cible introuvable.');
      }
      const existingQuestions = await ctx.db
        .query('questions')
        .withIndex('by_quiz', (q) => q.eq('quizId', targetQuizId!))
        .collect();
      let nextOrder = existingQuestions.length + 1;
      for (const q of verifiedQuestions) {
        await ctx.db.insert('questions', {
          quizId: targetQuizId,
          courseId: course._id,
          order: nextOrder++,
          prompt: q.prompt,
          code: q.code,
          type: q.type,
          choices: q.choices,
          correctChoiceIds: q.correctChoiceIds,
          explanation: q.explanation,
          hint: q.hint,
          chapterTitle: q.chapterTitle,
          createdAt: now,
          updatedAt: now,
        });
      }
    } else {
      const isFinalTest = !draft.chapterId;
      targetQuizId = await ctx.db.insert('quizzes', {
        courseId: course._id,
        chapterId: draft.chapterId,
        chapterTitle: draft.chapterTitle ?? (isFinalTest ? 'Tous les chapitres' : undefined),
        title: draft.title,
        courseLabel: course.ueCode ? `${course.ueCode} · ${course.title}` : course.title,
        durationSeconds: Math.max(
          180,
          args.durationSeconds ?? verifiedQuestions.length * 120
        ),
        passScorePercent: Math.min(95, Math.max(40, args.passScorePercent ?? 60)),
        xpReward: isFinalTest ? 100 : 50,
        isFinalTest,
        isFreePreview: course.kind !== 'reinforcement' && course.accessType === 'free',
        isPublished: true,
        createdBy: auth.appUser._id,
        createdAt: now,
        updatedAt: now,
      });

      let order = 1;
      for (const q of verifiedQuestions) {
        await ctx.db.insert('questions', {
          quizId: targetQuizId,
          courseId: course._id,
          order: order++,
          prompt: q.prompt,
          code: q.code,
          type: q.type,
          choices: q.choices,
          correctChoiceIds: q.correctChoiceIds,
          explanation: q.explanation,
          hint: q.hint,
          chapterTitle: q.chapterTitle,
          createdAt: now,
          updatedAt: now,
        });
      }

      await ctx.db.patch(course._id, {
        quizCount: course.quizCount + 1,
        updatedAt: now,
      });
    }

    await ctx.db.patch(draft._id, {
      status: 'published',
      approvedBy: auth.appUser._id,
      publishedQuizId: targetQuizId,
      updatedAt: now,
    });

    return {
      publishedQuizId: targetQuizId,
      publishedQuestionCount: verifiedQuestions.length,
      alreadyPublished: false,
    };
  },
});

export const discardDraft = mutation({
  args: { draftId: v.id('aiQuizDrafts') },
  handler: async (ctx, args) => {
    const auth = await requirePermission(
      ctx,
      'quiz:manage',
      'Accès réservé aux formateurs et administrateurs.'
    );
    const draft = await ctx.db.get('aiQuizDrafts', args.draftId);
    if (!draft) return { deleted: false };

    const course = await ctx.db.get('courses', draft.courseId);
    if (course) {
      await requireCourseManager(ctx, draft.courseId, 'quiz:manage');
    } else if (!isAdminRole(auth.role) && draft.createdBy !== auth.appUser._id) {
      throwAppError('FORBIDDEN', 'Suppression non autorisée pour ce brouillon.');
    }

    await ctx.db.delete('aiQuizDrafts', draft._id);
    return { deleted: true };
  },
});
