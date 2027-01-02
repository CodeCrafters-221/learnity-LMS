import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { internalMutation, internalQuery, mutation, query } from './_generated/server';
import { throwAppError } from './lib/errors';
import {
  canAuthAccessUnchk,
  getOptionalAuthUser,
  isAdminRole,
  isConvexSubscriptionActive,
  normalizeRole,
  requireAuthUser,
} from './lib/rbac';
import {
  FREE_GEMINI_MODEL,
  getTodayDateKey,
  mapQuotaTierToLegacyTier,
} from '../lib/core/ai-quota';
import { loadEffectiveAiQuotaConfig, resolveUserQuotaTier } from './aiQuotas';

const aiModuleValidator = v.union(v.literal('aiTutor'), v.literal('aiCodeAssistant'));
const aiModeValidator = v.union(
  v.literal('explain'),
  v.literal('simplify'),
  v.literal('example'),
  v.literal('exercise'),
  v.literal('socratic')
);

export const getPreferences = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;
    const pref = await ctx.db
      .query('aiPreferences')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .unique();

    if (!pref) {
      return {
        userId: auth.appUser._id,
        tutorTone: 'bienveillant' as const,
        defaultHintLevel: 1 as const,
        preferredLanguage: 'fr' as const,
        neverRevealFullSolutionFirst: true,
        updatedAt: auth.appUser.updatedAt,
      };
    }
    return pref;
  },
});

export const updatePreferences = mutation({
  args: {
    tutorTone: v.union(
      v.literal('bienveillant'),
      v.literal('concis'),
      v.literal('socratique')
    ),
    defaultHintLevel: v.union(v.literal(1), v.literal(2), v.literal(3)),
    neverRevealFullSolutionFirst: v.boolean(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();
    const existing = await ctx.db
      .query('aiPreferences')
      .withIndex('by_user', (q) => q.eq('userId', auth.appUser._id))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        tutorTone: args.tutorTone,
        defaultHintLevel: args.defaultHintLevel,
        neverRevealFullSolutionFirst: args.neverRevealFullSolutionFirst,
        updatedAt: now,
      });
      return await ctx.db.get(existing._id);
    }

    const id = await ctx.db.insert('aiPreferences', {
      userId: auth.appUser._id,
      tutorTone: args.tutorTone,
      defaultHintLevel: args.defaultHintLevel,
      preferredLanguage: 'fr',
      neverRevealFullSolutionFirst: args.neverRevealFullSolutionFirst,
      updatedAt: now,
    });
    return await ctx.db.get(id);
  },
});

export const listMyConversations = query({
  args: {
    module: v.optional(aiModuleValidator),
    includeArchived: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return [];
    const all = await ctx.db
      .query('aiConversations')
      .withIndex('by_user_updated', (q) => q.eq('userId', auth.appUser._id))
      .order('desc')
      .collect();

    return all.filter((conv) => {
      if (!args.includeArchived && conv.archived) return false;
      if (args.module && conv.module !== args.module) return false;
      return true;
    });
  },
});

export const getConversationWithMessages = query({
  args: { conversationId: v.id('aiConversations') },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const conv = await ctx.db.get(args.conversationId);
    if (!conv) {
      throwAppError('NOT_FOUND', 'Conversation IA introuvable.');
    }
    if (conv.userId !== auth.appUser._id) {
      throwAppError(
        'FORBIDDEN',
        'Accès refusé : cette conversation appartient à un autre apprenant.'
      );
    }

    const messages = await ctx.db
      .query('aiMessages')
      .withIndex('by_conversation_created', (q) => q.eq('conversationId', conv._id))
      .order('asc')
      .collect();

    return { conversation: conv, messages };
  },
});

export const createConversation = mutation({
  args: {
    module: aiModuleValidator,
    title: v.string(),
    courseId: v.optional(v.id('courses')),
    lessonId: v.optional(v.id('lessons')),
    exerciseSlug: v.optional(v.string()),
    mode: aiModeValidator,
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();
    const allowUnchk = canAuthAccessUnchk(auth);

    const course = args.courseId ? await ctx.db.get(args.courseId) : null;
    if (args.courseId) {
      if (
        !course ||
        (course.status !== 'Publié' &&
          !isAdminRole(auth.role) &&
          course.ownerId !== auth.appUser._id)
      ) {
        throwAppError('NOT_FOUND', 'Formation introuvable.');
      }
      if (course.kind === 'reinforcement' && !allowUnchk) {
        throwAppError(
          'FORBIDDEN',
          'Cette formation UNCHK est réservée aux étudiants UNCHK vérifiés.'
        );
      }
    }

    const lesson = args.lessonId ? await ctx.db.get(args.lessonId) : null;
    if (args.lessonId) {
      if (!lesson) {
        throwAppError('NOT_FOUND', 'Leçon introuvable.');
      }
      if (course && lesson.courseId !== course._id) {
        throwAppError('VALIDATION_ERROR', 'Cette leçon n’appartient pas à cette formation.');
      }
      const lessonCourse = course ?? (await ctx.db.get(lesson.courseId));
      if (
        !lessonCourse ||
        (lessonCourse.status !== 'Publié' &&
          !isAdminRole(auth.role) &&
          lessonCourse.ownerId !== auth.appUser._id)
      ) {
        throwAppError('NOT_FOUND', 'Formation associée introuvable.');
      }
      if (lessonCourse.kind === 'reinforcement' && !allowUnchk) {
        throwAppError(
          'FORBIDDEN',
          'Cette leçon UNCHK est réservée aux étudiants UNCHK vérifiés.'
        );
      }
    }

    const id = await ctx.db.insert('aiConversations', {
      userId: auth.appUser._id,
      module: args.module,
      title: args.title.trim().slice(0, 120) || 'Session Tuteur IA',
      courseId: course?._id,
      courseTitle: course?.title,
      lessonId: lesson?._id,
      lessonTitle: lesson?.title,
      exerciseSlug: args.exerciseSlug,
      mode: args.mode,
      archived: false,
      createdAt: now,
      updatedAt: now,
    });

    return await ctx.db.get(id);
  },
});

export const archiveConversation = mutation({
  args: { conversationId: v.id('aiConversations') },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const conv = await ctx.db.get(args.conversationId);
    if (!conv) throwAppError('NOT_FOUND', 'Conversation introuvable.');
    if (conv.userId !== auth.appUser._id) {
      throwAppError('FORBIDDEN', 'Impossible de modifier la conversation d’un autre utilisateur.');
    }
    await ctx.db.patch(conv._id, { archived: true, updatedAt: Date.now() });
    return { archived: true };
  },
});

export const getQuotaStatus = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getOptionalAuthUser(ctx);
    if (!auth) return null;
    const now = Date.now();
    const dateKey = getTodayDateKey(new Date(now));

    const [config, quotaTier, dailyLedger, entry] = await Promise.all([
      loadEffectiveAiQuotaConfig(ctx),
      resolveUserQuotaTier(ctx, auth.appUser._id, auth.role, now),
      ctx.db
        .query('aiQuotaLedgers')
        .withIndex('by_user_period', (q) =>
          q.eq('userId', auth.appUser._id).eq('periodType', 'daily').eq('periodKey', dateKey)
        )
        .unique(),
      ctx.db
        .query('aiUsageQuotas')
        .withIndex('by_user_date', (q) =>
          q.eq('userId', auth.appUser._id).eq('dateKey', dateKey)
        )
        .unique(),
    ]);

    const limits = config.tiers[quotaTier];
    const tier = mapQuotaTierToLegacyTier(quotaTier);
    const requestsUsed = dailyLedger
      ? dailyLedger.requestsUsed + dailyLedger.requestsReserved
      : (entry?.requestsUsed ?? 0);
    const tokensUsed = dailyLedger
      ? dailyLedger.tokensUsed + dailyLedger.tokensReserved
      : (entry?.tokensUsed ?? 0);

    return {
      tier,
      quotaTier,
      dateKey,
      requestsUsed,
      requestsLimit: limits.requestsPerDay,
      remainingRequests: Math.max(0, limits.requestsPerDay - requestsUsed),
      tokensUsed,
      tokensLimit: limits.tokensPerDay,
      remainingTokens: Math.max(0, limits.tokensPerDay - tokensUsed),
      model: FREE_GEMINI_MODEL,
    };
  },
});

export const appendTurnInternal = internalMutation({
  args: {
    userId: v.id('users'),
    conversationId: v.id('aiConversations'),
    userContent: v.string(),
    assistantContent: v.string(),
    mode: aiModeValidator,
    hintLevel: v.optional(v.union(v.literal(1), v.literal(2), v.literal(3))),
    tokensEstimated: v.number(),
    tier: v.union(v.literal('free'), v.literal('premium'), v.literal('staff')),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    const conv = await ctx.db.get(args.conversationId);
    if (!conv || conv.userId !== args.userId) {
      throwAppError('FORBIDDEN', 'Conversation invalide pour cet utilisateur.');
    }

    await ctx.db.insert('aiMessages', {
      conversationId: conv._id,
      userId: args.userId,
      role: 'user',
      content: args.userContent,
      mode: args.mode,
      hintLevel: args.hintLevel,
      tokensEstimated: Math.ceil(args.userContent.length / 4),
      createdAt: now,
    });

    await ctx.db.insert('aiMessages', {
      conversationId: conv._id,
      userId: args.userId,
      role: 'assistant',
      content: args.assistantContent,
      mode: args.mode,
      hintLevel: args.hintLevel,
      tokensEstimated: args.tokensEstimated,
      createdAt: now + 1,
    });

    await ctx.db.patch(conv._id, { updatedAt: now + 1, mode: args.mode });

    const dateKey = getTodayDateKey(new Date(now));
    const quota = await ctx.db
      .query('aiUsageQuotas')
      .withIndex('by_user_date', (q) =>
        q.eq('userId', args.userId).eq('dateKey', dateKey)
      )
      .unique();

    if (quota) {
      await ctx.db.patch(quota._id, {
        requestsUsed: quota.requestsUsed + 1,
        tokensUsed: quota.tokensUsed + Math.max(1, args.tokensEstimated),
        tier: args.tier,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert('aiUsageQuotas', {
        userId: args.userId,
        dateKey,
        tier: args.tier,
        requestsUsed: 1,
        tokensUsed: Math.max(1, args.tokensEstimated),
        updatedAt: now,
      });
    }

    return { ok: true };
  },
});

/**
 * Upsert a conversation turn from the Next.js API route.
 * Creates the conversation if it doesn't exist yet, then appends the turn.
 * Called via fetchAuthMutation — user identity resolved from session.
 */
export const syncTurnFromServer = mutation({
  args: {
    legacyConvId: v.string(),
    module: aiModuleValidator,
    title: v.string(),
    mode: aiModeValidator,
    userContent: v.string(),
    assistantContent: v.string(),
    tokensEstimated: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();

    // Find conversation by legacyId index
    const existing = await ctx.db
      .query('aiConversations')
      .withIndex('by_legacy_id', (q) => q.eq('legacyId', args.legacyConvId))
      .unique();

    let convId: Id<'aiConversations'>;
    if (existing) {
      if (existing.userId !== auth.appUser._id) {
        throwAppError(
          'FORBIDDEN',
          'Accès refusé : cette conversation appartient à un autre utilisateur.'
        );
      }
      convId = existing._id;
      await ctx.db.patch(existing._id, { updatedAt: now, mode: args.mode });
    } else {
      convId = await ctx.db.insert('aiConversations', {
        userId: auth.appUser._id,
        module: args.module,
        title: args.title.slice(0, 120),
        mode: args.mode,
        archived: false,
        legacyId: args.legacyConvId,
        createdAt: now,
        updatedAt: now,
      });
    }

    await ctx.db.insert('aiMessages', {
      conversationId: convId,
      userId: auth.appUser._id,
      role: 'user',
      content: args.userContent,
      mode: args.mode,
      tokensEstimated: Math.ceil(args.userContent.length / 4),
      createdAt: now,
    });
    await ctx.db.insert('aiMessages', {
      conversationId: convId,
      userId: auth.appUser._id,
      role: 'assistant',
      content: args.assistantContent,
      mode: args.mode,
      tokensEstimated: args.tokensEstimated,
      createdAt: now + 1,
    });

    return null;
  },
});

/**
 * Consume 1 AI request and record estimated tokens for the authenticated user
 * in the durable `aiUsageQuotas` table. Returns the updated daily quota summary.
 */
export const consumeQuotaFromServer = mutation({
  args: {
    tokensEstimated: v.number(),
  },
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const now = Date.now();
    const dateKey = getTodayDateKey(new Date(now));

    const [config, quotaTier] = await Promise.all([
      loadEffectiveAiQuotaConfig(ctx),
      resolveUserQuotaTier(ctx, auth.appUser._id, auth.role, now),
    ]);
    const tier = mapQuotaTierToLegacyTier(quotaTier);
    const limits = config.tiers[quotaTier];

    const entry = await ctx.db
      .query('aiUsageQuotas')
      .withIndex('by_user_date', (q) =>
        q.eq('userId', auth.appUser._id).eq('dateKey', dateKey)
      )
      .unique();

    const addedTokens = Math.max(1, Math.round(args.tokensEstimated));
    let requestsUsed: number;
    let tokensUsed: number;

    if (entry) {
      requestsUsed = entry.requestsUsed + 1;
      tokensUsed = entry.tokensUsed + addedTokens;
      await ctx.db.patch(entry._id, {
        requestsUsed,
        tokensUsed,
        tier,
        updatedAt: now,
      });
    } else {
      requestsUsed = 1;
      tokensUsed = addedTokens;
      await ctx.db.insert('aiUsageQuotas', {
        userId: auth.appUser._id,
        dateKey,
        tier,
        requestsUsed,
        tokensUsed,
        updatedAt: now,
      });
    }

    return {
      tier,
      dateKey,
      requestsUsed,
      requestsLimit: limits.requestsPerDay,
      remainingRequests: Math.max(0, limits.requestsPerDay - requestsUsed),
      tokensUsed,
      tokensLimit: limits.tokensPerDay,
      remainingTokens: Math.max(0, limits.tokensPerDay - tokensUsed),
      updatedAt: now,
    };
  },
});

/**
 * Sync archive status of a conversation from the Next.js API route.
 */
export const syncArchiveFromServer = mutation({
  args: { legacyConvId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const auth = await requireAuthUser(ctx);
    const existing = await ctx.db
      .query('aiConversations')
      .withIndex('by_legacy_id', (q) => q.eq('legacyId', args.legacyConvId))
      .unique();
    if (existing && existing.userId === auth.appUser._id) {
      await ctx.db.patch(existing._id, { archived: true, updatedAt: Date.now() });
    }
    return null;
  },
});

export const getConversationContextInternal = internalQuery({
  args: {
    authUserId: v.string(),
    conversationId: v.optional(v.id('aiConversations')),
  },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query('users')
      .withIndex('by_auth_user_id', (q) => q.eq('authUserId', args.authUserId))
      .unique();
    if (!user || !user.isActive) return null;

    const now = Date.now();
    const [config, quotaTier] = await Promise.all([
      loadEffectiveAiQuotaConfig(ctx),
      resolveUserQuotaTier(ctx, user._id, user.roleName, now),
    ]);
    const tier = mapQuotaTierToLegacyTier(quotaTier);
    const limits = config.tiers[quotaTier];
    const dateKey = getTodayDateKey(new Date(now));
    const [dailyLedger, quotaEntry] = await Promise.all([
      ctx.db
        .query('aiQuotaLedgers')
        .withIndex('by_user_period', (q) =>
          q.eq('userId', user._id).eq('periodType', 'daily').eq('periodKey', dateKey)
        )
        .unique(),
      ctx.db
        .query('aiUsageQuotas')
        .withIndex('by_user_date', (q) =>
          q.eq('userId', user._id).eq('dateKey', dateKey)
        )
        .unique(),
    ]);
    const requestsUsed = dailyLedger
      ? dailyLedger.requestsUsed + dailyLedger.requestsReserved
      : (quotaEntry?.requestsUsed ?? 0);
    const tokensUsed = dailyLedger
      ? dailyLedger.tokensUsed + dailyLedger.tokensReserved
      : (quotaEntry?.tokensUsed ?? 0);
    const quotaExceeded =
      config.aiKillSwitch ||
      requestsUsed >= limits.requestsPerDay ||
      tokensUsed >= limits.tokensPerDay;

    if (!args.conversationId) {
      return {
        user,
        conversation: null,
        recentMessages: [],
        tier,
        quotaExceeded,
        requestsLimit: limits.requestsPerDay,
        maxPromptChars: limits.maxPromptChars,
      };
    }

    const conv = await ctx.db.get(args.conversationId);
    if (!conv || conv.userId !== user._id) {
      throwAppError('FORBIDDEN', 'Conversation protégée inaccessible.');
    }
    const messages = await ctx.db
      .query('aiMessages')
      .withIndex('by_conversation_created', (q) => q.eq('conversationId', conv._id))
      .order('asc')
      .collect();

    return {
      user,
      conversation: conv,
      recentMessages: messages.slice(-10),
      tier,
      quotaExceeded,
      requestsLimit: limits.requestsPerDay,
      maxPromptChars: limits.maxPromptChars,
    };
  },
});
