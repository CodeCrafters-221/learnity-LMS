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
      // Fallback to standard generateContent with gemini-2.5-flash before failing over to Groq
      try {
        const res = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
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

  // 2. Fallback to Groq if configured
  if (hasGroq) {
    try {
      const systemContent = params.jsonSchema
        ? `${params.systemInstruction}\n\nRéponds uniquement avec un objet JSON valide.`
        : params.systemInstruction;

      const messages = [
        { role: 'system', content: systemContent },
        { role: 'user', content: params.userPrompt },
      ];

      const body: Record<string, unknown> = {
        model: 'llama-3.3-70b-versatile',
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

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(
          `Groq API error (${res.status}): ${JSON.stringify(errData) || res.statusText}`
        );
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data?.choices?.[0]?.message?.content?.trim();
      if (content) {
        return params.jsonSchema ? stripJsonCodeFences(content) : content;
      }
      throw new Error('Réponse vide reçue de l’API Groq.');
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
