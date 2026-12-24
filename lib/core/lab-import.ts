import { slugifyCourseTitle } from '@/lib/core/admin';
import type { LabItemKind } from '@/lib/core/lab-health';
import type {
  AutomatedTestCase,
  AutomatedTestKind,
  CodeLanguage,
  CodingChallenge,
  CodingExercise,
  ExecutionResult,
  GuidedProject,
  LabDifficulty,
  ScrimCheckpoint,
  WorkspaceFiles,
  WorkspaceTabKey,
} from '@/lib/core/lab-types';

export type LabUpsertPayload =
  | { kind: 'exercise'; data: Omit<CodingExercise, 'id'> }
  | { kind: 'challenge'; data: Omit<CodingChallenge, 'id'> }
  | { kind: 'project'; data: Omit<GuidedProject, 'id'> };

export interface LabCertificationReport {
  certified: boolean;
  redPassed: boolean;
  greenPassed: boolean;
  starterResult: ExecutionResult;
  solutionResult: ExecutionResult;
}

export interface GeneratedLabCandidate {
  tempId: string;
  kind: LabItemKind;
  data: Omit<CodingExercise, 'id'> | Omit<CodingChallenge, 'id'> | Omit<GuidedProject, 'id'>;
  certification?: LabCertificationReport | null;
}

const VALID_DIFFICULTIES: LabDifficulty[] = ['Débutant', 'Intermédiaire', 'Avancé'];
const VALID_LANGUAGES: CodeLanguage[] = ['html', 'css', 'javascript', 'typescript'];
const VALID_CATEGORIES: CodingExercise['category'][] = [
  'HTML/CSS',
  'JavaScript',
  'TypeScript',
  'DOM',
  'React',
  'Next.js',
];
const VALID_ACCENTS: GuidedProject['accentVariant'][] = [
  'dark',
  'orange',
  'cream',
  'yellow',
  'peach',
];
const VALID_TEST_KINDS: AutomatedTestKind[] = [
  'js_eval',
  'html_contains',
  'css_contains',
  'console_includes',
];

function normalizeStringArray(input: unknown, max = 12): string[] {
  if (!Array.isArray(input)) {
    if (typeof input === 'string' && input.trim()) {
      return input
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, max);
    }
    return [];
  }
  return input
    .map((v) => String(v ?? '').trim())
    .filter(Boolean)
    .slice(0, max);
}

export function sanitizeWorkspaceFiles(input: unknown): WorkspaceFiles {
  const obj = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  return {
    html: typeof obj.html === 'string' ? obj.html : '',
    css: typeof obj.css === 'string' ? obj.css : '',
    js: typeof obj.js === 'string' ? obj.js : '',
    ts: typeof obj.ts === 'string' ? obj.ts : '',
  };
}

export function sanitizeAutomatedTests(raw: unknown): AutomatedTestCase[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set<string>(VALID_TEST_KINDS);
  return raw
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
    .map((t, idx) => {
      const rawKind = String(t.kind ?? 'js_eval').trim();
      const kind = (allowed.has(rawKind) ? rawKind : 'js_eval') as AutomatedTestKind;
      const assertionCode =
        typeof t.assertionCode === 'string' && t.assertionCode.trim()
          ? t.assertionCode.trim()
          : undefined;
      const expectedPattern =
        typeof t.expectedPattern === 'string' && t.expectedPattern.trim()
          ? t.expectedPattern.trim()
          : undefined;
      const regexPattern =
        typeof t.regexPattern === 'string' && t.regexPattern.trim()
          ? t.regexPattern.trim()
          : undefined;
      const hint = typeof t.hint === 'string' && t.hint.trim() ? t.hint.trim() : undefined;

      return {
        id: String(t.id ?? `t_${idx + 1}`).trim() || `t_${idx + 1}`,
        label: String(t.label ?? `Test ${idx + 1}`).trim() || `Test ${idx + 1}`,
        kind,
        ...(assertionCode ? { assertionCode } : {}),
        ...(expectedPattern ? { expectedPattern } : {}),
        ...(regexPattern ? { regexPattern } : {}),
        ...(hint ? { hint } : {}),
      };
    })
    .filter((t) => {
      if (t.kind === 'js_eval') return Boolean(t.assertionCode);
      return Boolean(t.expectedPattern || t.regexPattern);
    })
    .slice(0, 20);
}

function defaultFocusFile(language: CodeLanguage): WorkspaceTabKey {
  if (language === 'html') return 'html';
  if (language === 'css') return 'css';
  if (language === 'typescript') return 'ts';
  return 'js';
}

export function buildDefaultScrimSteps(params: {
  starterFiles: WorkspaceFiles;
  solutionFiles: WorkspaceFiles;
  instructions: string[];
  solutionExplanation: string;
  language: CodeLanguage;
  existing?: unknown;
}): ScrimCheckpoint[] {
  const focus = defaultFocusFile(params.language);

  if (Array.isArray(params.existing) && params.existing.length >= 2) {
    const cleaned: ScrimCheckpoint[] = params.existing
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
      .map((s, idx) => {
        const rawKind = String(s.kind ?? (idx === 0 ? 'start' : 'step'));
        const kind: ScrimCheckpoint['kind'] =
          rawKind === 'start' || rawKind === 'solution' ? rawKind : 'step';
        const rawFocus = String(s.focusFile ?? focus);
        const focusFile: WorkspaceTabKey =
          rawFocus === 'html' || rawFocus === 'css' || rawFocus === 'js' || rawFocus === 'ts'
            ? rawFocus
            : focus;
        return {
          id: String(s.id ?? `step_${idx}`).trim() || `step_${idx}`,
          order: idx,
          label: String(s.label ?? `Étape ${idx + 1}`).trim() || `Étape ${idx + 1}`,
          note: String(s.note ?? '').trim(),
          kind,
          files: sanitizeWorkspaceFiles(s.files),
          focusFile,
        };
      });

    if (cleaned.length >= 2) {
      cleaned[0] = { ...cleaned[0], kind: 'start', files: { ...params.starterFiles } };
      cleaned[cleaned.length - 1] = {
        ...cleaned[cleaned.length - 1],
        kind: 'solution',
        files: { ...params.solutionFiles },
      };
      return cleaned.map((s, idx) => ({ ...s, order: idx }));
    }
  }

  return [
    {
      id: 'start',
      order: 0,
      label: 'Départ',
      note:
        params.instructions[0] ??
        'Point de départ : lis la consigne et complète le code dans l’éditeur.',
      kind: 'start',
      files: { ...params.starterFiles },
      focusFile: focus,
    },
    {
      id: 'solution',
      order: 1,
      label: 'Solution',
      note:
        params.solutionExplanation.trim().split('\n')[0]?.slice(0, 180) ||
        'Solution complète validée par les tests automatisés.',
      kind: 'solution',
      files: { ...params.solutionFiles },
      focusFile: focus,
    },
  ];
}

function coerceDifficulty(raw: unknown): LabDifficulty {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s.includes('avanc') || s === 'hard' || s === 'advanced') return 'Avancé';
  if (s.includes('inter') || s === 'medium' || s === 'intermediate') return 'Intermédiaire';
  return VALID_DIFFICULTIES.includes(raw as LabDifficulty)
    ? (raw as LabDifficulty)
    : 'Débutant';
}

function coerceLanguage(raw: unknown, kind: LabItemKind): CodeLanguage {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'ts' || s === 'typescript') return 'typescript';
  if (s === 'js' || s === 'javascript') return 'javascript';
  if (kind === 'challenge') return 'javascript';
  if (s === 'html' || s === 'html/css') return 'html';
  if (s === 'css') return 'css';
  return VALID_LANGUAGES.includes(raw as CodeLanguage)
    ? (raw as CodeLanguage)
    : kind === 'project'
      ? 'html'
      : 'javascript';
}

function coerceCategory(
  raw: unknown,
  language: CodeLanguage
): CodingExercise['category'] {
  if (VALID_CATEGORIES.includes(raw as CodingExercise['category'])) {
    return raw as CodingExercise['category'];
  }
  const s = String(raw ?? '').trim().toLowerCase();
  if (s.includes('html') || s.includes('css')) return 'HTML/CSS';
  if (s.includes('dom')) return 'DOM';
  if (s.includes('next')) return 'Next.js';
  if (s.includes('react')) return 'React';
  if (s.includes('ts') || s.includes('typescript')) return 'TypeScript';
  if (language === 'html' || language === 'css') return 'HTML/CSS';
  if (language === 'typescript') return 'TypeScript';
  return 'JavaScript';
}

function ensureUniqueSlug(base: string, existingSlugs?: Set<string>): string {
  const clean = slugifyCourseTitle(base) || `lab-${Date.now().toString(36)}`;
  if (!existingSlugs || !existingSlugs.has(clean)) {
    existingSlugs?.add(clean);
    return clean;
  }
  let suffix = 2;
  while (existingSlugs.has(`${clean}-${suffix}`)) {
    suffix += 1;
  }
  const unique = `${clean}-${suffix}`;
  existingSlugs.add(unique);
  return unique;
}

export function normalizeRawLabItem(
  raw: unknown,
  fallbackKind: LabItemKind,
  options?: {
    existingSlugs?: Set<string>;
    forceDraft?: boolean;
    defaultCourseSlug?: string;
  }
): { ok: true; draft: LabUpsertPayload } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Objet invalide (doit être un objet JSON).' };
  }

  const obj = raw as Record<string, unknown>;
  const rawKind = String(obj.kind ?? obj.type ?? fallbackKind).trim().toLowerCase();
  const kind: LabItemKind =
    rawKind === 'challenge' || rawKind === 'defi' || rawKind === 'défi'
      ? 'challenge'
      : rawKind === 'project' || rawKind === 'projet'
        ? 'project'
        : rawKind === 'exercise' || rawKind === 'exercice'
          ? 'exercise'
          : fallbackKind;

  const title = String(obj.title ?? '').trim();
  if (!title) {
    return { ok: false, error: 'Le champ « title » est requis.' };
  }

  const slug = ensureUniqueSlug(
    String(obj.slug ?? '').trim() || title,
    options?.existingSlugs
  );
  const description =
    String(obj.description ?? '').trim() || `Pratique guidée : ${title}.`;
  const difficulty = coerceDifficulty(obj.difficulty);
  const primaryLanguage = coerceLanguage(obj.primaryLanguage ?? obj.language, kind);
  const starterFiles = sanitizeWorkspaceFiles(obj.starterFiles);
  const solutionFiles = sanitizeWorkspaceFiles(obj.solutionFiles);
  const tests = sanitizeAutomatedTests(obj.tests);
  const objectives = normalizeStringArray(obj.objectives, 8);
  const instructions = normalizeStringArray(obj.instructions, 12);
  const validationCriteria = normalizeStringArray(obj.validationCriteria, 10);
  const solutionExplanation =
    String(obj.solutionExplanation ?? '').trim() ||
    'Observe la structure de la solution et compare-la étape par étape avec ton code.';
  const isPublished = options?.forceDraft ? false : Boolean(obj.isPublished);
  const courseSlug =
    String(obj.courseSlug ?? options?.defaultCourseSlug ?? '').trim() || undefined;

  const hasAnyCode =
    Object.values(starterFiles).some((v) => v.trim().length > 0) ||
    Object.values(solutionFiles).some((v) => v.trim().length > 0);
  if (!hasAnyCode) {
    return {
      ok: false,
      error: `« ${title} » ne contient aucun code dans starterFiles ou solutionFiles.`,
    };
  }

  const scrimSteps = buildDefaultScrimSteps({
    starterFiles,
    solutionFiles,
    instructions,
    solutionExplanation,
    language: primaryLanguage,
    existing: obj.scrimSteps,
  });

  if (kind === 'challenge') {
    const challengeLang: 'javascript' | 'typescript' =
      primaryLanguage === 'typescript' ? 'typescript' : 'javascript';
    const tags = normalizeStringArray(obj.tags, 8);
    const data: Omit<CodingChallenge, 'id'> = {
      slug,
      title,
      description,
      primaryLanguage: challengeLang,
      difficulty,
      estimatedMinutes: Math.max(
        5,
        Math.min(180, Number(obj.estimatedMinutes ?? obj.durationMinutes ?? 20) || 20)
      ),
      xpReward: Math.max(10, Math.min(1000, Number(obj.xpReward ?? 60) || 60)),
      tags: tags.length > 0 ? tags : ['Algorithme', challengeLang === 'typescript' ? 'TypeScript' : 'JavaScript'],
      objectives: objectives.length > 0 ? objectives : ['Résoudre le défi en passant tous les tests.'],
      instructions:
        instructions.length > 0
          ? instructions
          : ['Complète le code de départ pour satisfaire tous les critères.'],
      validationCriteria:
        validationCriteria.length > 0
          ? validationCriteria
          : tests.map((t) => t.label),
      starterFiles,
      tests,
      solutionFiles,
      solutionExplanation,
      scrimSteps,
      isPublished,
    };
    return { ok: true, draft: { kind: 'challenge', data } };
  }

  if (kind === 'project') {
    const rawAccent = String(obj.accentVariant ?? 'dark').trim();
    const accentVariant: GuidedProject['accentVariant'] = VALID_ACCENTS.includes(
      rawAccent as GuidedProject['accentVariant']
    )
      ? (rawAccent as GuidedProject['accentVariant'])
      : 'dark';
    const skills = normalizeStringArray(obj.skills ?? obj.tags, 10);
    const data: Omit<GuidedProject, 'id'> = {
      slug,
      title,
      tagline: String(obj.tagline ?? '').trim() || description.slice(0, 90),
      description,
      difficulty,
      estimatedHours: String(obj.estimatedHours ?? '2h').trim() || '2h',
      xpReward: Math.max(20, Math.min(2000, Number(obj.xpReward ?? 150) || 150)),
      ...(courseSlug ? { courseSlug } : {}),
      skills: skills.length > 0 ? skills : ['HTML5', 'CSS3', 'JavaScript'],
      accentVariant,
      objectives:
        objectives.length > 0
          ? objectives
          : ['Construire le projet complet en validant chaque critère.'],
      instructions:
        instructions.length > 0
          ? instructions
          : ['Implémente les différentes sections du projet étape par étape.'],
      validationCriteria:
        validationCriteria.length > 0
          ? validationCriteria
          : tests.map((t) => t.label),
      starterFiles,
      tests,
      solutionFiles,
      solutionExplanation,
      scrimSteps,
      isPublished,
    };
    return { ok: true, draft: { kind: 'project', data } };
  }

  const data: Omit<CodingExercise, 'id'> = {
    slug,
    title,
    description,
    category: coerceCategory(obj.category, primaryLanguage),
    primaryLanguage,
    difficulty,
    durationMinutes: Math.max(
      5,
      Math.min(180, Number(obj.durationMinutes ?? obj.estimatedMinutes ?? 15) || 15)
    ),
    xpReward: Math.max(10, Math.min(1000, Number(obj.xpReward ?? 40) || 40)),
    ...(courseSlug ? { courseSlug } : {}),
    objectives:
      objectives.length > 0
        ? objectives
        : ['Mettre en pratique la notion clé à travers un exercice guidé.'],
    instructions:
      instructions.length > 0
        ? instructions
        : ['Complète le code de départ afin de valider tous les tests.'],
    validationCriteria:
      validationCriteria.length > 0
        ? validationCriteria
        : tests.map((t) => t.label),
    starterFiles,
    tests,
    solutionFiles,
    solutionExplanation,
    scrimSteps,
    isPublished,
  };
  return { ok: true, draft: { kind: 'exercise', data } };
}

export function parseBulkLabJson(
  rawText: string,
  defaultKind: LabItemKind,
  options?: {
    existingSlugs?: Set<string>;
    forceDraft?: boolean;
    defaultCourseSlug?: string;
  }
): { drafts: LabUpsertPayload[]; errors: string[] } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { drafts: [], errors: ['Colle un JSON ou charge un fichier .json.'] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    return {
      drafts: [],
      errors: [
        `JSON invalide : ${err instanceof Error ? err.message : 'erreur de syntaxe'}`,
      ],
    };
  }

  const entries: Array<{ item: unknown; kind: LabItemKind }> = [];

  if (Array.isArray(parsed)) {
    parsed.forEach((item) => entries.push({ item, kind: defaultKind }));
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const hasCollections =
      Array.isArray(obj.items) ||
      Array.isArray(obj.exercises) ||
      Array.isArray(obj.challenges) ||
      Array.isArray(obj.projects);

    if (hasCollections) {
      if (Array.isArray(obj.items)) {
        obj.items.forEach((item) => entries.push({ item, kind: defaultKind }));
      }
      if (Array.isArray(obj.exercises)) {
        obj.exercises.forEach((item) => entries.push({ item, kind: 'exercise' }));
      }
      if (Array.isArray(obj.challenges)) {
        obj.challenges.forEach((item) => entries.push({ item, kind: 'challenge' }));
      }
      if (Array.isArray(obj.projects)) {
        obj.projects.forEach((item) => entries.push({ item, kind: 'project' }));
      }
    } else {
      entries.push({ item: obj, kind: defaultKind });
    }
  } else {
    return { drafts: [], errors: ['Le JSON doit être un objet ou un tableau d’objets.'] };
  }

  if (entries.length === 0) {
    return { drafts: [], errors: ['Aucun élément trouvé dans le JSON.'] };
  }

  const slugs = new Set(options?.existingSlugs ?? []);
  const drafts: LabUpsertPayload[] = [];
  const errors: string[] = [];

  entries.slice(0, 30).forEach((entry, index) => {
    const res = normalizeRawLabItem(entry.item, entry.kind, {
      ...options,
      existingSlugs: slugs,
    });
    if (res.ok) {
      drafts.push(res.draft);
    } else {
      errors.push(`Élément #${index + 1} : ${res.error}`);
    }
  });

  return { drafts, errors };
}

export function buildSampleLabJsonTemplate(kind: LabItemKind): string {
  if (kind === 'challenge') {
    return JSON.stringify(
      {
        items: [
          {
            kind: 'challenge',
            title: 'Filtrer les commandes payées',
            description:
              'Écris une fonction qui retourne le montant total des commandes ayant le statut "paid".',
            primaryLanguage: 'javascript',
            difficulty: 'Débutant',
            estimatedMinutes: 15,
            xpReward: 60,
            tags: ['Tableaux', 'JavaScript', 'reduce'],
            objectives: ['Maîtriser filter() et reduce() sur un tableau d’objets'],
            instructions: [
              'Implémente totalCommandesPayees(commandes).',
              'Ignore les commandes dont status !== "paid".',
              'Retourne 0 si aucune commande n’est payée.',
            ],
            starterFiles: {
              html: '',
              css: '',
              js: 'function totalCommandesPayees(commandes) {\n  // TODO\n  return 0;\n}\n',
              ts: '',
            },
            solutionFiles: {
              html: '',
              css: '',
              js: 'function totalCommandesPayees(commandes) {\n  return commandes\n    .filter((c) => c.status === "paid")\n    .reduce((sum, c) => sum + c.amount, 0);\n}\n',
              ts: '',
            },
            solutionExplanation:
              'On filtre d’abord les commandes payées puis on additionne leurs montants avec reduce.',
            tests: [
              {
                id: 't1',
                label: 'Additionne uniquement les commandes payées',
                kind: 'js_eval',
                assertionCode:
                  'totalCommandesPayees([{status:"paid",amount:5000},{status:"pending",amount:2000},{status:"paid",amount:3000}]) === 8000',
                hint: 'Vérifie la condition c.status === "paid".',
              },
              {
                id: 't2',
                label: 'Retourne 0 sur un tableau vide',
                kind: 'js_eval',
                assertionCode: 'totalCommandesPayees([]) === 0',
                hint: 'Initialise l’accumulateur reduce à 0.',
              },
            ],
          },
        ],
      },
      null,
      2
    );
  }

  if (kind === 'project') {
    return JSON.stringify(
      {
        items: [
          {
            kind: 'project',
            title: 'Carte profil développeur',
            tagline: 'Crée une carte de profil responsive en HTML et CSS moderne.',
            description:
              'Construis une carte de profil professionnelle avec avatar, bio, compétences et bouton de contact.',
            primaryLanguage: 'html',
            difficulty: 'Débutant',
            estimatedHours: '1h30',
            xpReward: 150,
            skills: ['HTML5', 'CSS3', 'Flexbox'],
            accentVariant: 'orange',
            objectives: ['Structurer une carte sémantique', 'Utiliser Flexbox et border-radius'],
            instructions: [
              'Ajoute un conteneur <article class="profile-card">.',
              'Affiche le nom dans un <h1> et une liste de compétences.',
              'Style la carte avec display: flex et un fond clair.',
            ],
            starterFiles: {
              html: '<article class="profile-card">\n  <!-- Complète la carte ici -->\n</article>\n',
              css: '.profile-card {\n  padding: 24px;\n}\n',
              js: '',
              ts: '',
            },
            solutionFiles: {
              html: '<article class="profile-card">\n  <h1>Awa Diallo</h1>\n  <p>Développeuse Full-Stack</p>\n  <ul class="skills"><li>HTML5</li><li>CSS3</li><li>JS</li></ul>\n</article>\n',
              css: '.profile-card {\n  display: flex;\n  flex-direction: column;\n  gap: 12px;\n  padding: 24px;\n  border-radius: 16px;\n  background: #ffffff;\n}\n',
              js: '',
              ts: '',
            },
            solutionExplanation:
              'La balise <article> structure la carte et Flexbox aligne verticalement les éléments.',
            tests: [
              {
                id: 't1',
                label: 'Contient un titre <h1> dans la carte',
                kind: 'html_contains',
                expectedPattern: '<h1',
                hint: 'Ajoute une balise <h1> pour le nom.',
              },
              {
                id: 't2',
                label: 'Utilise display: flex dans le CSS',
                kind: 'css_contains',
                expectedPattern: 'display: flex',
                hint: 'Ajoute display: flex sur .profile-card.',
              },
            ],
          },
        ],
      },
      null,
      2
    );
  }

  return JSON.stringify(
    {
      items: [
        {
          kind: 'exercise',
          title: 'Formater un prix en FCFA',
          description: 'Écris une fonction qui formate un nombre en devise FCFA lisible.',
          category: 'JavaScript',
          primaryLanguage: 'javascript',
          difficulty: 'Débutant',
          durationMinutes: 10,
          xpReward: 40,
          objectives: ['Manipuler les chaînes et nombres en JavaScript'],
          instructions: [
            'Crée la fonction formaterPrix(montant).',
            'Retourne le montant suivi de " FCFA" (ex: "15000 FCFA").',
          ],
          starterFiles: {
            html: '',
            css: '',
            js: 'function formaterPrix(montant) {\n  // TODO\n  return "";\n}\n',
            ts: '',
          },
          solutionFiles: {
            html: '',
            css: '',
            js: 'function formaterPrix(montant) {\n  return `${Math.round(montant)} FCFA`;\n}\n',
            ts: '',
          },
          solutionExplanation:
            'Les template literals permettent d’interpoler proprement le montant arrondi.',
          tests: [
            {
              id: 't1',
              label: 'Formate 15000 correctement',
              kind: 'js_eval',
              assertionCode: 'formaterPrix(15000) === "15000 FCFA"',
              hint: 'Vérifie l’espace avant FCFA.',
            },
          ],
        },
      ],
    },
    null,
    2
  );
}
