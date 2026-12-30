import type { LabItemKind } from '@/lib/core/lab-health';
import type {
  AutomatedTestCase,
  CodeLanguage,
  CodingChallenge,
  CodingExercise,
  GuidedProject,
  LabDifficulty,
  ScrimCheckpoint,
  WorkspaceFiles,
} from '@/lib/core/lab-types';
import { buildFunctionCallAssertion } from '@/lib/core/test-builder';

export interface StudioDraft {
  originalSlug?: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  category: CodingExercise['category'];
  primaryLanguage: CodeLanguage;
  difficulty: LabDifficulty;
  durationMinutes: number;
  estimatedHours: string;
  xpReward: number;
  courseSlug: string;
  sandboxUrl: string;
  tags: string[];
  skills: string[];
  accentVariant: GuidedProject['accentVariant'];
  objectives: string[];
  instructions: string[];
  validationCriteria: string[];
  solutionExplanation: string;
  tests: AutomatedTestCase[];
  scrimSteps: ScrimCheckpoint[];
  isPublished: boolean;
}

export const EMPTY_FILES: WorkspaceFiles = {
  html: '',
  css: '',
  js: '',
  ts: '',
};

export function ensureStartAndSolutionSteps(
  starterFiles: WorkspaceFiles,
  solutionFiles: WorkspaceFiles,
  instructions: string[],
  solutionExplanation: string,
  existing?: ScrimCheckpoint[]
): ScrimCheckpoint[] {
  if (existing && existing.length >= 2) {
    return [...existing]
      .sort((a, b) => a.order - b.order)
      .map((s, idx) => ({ ...s, order: idx, files: { ...s.files } }));
  }

  return [
    {
      id: 'start',
      order: 0,
      label: 'Départ',
      note:
        instructions[0] ??
        'Point de départ : explore le code existant et modifie-le directement.',
      kind: 'start',
      files: { ...starterFiles },
    },
    {
      id: 'solution',
      order: 1,
      label: 'Solution',
      note:
        solutionExplanation.trim().split('\n')[0]?.slice(0, 180) ||
        'Solution finale vérifiée.',
      kind: 'solution',
      files: { ...solutionFiles },
    },
  ];
}

export function createInitialDraft(
  kind: LabItemKind,
  initial?: CodingExercise | CodingChallenge | GuidedProject
): StudioDraft {
  if (!initial) {
    const defaultJsStarter =
      kind === 'project'
        ? ''
        : `// Complète la fonction ci-dessous\nfunction solution(x) {\n  return 0;\n}\n`;
    const defaultJsSolution =
      kind === 'project'
        ? ''
        : `// Solution complète\nfunction solution(x) {\n  return x * 2;\n}\n`;
    const starterFiles: WorkspaceFiles =
      kind === 'project'
        ? {
            ...EMPTY_FILES,
            html: `<main class="card">\n  <h1>Mon projet</h1>\n</main>`,
            css: `.card {\n  padding: 24px;\n  font-family: system-ui, sans-serif;\n}`,
          }
        : { ...EMPTY_FILES, js: defaultJsStarter };
    const solutionFiles: WorkspaceFiles =
      kind === 'project'
        ? {
            ...EMPTY_FILES,
            html: `<main class="card">\n  <h1>Mon projet terminé</h1>\n  <p>Bravo !</p>\n</main>`,
            css: `.card {\n  padding: 24px;\n  border-radius: 12px;\n  background: #FAF8F5;\n  font-family: system-ui, sans-serif;\n}`,
          }
        : { ...EMPTY_FILES, js: defaultJsSolution };

    const defaultTests: AutomatedTestCase[] =
      kind === 'project'
        ? [
            {
              id: 't_html_1',
              kind: 'html_contains',
              label: 'Le HTML contient <main',
              expectedPattern: '<main',
              hint: 'Utilise une balise sémantique <main>.',
            },
          ]
        : [
            {
              id: 't_js_1',
              kind: 'js_eval',
              ...buildFunctionCallAssertion({
                fnName: 'solution',
                argsJson: '4',
                expectedJson: '8',
              }),
              hint: 'Multiplie la valeur reçue par 2.',
            },
          ];

    return {
      slug: '',
      title:
        kind === 'exercise'
          ? 'Nouvel exercice'
          : kind === 'challenge'
            ? 'Nouveau défi'
            : 'Nouveau projet guidé',
      tagline: '',
      description: '',
      category: 'JavaScript',
      primaryLanguage: kind === 'project' ? 'html' : 'javascript',
      difficulty: 'Débutant',
      durationMinutes: kind === 'challenge' ? 20 : 15,
      estimatedHours: '2h',
      xpReward: kind === 'project' ? 150 : kind === 'challenge' ? 60 : 40,
      courseSlug: '',
      sandboxUrl: '',
      tags: kind === 'challenge' ? ['Algorithme'] : [],
      skills: kind === 'project' ? ['HTML5', 'CSS3'] : [],
      accentVariant: 'dark',
      objectives: [],
      instructions: [
        kind === 'project'
          ? 'Construis la structure HTML et le style CSS demandés.'
          : 'Complète la fonction solution pour retourner la valeur attendue.',
      ],
      validationCriteria: [],
      solutionExplanation: '',
      tests: defaultTests,
      scrimSteps: ensureStartAndSolutionSteps(
        starterFiles,
        solutionFiles,
        [
          kind === 'project'
            ? 'Construis la structure HTML et le style CSS demandés.'
            : 'Complète la fonction solution pour retourner la valeur attendue.',
        ],
        ''
      ),
      isPublished: false,
    };
  }

  if (kind === 'exercise') {
    const ex = initial as CodingExercise;
    return {
      originalSlug: ex.slug,
      slug: ex.slug,
      title: ex.title,
      tagline: '',
      description: ex.description,
      category: ex.category,
      primaryLanguage: ex.primaryLanguage,
      difficulty: ex.difficulty,
      durationMinutes: ex.durationMinutes,
      estimatedHours: '2h',
      xpReward: ex.xpReward,
      courseSlug: ex.courseSlug ?? '',
      sandboxUrl: ex.sandboxUrl ?? '',
      tags: [],
      skills: [],
      accentVariant: 'dark',
      objectives: [...ex.objectives],
      instructions: [...ex.instructions],
      validationCriteria: [...ex.validationCriteria],
      solutionExplanation: ex.solutionExplanation,
      tests: ex.tests.map((t) => ({ ...t })),
      scrimSteps: ensureStartAndSolutionSteps(
        ex.starterFiles,
        ex.solutionFiles,
        ex.instructions,
        ex.solutionExplanation,
        ex.scrimSteps
      ),
      isPublished: ex.isPublished,
    };
  }

  if (kind === 'challenge') {
    const ch = initial as CodingChallenge;
    return {
      originalSlug: ch.slug,
      slug: ch.slug,
      title: ch.title,
      tagline: '',
      description: ch.description,
      category: ch.primaryLanguage === 'typescript' ? 'TypeScript' : 'JavaScript',
      primaryLanguage: ch.primaryLanguage,
      difficulty: ch.difficulty,
      durationMinutes: ch.estimatedMinutes,
      estimatedHours: '2h',
      xpReward: ch.xpReward,
      courseSlug: '',
      sandboxUrl: ch.sandboxUrl ?? '',
      tags: [...ch.tags],
      skills: [],
      accentVariant: 'dark',
      objectives: [...ch.objectives],
      instructions: [...ch.instructions],
      validationCriteria: [...ch.validationCriteria],
      solutionExplanation: ch.solutionExplanation,
      tests: ch.tests.map((t) => ({ ...t })),
      scrimSteps: ensureStartAndSolutionSteps(
        ch.starterFiles,
        ch.solutionFiles,
        ch.instructions,
        ch.solutionExplanation,
        ch.scrimSteps
      ),
      isPublished: ch.isPublished,
    };
  }

  const proj = initial as GuidedProject;
  const primaryLang: CodeLanguage = proj.starterFiles.ts.trim()
    ? 'typescript'
    : proj.starterFiles.js.trim()
      ? 'javascript'
      : 'html';

  return {
    originalSlug: proj.slug,
    slug: proj.slug,
    title: proj.title,
    tagline: proj.tagline,
    description: proj.description,
    category: 'HTML/CSS',
    primaryLanguage: primaryLang,
    difficulty: proj.difficulty,
    durationMinutes: 120,
    estimatedHours: proj.estimatedHours,
    xpReward: proj.xpReward,
    courseSlug: proj.courseSlug ?? '',
    sandboxUrl: '',
    tags: [],
    skills: [...proj.skills],
    accentVariant: proj.accentVariant,
    objectives: [...proj.objectives],
    instructions: [...proj.instructions],
    validationCriteria: [...proj.validationCriteria],
    solutionExplanation: proj.solutionExplanation,
    tests: proj.tests.map((t) => ({ ...t })),
    scrimSteps: ensureStartAndSolutionSteps(
      proj.starterFiles,
      proj.solutionFiles,
      proj.instructions,
      proj.solutionExplanation,
      proj.scrimSteps
    ),
    isPublished: proj.isPublished,
  };
}
