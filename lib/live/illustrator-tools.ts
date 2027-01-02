import { Behavior, Type, type FunctionDeclaration } from '@google/genai';

export type IllustratorToolName =
  | 'focus_element'
  | 'frame_block'
  | 'underline_excerpt'
  | 'highlight_code_lines'
  | 'point_at'
  | 'clear_focus'
  | 'clear_in_situ'
  | 'open_sketch_card'
  | 'advance_sketch_step'
  | 'close_sketch_card';

export type CodeHighlightSeverity = 'info' | 'warning' | 'error' | 'success';

export type InSituGesturePayload =
  | {
      kind: 'frame_block';
      anchorId: string;
      label?: string;
      cuePhrase?: string;
    }
  | {
      kind: 'underline_excerpt';
      anchorId: string;
      excerpt: string;
      label?: string;
      cuePhrase?: string;
    }
  | {
      kind: 'highlight_code_lines';
      startLine: number;
      endLine: number;
      filePath?: string;
      label?: string;
      severity?: CodeHighlightSeverity;
      cuePhrase?: string;
    }
  | {
      kind: 'point_at';
      anchorId: string;
      excerpt?: string;
      label?: string;
      tone?: CodeHighlightSeverity;
      cuePhrase?: string;
    };

export type SketchCardKind = 'step_trace' | 'sketch_flow' | 'code_spotlight';

export interface StepTraceVariable {
  name: string;
  value: string;
}

export interface StepTraceStep {
  label: string;
  variables?: StepTraceVariable[];
  output?: string;
  note?: string;
  cuePhrase?: string;
}

export interface SketchFlowNode {
  id: string;
  label: string;
  detail?: string;
  tone?: 'default' | 'accent' | 'success' | 'warning';
  cuePhrase?: string;
}

export interface SketchFlowEdge {
  from: string;
  to: string;
  label?: string;
}

export interface CodeSpotlightHighlight {
  line: number;
  note?: string;
  tone?: 'accent' | 'highlight';
  cuePhrase?: string;
}

export type SketchCardPayload =
  | {
      kind: 'step_trace';
      title: string;
      subtitle?: string;
      steps: StepTraceStep[];
    }
  | {
      kind: 'sketch_flow';
      title: string;
      subtitle?: string;
      nodes: SketchFlowNode[];
      edges: SketchFlowEdge[];
    }
  | {
      kind: 'code_spotlight';
      title: string;
      subtitle?: string;
      language: string;
      code: string;
      highlights: CodeSpotlightHighlight[];
    };

export type ParsedIllustratorToolCall =
  | {
      name: 'frame_block';
      gesture: Extract<InSituGesturePayload, { kind: 'frame_block' }>;
      cuePhrase?: string;
    }
  | {
      name: 'underline_excerpt';
      gesture: Extract<InSituGesturePayload, { kind: 'underline_excerpt' }>;
      cuePhrase?: string;
    }
  | {
      name: 'highlight_code_lines';
      gesture: Extract<InSituGesturePayload, { kind: 'highlight_code_lines' }>;
      cuePhrase?: string;
    }
  | {
      name: 'point_at';
      gesture: Extract<InSituGesturePayload, { kind: 'point_at' }>;
      cuePhrase?: string;
    }
  | { name: 'clear_focus' }
  | { name: 'clear_in_situ' }
  | { name: 'open_sketch_card'; card: SketchCardPayload; cuePhrase?: string }
  | { name: 'advance_sketch_step'; stepIndex: number; cuePhrase?: string }
  | { name: 'close_sketch_card' };

export const LIVE_ILLUSTRATOR_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'focus_element',
    description:
      "Guide le regard de l'apprenant sur un bloc ou un extrait de la page (défile automatiquement, surligne/encadre et affiche le curseur). Fournis `excerpt` pour surligner un passage précis, ou omets-le pour encadrer tout le bloc.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        anchorId: {
          type: Type.STRING,
          description: "Identifiant exact data-anchor-id reçu dans le contexte de la page.",
        },
        label: {
          type: Type.STRING,
          description:
            "Titre court et clair en français (max 45 caractères) indiquant à l'apprenant où tu te trouves (ex: 'Boucle for', 'Consigne étape 2').",
        },
        excerpt: {
          type: Type.STRING,
          description:
            "Extrait exact optionnel (3 à 120 caractères) à surligner au marqueur jaune dans le bloc ciblé.",
        },
        tone: {
          type: Type.STRING,
          format: 'enum',
          enum: ['info', 'warning', 'error', 'success'],
          description: 'Ton visuel optionnel du pointage.',
        },
        cuePhrase: {
          type: Type.STRING,
          description:
            "2 à 4 mots exacts que tu t'apprêtes à prononcer au moment précis où le surlignement doit apparaître.",
        },
      },
      required: ['anchorId', 'label'],
    },
  },
  {
    name: 'highlight_code_lines',
    description:
      "Met en surbrillance une ou plusieurs lignes dans l'éditeur de code Monaco du Lab et y déplace le curseur.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        startLine: {
          type: Type.INTEGER,
          description: 'Numéro de la première ligne à mettre en avant (1-indexé).',
        },
        endLine: {
          type: Type.INTEGER,
          description: 'Numéro de la dernière ligne à mettre en avant (>= startLine).',
        },
        label: {
          type: Type.STRING,
          description: 'Courte note pédagogique affichée en marge et dans la barre vocale (max 60 caractères).',
        },
        filePath: {
          type: Type.STRING,
          description:
            "Chemin ou nom du fichier ciblé dans un projet multi-fichiers (ex: 'index.html', 'src/App.tsx').",
        },
        severity: {
          type: Type.STRING,
          format: 'enum',
          enum: ['info', 'warning', 'error', 'success'],
          description: 'Ton visuel de la mise en avant.',
        },
        cuePhrase: {
          type: Type.STRING,
          description:
            "2 à 4 mots exacts que tu t'apprêtes à prononcer au moment précis où les lignes doivent s'allumer.",
        },
      },
      required: ['startLine', 'endLine', 'label'],
    },
  },
  {
    name: 'open_sketch_card',
    description:
      "Ouvre une fiche-croquis illustrée dans le carnet en bas d'écran pour un exemple concret, une trace pas-à-pas ou un schéma mental hors du texte du cours.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        kind: {
          type: Type.STRING,
          format: 'enum',
          enum: ['step_trace', 'sketch_flow', 'code_spotlight'],
          description:
            "'step_trace' pour exécution pas-à-pas, 'sketch_flow' pour 3-5 nœuds reliés, 'code_spotlight' pour un mini-extrait annoté (<= 10 lignes).",
        },
        title: {
          type: Type.STRING,
          description: 'Titre court et clair de la fiche (max 60 caractères).',
        },
        subtitle: {
          type: Type.STRING,
          description: 'Sous-titre optionnel (max 90 caractères).',
        },
        cuePhrase: {
          type: Type.STRING,
          description:
            "2 à 4 mots exacts que tu t'apprêtes à prononcer au moment où la fiche-croquis doit s'ouvrir.",
        },
        steps: {
          type: Type.ARRAY,
          description: "Pour kind='step_trace' : 2 à 6 étapes ordonnées.",
          items: {
            type: Type.OBJECT,
            properties: {
              label: { type: Type.STRING },
              variables: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    value: { type: Type.STRING },
                  },
                  required: ['name', 'value'],
                },
              },
              output: { type: Type.STRING },
              note: { type: Type.STRING },
              cuePhrase: {
                type: Type.STRING,
                description:
                  "2 à 4 mots exacts que tu prononceras en abordant cette étape.",
              },
            },
            required: ['label'],
          },
        },
        nodes: {
          type: Type.ARRAY,
          description: "Pour kind='sketch_flow' : 2 à 5 nœuds maximum.",
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              label: { type: Type.STRING },
              detail: { type: Type.STRING },
              tone: {
                type: Type.STRING,
                format: 'enum',
                enum: ['default', 'accent', 'success', 'warning'],
              },
              cuePhrase: {
                type: Type.STRING,
                description:
                  "2 à 4 mots exacts que tu prononceras en présentant ce nœud.",
              },
            },
            required: ['id', 'label'],
          },
        },
        edges: {
          type: Type.ARRAY,
          description: "Pour kind='sketch_flow' : flèches orientées entre nœuds.",
          items: {
            type: Type.OBJECT,
            properties: {
              from: { type: Type.STRING },
              to: { type: Type.STRING },
              label: { type: Type.STRING },
            },
            required: ['from', 'to'],
          },
        },
        language: {
          type: Type.STRING,
          description: "Pour kind='code_spotlight' : langage du code (ex: 'ts', 'js', 'python', 'html').",
        },
        code: {
          type: Type.STRING,
          description: "Pour kind='code_spotlight' : extrait court (<= 10 lignes).",
        },
        highlights: {
          type: Type.ARRAY,
          description: "Pour kind='code_spotlight' : lignes à mettre en avant (1-indexées).",
          items: {
            type: Type.OBJECT,
            properties: {
              line: { type: Type.INTEGER },
              note: { type: Type.STRING },
              tone: {
                type: Type.STRING,
                format: 'enum',
                enum: ['accent', 'highlight'],
              },
              cuePhrase: {
                type: Type.STRING,
                description:
                  "2 à 4 mots exacts que tu prononceras en commentant cette ligne.",
              },
            },
            required: ['line'],
          },
        },
      },
      required: ['kind', 'title'],
    },
  },
  {
    name: 'advance_sketch_step',
    description:
      "Fait avancer la fiche-croquis actuellement ouverte vers l'étape donnée (0-indexée) au rythme de l'explication orale.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {
        stepIndex: {
          type: Type.INTEGER,
          description: "Index 0-basé de l'étape à mettre en avant.",
        },
        cuePhrase: {
          type: Type.STRING,
          description:
            "2 à 4 mots exacts que tu t'apprêtes à prononcer au moment précis où cette étape doit s'afficher.",
        },
      },
      required: ['stepIndex'],
    },
  },
  {
    name: 'clear_focus',
    description:
      "Efface le surlignement / curseur actif et replie le carnet de croquis lorsque tu passes à un autre sujet.",
    behavior: Behavior.NON_BLOCKING,
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function cleanString(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function cleanInt(value: unknown, min: number, max: number): number | undefined {
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(num)) return undefined;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function parseStepTraceCard(
  title: string,
  subtitle: string | undefined,
  raw: Record<string, unknown>
): SketchCardPayload | null {
  const rawSteps = Array.isArray(raw.steps) ? raw.steps : [];
  const steps: StepTraceStep[] = [];

  for (const item of rawSteps.slice(0, 8)) {
    const obj = asRecord(item);
    if (!obj) continue;
    const label = cleanString(obj.label, 80);
    if (!label) continue;

    const variables: StepTraceVariable[] = [];
    if (Array.isArray(obj.variables)) {
      for (const vItem of obj.variables.slice(0, 8)) {
        const vObj = asRecord(vItem);
        if (!vObj) continue;
        const name = cleanString(vObj.name, 32);
        const value = cleanString(
          typeof vObj.value === 'string' ? vObj.value : String(vObj.value ?? ''),
          64
        );
        if (name && value !== undefined) {
          variables.push({ name, value });
        }
      }
    }

    const output = cleanString(obj.output, 120);
    const note = cleanString(obj.note, 140);
    const cuePhrase = cleanString(obj.cuePhrase, 80);
    steps.push({
      label,
      ...(variables.length > 0 ? { variables } : {}),
      ...(output ? { output } : {}),
      ...(note ? { note } : {}),
      ...(cuePhrase ? { cuePhrase } : {}),
    });
  }

  if (steps.length === 0) return null;
  return {
    kind: 'step_trace',
    title,
    ...(subtitle ? { subtitle } : {}),
    steps,
  };
}

function parseSketchFlowCard(
  title: string,
  subtitle: string | undefined,
  raw: Record<string, unknown>
): SketchCardPayload | null {
  const rawNodes = Array.isArray(raw.nodes) ? raw.nodes : [];
  const nodes: SketchFlowNode[] = [];
  const validTones = new Set(['default', 'accent', 'success', 'warning']);

  for (let i = 0; i < Math.min(rawNodes.length, 5); i += 1) {
    const obj = asRecord(rawNodes[i]);
    if (!obj) continue;
    const label = cleanString(obj.label, 50);
    if (!label) continue;
    const id = cleanString(obj.id, 32) ?? `n${i + 1}`;
    const detail = cleanString(obj.detail, 90);
    const rawTone = cleanString(obj.tone, 16);
    const tone =
      rawTone && validTones.has(rawTone)
        ? (rawTone as SketchFlowNode['tone'])
        : undefined;
    const cuePhrase = cleanString(obj.cuePhrase, 80);
    nodes.push({
      id,
      label,
      ...(detail ? { detail } : {}),
      ...(tone ? { tone } : {}),
      ...(cuePhrase ? { cuePhrase } : {}),
    });
  }

  if (nodes.length === 0) return null;

  const nodeIds = new Set(nodes.map((n) => n.id));
  const rawEdges = Array.isArray(raw.edges) ? raw.edges : [];
  const edges: SketchFlowEdge[] = [];

  for (const item of rawEdges.slice(0, 8)) {
    const obj = asRecord(item);
    if (!obj) continue;
    const from = cleanString(obj.from, 32);
    const to = cleanString(obj.to, 32);
    if (!from || !to || !nodeIds.has(from) || !nodeIds.has(to)) continue;
    const label = cleanString(obj.label, 40);
    edges.push({ from, to, ...(label ? { label } : {}) });
  }

  // Fallback: sequentially connect nodes when the model omits edges
  if (edges.length === 0 && nodes.length > 1) {
    for (let i = 0; i < nodes.length - 1; i += 1) {
      edges.push({ from: nodes[i].id, to: nodes[i + 1].id });
    }
  }

  return {
    kind: 'sketch_flow',
    title,
    ...(subtitle ? { subtitle } : {}),
    nodes,
    edges,
  };
}

function parseCodeSpotlightCard(
  title: string,
  subtitle: string | undefined,
  raw: Record<string, unknown>
): SketchCardPayload | null {
  const rawCode = typeof raw.code === 'string' ? raw.code.replace(/\r\n/g, '\n').trim() : '';
  if (!rawCode) return null;
  const lines = rawCode.split('\n').slice(0, 12);
  const code = lines.join('\n').slice(0, 1200);
  const language = cleanString(raw.language, 24)?.toLowerCase() ?? 'text';

  const rawHighlights = Array.isArray(raw.highlights) ? raw.highlights : [];
  const highlights: CodeSpotlightHighlight[] = [];
  for (const item of rawHighlights.slice(0, 6)) {
    const obj = asRecord(item);
    if (!obj) continue;
    const line = cleanInt(obj.line, 1, lines.length);
    if (line === undefined) continue;
    const note = cleanString(obj.note, 90);
    const tone = obj.tone === 'highlight' ? 'highlight' : 'accent';
    const cuePhrase = cleanString(obj.cuePhrase, 80);
    highlights.push({
      line,
      ...(note ? { note } : {}),
      tone,
      ...(cuePhrase ? { cuePhrase } : {}),
    });
  }

  return {
    kind: 'code_spotlight',
    title,
    ...(subtitle ? { subtitle } : {}),
    language,
    code,
    highlights,
  };
}

/**
 * Defensively parses and validates a Gemini Live `FunctionCall` into a typed
 * illustrator command. Returns `null` for unknown tools or malformed arguments
 * without ever throwing.
 */
export function parseIllustratorToolCall(
  name: string | undefined,
  args: unknown
): ParsedIllustratorToolCall | null {
  if (!name) return null;
  const raw = asRecord(args) ?? {};

  switch (name) {
    case 'focus_element': {
      const anchorId = cleanString(raw.anchorId, 80);
      if (!anchorId) return null;
      const excerpt = cleanString(raw.excerpt, 160);
      const label = cleanString(raw.label, 60);
      const cuePhrase = cleanString(raw.cuePhrase, 80);
      if (excerpt) {
        return {
          name: 'underline_excerpt',
          gesture: {
            kind: 'underline_excerpt',
            anchorId,
            excerpt,
            ...(label ? { label } : {}),
            ...(cuePhrase ? { cuePhrase } : {}),
          },
          ...(cuePhrase ? { cuePhrase } : {}),
        };
      }
      return {
        name: 'frame_block',
        gesture: {
          kind: 'frame_block',
          anchorId,
          ...(label ? { label } : {}),
          ...(cuePhrase ? { cuePhrase } : {}),
        },
        ...(cuePhrase ? { cuePhrase } : {}),
      };
    }

    case 'frame_block': {
      const anchorId = cleanString(raw.anchorId, 80);
      if (!anchorId) return null;
      const label = cleanString(raw.label, 60);
      const cuePhrase = cleanString(raw.cuePhrase, 80);
      return {
        name: 'frame_block',
        gesture: {
          kind: 'frame_block',
          anchorId,
          ...(label ? { label } : {}),
          ...(cuePhrase ? { cuePhrase } : {}),
        },
        ...(cuePhrase ? { cuePhrase } : {}),
      };
    }

    case 'underline_excerpt': {
      const anchorId = cleanString(raw.anchorId, 80);
      const excerpt = cleanString(raw.excerpt, 160);
      if (!anchorId || !excerpt) return null;
      const label = cleanString(raw.label, 60);
      const cuePhrase = cleanString(raw.cuePhrase, 80);
      return {
        name: 'underline_excerpt',
        gesture: {
          kind: 'underline_excerpt',
          anchorId,
          excerpt,
          ...(label ? { label } : {}),
          ...(cuePhrase ? { cuePhrase } : {}),
        },
        ...(cuePhrase ? { cuePhrase } : {}),
      };
    }

    case 'highlight_code_lines': {
      const startLine = cleanInt(raw.startLine, 1, 5000);
      if (startLine === undefined) return null;
      const endLineRaw = cleanInt(raw.endLine, 1, 5000) ?? startLine;
      const endLine = Math.max(startLine, Math.min(startLine + 30, endLineRaw));
      const filePath = cleanString(raw.filePath, 160);
      const label = cleanString(raw.label, 80);
      const cuePhrase = cleanString(raw.cuePhrase, 80);
      const sevRaw = cleanString(raw.severity, 16);
      const severity: CodeHighlightSeverity | undefined =
        sevRaw === 'info' ||
        sevRaw === 'warning' ||
        sevRaw === 'error' ||
        sevRaw === 'success'
          ? sevRaw
          : undefined;
      return {
        name: 'highlight_code_lines',
        gesture: {
          kind: 'highlight_code_lines',
          startLine,
          endLine,
          ...(filePath ? { filePath } : {}),
          ...(label ? { label } : {}),
          ...(severity ? { severity } : {}),
          ...(cuePhrase ? { cuePhrase } : {}),
        },
        ...(cuePhrase ? { cuePhrase } : {}),
      };
    }

    case 'point_at': {
      const anchorId = cleanString(raw.anchorId, 80);
      if (!anchorId) return null;
      const excerpt = cleanString(raw.excerpt, 160);
      const label = cleanString(raw.label, 60);
      const cuePhrase = cleanString(raw.cuePhrase, 80);
      const toneRaw = cleanString(raw.tone, 16);
      const tone: CodeHighlightSeverity =
        toneRaw === 'info' ||
        toneRaw === 'warning' ||
        toneRaw === 'error' ||
        toneRaw === 'success'
          ? toneRaw
          : 'info';
      return {
        name: 'point_at',
        gesture: {
          kind: 'point_at',
          anchorId,
          ...(excerpt ? { excerpt } : {}),
          ...(label ? { label } : {}),
          tone,
          ...(cuePhrase ? { cuePhrase } : {}),
        },
        ...(cuePhrase ? { cuePhrase } : {}),
      };
    }

    case 'clear_focus':
      return { name: 'clear_focus' };

    case 'clear_in_situ':
      return { name: 'clear_in_situ' };

    case 'open_sketch_card': {
      let merged = raw;
      if (typeof raw.payloadJson === 'string' && raw.payloadJson.trim()) {
        try {
          const parsed = asRecord(JSON.parse(raw.payloadJson));
          if (parsed) {
            merged = { ...parsed, ...raw };
          }
        } catch {
          // ignore malformed payloadJson
        }
      }
      const kind = cleanString(merged.kind, 32);
      const title = cleanString(merged.title, 80);
      const subtitle = cleanString(merged.subtitle, 120);
      const cuePhrase = cleanString(merged.cuePhrase, 80);
      if (!kind || !title) return null;

      let card: SketchCardPayload | null = null;
      if (kind === 'step_trace') {
        card = parseStepTraceCard(title, subtitle, merged);
      } else if (kind === 'sketch_flow') {
        card = parseSketchFlowCard(title, subtitle, merged);
      } else if (kind === 'code_spotlight') {
        card = parseCodeSpotlightCard(title, subtitle, merged);
      }
      if (!card) return null;
      return {
        name: 'open_sketch_card',
        card,
        ...(cuePhrase ? { cuePhrase } : {}),
      };
    }

    case 'advance_sketch_step': {
      const stepIndex = cleanInt(raw.stepIndex, 0, 20);
      if (stepIndex === undefined) return null;
      const cuePhrase = cleanString(raw.cuePhrase, 80);
      return {
        name: 'advance_sketch_step',
        stepIndex,
        ...(cuePhrase ? { cuePhrase } : {}),
      };
    }

    case 'close_sketch_card':
      return { name: 'close_sketch_card' };

    default:
      return null;
  }
}
