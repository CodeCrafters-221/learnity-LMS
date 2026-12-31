import { Type, type FunctionDeclaration } from '@google/genai';

/**
 * Client-side visual tool names exposed to Gemini Live Coach via Function Calling.
 */
export const LIVE_VISUAL_TOOL_NAMES = {
  FOCUS_LESSON_SECTION: 'focus_lesson_section',
  SHOW_DIAGRAM: 'show_diagram',
  SHOW_TABLE: 'show_table',
} as const;

export type LiveVisualToolName =
  (typeof LIVE_VISUAL_TOOL_NAMES)[keyof typeof LIVE_VISUAL_TOOL_NAMES];

export interface FocusLessonSectionArgs {
  sectionId: string;
  highlightText?: string;
}

export interface ShowDiagramArgs {
  title: string;
  mermaidCode: string;
}

export interface ShowTableArgs {
  title: string;
  headers: string[];
  rows: string[][];
}

export type LiveVisualToolCallPayload =
  | {
      name: typeof LIVE_VISUAL_TOOL_NAMES.FOCUS_LESSON_SECTION;
      id?: string;
      args: FocusLessonSectionArgs;
    }
  | {
      name: typeof LIVE_VISUAL_TOOL_NAMES.SHOW_DIAGRAM;
      id?: string;
      args: ShowDiagramArgs;
    }
  | {
      name: typeof LIVE_VISUAL_TOOL_NAMES.SHOW_TABLE;
      id?: string;
      args: ShowTableArgs;
    };

export interface LiveWhiteboardDiagramItem {
  id: string;
  kind: 'diagram';
  title: string;
  mermaidCode: string;
  createdAt: number;
  toolCallId?: string;
}

export interface LiveWhiteboardTableItem {
  id: string;
  kind: 'table';
  title: string;
  headers: string[];
  rows: string[][];
  createdAt: number;
  toolCallId?: string;
}

export type LiveWhiteboardItem =
  | LiveWhiteboardDiagramItem
  | LiveWhiteboardTableItem;

export interface LiveLessonFocusState {
  sectionId: string;
  sectionLabel?: string;
  highlightText?: string;
  updatedAt: number;
  pulseId: number;
  toolCallId?: string;
}

/**
 * Gemini Live Function Calling declarations.
 * Shared between server ephemeral token constraints and client live.connect config.
 */
export const LIVE_VISUAL_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: LIVE_VISUAL_TOOL_NAMES.FOCUS_LESSON_SECTION,
    description:
      "Scrolls the learner's view smoothly to a specific lesson section (using a sectionId listed in the page's [Sections disponibles] map) and optionally highlights a short key passage being explained aloud. Use sparingly — only when moving to a new concept.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        sectionId: {
          type: Type.STRING,
          description:
            'Exact data-section-id from the current page section map (e.g. "lesson-summary", "block-0", "lesson-code-snippet", "lesson-key-takeaway").',
        },
        highlightText: {
          type: Type.STRING,
          description:
            'Optional short verbatim phrase (5 to 140 chars) inside that section to highlight visually while explaining it.',
        },
      },
      required: ['sectionId'],
    },
  },
  {
    name: LIVE_VISUAL_TOOL_NAMES.SHOW_DIAGRAM,
    description:
      'Opens the interactive Whiteboard drawer beside the lesson and renders a clean Mermaid diagram (flowchart, sequenceDiagram, stateDiagram-v2, classDiagram, erDiagram, mindmap) to illustrate a concept visually. Avoid calling more than once per explanation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'Short pedagogical title for the diagram (max 100 chars).',
        },
        mermaidCode: {
          type: Type.STRING,
          description:
            'Valid Mermaid syntax starting with a supported diagram keyword (e.g. "flowchart TD\\n  A[Start] --> B[End]"). Keep labels concise and avoid HTML tags.',
        },
      },
      required: ['title', 'mermaidCode'],
    },
  },
  {
    name: LIVE_VISUAL_TOOL_NAMES.SHOW_TABLE,
    description:
      'Opens the interactive Whiteboard drawer beside the lesson and displays a structured comparison or summary table (e.g. let vs const, operators, complexity). Keep tables compact (max 6 columns, max 12 rows).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'Short pedagogical title for the table (max 100 chars).',
        },
        headers: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Column headers (1 to 8 concise strings).',
        },
        rows: {
          type: Type.ARRAY,
          items: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          description: 'Table rows, each an array of cell strings matching headers length.',
        },
      },
      required: ['title', 'headers', 'rows'],
    },
  },
];

// ---------------------------------------------------------------------------
// Strict validation & sanitization
// ---------------------------------------------------------------------------

const SECTION_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,79}$/;

const ALLOWED_MERMAID_HEADERS = [
  'flowchart',
  'graph',
  'sequencediagram',
  'statediagram',
  'statediagram-v2',
  'classdiagram',
  'erdiagram',
  'pie',
  'mindmap',
  'timeline',
];

const FORBIDDEN_MERMAID_PATTERNS: RegExp[] = [
  /<\s*script\b/i,
  /<\s*iframe\b/i,
  /<\s*object\b/i,
  /<\s*embed\b/i,
  /<\s*foreignobject\b/i,
  /\bjavascript\s*:/i,
  /\bvbscript\s*:/i,
  /\bdata\s*:\s*text\/html/i,
  /\bon[a-z]+\s*=/i,
  /^\s*click\s+/im,
  /%%\{\s*init\s*:/i,
];

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export function validateFocusLessonSectionArgs(
  raw: Record<string, unknown> | undefined
): ValidationResult<FocusLessonSectionArgs> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Arguments manquants pour focus_lesson_section.' };
  }
  const sectionId =
    typeof raw.sectionId === 'string' ? raw.sectionId.trim() : '';
  if (!sectionId || !SECTION_ID_REGEX.test(sectionId)) {
    return {
      ok: false,
      error: 'sectionId invalide (format alphanumérique attendu).',
    };
  }

  let highlightText: string | undefined;
  if (typeof raw.highlightText === 'string') {
    const cleaned = raw.highlightText.replace(/\s+/g, ' ').trim().slice(0, 220);
    if (cleaned.length >= 2) {
      highlightText = cleaned;
    }
  }

  return {
    ok: true,
    value: {
      sectionId,
      ...(highlightText ? { highlightText } : {}),
    },
  };
}

export function validateShowDiagramArgs(
  raw: Record<string, unknown> | undefined
): ValidationResult<ShowDiagramArgs> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Arguments manquants pour show_diagram.' };
  }

  const title =
    typeof raw.title === 'string'
      ? raw.title.replace(/\s+/g, ' ').trim().slice(0, 120)
      : '';
  if (!title) {
    return { ok: false, error: 'Titre du diagramme requis.' };
  }

  let mermaidCode =
    typeof raw.mermaidCode === 'string' ? raw.mermaidCode.trim() : '';
  // Strip accidental markdown fences if the model wrapped the code
  mermaidCode = mermaidCode
    .replace(/^```(?:mermaid)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!mermaidCode) {
    return { ok: false, error: 'Code Mermaid vide.' };
  }
  if (mermaidCode.length > 4000) {
    return {
      ok: false,
      error: 'Code Mermaid trop volumineux (limite 4000 caractères).',
    };
  }

  const lines = mermaidCode
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('%%'));

  if (lines.length === 0 || lines.length > 80) {
    return {
      ok: false,
      error: 'Nombre de lignes Mermaid hors limites (1 à 80).',
    };
  }

  const firstToken = lines[0].split(/\s+/)[0]?.toLowerCase() ?? '';
  if (!ALLOWED_MERMAID_HEADERS.includes(firstToken)) {
    return {
      ok: false,
      error: `Type de diagramme Mermaid non autorisé: "${firstToken}".`,
    };
  }

  for (const pattern of FORBIDDEN_MERMAID_PATTERNS) {
    if (pattern.test(mermaidCode)) {
      return {
        ok: false,
        error: 'Contenu Mermaid bloqué par la politique de sécurité.',
      };
    }
  }

  return {
    ok: true,
    value: { title, mermaidCode },
  };
}

export function validateShowTableArgs(
  raw: Record<string, unknown> | undefined
): ValidationResult<ShowTableArgs> {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Arguments manquants pour show_table.' };
  }

  const title =
    typeof raw.title === 'string'
      ? raw.title.replace(/\s+/g, ' ').trim().slice(0, 120)
      : '';
  if (!title) {
    return { ok: false, error: 'Titre du tableau requis.' };
  }

  if (!Array.isArray(raw.headers) || raw.headers.length === 0) {
    return { ok: false, error: 'En-têtes de tableau requis (1 à 8 colonnes).' };
  }

  const headers = raw.headers
    .slice(0, 8)
    .map((h) => String(h ?? '').replace(/\s+/g, ' ').trim().slice(0, 80))
    .filter((h) => h.length > 0);

  if (headers.length === 0) {
    return { ok: false, error: 'Aucun en-tête valide dans show_table.' };
  }

  if (!Array.isArray(raw.rows) || raw.rows.length === 0) {
    return { ok: false, error: 'Au moins une ligne est requise pour show_table.' };
  }

  const rows: string[][] = raw.rows.slice(0, 20).map((row) => {
    const arr = Array.isArray(row) ? row : [row];
    const normalized = arr
      .slice(0, headers.length)
      .map((cell) => String(cell ?? '').replace(/\s+/g, ' ').trim().slice(0, 220));
    while (normalized.length < headers.length) {
      normalized.push('');
    }
    return normalized;
  });

  return {
    ok: true,
    value: { title, headers, rows },
  };
}

// ---------------------------------------------------------------------------
// Visual anti-spam guardrails during live speech
// ---------------------------------------------------------------------------

export interface GuardrailDecision {
  allowed: boolean;
  reason?: string;
  retryAfterMs?: number;
}

export interface LiveVisualGuardrailConfig {
  focusCooldownMs: number;
  whiteboardCooldownMs: number;
  duplicateFocusWindowMs: number;
  maxCallsPerWindow: number;
  windowMs: number;
}

export const DEFAULT_VISUAL_GUARDRAIL_CONFIG: LiveVisualGuardrailConfig = {
  focusCooldownMs: 2_500,
  whiteboardCooldownMs: 6_000,
  duplicateFocusWindowMs: 8_000,
  maxCallsPerWindow: 4,
  windowMs: 20_000,
};

export class LiveVisualGuardrail {
  private readonly config: LiveVisualGuardrailConfig;
  private callTimestamps: number[] = [];
  private lastFocusAt = 0;
  private lastWhiteboardAt = 0;
  private lastFocusKey = '';

  constructor(config?: Partial<LiveVisualGuardrailConfig>) {
    this.config = { ...DEFAULT_VISUAL_GUARDRAIL_CONFIG, ...config };
  }

  public check(
    toolName: LiveVisualToolName,
    dedupeKey = '',
    now = Date.now()
  ): GuardrailDecision {
    // Prune rolling window
    this.callTimestamps = this.callTimestamps.filter(
      (ts) => now - ts < this.config.windowMs
    );

    if (this.callTimestamps.length >= this.config.maxCallsPerWindow) {
      const oldest = this.callTimestamps[0] ?? now;
      const retryAfterMs = Math.max(500, this.config.windowMs - (now - oldest));
      return {
        allowed: false,
        reason:
          'Limite d’actions visuelles atteinte pendant la parole. Continue à expliquer à l’oral.',
        retryAfterMs,
      };
    }

    if (toolName === LIVE_VISUAL_TOOL_NAMES.FOCUS_LESSON_SECTION) {
      if (
        dedupeKey &&
        dedupeKey === this.lastFocusKey &&
        now - this.lastFocusAt < this.config.duplicateFocusWindowMs
      ) {
        return {
          allowed: false,
          reason: 'Cette section est déjà mise en avant à l’écran.',
          retryAfterMs: this.config.duplicateFocusWindowMs - (now - this.lastFocusAt),
        };
      }
      if (now - this.lastFocusAt < this.config.focusCooldownMs) {
        return {
          allowed: false,
          reason: 'Défilement trop rapide : laisse le temps à l’apprenant de lire.',
          retryAfterMs: this.config.focusCooldownMs - (now - this.lastFocusAt),
        };
      }
      this.lastFocusAt = now;
      this.lastFocusKey = dedupeKey;
      this.callTimestamps.push(now);
      return { allowed: true };
    }

    // Whiteboard tools (show_diagram / show_table)
    if (now - this.lastWhiteboardAt < this.config.whiteboardCooldownMs) {
      return {
        allowed: false,
        reason:
          'Un visuel vient déjà d’être affiché sur le Tableau blanc. Commente-le avant d’en créer un autre.',
        retryAfterMs: this.config.whiteboardCooldownMs - (now - this.lastWhiteboardAt),
      };
    }

    this.lastWhiteboardAt = now;
    this.callTimestamps.push(now);
    return { allowed: true };
  }

  public reset(): void {
    this.callTimestamps = [];
    this.lastFocusAt = 0;
    this.lastWhiteboardAt = 0;
    this.lastFocusKey = '';
  }
}
