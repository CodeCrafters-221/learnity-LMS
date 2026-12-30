import { GoogleGenAI } from '@google/genai';
import { FREE_GEMINI_MODEL } from '@/lib/core/ai-quota';
import type {
  AtelierSignalTone,
  CalloutTone,
  ComparisonTone,
  LessonContentBlock,
  PdfCoursePlan,
  PdfPlanChapter,
  ZoneTone,
} from '@/lib/core/lesson-blocks';
import type { CourseLevel, LessonExercise, QuizChoice } from '@/lib/core/types';
import { GeminiConfigError } from './gemini-quiz';

export type PdfSplitMode = 'two_lessons' | 'one_lesson';

export interface ExtractedLessonPayload {
  title: string;
  type: 'Texte' | 'Quiz';
  duration: string;
  summary: string;
  contentMarkdown: string;
  contentBlocks: LessonContentBlock[];
  codeLanguage?: string;
  codeSnippet?: string;
  keyTakeaway?: string;
  exercise?: LessonExercise;
}

export interface ExtractedQuizQuestionPayload {
  prompt: string;
  code?: string;
  type: 'single' | 'multiple' | 'boolean';
  choices: QuizChoice[];
  correctChoiceIds: string[];
  explanation: string;
  hint?: string;
  chapterTitle?: string;
}

export interface ExtractedChapterPayload {
  order: number;
  title: string;
  description: string;
  lessons: ExtractedLessonPayload[];
  quizTitle?: string;
  quizQuestions?: ExtractedQuizQuestionPayload[];
}

export interface ExtractedPdfCourseResult {
  chapters: ExtractedChapterPayload[];
  modelUsed: string;
}

const PDF_GEMINI_MODELS = Array.from(
  new Set([
    FREE_GEMINI_MODEL,       // gemini-3.5-flash-lite (modèle actif recommandé)
    'gemini-2.0-flash',
  ])
);

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

/**
 * Repairs common LLM JSON syntax mistakes outside string literals:
 * - strips // and /* ... *\/ comments
 * - escapes raw control characters (\n, \r, \t) inside double-quoted strings
 * - removes trailing commas before } or ] (the most common cause of
 *   "Expected double-quoted property name in JSON at position X (line Y column 1)")
 */
function repairJsonText(input: string): string {
  let out = '';
  let inString = false;
  let escapeNext = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1];

    if (inString) {
      if (escapeNext) {
        out += ch;
        escapeNext = false;
        continue;
      }
      if (ch === '\\') {
        out += ch;
        escapeNext = true;
        continue;
      }
      if (ch === '"') {
        out += ch;
        inString = false;
        continue;
      }
      if (ch === '\n') {
        out += '\\n';
        continue;
      }
      if (ch === '\r') {
        out += '\\r';
        continue;
      }
      if (ch === '\t') {
        out += '\\t';
        continue;
      }
      out += ch;
      continue;
    }

    // Outside strings
    if (ch === '"') {
      out += ch;
      inString = true;
      continue;
    }
    // Strip single-line comments
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < input.length && input[i] !== '\n') i++;
      out += '\n';
      continue;
    }
    // Strip multi-line comments
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < input.length && !(input[i] === '*' && input[i + 1] === '/')) i++;
      i++;
      continue;
    }
    // Drop trailing commas before } or ]
    if (ch === ',') {
      let j = i + 1;
      while (j < input.length && /\s/.test(input[j])) j++;
      if (input[j] === '}' || input[j] === ']') {
        continue;
      }
    }
    out += ch;
  }

  return out;
}

function parseJsonSafe<T>(raw: string): T {
  const cleaned = stripJsonCodeFences(raw);
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    const candidate =
      firstBrace >= 0 && lastBrace > firstBrace
        ? cleaned.slice(firstBrace, lastBrace + 1)
        : cleaned;

    try {
      return JSON.parse(candidate) as T;
    } catch {
      const repaired = repairJsonText(candidate);
      try {
        return JSON.parse(repaired) as T;
      } catch {
        // Last resort: quote simple unquoted object keys (only if strict repair failed)
        const quoted = repaired.replace(
          /([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g,
          '$1"$2":'
        );
        return JSON.parse(quoted) as T;
      }
    }
  }
}

async function extractPdfTextPages(
  pdfBuffer: Buffer
): Promise<{ totalPages: number; pages: string[] }> {
  const { extractText, getDocumentProxy } = await import('unpdf');
  const uint8 = new Uint8Array(pdfBuffer);
  const pdf = await getDocumentProxy(uint8);
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const pages = Array.isArray(text) ? text : [String(text ?? '')];
  return { totalPages: totalPages || pages.length, pages };
}

function buildTextExcerptForPlan(pages: string[], maxChars = 42000): string {
  const formatted = pages.map((p, idx) => `--- PAGE ${idx + 1} ---\n${p.trim()}`);
  const full = formatted.join('\n\n');
  if (full.length <= maxChars) return full;
  // Keep beginning (table of contents + first chapters) and end (quiz + corrigés)
  const headLen = Math.floor(maxChars * 0.72);
  const tailLen = maxChars - headLen - 80;
  return `${full.slice(0, headLen)}\n\n[... pages intermédiaires tronquées pour le mode secours ...]\n\n${full.slice(-tailLen)}`;
}

function buildTextExcerptForBatch(
  pages: string[],
  pageRanges: Array<{ start: number; end: number }>,
  maxChars = 36000
): string {
  const included = new Set<number>();
  for (const r of pageRanges) {
    const start = Math.max(1, r.start);
    const end = Math.min(pages.length, Math.max(start, r.end));
    for (let p = start; p <= end; p++) included.add(p);
  }
  // Always include trailing pages if they look like answer keys / corrigés / quiz
  pages.forEach((txt, idx) => {
    const lower = txt.toLowerCase();
    if (
      idx >= Math.max(0, pages.length - 4) &&
      (lower.includes('corrig') || lower.includes('quiz') || lower.includes('bilan') || lower.includes('solution'))
    ) {
      included.add(idx + 1);
    }
  });

  const sorted = Array.from(included).sort((a, b) => a - b);
  const combined = sorted
    .map((pNum) => `--- PAGE ${pNum} ---\n${(pages[pNum - 1] ?? '').trim()}`)
    .join('\n\n');
  return combined.length <= maxChars ? combined : combined.slice(0, maxChars);
}

async function callGroqJson(params: {
  systemInstruction: string;
  userPrompt: string;
  temperature?: number;
}): Promise<{ text: string; model: string }> {
  const groqKey = process.env.GROQ_API_KEY?.trim();
  if (!groqKey || groqKey === 'MY_GROQ_API_KEY') {
    throw new Error('GROQ_API_KEY non configurée.');
  }

  const candidateModels = [
    'openai/gpt-oss-120b',
    'llama-3.3-70b-versatile',
    'qwen/qwen3.8-27b',
    'llama-3.1-8b-instant',
  ];

  const messages = [
    {
      role: 'system',
      content: `${params.systemInstruction}\n\nIMPORTANT : Réponds uniquement avec un objet JSON valide, sans texte avant ni après.`,
    },
    { role: 'user', content: params.userPrompt },
  ];

  const groqErrors: string[] = [];

  for (const model of candidateModels) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${groqKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: params.temperature ?? 0.2,
          response_format: { type: 'json_object' },
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data?.choices?.[0]?.message?.content?.trim();
        if (content) {
          return { text: content, model: `groq/${model}` };
        }
      } else {
        const errData = await res.json().catch(() => null);
        groqErrors.push(`[groq/${model} ${res.status}] ${JSON.stringify(errData) || res.statusText}`);
      }
    } catch (err) {
      groqErrors.push(`[groq/${model}] ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  throw new Error(
    `Échec du secours Groq : ${groqErrors[0]?.slice(0, 180) ?? 'Erreur inconnue'}`
  );
}

async function callGeminiWithPdf(params: {
  pdfBuffer: Buffer;
  pdfBase64: string;
  systemInstruction: string;
  userPrompt: string;
  temperature?: number;
  buildGroqTextContext?: (pages: string[]) => string;
}): Promise<{ text: string; model: string }> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const hasGemini = Boolean(geminiKey && geminiKey !== 'MY_GEMINI_API_KEY');
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const hasGroq = Boolean(groqKey && groqKey !== 'MY_GROQ_API_KEY');

  if (!hasGemini && !hasGroq) {
    throw new GeminiConfigError(
      'Clé GEMINI_API_KEY (ou GROQ_API_KEY en secours texte) requise côté serveur pour analyser les PDF de cours.',
      503
    );
  }

  const errors: string[] = [];

  // 1. Primary: Gemini multimodal directly on the PDF bytes
  if (hasGemini) {
    const ai = new GoogleGenAI({
      apiKey: geminiKey!,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    for (const model of PDF_GEMINI_MODELS) {
      // 1a. Standard generateContent with inlineData PDF (most reliable in production)
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType: 'application/pdf',
                    data: params.pdfBase64,
                  },
                },
                { text: params.userPrompt },
              ],
            },
          ],
          config: {
            systemInstruction: params.systemInstruction,
            temperature: params.temperature ?? 0.2,
            responseMimeType: 'application/json',
          },
        });

        const text = res.text?.trim();
        if (text) {
          return { text, model };
        }
        errors.push(`[generateContent/${model}] Réponse vide`);
      } catch (err) {
        errors.push(
          `[generateContent/${model}] ${err instanceof Error ? err.message : String(err)}`
        );
      }

      // 1b. Secondary fallback: Interactions API (@google/genai v2+)
      try {
        const interaction = await ai.interactions.create({
          model,
          system_instruction: params.systemInstruction,
          input: [
            {
              type: 'document',
              mime_type: 'application/pdf',
              data: params.pdfBase64,
            },
            {
              type: 'text',
              text: params.userPrompt,
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
          },
          store: false,
        } as never);

        const text = interaction.output_text?.trim();
        if (text) {
          return { text, model };
        }
        errors.push(`[interactions/${model}] Réponse vide`);
      } catch (err) {
        errors.push(
          `[interactions/${model}] ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  } else {
    errors.push('GEMINI_API_KEY absente côté serveur');
  }

  // 2. Failover: Extract raw text from PDF via unpdf -> structure via Groq JSON API
  if (hasGroq) {
    try {
      const { pages } = await extractPdfTextPages(params.pdfBuffer);
      const excerpt = params.buildGroqTextContext
        ? params.buildGroqTextContext(pages)
        : buildTextExcerptForPlan(pages);
      if (excerpt.trim().length > 40) {
        return await callGroqJson({
          systemInstruction: params.systemInstruction,
          userPrompt: `${params.userPrompt}\n\n=== TEXTE EXTRAIT DU PDF (MODE SECOURS GROQ) ===\n${excerpt}`,
          temperature: params.temperature ?? 0.2,
        });
      }
      errors.push('[unpdf/groq] Aucun texte exploitable extrait du PDF (PDF scanné ?)');
    } catch (groqErr) {
      errors.push(groqErr instanceof Error ? groqErr.message : String(groqErr));
    }
  }

  const conciseErrors = errors
    .slice(0, 4)
    .map((e) => (e.length > 180 ? `${e.slice(0, 180)}…` : e))
    .join(' | ');

  throw new GeminiConfigError(
    `L'analyse IA du PDF a échoué (Gemini & secours Groq) : ${conciseErrors || 'Erreur IA inconnue'}`,
    502
  );
}

function normalizeLevel(raw: unknown): CourseLevel {
  const v = String(raw ?? '').toLowerCase();
  if (v.includes('avanc')) return 'Avancé';
  if (v.includes('interm')) return 'Intermédiaire';
  return 'Débutant';
}

function normalizeComparisonTone(raw: unknown): ComparisonTone {
  const v = String(raw ?? '').toLowerCase();
  if (v === 'danger' || v === 'red' || v === 'obsolete') return 'danger';
  if (v === 'success' || v === 'green' || v === 'modern') return 'success';
  if (v === 'orange' || v === 'accent') return 'orange';
  return 'neutral';
}

function normalizeZoneTone(raw: unknown): ZoneTone {
  const v = String(raw ?? '').toLowerCase();
  if (v === 'green' || v === 'vert') return 'green';
  if (v === 'orange' || v === 'amber') return 'orange';
  if (v === 'red' || v === 'rouge' || v === 'danger') return 'red';
  return 'neutral';
}

function normalizeCalloutTone(raw: unknown): CalloutTone {
  const v = String(raw ?? '').toLowerCase();
  if (v === 'warning' || v === 'amber') return 'warning';
  if (v === 'accent' || v === 'orange') return 'accent';
  if (v === 'dark' || v === 'black') return 'dark';
  return 'info';
}

function normalizeAtelierTone(raw: unknown, index: number): AtelierSignalTone {
  const v = String(raw ?? '').toLowerCase();
  if (v === 'dark' || v === 'orange' || v === 'green' || v === 'amber') return v;
  const defaults: AtelierSignalTone[] = ['dark', 'orange', 'green', 'amber'];
  return defaults[index % defaults.length];
}

function sanitizeContentBlocks(rawBlocks: unknown): LessonContentBlock[] {
  if (!Array.isArray(rawBlocks)) return [];
  const result: LessonContentBlock[] = [];

  for (const item of rawBlocks) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, unknown>;
    const type = String(b.type ?? '').trim();

    if (type === 'markdown') {
      const content = String(b.content ?? '').trim();
      if (!content) continue;
      result.push({
        type: 'markdown',
        title: typeof b.title === 'string' && b.title.trim() ? b.title.trim() : undefined,
        content,
      });
    } else if (type === 'code') {
      const code = String(b.code ?? '').trim();
      if (!code) continue;
      result.push({
        type: 'code',
        title: typeof b.title === 'string' && b.title.trim() ? b.title.trim() : undefined,
        language: String(b.language ?? 'text').trim() || 'text',
        code,
      });
    } else if (type === 'table') {
      const headers = Array.isArray(b.headers)
        ? b.headers.map((h) => String(h ?? '').trim()).filter(Boolean)
        : [];
      const rows = Array.isArray(b.rows)
        ? b.rows
            .filter((r): r is unknown[] => Array.isArray(r))
            .map((r) => r.map((cell) => String(cell ?? '').trim()))
            .filter((r) => r.some(Boolean))
        : [];
      if (headers.length === 0 || rows.length === 0) continue;
      result.push({
        type: 'table',
        title: typeof b.title === 'string' && b.title.trim() ? b.title.trim() : undefined,
        headers,
        rows,
      });
    } else if (type === 'comparison') {
      const left = (b.left ?? {}) as Record<string, unknown>;
      const right = (b.right ?? {}) as Record<string, unknown>;
      const leftItems = Array.isArray(left.items)
        ? left.items.map((x) => String(x ?? '').trim()).filter(Boolean)
        : [];
      const rightItems = Array.isArray(right.items)
        ? right.items.map((x) => String(x ?? '').trim()).filter(Boolean)
        : [];
      if (leftItems.length === 0 && rightItems.length === 0) continue;
      result.push({
        type: 'comparison',
        title: typeof b.title === 'string' && b.title.trim() ? b.title.trim() : undefined,
        left: {
          title: String(left.title ?? 'Colonne 1').trim(),
          tone: normalizeComparisonTone(left.tone),
          items: leftItems,
        },
        right: {
          title: String(right.title ?? 'Colonne 2').trim(),
          tone: normalizeComparisonTone(right.tone),
          items: rightItems,
        },
      });
    } else if (type === 'zones') {
      const cards = Array.isArray(b.cards)
        ? b.cards
            .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
            .map((c) => ({
              title: String(c.title ?? '').trim(),
              tone: normalizeZoneTone(c.tone),
              body: String(c.body ?? '').trim(),
            }))
            .filter((c) => c.title && c.body)
        : [];
      if (cards.length === 0) continue;
      result.push({
        type: 'zones',
        title: typeof b.title === 'string' && b.title.trim() ? b.title.trim() : undefined,
        cards,
      });
    } else if (type === 'callout') {
      const body = String(b.body ?? '').trim();
      if (!body) continue;
      result.push({
        type: 'callout',
        title: String(b.title ?? 'Note importante').trim(),
        tone: normalizeCalloutTone(b.tone),
        body,
      });
    } else if (type === 'live_coding_atelier') {
      const steps = Array.isArray(b.steps)
        ? b.steps
            .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
            .map((s, idx) => ({
              number: Number(s.number) || idx + 1,
              label: String(s.label ?? `Étape ${idx + 1}`).trim(),
              tone: normalizeAtelierTone(s.tone, idx),
              content: String(s.content ?? '').trim(),
            }))
            .filter((s) => s.content)
        : [];
      if (steps.length === 0) continue;
      result.push({
        type: 'live_coding_atelier',
        title: String(b.title ?? 'Atelier Live-Coding').trim(),
        duration: typeof b.duration === 'string' && b.duration.trim() ? b.duration.trim() : undefined,
        fileTarget:
          typeof b.fileTarget === 'string' && b.fileTarget.trim() ? b.fileTarget.trim() : undefined,
        steps,
      });
    } else if (type === 'checklist') {
      const columns = Array.isArray(b.columns)
        ? b.columns
            .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
            .map((c) => ({
              title: String(c.title ?? 'Contrôle').trim(),
              items: Array.isArray(c.items)
                ? c.items.map((x) => String(x ?? '').trim()).filter(Boolean)
                : [],
            }))
            .filter((c) => c.items.length > 0)
        : [];
      if (columns.length === 0) continue;
      result.push({
        type: 'checklist',
        title: String(b.title ?? 'Checklist de validation').trim(),
        columns,
      });
    } else if (type === 'spaced_repetition') {
      const rows = Array.isArray(b.rows)
        ? b.rows
            .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
            .map((r) => ({
              due: String(r.due ?? '').trim(),
              challenge: String(r.challenge ?? '').trim(),
              duration: String(r.duration ?? '5 min').trim(),
            }))
            .filter((r) => r.due && r.challenge)
        : [];
      if (rows.length === 0) continue;
      result.push({
        type: 'spaced_repetition',
        title: String(b.title ?? 'Plan de répétition espacée').trim(),
        rows,
      });
    } else if (type === 'image') {
      const url = String(b.url ?? '').trim();
      if (!url) continue;
      const layout =
        b.layout === 'compact' || b.layout === 'centered' || b.layout === 'full'
          ? b.layout
          : 'full';
      result.push({
        type: 'image',
        title: typeof b.title === 'string' && b.title.trim() ? b.title.trim() : undefined,
        url,
        alt: typeof b.alt === 'string' && b.alt.trim() ? b.alt.trim() : undefined,
        caption: typeof b.caption === 'string' && b.caption.trim() ? b.caption.trim() : undefined,
        layout,
      });
    } else if (type === 'story_scenario') {
      const title = String(b.title ?? 'Mise en situation').trim();
      const context = String(b.context ?? '').trim();
      const question = String(b.question ?? '').trim();
      const choices = Array.isArray(b.choices)
        ? b.choices
            .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
            .map((c, idx) => ({
              id: String(c.id ?? `sc_${idx + 1}`).trim() || `sc_${idx + 1}`,
              label: String(c.label ?? '').trim(),
              outcome: String(c.outcome ?? '').trim(),
              isRecommended: Boolean(c.isRecommended),
            }))
            .filter((c) => c.label && c.outcome)
        : [];
      if (!context || !question || choices.length < 2) continue;
      result.push({
        type: 'story_scenario',
        title,
        character:
          typeof b.character === 'string' && b.character.trim()
            ? b.character.trim()
            : undefined,
        context,
        question,
        choices,
      });
    } else if (type === 'flashcards_deck') {
      const title = String(b.title ?? 'Flashcards éclair').trim();
      const cards = Array.isArray(b.cards)
        ? b.cards
            .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
            .map((c, idx) => ({
              id: String(c.id ?? `fc_${idx + 1}`).trim() || `fc_${idx + 1}`,
              front: String(c.front ?? '').trim(),
              back: String(c.back ?? '').trim(),
              example:
                typeof c.example === 'string' && c.example.trim()
                  ? c.example.trim()
                  : undefined,
            }))
            .filter((c) => c.front && c.back)
        : [];
      if (cards.length === 0) continue;
      result.push({
        type: 'flashcards_deck',
        title,
        cards,
      });
    } else if (type === 'spot_the_bug') {
      const code = String(b.code ?? '').trim();
      const explanation = String(b.explanation ?? '').trim();
      if (!code || !explanation) continue;
      const lineCount = Math.max(1, code.split('\n').length);
      const rawBugLine = Number(b.bugLine);
      const bugLine = Number.isFinite(rawBugLine)
        ? Math.min(lineCount, Math.max(1, Math.round(rawBugLine)))
        : 1;
      result.push({
        type: 'spot_the_bug',
        title: String(b.title ?? 'Trouve le bug').trim(),
        language: String(b.language ?? 'Code').trim(),
        prompt: String(b.prompt ?? 'Clique sur la ligne qui contient une erreur.').trim(),
        code,
        bugLine,
        hint: typeof b.hint === 'string' && b.hint.trim() ? b.hint.trim() : undefined,
        explanation,
        fixedLine:
          typeof b.fixedLine === 'string' && b.fixedLine.trim()
            ? b.fixedLine.trim()
            : undefined,
      });
    } else if (type === 'micro_check') {
      const question = String(b.question ?? '').trim();
      const explanation = String(b.explanation ?? '').trim();
      const options = Array.isArray(b.options)
        ? b.options
            .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === 'object'))
            .map((o, idx) => ({
              id: String(o.id ?? `opt_${idx + 1}`).trim() || `opt_${idx + 1}`,
              text: String(o.text ?? '').trim(),
            }))
            .filter((o) => o.text)
        : [];
      if (!question || !explanation || options.length < 2) continue;
      const rawCorrectId = String(b.correctOptionId ?? '').trim();
      const correctOptionId = options.some((o) => o.id === rawCorrectId)
        ? rawCorrectId
        : options[0].id;
      result.push({
        type: 'micro_check',
        title: typeof b.title === 'string' && b.title.trim() ? b.title.trim() : undefined,
        question,
        options,
        correctOptionId,
        explanation,
      });
    }
  }

  return result;
}

function blocksToFallbackMarkdown(blocks: LessonContentBlock[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    switch (b.type) {
      case 'markdown':
        if (b.title) parts.push(`## ${b.title}`);
        parts.push(b.content);
        break;
      case 'code':
        if (b.title) parts.push(`### ${b.title}`);
        parts.push(`\`\`\`${b.language.toLowerCase()}\n${b.code}\n\`\`\``);
        break;
      case 'table': {
        if (b.title) parts.push(`### ${b.title}`);
        const header = `| ${b.headers.join(' | ')} |`;
        const sep = `| ${b.headers.map(() => '---').join(' | ')} |`;
        const rows = b.rows.map((r) => `| ${r.join(' | ')} |`).join('\n');
        parts.push(`${header}\n${sep}\n${rows}`);
        break;
      }
      case 'comparison':
        if (b.title) parts.push(`### ${b.title}`);
        parts.push(
          `**${b.left.title}**\n${b.left.items.map((x) => `- ${x}`).join('\n')}\n\n**${b.right.title}**\n${b.right.items.map((x) => `- ${x}`).join('\n')}`
        );
        break;
      case 'zones':
        if (b.title) parts.push(`### ${b.title}`);
        parts.push(b.cards.map((c) => `- **${c.title}** : ${c.body}`).join('\n'));
        break;
      case 'callout':
        parts.push(`> **${b.title}** — ${b.body}`);
        break;
      case 'live_coding_atelier':
        parts.push(
          `### ${b.title}${b.duration ? ` (${b.duration})` : ''}\n` +
            b.steps.map((s) => `- **${s.number} · ${s.label}** : ${s.content}`).join('\n')
        );
        break;
      case 'checklist':
        parts.push(
          `### ${b.title}\n` +
            b.columns
              .map((col) => `**${col.title}**\n${col.items.map((i) => `- [ ] ${i}`).join('\n')}`)
              .join('\n\n')
        );
        break;
      case 'spaced_repetition':
        parts.push(
          `### ${b.title}\n` +
            b.rows.map((r) => `- **${r.due}** (${r.duration}) : ${r.challenge}`).join('\n')
        );
        break;
      case 'image':
        parts.push(
          `![${b.alt || b.title || 'Illustration'}](${b.url})${b.caption ? `\n*${b.caption}*` : ''}`
        );
        break;
      case 'story_scenario':
        parts.push(
          `### ${b.title}\n> ${b.context}\n\n**${b.question}**\n` +
            b.choices.map((c) => `- **${c.label}** : ${c.outcome}`).join('\n')
        );
        break;
      case 'flashcards_deck':
        parts.push(
          `### ${b.title}\n` +
            b.cards.map((c) => `- **${c.front}** → ${c.back}`).join('\n')
        );
        break;
      case 'spot_the_bug':
        parts.push(
          `### ${b.title}\n${b.prompt}\n\`\`\`${b.language.toLowerCase()}\n${b.code}\n\`\`\`\n> Ligne ${b.bugLine} : ${b.explanation}`
        );
        break;
      case 'micro_check':
        parts.push(
          `### ${b.title || 'Check-in express'}\n**${b.question}**\n` +
            b.options.map((o) => `- ${o.text}`).join('\n') +
            `\n\n> ${b.explanation}`
        );
        break;
    }
  }
  return parts.join('\n\n').trim();
}

/**
 * Step 1: Analyze the PDF table of contents, metadata, and chapter boundaries.
 */
export async function analyzePdfCoursePlan(params: {
  pdfBuffer: Buffer;
  originalFileName: string;
}): Promise<{ plan: PdfCoursePlan; modelUsed: string }> {
  const pdfBase64 = params.pdfBuffer.toString('base64');

  const systemInstruction = `Tu es l'architecte pédagogique de Learnity LMS.
Tu analyses un PDF de cours (manuel Learnity, polycopié ou support technique) pour en extraire fidèlement le plan structuré en JSON strict.
Règles :
- Conserve EXACTEMENT les titres, l'ordre et la structure du PDF (ex: M00, CH1, CH2, ..., CH6).
- Repère si chaque chapitre contient un Atelier Live-Coding, un Audit IA / exercice, ou un Quiz / Bilan final.
- Réponds UNIQUEMENT avec un objet JSON valide, sans texte hors JSON.`;

  const userPrompt = `Analyse intégralement ce PDF (${params.originalFileName}) et renvoie un objet JSON avec cette structure exacte :
{
  "title": "Titre principal du cours (fidèle au PDF)",
  "subtitle": "Sous-titre pédagogique clair en 1-2 phrases",
  "domain": "Un domaine parmi : Développement web, Programmation, IA, Data & IA, Web design, Bases de données, Réseaux, E-commerce",
  "technology": "Technologie principale (ex: HTML & CSS, JavaScript, Python, SQL, React, TypeScript...)",
  "level": "Débutant | Intermédiaire | Avancé",
  "prerequisites": "Prérequis résumés en 1 phrase (ex: Aucun prérequis, un ordinateur avec VS Code)",
  "objectives": ["Objectif 1", "Objectif 2", "Objectif 3", "Objectif 4"],
  "tags": ["Tag1", "Tag2", "Tag3", "Tag4"],
  "totalDuration": "Durée estimée lisible (ex: 3 h 30)",
  "totalPages": 14,
  "detectedQuizCount": 1,
  "detectedAtelierCount": 5,
  "detectedAuditCount": 5,
  "chapters": [
    {
      "order": 1,
      "code": "M00 ou CH1...",
      "title": "Titre exact du chapitre",
      "description": "Résumé d'une phrase du chapitre",
      "pageStart": 2,
      "pageEnd": 2,
      "hasAtelier": false,
      "hasAuditIa": false,
      "isQuizOrSummary": false
    }
  ]
}`;

  const { text, model } = await callGeminiWithPdf({
    pdfBuffer: params.pdfBuffer,
    pdfBase64,
    systemInstruction,
    userPrompt,
    temperature: 0.15,
    buildGroqTextContext: (pages) => buildTextExcerptForPlan(pages),
  });

  const parsed = parseJsonSafe<Partial<PdfCoursePlan>>(text);
  const rawChapters = Array.isArray(parsed.chapters) ? parsed.chapters : [];

  const chapters: PdfPlanChapter[] = rawChapters.map((ch, idx) => ({
    order: Number(ch.order) || idx + 1,
    code: String(ch.code ?? `CH${idx + 1}`).trim(),
    title: String(ch.title ?? `Chapitre ${idx + 1}`).trim(),
    description: String(ch.description ?? '').trim(),
    pageStart: Math.max(1, Number(ch.pageStart) || idx + 1),
    pageEnd: Math.max(1, Number(ch.pageEnd) || Number(ch.pageStart) || idx + 1),
    hasAtelier: Boolean(ch.hasAtelier),
    hasAuditIa: Boolean(ch.hasAuditIa),
    isQuizOrSummary: Boolean(ch.isQuizOrSummary),
  }));

  if (chapters.length === 0) {
    throw new Error("Aucun chapitre n'a pu être détecté dans ce PDF.");
  }

  const plan: PdfCoursePlan = {
    title:
      String(parsed.title ?? '').trim() ||
      params.originalFileName.replace(/\.pdf$/i, ''),
    subtitle:
      String(parsed.subtitle ?? '').trim() ||
      'Cours structuré automatiquement depuis un support PDF Learnity.',
    domain: String(parsed.domain ?? 'Développement web').trim(),
    technology: String(parsed.technology ?? 'HTML & CSS').trim(),
    level: normalizeLevel(parsed.level),
    prerequisites:
      String(parsed.prerequisites ?? '').trim() ||
      'Aucun prérequis particulier.',
    objectives: Array.isArray(parsed.objectives)
      ? parsed.objectives.map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 6)
      : ['Maîtriser les notions clés présentées dans le support PDF.'],
    tags: Array.isArray(parsed.tags)
      ? parsed.tags.map((x) => String(x ?? '').trim()).filter(Boolean).slice(0, 6)
      : ['PDF', 'Cours structuré'],
    totalDuration: String(parsed.totalDuration ?? '2 h 30').trim(),
    totalPages: Math.max(1, Number(parsed.totalPages) || chapters[chapters.length - 1].pageEnd),
    chapters,
    detectedQuizCount:
      Number(parsed.detectedQuizCount) || chapters.filter((c) => c.isQuizOrSummary).length,
    detectedAtelierCount:
      Number(parsed.detectedAtelierCount) || chapters.filter((c) => c.hasAtelier).length,
    detectedAuditCount:
      Number(parsed.detectedAuditCount) || chapters.filter((c) => c.hasAuditIa).length,
  };

  return { plan, modelUsed: model };
}

/**
 * Step 2: Extract full structured pedagogical blocks, exercises (with reconciled answer keys),
 * and quizzes from the PDF in chapter batches to avoid output token truncation.
 */
export async function extractPdfCourseContent(params: {
  pdfBuffer: Buffer;
  plan: PdfCoursePlan;
  splitMode: PdfSplitMode;
}): Promise<ExtractedPdfCourseResult> {
  const pdfBase64 = params.pdfBuffer.toString('base64');
  const BATCH_SIZE = 2;
  const allChapters: ExtractedChapterPayload[] = [];
  let modelUsed: string = FREE_GEMINI_MODEL;

  const systemInstruction = `Tu es l'ingénieur pédagogique de Learnity LMS.
Tu convertis des chapitres d'un PDF de cours en contenu structuré ultra-fidèle au document original, prêt à être affiché dans le lecteur interactif Learnity.

RÈGLES DE FIDÉLITÉ STRICTES :
1. Ne résume PAS de façon paresseuse : conserve TOUS les exemples de code, TOUS les tableaux, TOUTES les comparaisons (ex: Édition 2013 vs Standards 2026), TOUTES les étapes des Ateliers Live-Coding, TOUS les Audits IA et TOUTES les questions de Quiz présents dans les pages demandées.
2. RÉCONCILIATION DES CORRIGÉS : Si un chapitre contient un "Audit IA" (ex: Audit IA #01, #02...) ou un exercice dont le corrigé est situé sur une autre page du PDF (ex: page "Corrigés Expliqués"), va lire ce corrigé dans le PDF et place-le DIRECTEMENT dans exercise.solutionCode de la leçon concernée !
3. TYPES DE BLOCS PÉDAGOGIQUES DISPONIBLES dans contentBlocks :
   - { "type": "markdown", "title"?: "...", "content": "Texte markdown avec **gras**, \`code\`, listes..." }
   - { "type": "code", "title": "TITRE DU BLOC (ex: INDEX.HTML · SQUELETTE HTML5 2026)", "language": "html|css|js|ts|text", "code": "..." }
   - { "type": "table", "title": "...", "headers": ["Col 1", "Col 2"], "rows": [["val1", "val2"]] }
   - { "type": "comparison", "title"?: "...", "left": { "title": "...", "tone": "danger|neutral|orange|success", "items": ["..."] }, "right": { "title": "...", "tone": "success|neutral|orange|danger", "items": ["..."] } }
   - { "type": "zones", "title": "...", "cards": [{ "title": "Zone Verte · Tuteur", "tone": "green|orange|red|neutral", "body": "..." }] }
   - { "type": "callout", "title": "...", "tone": "info|warning|accent|dark", "body": "..." }
   - { "type": "live_coding_atelier", "title": "ATELIER LIVE-CODING 01 · ...", "duration": "10 min", "fileTarget": "index.html", "steps": [{ "number": 1, "label": "EXPLIQUER À L'ORAL", "tone": "dark", "content": "..." }, { "number": 2, "label": "DIRECTION VS CODE", "tone": "orange", "content": "..." }, { "number": 3, "label": "PAUSE ÉTUDIANT", "tone": "green", "content": "..." }, { "number": 4, "label": "BRIQUE PROJET", "tone": "amber", "content": "..." }] }
   - { "type": "checklist", "title": "...", "columns": [{ "title": "Contrôle HTML5", "items": ["..."] }] }
   - { "type": "spaced_repetition", "title": "...", "rows": [{ "due": "J+1", "challenge": "...", "duration": "5 min" }] }
   - { "type": "story_scenario", "title": "Mission terrain : ...", "character"?: "Prénom · Rôle", "context": "Scénario réel court (2-3 phrases) ancré dans le sujet du chapitre", "question": "Question de décision", "choices": [{ "id": "c1", "label": "Choix 1", "outcome": "Conséquence pédagogique", "isRecommended": true }, { "id": "c2", "label": "Choix 2", "outcome": "Pourquoi c'est risqué", "isRecommended": false }] }
   - { "type": "micro_check", "title": "Check-in express", "question": "Question rapide de compréhension", "options": [{ "id": "o1", "text": "Option 1" }, { "id": "o2", "text": "Option 2" }, { "id": "o3", "text": "Option 3" }], "correctOptionId": "o1", "explanation": "Explication courte" }
   - { "type": "spot_the_bug", "title": "Trouve le bug", "language": "HTML|CSS|JavaScript|TypeScript|Python|SQL", "prompt": "Consigne courte", "code": "5 à 8 lignes de code dont 1 ligne buggée", "bugLine": 3, "hint": "Indice progressif", "explanation": "Explication du bug", "fixedLine": "Ligne corrigée" }
   - { "type": "flashcards_deck", "title": "Flashcards éclair", "cards": [{ "id": "fc1", "front": "Question ou notion clé", "back": "Réponse courte", "example"?: "Exemple bref" }] }
4. STORYTELLING & FORMATS INTERACTIFS AUTOMATIQUES (sans jamais supprimer le contenu original du PDF) :
   - Sur chaque leçon théorique principale, enrichis la pédagogie autour du contenu fidèle du PDF en ajoutant :
     * En ouverture : 1 bloc "story_scenario" réaliste (problème concret, mission ou situation terrain liée exactement aux notions du chapitre).
     * Au milieu : 1 bloc "spot_the_bug" (si le chapitre contient du code) OU 1 bloc "micro_check" (sinon) pour réveiller l'attention.
     * En fin de leçon : 1 bloc "flashcards_deck" de 3 cartes synthétisant les définitions ou réflexes clés du chapitre.
5. DÉCOUPAGE DES LEÇONS (${params.splitMode === 'two_lessons' ? '2 LEÇONS PAR CHAPITRE QUAND UN ATELIER OU AUDIT EXISTE' : '1 LEÇON COMPLÈTE PAR CHAPITRE'}) :
   ${
     params.splitMode === 'two_lessons'
       ? `- Si le chapitre a du cours théorique ET un Atelier Live-Coding / Audit IA : crée 2 leçons dans ce chapitre :
     * Leçon 1 (type "Texte") : le cours théorique complet (markdown, comparison, table, code, callout, keyTakeaway).
     * Leçon 2 (type "Texte") : "Atelier Live-Coding & Audit IA" contenant le bloc "live_coding_atelier" complet + le champ "exercise" rempli avec l'Audit IA (prompt, hint, solutionCode récupéré depuis les corrigés du PDF).
   - Si le chapitre est un module d'intro/méthode sans atelier (ex: M00) : crée 1 leçon riche (inclut aussi le tableau 2013 vs 2026 de la page 1 si pertinent).
   - Si le chapitre est un chapitre Bilan/Quiz (ex: CH6) : crée 1 leçon "Texte" (Checklist de validation + Plan de répétition espacée + Prochaine étape) ET remplis "quizTitle" + "quizQuestions" avec de vraies questions QCM (4 choix plausibles A/B/C/D dont 1 bonne réponse exacte issue des corrigés du PDF, avec explication claire).`
       : `- Crée 1 leçon complète par chapitre combinant théorie, atelier Live-Coding et Audit IA (avec corrigé réconcilié dans exercise). Si le chapitre contient un Quiz de validation, remplis aussi "quizTitle" et "quizQuestions".`
   }
5. Réponds UNIQUEMENT avec un objet JSON valide.`;

  const extractBatch = async (
    batch: PdfPlanChapter[],
    attempt = 1
  ): Promise<void> => {
    const batchSpec = batch
      .map(
        (ch) =>
          `- Chapitre ${ch.order} (${ch.code}) : "${ch.title}" (pages ${ch.pageStart} à ${ch.pageEnd}) | hasAtelier=${ch.hasAtelier} | hasAuditIa=${ch.hasAuditIa} | isQuizOrSummary=${ch.isQuizOrSummary}`
      )
      .join('\n');

    const retryReminder =
      attempt > 1
        ? '\n\nATTENTION : La tentative précédente contenait un JSON invalide. Vérifie strictement : guillemets doubles partout, aucune virgule finale avant } ou ], aucun commentaire, retours à la ligne échappés (\\n) dans les chaînes.'
        : '';

    const userPrompt = `Cours : "${params.plan.title}" (${params.plan.technology}, niveau ${params.plan.level}).
Extrais UNIQUEMENT les chapitres suivants du PDF avec une fidélité maximale :
${batchSpec}

Renvoie un JSON strict de la forme :
{
  "chapters": [
    {
      "order": 1,
      "title": "Titre du chapitre",
      "description": "Description courte",
      "lessons": [
        {
          "title": "Titre de la leçon",
          "type": "Texte",
          "duration": "12 min",
          "summary": "Résumé clair de 1-2 phrases",
          "contentBlocks": [ ... ],
          "codeLanguage": "html",
          "codeSnippet": "Optionnel : extrait de code principal uniquement si non déjà dans contentBlocks",
          "keyTakeaway": "Point clé essentiel à retenir",
          "exercise": {
            "prompt": "Question complète de l'Audit IA ou de l'exercice",
            "hint": "Indice utile sans dévoiler toute la réponse",
            "solutionCode": "Corrigé complet et expliqué (récupéré depuis la page Corrigés du PDF si présent)"
          }
        }
      ],
      "quizTitle": "Optionnel : uniquement si ce chapitre contient un Quiz dans le PDF",
      "quizQuestions": [
        {
          "prompt": "Question du quiz",
          "type": "single",
          "choices": [
            { "id": "a", "label": "A", "text": "Choix A" },
            { "id": "b", "label": "B", "text": "Choix B" },
            { "id": "c", "label": "C", "text": "Choix C" },
            { "id": "d", "label": "D", "text": "Choix D" }
          ],
          "correctChoiceIds": ["a"],
          "explanation": "Explication issue du corrigé du PDF",
          "hint": "Indice court"
        }
      ]
    }
  ]
}${retryReminder}`;

    const { text, model } = await callGeminiWithPdf({
      pdfBuffer: params.pdfBuffer,
      pdfBase64,
      systemInstruction,
      userPrompt,
      temperature: attempt > 1 ? 0.05 : 0.2,
      buildGroqTextContext: (pages) =>
        buildTextExcerptForBatch(
          pages,
          batch.map((ch) => ({ start: ch.pageStart, end: ch.pageEnd }))
        ),
    });
    modelUsed = model;

    let parsed: { chapters?: unknown[] };
    try {
      parsed = parseJsonSafe<{ chapters?: unknown[] }>(text);
    } catch (parseErr) {
      if (batch.length > 1) {
        // Split the batch into single chapters and retry each independently
        for (const singleCh of batch) {
          await extractBatch([singleCh], 2);
        }
        return;
      }
      if (attempt < 2) {
        await extractBatch(batch, attempt + 1);
        return;
      }
      throw new Error(
        `JSON IA invalide pour le chapitre "${batch[0]?.title ?? '?'}" : ${
          parseErr instanceof Error ? parseErr.message : String(parseErr)
        }`
      );
    }
    const extractedList = Array.isArray(parsed.chapters) ? parsed.chapters : [];

    for (let idx = 0; idx < batch.length; idx++) {
      const planCh = batch[idx];
      const rawCh = (extractedList[idx] ?? {}) as Record<string, unknown>;
      const rawLessons = Array.isArray(rawCh.lessons) ? rawCh.lessons : [];

      const lessons: ExtractedLessonPayload[] = rawLessons
        .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
        .map((l, lIdx) => {
          const contentBlocks = sanitizeContentBlocks(l.contentBlocks);
          const rawMd = typeof l.contentMarkdown === 'string' ? l.contentMarkdown.trim() : '';
          const fallbackMd = rawMd || blocksToFallbackMarkdown(contentBlocks);

          const rawEx =
            l.exercise && typeof l.exercise === 'object'
              ? (l.exercise as Record<string, unknown>)
              : null;
          const exercise: LessonExercise | undefined =
            rawEx && String(rawEx.prompt ?? '').trim()
              ? {
                  prompt: String(rawEx.prompt ?? '').trim(),
                  hint:
                    String(rawEx.hint ?? '').trim() ||
                    'Relis attentivement les bonnes pratiques du chapitre avant de vérifier le corrigé.',
                  solutionCode: String(rawEx.solutionCode ?? '').trim(),
                }
              : undefined;

          return {
            title: String(l.title ?? `${planCh.title} — Partie ${lIdx + 1}`).trim(),
            type: 'Texte' as const,
            duration: String(l.duration ?? '12 min').trim(),
            summary: String(l.summary ?? planCh.description ?? '').trim(),
            contentMarkdown: fallbackMd,
            contentBlocks,
            codeLanguage:
              typeof l.codeLanguage === 'string' && l.codeLanguage.trim()
                ? l.codeLanguage.trim()
                : undefined,
            codeSnippet:
              typeof l.codeSnippet === 'string' && l.codeSnippet.trim()
                ? l.codeSnippet.trim()
                : undefined,
            keyTakeaway:
              typeof l.keyTakeaway === 'string' && l.keyTakeaway.trim()
                ? l.keyTakeaway.trim()
                : undefined,
            exercise,
          };
        });

      // Fallback lesson if Gemini returned empty lessons for a chapter
      if (lessons.length === 0) {
        lessons.push({
          title: planCh.title,
          type: 'Texte',
          duration: '12 min',
          summary: planCh.description || 'Contenu extrait du support PDF.',
          contentMarkdown: planCh.description || 'Contenu à compléter depuis le PDF joint.',
          contentBlocks: [
            {
              type: 'markdown',
              content: planCh.description || 'Contenu à compléter depuis le PDF joint.',
            },
          ],
        });
      }

      const rawQuestions = Array.isArray(rawCh.quizQuestions) ? rawCh.quizQuestions : [];
      const quizQuestions: ExtractedQuizQuestionPayload[] = rawQuestions
        .filter((q): q is Record<string, unknown> => Boolean(q && typeof q === 'object'))
        .map((q) => {
          const choices: QuizChoice[] = Array.isArray(q.choices)
            ? q.choices
                .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
                .map((c, cIdx) => {
                  const letter = ['A', 'B', 'C', 'D'][cIdx] ?? String(cIdx + 1);
                  return {
                    id: String(c.id ?? letter.toLowerCase()).trim(),
                    label: String(c.label ?? letter).trim(),
                    text: String(c.text ?? '').trim(),
                  };
                })
                .filter((c) => c.text)
            : [];

          const validIds = new Set(choices.map((c) => c.id));
          const correctChoiceIds = Array.isArray(q.correctChoiceIds)
            ? q.correctChoiceIds.map((id) => String(id).trim()).filter((id) => validIds.has(id))
            : [];

          const qType: 'single' | 'multiple' | 'boolean' =
            q.type === 'multiple'
              ? 'multiple'
              : q.type === 'boolean'
                ? 'boolean'
                : 'single';

          return {
            prompt: String(q.prompt ?? '').trim(),
            code: typeof q.code === 'string' && q.code.trim() ? q.code.trim() : undefined,
            type: qType,
            choices,
            correctChoiceIds:
              correctChoiceIds.length > 0
                ? correctChoiceIds
                : choices[0]
                  ? [choices[0].id]
                  : [],
            explanation:
              String(q.explanation ?? '').trim() || 'Voir le corrigé du support PDF.',
            hint: typeof q.hint === 'string' && q.hint.trim() ? q.hint.trim() : undefined,
            chapterTitle: planCh.title,
          };
        })
        .filter((q) => q.prompt && q.choices.length >= 2 && q.correctChoiceIds.length > 0);

      allChapters.push({
        order: planCh.order,
        title: String(rawCh.title ?? planCh.title).trim(),
        description: String(rawCh.description ?? planCh.description).trim(),
        lessons,
        quizTitle:
          quizQuestions.length > 0
            ? String(rawCh.quizTitle ?? `Quiz — ${planCh.title}`).trim()
            : undefined,
        quizQuestions: quizQuestions.length > 0 ? quizQuestions : undefined,
      });
    }
  };

  for (let start = 0; start < params.plan.chapters.length; start += BATCH_SIZE) {
    const batch = params.plan.chapters.slice(start, start + BATCH_SIZE);
    await extractBatch(batch);
  }

  return { chapters: allChapters, modelUsed };
}
