import { GoogleGenAI } from '@google/genai';
import { FREE_GEMINI_MODEL } from '@/lib/core/ai-quota';
import { GeminiConfigError } from './gemini-quiz';

export interface AiGatewayParams {
  systemInstruction: string;
  userPrompt: string;
  jsonSchema?: unknown;
  temperature?: number;
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

export async function callAiWithFailover(params: AiGatewayParams): Promise<string> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const groqKey = process.env.GROQ_API_KEY?.trim();

  const hasGemini = Boolean(geminiKey && geminiKey !== 'MY_GEMINI_API_KEY');
  const hasGroq = Boolean(groqKey && groqKey !== 'MY_GROQ_API_KEY');

  if (!hasGemini && !hasGroq) {
    throw new GeminiConfigError(
      "Aucun service IA n'est configuré côté serveur (veuillez configurer GEMINI_API_KEY ou GROQ_API_KEY).",
      503
    );
  }

  let lastError: unknown = null;

  // 1. Try Gemini first if configured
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
        return params.jsonSchema ? stripJsonCodeFences(text) : text;
      }
    } catch (err) {
      lastError = err;
      // Fallback to standard generateContent with gemini-3.5-flash-lite before failing over to Groq
      try {
        const res = await ai.models.generateContent({
          model: FREE_GEMINI_MODEL,
          contents: params.userPrompt,
          config: {
            systemInstruction: params.systemInstruction,
            temperature: params.temperature ?? 0.7,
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
          return params.jsonSchema ? stripJsonCodeFences(text) : text;
        }
      } catch (genErr) {
        lastError = genErr;
        console.warn('Gemini call failed, attempting Groq failover...', genErr);
      }
    }
  }

  // 2. Fallback to Groq if configured (try current available models, or discover via /models)
  if (hasGroq) {
    try {
      const systemContent = params.jsonSchema
        ? `${params.systemInstruction}\n\nRéponds uniquement avec un objet JSON valide.`
        : params.systemInstruction;

      const messages = [
        { role: 'system', content: systemContent },
        { role: 'user', content: params.userPrompt },
      ];

      const candidateModels = [
        'llama-3.1-8b-instant',
        'openai/gpt-oss-120b',
        'qwen/qwen3.8-27b',
      ];

      // Discover available Groq models if static candidates fail
      let lastGroqErr: unknown = null;
      for (const model of candidateModels) {
        const body: Record<string, unknown> = {
          model,
          messages,
          temperature: params.temperature ?? 0.7,
        };
        if (params.jsonSchema) {
          body.response_format = { type: 'json_object' };
        }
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
            return params.jsonSchema ? stripJsonCodeFences(content) : content;
          }
        } else {
          const errData = await res.json().catch(() => null);
          lastGroqErr = new Error(
            `Groq API error (${res.status} on ${model}): ${JSON.stringify(errData) || res.statusText}`
          );
        }
      }

      // Dynamic discovery fallback from Groq /models
      const modelsRes = await fetch('https://api.groq.com/openai/v1/models', {
        headers: { Authorization: `Bearer ${groqKey}` },
      });
      if (modelsRes.ok) {
        const modelsData = (await modelsRes.json()) as {
          data?: Array<{ id?: string }>;
        };
        const discovered = (modelsData.data ?? [])
          .map((m) => m.id)
          .filter((id): id is string => Boolean(id) && !id!.includes('whisper') && !id!.includes('guard'));
        for (const model of discovered.slice(0, 3)) {
          const body: Record<string, unknown> = {
            model,
            messages,
            temperature: params.temperature ?? 0.7,
          };
          if (params.jsonSchema) {
            body.response_format = { type: 'json_object' };
          }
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
              return params.jsonSchema ? stripJsonCodeFences(content) : content;
            }
          }
        }
      }

      throw lastGroqErr ?? new Error('Réponse vide reçue de l’API Groq.');
    } catch (groqErr) {
      console.error('Groq failover call also failed:', groqErr);
      const gemMsg =
        lastError instanceof Error ? lastError.message : 'Non configurée';
      const groqMsg =
        groqErr instanceof Error ? groqErr.message : 'Inconnue';
      throw new Error(
        `Échec des moteurs IA (Gemini: ${gemMsg} · Groq: ${groqMsg}).`
      );
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Erreur d'appel du service IA.");
}
