'use node';

import { GoogleGenAI } from '@google/genai';
import { v } from 'convex/values';
import { action } from '../_generated/server';
import { internal } from '../_generated/api';
import { throwAppError } from '../lib/errors';
import { FREE_GEMINI_MODEL, estimateTokens } from '../../lib/core/ai-quota';

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

async function runConvexAiWithFailover(params: {
  systemInstruction: string;
  userPrompt: string;
  jsonSchema?: unknown;
}): Promise<{ text: string; model: string }> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const groqKey = process.env.GROQ_API_KEY?.trim();

  const hasGemini = Boolean(geminiKey && geminiKey !== 'MY_GEMINI_API_KEY');
  const hasGroq = Boolean(groqKey && groqKey !== 'MY_GROQ_API_KEY');

  if (!hasGemini && !hasGroq) {
    throwAppError(
      'INTERNAL_ERROR',
      'Variable GEMINI_API_KEY ou GROQ_API_KEY requise côté serveur Convex pour exécuter les actions IA.'
    );
  }

  if (hasGemini) {
    const ai = new GoogleGenAI({
      apiKey: geminiKey!,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    try {
      const callArgs: Record<string, unknown> = {
        model: FREE_GEMINI_MODEL,
        system_instruction: params.systemInstruction,
        input: params.userPrompt,
        store: false,
      };
      if (params.jsonSchema) {
        callArgs.response_format = {
          type: 'text',
          mime_type: 'application/json',
          schema: params.jsonSchema,
        };
      }
      const interaction = await ai.interactions.create(callArgs as never);
      const text = interaction.output_text?.trim();
      if (text) {
        return {
          text: params.jsonSchema ? stripJsonCodeFences(text) : text,
          model: FREE_GEMINI_MODEL,
        };
      }
    } catch {
      try {
        const res = await ai.models.generateContent({
          model: FREE_GEMINI_MODEL,
          contents: params.userPrompt,
          config: {
            systemInstruction: params.systemInstruction,
            ...(params.jsonSchema
              ? {
                  responseMimeType: 'application/json',
                  responseSchema: params.jsonSchema as never,
                }
              : {}),
          },
        });
        const text = res.text?.trim();
        if (text) {
          return {
            text: params.jsonSchema ? stripJsonCodeFences(text) : text,
            model: FREE_GEMINI_MODEL,
          };
        }
      } catch {
        // Fall through to Groq
      }
    }
  }

  if (hasGroq) {
    const systemContent = params.jsonSchema
      ? `${params.systemInstruction}\n\nRéponds uniquement avec un objet JSON valide.`
      : params.systemInstruction;

    const groqErrors: string[] = [];

    for (const model of ['llama-3.1-8b-instant', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b']) {
      const body: Record<string, unknown> = {
        model,
        messages: [
          { role: 'system', content: systemContent },
          { role: 'user', content: params.userPrompt },
        ],
        temperature: 0.7,
      };
      if (params.jsonSchema) {
        body.response_format = { type: 'json_object' };
      }

      try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${groqKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        });

        if (res.ok) {
          const data = (await res.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const content = data?.choices?.[0]?.message?.content?.trim();
          if (content) {
            return {
              text: params.jsonSchema ? stripJsonCodeFences(content) : content,
              model,
            };
          }
          groqErrors.push(`[${model}] Réponse vide`);
        } else {
          const errData = await res.json().catch(() => null);
          groqErrors.push(`[${model} ${res.status}] ${JSON.stringify(errData) || res.statusText}`);
        }
      } catch (err) {
        groqErrors.push(`[${model}] ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    throwAppError(
      'INTERNAL_ERROR',
      `Échec des moteurs IA. Groq: ${groqErrors.slice(0, 2).join(' · ')}`
    );
  }

  throwAppError('INTERNAL_ERROR', "Impossible d'obtenir une réponse du moteur IA.");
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
    // Kept optional for backwards-compatible callers; authoritative tier is always computed server-side.
    tier: v.optional(v.union(v.literal('free'), v.literal('premium'), v.literal('staff'))),
  },
  handler: async (ctx, args): Promise<{ reply: string; model: string }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throwAppError('UNAUTHENTICATED', 'Authentification requise.');
    }

    const thread = await ctx.runQuery(
      internal.aiConversations.getConversationContextInternal,
      {
        authUserId: identity.subject,
        conversationId: args.conversationId,
      }
    );
    if (!thread) {
      throwAppError('NOT_FOUND', 'Profil utilisateur introuvable.');
    }

    if (args.message.trim().length > thread.maxPromptChars) {
      throwAppError(
        'VALIDATION_ERROR',
        `Votre message dépasse la limite autorisée (${thread.maxPromptChars} caractères max pour le palier ${thread.tier}).`
      );
    }

    if (thread.quotaExceeded) {
      throwAppError(
        'FORBIDDEN',
        thread.tier === 'free'
          ? `Quota gratuit atteint (${thread.requestsLimit} requêtes/jour). Passez Premium pour débloquer jusqu'à 80 requêtes/jour.`
          : `Quota journalier IA atteint (${thread.requestsLimit} requêtes/jour). Réessayez demain.`
      );
    }

    const historyLines = thread.recentMessages
      .map((m) => `${m.role === 'user' ? 'Apprenant' : 'Tuteur'}: ${m.content}`)
      .join('\n');

    const { text: reply, model } = await runConvexAiWithFailover({
      systemInstruction: [
        'Tu es le Tuteur IA de Learnity.',
        "Explique clairement en français, simplifie les notions complexes, donne des exemples concrets et propose un mini-exercice de compréhension.",
        "Ne fais jamais tout le devoir à la place de l'apprenant : guide-le étape par étape.",
        args.courseContext ? `Contexte autorisé :\n${args.courseContext}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      userPrompt: [historyLines, `Mode demandé: ${args.mode}`, `Question: ${args.message}`]
        .filter(Boolean)
        .join('\n\n'),
    });

    await ctx.runMutation(internal.aiConversations.appendTurnInternal, {
      userId: thread.user._id,
      conversationId: args.conversationId,
      userContent: args.message,
      assistantContent: reply,
      mode: args.mode,
      tokensEstimated: estimateTokens(args.message) + estimateTokens(reply),
      tier: thread.tier,
    });

    return { reply, model };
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

    const { text: feedback, model } = await runConvexAiWithFailover({
      systemInstruction: [
        "Tu es l'assistant de code Learnity (niveau progressif).",
        "Aide l'apprenant à comprendre ses erreurs, détecter les mauvaises pratiques et améliorer son code.",
        `Niveau d'indice demandé : ${args.hintLevel ?? 1}/3. Ne donne pas toute la solution si niveau <= 2.`,
      ].join('\n'),
      userPrompt: [
        `Action: ${args.action} · Langage: ${args.language}`,
        args.errorMessage ? `Erreur observée: ${args.errorMessage}` : '',
        `Code:\n${args.code.slice(0, 4000)}`,
      ]
        .filter(Boolean)
        .join('\n\n'),
    });
    return { feedback, model };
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

    const managerCheck = await ctx.runQuery(
      internal.aiQuizGenerator.verifyQuizDraftManagerInternal,
      {
        authUserId: identity.subject,
        courseId: args.courseId,
        chapterId: args.chapterId,
      }
    );

    const safeCount = Math.min(8, Math.max(1, Math.round(args.count)));

    const { text: rawJson } = await runConvexAiWithFailover({
      systemInstruction:
        'Génère un brouillon JSON de quiz pédagogique en français uniquement basé sur le cours fourni. Chaque question nécessite une validation humaine avant publication.',
      userPrompt: [
        `Génère ${safeCount} questions pour "${args.courseTitle}".`,
        args.focus ? `Focus: ${args.focus}` : '',
        args.courseContext.slice(0, 5000),
      ]
        .filter(Boolean)
        .join('\n\n'),
      jsonSchema: {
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
    });

    const parsed = JSON.parse(rawJson || '{}') as {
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
      createdBy: managerCheck.userId,
      questions: normalized,
    });

    return { draft };
  },
});
