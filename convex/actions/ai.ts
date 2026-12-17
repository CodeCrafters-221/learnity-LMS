'use node';

import { GoogleGenAI } from '@google/genai';
import { v } from 'convex/values';
import { action } from '../_generated/server';
import { internal } from '../_generated/api';
import { throwAppError } from '../lib/errors';
import { FREE_GEMINI_MODEL, estimateTokens } from '../../lib/core/ai-quota';

function getServerGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throwAppError(
      'INTERNAL_ERROR',
      'Variable GEMINI_API_KEY requise côté serveur pour exécuter les actions IA.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export const askAiTutor = action({
  args: {
    conversationId: v.id('aiConversations'),
    message: v.string(),
    mode: v.union(
      v.literal('explain'),
      v.literal('simplify'),
      v.literal('example'),
      v.literal('exercise'),
      v.literal('socratic')
    ),
    courseContext: v.optional(v.string()),
    tier: v.union(v.literal('free'), v.literal('premium'), v.literal('staff')),
  },
  handler: async (ctx, args): Promise<{ reply: string; model: string }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throwAppError('UNAUTHENTICATED', 'Authentification requise.');
    }

    const thread = (await ctx.runQuery(
      internal.aiConversations.getConversationContextInternal,
      {
        authUserId: identity.subject,
        conversationId: args.conversationId,
      }
    )) as {
      user: { _id: never };
      recentMessages: Array<{ role: string; content: string }>;
    } | null;
    if (!thread) {
      throwAppError('NOT_FOUND', 'Profil utilisateur introuvable.');
    }

    const ai = getServerGeminiClient();
    const historyLines = thread.recentMessages
      .map((m) => `${m.role === 'user' ? 'Apprenant' : 'Tuteur'}: ${m.content}`)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: FREE_GEMINI_MODEL,
      system_instruction: [
        'Tu es le Tuteur IA de Learnity.',
        'Explique clairement en français, simplifie les notions complexes, donne des exemples concrets et propose un mini-exercice de compréhension.',
        'Ne fais jamais tout le devoir à la place de l’apprenant : guide-le étape par étape.',
        args.courseContext ? `Contexte autorisé :\n${args.courseContext}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      input: [historyLines, `Mode demandé: ${args.mode}`, `Question: ${args.message}`]
        .filter(Boolean)
        .join('\n\n'),
      store: false,
    });

    const reply = interaction.output_text?.trim();
    if (!reply) {
      throwAppError('INTERNAL_ERROR', 'Réponse vide du modèle Gemini.');
    }

    await ctx.runMutation(internal.aiConversations.appendTurnInternal, {
      userId: thread.user._id,
      conversationId: args.conversationId,
      userContent: args.message,
      assistantContent: reply,
      mode: args.mode,
      tokensEstimated: estimateTokens(args.message) + estimateTokens(reply),
      tier: args.tier,
    });

    return { reply, model: FREE_GEMINI_MODEL };
  },
});

export const askCodeAssistant = action({
  args: {
    action: v.union(
      v.literal('explain_error'),
      v.literal('explain_code'),
      v.literal('improve_code'),
      v.literal('bad_practices'),
      v.literal('hint')
    ),
    language: v.string(),
    code: v.string(),
    errorMessage: v.optional(v.string()),
    hintLevel: v.optional(v.union(v.literal(1), v.literal(2), v.literal(3))),
  },
  handler: async (ctx, args): Promise<{ feedback: string; model: string }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throwAppError('UNAUTHENTICATED', 'Authentification requise.');
    }

    const ai = getServerGeminiClient();
    const interaction = await ai.interactions.create({
      model: FREE_GEMINI_MODEL,
      system_instruction: [
        'Tu es l’assistant de code Learnity (niveau progressif).',
        'Aide l’apprenant à comprendre ses erreurs, détecter les mauvaises pratiques et améliorer son code.',
        `Niveau d'indice demandé : ${args.hintLevel ?? 1}/3. Ne donne pas toute la solution si niveau <= 2.`,
      ].join('\n'),
      input: [
        `Action: ${args.action} · Langage: ${args.language}`,
        args.errorMessage ? `Erreur observée: ${args.errorMessage}` : '',
        `Code:\n${args.code.slice(0, 4000)}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
      store: false,
    });

    const feedback = interaction.output_text?.trim();
    if (!feedback) {
      throwAppError('INTERNAL_ERROR', 'Réponse vide du modèle Gemini.');
    }
    return { feedback, model: FREE_GEMINI_MODEL };
  },
});

export const generateVerifiedQuizDraft = action({
  args: {
    courseId: v.id('courses'),
    courseTitle: v.string(),
    chapterId: v.optional(v.id('chapters')),
    chapterTitle: v.optional(v.string()),
    title: v.string(),
    focus: v.optional(v.string()),
    count: v.number(),
    courseContext: v.string(),
  },
  handler: async (ctx, args): Promise<{ draft: unknown }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throwAppError('UNAUTHENTICATED', 'Authentification requise.');
    }

    const ctxInfo = (await ctx.runQuery(
      internal.aiConversations.getConversationContextInternal,
      { authUserId: identity.subject }
    )) as { user: { _id: never } } | null;
    if (!ctxInfo) {
      throwAppError('NOT_FOUND', 'Utilisateur introuvable.');
    }

    const ai = getServerGeminiClient();
    const safeCount = Math.min(8, Math.max(1, Math.round(args.count)));

    const interaction = await ai.interactions.create({
      model: FREE_GEMINI_MODEL,
      system_instruction:
        'Génère un brouillon JSON de quiz pédagogique en français uniquement basé sur le cours fourni. Chaque question nécessite une validation humaine avant publication.',
      input: [
        `Génère ${safeCount} questions pour "${args.courseTitle}".`,
        args.focus ? `Focus: ${args.focus}` : '',
        args.courseContext.slice(0, 5000),
      ]
        .filter(Boolean)
        .join('\n\n'),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  prompt: { type: 'string' },
                  choices: { type: 'array', items: { type: 'string' } },
                  correctIndex: { type: 'integer' },
                  explanation: { type: 'string' },
                  hint: { type: 'string' },
                },
                required: ['prompt', 'choices', 'correctIndex', 'explanation', 'hint'],
              },
            },
          },
          required: ['questions'],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
      questions?: {
        prompt: string;
        choices: string[];
        correctIndex: number;
        explanation: string;
        hint: string;
      }[];
    };

    const labels = ['A', 'B', 'C', 'D'];
    const stamp = Date.now();
    const normalized = (parsed.questions ?? []).slice(0, safeCount).map((q, idx) => {
      const choices = q.choices.slice(0, 4).map((text, cIdx) => ({
        id: labels[cIdx].toLowerCase(),
        label: labels[cIdx],
        text,
      }));
      const safeIdx =
        q.correctIndex >= 0 && q.correctIndex < choices.length ? q.correctIndex : 0;
      return {
        id: `q_draft_${stamp}_${idx}`,
        prompt: q.prompt,
        type: 'single' as const,
        choices,
        correctChoiceIds: [choices[safeIdx].id],
        explanation: q.explanation,
        hint: q.hint,
        chapterTitle: args.chapterTitle,
        verified: false,
      };
    });

    const draft: unknown = await ctx.runMutation(internal.aiQuizGenerator.createQuizDraftInternal, {
      courseId: args.courseId,
      courseTitle: args.courseTitle,
      chapterId: args.chapterId,
      chapterTitle: args.chapterTitle,
      title: args.title,
      focus: args.focus,
      createdBy: ctxInfo.user._id,
      questions: normalized,
    });

    return { draft };
  },
});
