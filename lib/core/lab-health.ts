import type {
  CodingChallenge,
  CodingExercise,
  ExerciseSubmission,
  GuidedProject,
  ScrimCheckpoint,
} from '@/lib/core/lab-types';

export type LabItemKind = 'exercise' | 'challenge' | 'project';

export type LabCatalogItem =
  | { kind: 'exercise'; data: CodingExercise }
  | { kind: 'challenge'; data: CodingChallenge }
  | { kind: 'project'; data: GuidedProject };

export interface LabHealth {
  ready: boolean;
  label: 'Prêt' | 'Incomplet';
  score: number;
  missingLabels: string[];
  hasTests: boolean;
  hasInstructions: boolean;
  hasSolution: boolean;
  hasLinkedCourse: boolean;
  scrimStepsCount: number;
  hasAudio: boolean;
}

function hasAnyCode(files: { html: string; css: string; js: string; ts: string }): boolean {
  return Boolean(
    files.html.trim() || files.css.trim() || files.js.trim() || files.ts.trim()
  );
}

function countAudioSteps(steps?: ScrimCheckpoint[]): number {
  if (!steps?.length) return 0;
  return steps.filter((s) => Boolean(s.audioUrl?.trim())).length;
}

export function getLabItemHealth(item: LabCatalogItem): LabHealth {
  const { data } = item;
  const hasTests = data.tests.length > 0;
  const hasInstructions = data.instructions.length > 0 || data.description.trim().length > 0;
  const hasSolution = hasAnyCode(data.solutionFiles);
  const hasLinkedCourse =
    item.kind === 'challenge' ? true : Boolean(item.data.courseSlug?.trim());
  const scrimStepsCount = data.scrimSteps?.length ?? 0;
  const hasAudio = countAudioSteps(data.scrimSteps) > 0;

  const missingLabels: string[] = [];
  if (!hasTests) missingLabels.push('Tests automatisés');
  if (!hasSolution) missingLabels.push('Code solution');
  if (data.instructions.length === 0) missingLabels.push('Consignes');

  const checksPassed = [hasTests, hasSolution, data.instructions.length > 0].filter(
    Boolean
  ).length;
  const score = Math.round((checksPassed / 3) * 100);
  const ready = hasTests && hasSolution;

  return {
    ready,
    label: ready ? 'Prêt' : 'Incomplet',
    score,
    missingLabels,
    hasTests,
    hasInstructions,
    hasSolution,
    hasLinkedCourse,
    scrimStepsCount,
    hasAudio,
  };
}

export interface LabCatalogKpis {
  total: number;
  published: number;
  drafts: number;
  withScrimSteps: number;
  withAudio: number;
  missingTests: number;
  avgPassRate: number | null;
}

export function computeLabCatalogKpis(
  items: LabCatalogItem[],
  submissions: ExerciseSubmission[]
): LabCatalogKpis {
  let published = 0;
  let drafts = 0;
  let withScrimSteps = 0;
  let withAudio = 0;
  let missingTests = 0;

  for (const item of items) {
    if (item.data.isPublished) published += 1;
    else drafts += 1;
    const health = getLabItemHealth(item);
    if (health.scrimStepsCount > 0) withScrimSteps += 1;
    if (health.hasAudio) withAudio += 1;
    if (!health.hasTests) missingTests += 1;
  }

  const avgPassRate =
    submissions.length > 0
      ? Math.round(
          (submissions.filter((s) => s.passed).length / submissions.length) * 100
        )
      : null;

  return {
    total: items.length,
    published,
    drafts,
    withScrimSteps,
    withAudio,
    missingTests,
    avgPassRate,
  };
}
