import type {
  AutomatedTestCase,
  CodeLanguage,
  CodingChallenge,
  CodingExercise,
  GuidedProject,
  LabDifficulty,
  WorkspaceFiles,
} from '@/lib/core/lab-types';

export type LabKind = 'exercise' | 'challenge' | 'project';
export type CodeTabKey = 'html' | 'css' | 'js' | 'ts';

export interface LabFormState {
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
  tagsText: string;
  skillsText: string;
  accentVariant: GuidedProject['accentVariant'];
  objectivesText: string;
  instructionsText: string;
  validationCriteriaText: string;
  starterFiles: WorkspaceFiles;
  solutionFiles: WorkspaceFiles;
  solutionExplanation: string;
  tests: AutomatedTestCase[];
  isPublished: boolean;
}

export interface ConvexLabHandlers {
  upsertExercise?: (args: Omit<CodingExercise, 'id'>) => Promise<unknown>;
  deleteExercise?: (args: { slug: string }) => Promise<unknown>;
  upsertChallenge?: (args: Omit<CodingChallenge, 'id'>) => Promise<unknown>;
  deleteChallenge?: (args: { slug: string }) => Promise<unknown>;
  upsertProject?: (args: Omit<GuidedProject, 'id'>) => Promise<unknown>;
  deleteProject?: (args: { slug: string }) => Promise<unknown>;
}

export const EMPTY_FILES: WorkspaceFiles = {
  html: '',
  css: '',
  js: '',
  ts: '',
};

export function createEmptyForm(kind: LabKind): LabFormState {
  const defaultJsStarter =
    kind === 'exercise' || kind === 'challenge'
      ? `// Écris ta solution ici\nfunction solution(x) {\n  return x;\n}\n`
      : '';
  return {
    slug: '',
    title: '',
    tagline: '',
    description: '',
    category: 'JavaScript',
    primaryLanguage: 'javascript',
    difficulty: 'Débutant',
    durationMinutes: kind === 'challenge' ? 20 : 15,
    estimatedHours: '2h',
    xpReward: kind === 'project' ? 150 : kind === 'challenge' ? 60 : 40,
    courseSlug: '',
    tagsText: kind === 'challenge' ? 'Algorithme, JavaScript' : '',
    skillsText: kind === 'project' ? 'HTML5, CSS3, JavaScript' : '',
    accentVariant: 'dark',
    objectivesText: '',
    instructionsText: '',
    validationCriteriaText: '',
    starterFiles: { ...EMPTY_FILES, js: defaultJsStarter },
    solutionFiles: { ...EMPTY_FILES, js: defaultJsStarter },
    solutionExplanation: '',
    tests: [
      {
        id: 't1',
        label: 'La fonction solution retourne la valeur attendue',
        kind: 'js_eval',
        assertionCode: "typeof solution === 'function'",
        hint: 'Déclare bien la fonction demandée.',
      },
    ],
    isPublished: true,
  };
}

export function splitLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

export function splitComma(text: string): string[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}
