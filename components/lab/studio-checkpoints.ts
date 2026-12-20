import type {
  CodeLanguage,
  ScrimCheckpoint,
  WorkspaceFiles,
  WorkspaceTabKey,
} from '@/lib/core/lab-types';

export interface StudioFileTab {
  key: WorkspaceTabKey;
  fileName: string;
  monacoLang: CodeLanguage;
  accent: string;
}

export const ALL_FILE_TABS: StudioFileTab[] = [
  { key: 'html', fileName: 'index.html', monacoLang: 'html', accent: '#FF7A45' },
  { key: 'css', fileName: 'style.css', monacoLang: 'css', accent: '#38BDF8' },
  { key: 'js', fileName: 'script.js', monacoLang: 'javascript', accent: '#FBBF24' },
  { key: 'ts', fileName: 'main.ts', monacoLang: 'typescript', accent: '#60A5FA' },
];

export function languageToTab(lang: CodeLanguage): WorkspaceTabKey {
  if (lang === 'html') return 'html';
  if (lang === 'css') return 'css';
  if (lang === 'typescript') return 'ts';
  return 'js';
}

export function tabToLanguage(tab: WorkspaceTabKey): CodeLanguage {
  if (tab === 'html') return 'html';
  if (tab === 'css') return 'css';
  if (tab === 'ts') return 'typescript';
  return 'javascript';
}

export function getVisibleFileTabs(
  files: WorkspaceFiles,
  primaryLanguage: CodeLanguage,
  extraTabs: WorkspaceTabKey[] = []
): StudioFileTab[] {
  const primaryTab = languageToTab(primaryLanguage);
  return ALL_FILE_TABS.filter(
    (tab) =>
      tab.key === primaryTab ||
      extraTabs.includes(tab.key) ||
      (files[tab.key] ?? '').trim().length > 0
  );
}

export interface StudioCheckpoint {
  id: string;
  label: string;
  note: string;
  kind: 'start' | 'step' | 'solution';
  files: WorkspaceFiles;
  audioUrl?: string;
  audioDurationSec?: number;
  focusFile?: WorkspaceTabKey;
}

export function areFilesEqual(a: WorkspaceFiles, b: WorkspaceFiles): boolean {
  return (
    a.html === b.html &&
    a.css === b.css &&
    a.js === b.js &&
    a.ts === b.ts
  );
}

/**
 * Generates a calm, Scrimba-style sequence of checkpoints.
 * Uses real instructor-captured `scrimSteps` when provided, otherwise falls
 * back to deriving steps from starterFiles, instructions, and solutionFiles.
 */
export function buildStudioCheckpoints(params: {
  starterFiles: WorkspaceFiles;
  solutionFiles: WorkspaceFiles;
  instructions: string[];
  solutionExplanation: string;
  scrimSteps?: ScrimCheckpoint[];
}): StudioCheckpoint[] {
  const {
    starterFiles,
    solutionFiles,
    instructions,
    solutionExplanation,
    scrimSteps,
  } = params;

  if (scrimSteps && scrimSteps.length > 0) {
    return [...scrimSteps]
      .sort((a, b) => a.order - b.order)
      .map((step) => ({
        id: step.id,
        label: step.label,
        note: step.note,
        kind: step.kind,
        files: { ...step.files },
        audioUrl: step.audioUrl,
        audioDurationSec: step.audioDurationSec,
        focusFile: step.focusFile,
      }));
  }

  const checkpoints: StudioCheckpoint[] = [
    {
      id: 'start',
      label: 'Départ',
      note:
        instructions[0] ??
        'Point de départ : explore le code existant et modifie-le directement.',
      kind: 'start',
      files: { ...starterFiles },
    },
  ];

  // Add up to 2 intermediate guidance checkpoints based on instructions
  const extraInstructions = instructions.slice(1, 3);
  extraInstructions.forEach((text, idx) => {
    checkpoints.push({
      id: `step-${idx + 1}`,
      label: `Étape ${idx + 1}`,
      note: text,
      kind: 'step',
      files: { ...starterFiles },
    });
  });

  // Add final solution checkpoint if it differs from starter
  if (!areFilesEqual(starterFiles, solutionFiles)) {
    checkpoints.push({
      id: 'solution',
      label: 'Solution',
      note:
        solutionExplanation.trim().length > 0
          ? solutionExplanation.split('\n')[0].slice(0, 180)
          : 'Version finale : compare les lignes modifiées avec le départ.',
      kind: 'solution',
      files: { ...solutionFiles },
    });
  }

  return checkpoints;
}

/**
 * Returns 1-based line numbers in `nextText` that differ from `prevText`.
 * Used for gentle Scrimba-like highlighting when comparing or jumping to a step.
 */
export function computeChangedLines(prevText: string, nextText: string): number[] {
  if (prevText === nextText) return [];
  const prevLines = prevText.split('\n');
  const nextLines = nextText.split('\n');
  const changed: number[] = [];

  for (let i = 0; i < nextLines.length; i += 1) {
    if (prevLines[i] !== nextLines[i]) {
      changed.push(i + 1);
    }
  }

  return changed;
}
