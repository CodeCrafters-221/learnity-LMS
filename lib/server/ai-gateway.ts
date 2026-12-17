import { GoogleGenAI } from '@google/genai';
import { FREE_GEMINI_MODEL } from '@/lib/core/ai-quota';
import { GeminiConfigError } from './gemini-quiz';

export interface AiGatewayParams {
  systemInstruction: string;
  userPrompt: string;
  jsonSchema?: any;
  temperature?: number;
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

  let lastError: any = null;

  // 1. Try Gemini first if configured
  if (hasGemini) {
    try {
      const ai = new GoogleGenAI({
        apiKey: geminiKey!,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const callArgs: any = {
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

      const interaction = await ai.interactions.create(callArgs);
      const text = interaction.output_text?.trim();
      if (text) {
        return text;
      }
    } catch (err) {
      lastError = err;
      console.warn('Gemini call failed, attempting Groq failover...', err);
    }
  }

  // 2. Fallback to Groq if configured
  if (hasGroq) {
    try {
      const messages = [
        { role: 'system', content: params.systemInstruction },
        { role: 'user', content: params.userPrompt },
      ];

      const body: any = {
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
          'Authorization': `Bearer ${groqKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(`Groq API error (${res.status}): ${JSON.stringify(errData) || res.statusText}`);
      }

      const data = await res.json() as any;
      const content = data?.choices?.[0]?.message?.content?.trim();
      if (content) {
        return content;
      }
      throw new Error('Réponse vide reçue de l’API Groq.');
    } catch (groqErr) {
      console.error('Groq failover call also failed:', groqErr);
      throw new Error(`Échec des deux moteurs IA (Gemini & Groq). Dernière erreur Gemini: ${lastError?.message || 'Inconnue'}. Erreur Groq: ${(groqErr as any)?.message || 'Inconnue'}`);
    }
  }

  throw lastError || new Error("Erreur d'appel du service IA.");
}
