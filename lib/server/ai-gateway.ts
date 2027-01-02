import { GoogleGenAI } from '@google/genai';
import { estimateTokens, FREE_GEMINI_MODEL } from '@/lib/core/ai-quota';
import { GeminiConfigError } from './gemini-quiz';

export interface AiUsageReport {
  provider: 'gemini' | 'groq';
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface AiGatewayParams {
  systemInstruction: string;
  userPrompt: string;
  jsonSchema?: unknown;
  temperature?: number;
  maxOutputTokens?: number;
  onUsage?: (usage: AiUsageReport) => void;
}

export interface AiStreamParams {
  systemInstruction: string;
  userPrompt: string;
  temperature?: number;
  maxOutputTokens?: number;
  abortSignal?: AbortSignal;
  onUsage?: (usage: AiUsageReport) => void;
}

const GROQ_STREAM_MODELS = ['llama-3.1-8b-instant', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b'];
const UPSTREAM_TIMEOUT_MS = 30_000;
const STREAM_TIMEOUT_MS = 60_000;

function createTimeoutSignal(callerSignal?: AbortSignal, timeoutMs = UPSTREAM_TIMEOUT_MS): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!callerSignal) return timeoutSignal;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([callerSignal, timeoutSignal]);
  }
  return callerSignal;
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && (err.name === 'AbortError' || /abort/i.test(err.message));
}

async function* streamGroqCompletion(
  groqKey: string,
  model: string,
  params: AiStreamParams
): AsyncGenerator<string> {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${groqKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      stream: true,
      stream_options: { include_usage: true },
      temperature: params.temperature ?? 0.7,
      ...(params.maxOutputTokens ? { max_tokens: params.maxOutputTokens } : {}),
      messages: [
        { role: 'system', content: params.systemInstruction },
        { role: 'user', content: params.userPrompt },
      ],
    }),
    signal: createTimeoutSignal(params.abortSignal, STREAM_TIMEOUT_MS),
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`Groq API error (${res.status} on ${model}): ${errText.slice(0, 300)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let capturedIn: number | undefined;
  let capturedOut: number | undefined;
  let accumulatedOut = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') return;
        try {
          const data = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string } }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number };
            x_groq?: { usage?: { prompt_tokens?: number; completion_tokens?: number } };
          };
          const u = data.usage ?? data.x_groq?.usage;
          if (u) {
            if (typeof u.prompt_tokens === 'number') capturedIn = u.prompt_tokens;
            if (typeof u.completion_tokens === 'number') capturedOut = u.completion_tokens;
          }
          const delta = data.choices?.[0]?.delta?.content;
          if (delta) {
            accumulatedOut += delta;
            yield delta;
          }
        } catch {
          // fragment JSON incomplet : ignoré
        }
      }
    }
  } finally {
    if (accumulatedOut.length > 0 || capturedOut !== undefined) {
      params.onUsage?.({
        provider: 'groq',
        model,
        inputTokens:
          capturedIn ?? estimateTokens(params.systemInstruction + '\n' + params.userPrompt),
        outputTokens: capturedOut ?? estimateTokens(accumulatedOut),
      });
    }
  }
}

/**
 * Streame la réponse texte d'un LLM chunk par chunk.
 * Gemini (generateContentStream) en priorité, bascule sur Groq (stream: true)
 * uniquement si l'échec survient avant le premier chunk émis.
 */
export async function* streamAiWithFailover(params: AiStreamParams): AsyncGenerator<string> {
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

  const errors: string[] = [];

  if (hasGemini) {
    let emitted = false;
    let accumulatedOut = '';
    let capturedIn: number | undefined;
    let capturedOut: number | undefined;
    try {
      const ai = new GoogleGenAI({
        apiKey: geminiKey!,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const stream = await ai.models.generateContentStream({
        model: FREE_GEMINI_MODEL,
        contents: params.userPrompt,
        config: {
          systemInstruction: params.systemInstruction,
          temperature: params.temperature ?? 0.7,
          ...(params.maxOutputTokens ? { maxOutputTokens: params.maxOutputTokens } : {}),
          abortSignal: createTimeoutSignal(params.abortSignal, STREAM_TIMEOUT_MS),
        },
      });
      for await (const chunk of stream) {
        if (chunk.usageMetadata) {
          if (typeof chunk.usageMetadata.promptTokenCount === 'number') {
            capturedIn = chunk.usageMetadata.promptTokenCount;
          }
          if (typeof chunk.usageMetadata.candidatesTokenCount === 'number') {
            capturedOut = chunk.usageMetadata.candidatesTokenCount;
          }
        }
        const text = chunk.text;
        if (text) {
          emitted = true;
          accumulatedOut += text;
          yield text;
        }
      }
      if (emitted) {
        params.onUsage?.({
          provider: 'gemini',
          model: FREE_GEMINI_MODEL,
          inputTokens:
            capturedIn ?? estimateTokens(params.systemInstruction + '\n' + params.userPrompt),
          outputTokens: capturedOut ?? estimateTokens(accumulatedOut),
        });
        return;
      }
      errors.push('Gemini: réponse vide');
    } catch (err) {
      if (emitted) {
        params.onUsage?.({
          provider: 'gemini',
          model: FREE_GEMINI_MODEL,
          inputTokens:
            capturedIn ?? estimateTokens(params.systemInstruction + '\n' + params.userPrompt),
          outputTokens: capturedOut ?? estimateTokens(accumulatedOut),
        });
      }
      if (emitted || isAbortError(err) || params.abortSignal?.aborted) throw err;
      errors.push(`Gemini: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (hasGroq) {
    for (const model of GROQ_STREAM_MODELS) {
      let emitted = false;
      try {
        for await (const delta of streamGroqCompletion(groqKey!, model, params)) {
          emitted = true;
          yield delta;
        }
        if (emitted) return;
        errors.push(`[${model}] réponse vide`);
      } catch (err) {
        if (emitted || isAbortError(err) || params.abortSignal?.aborted) throw err;
        errors.push(`[${model}] ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  throw new Error(`Échec des moteurs IA en streaming (${errors.slice(0, 3).join(' · ')}).`);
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

  const fallbackIn = estimateTokens(params.systemInstruction + '\n' + params.userPrompt);
  let lastError: unknown = null;

  // 1. Try Gemini first if configured (generateContent supports maxOutputTokens + usageMetadata reliably)
  if (hasGemini) {
    const ai = new GoogleGenAI({
      apiKey: geminiKey!,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    try {
      const res = await ai.models.generateContent({
        model: FREE_GEMINI_MODEL,
        contents: params.userPrompt,
        config: {
          systemInstruction: params.systemInstruction,
          temperature: params.temperature ?? 0.7,
          ...(params.maxOutputTokens ? { maxOutputTokens: params.maxOutputTokens } : {}),
          abortSignal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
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
        const clean = params.jsonSchema ? stripJsonCodeFences(text) : text;
        const usage = res.usageMetadata;
        params.onUsage?.({
          provider: 'gemini',
          model: FREE_GEMINI_MODEL,
          inputTokens: usage?.promptTokenCount ?? fallbackIn,
          outputTokens: usage?.candidatesTokenCount ?? estimateTokens(clean),
        });
        return clean;
      }
    } catch (genErr) {
      lastError = genErr;
      console.warn('Gemini call failed, attempting Groq failover...', genErr);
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

      let lastGroqErr: unknown = null;
      for (const model of candidateModels) {
        const body: Record<string, unknown> = {
          model,
          messages,
          temperature: params.temperature ?? 0.7,
          ...(params.maxOutputTokens ? { max_tokens: params.maxOutputTokens } : {}),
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
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number };
          };
          const content = data?.choices?.[0]?.message?.content?.trim();
          if (content) {
            const clean = params.jsonSchema ? stripJsonCodeFences(content) : content;
            params.onUsage?.({
              provider: 'groq',
              model,
              inputTokens: data.usage?.prompt_tokens ?? fallbackIn,
              outputTokens: data.usage?.completion_tokens ?? estimateTokens(clean),
            });
            return clean;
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
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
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
            ...(params.maxOutputTokens ? { max_tokens: params.maxOutputTokens } : {}),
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
            signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
          });
          if (res.ok) {
            const data = (await res.json()) as {
              choices?: Array<{ message?: { content?: string } }>;
              usage?: { prompt_tokens?: number; completion_tokens?: number };
            };
            const content = data?.choices?.[0]?.message?.content?.trim();
            if (content) {
              const clean = params.jsonSchema ? stripJsonCodeFences(content) : content;
              params.onUsage?.({
                provider: 'groq',
                model,
                inputTokens: data.usage?.prompt_tokens ?? fallbackIn,
                outputTokens: data.usage?.completion_tokens ?? estimateTokens(clean),
              });
              return clean;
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
