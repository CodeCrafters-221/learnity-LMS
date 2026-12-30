'use client';

import dynamic from 'next/dynamic';
import { Monitor, Smartphone } from 'lucide-react';
import type { CourseWorkspaceFile, WorkspaceFiles } from '@/lib/core/lab-types';

/**
 * Shared lazy-loaded AI Tutor drawer used by both PracticeStudio and CoursePracticeStudio.
 */
export const DynamicLabAiTutorPanel = dynamic(
  () => import('@/components/lab/LabAiTutorPanel').then((mod) => mod.LabAiTutorPanel),
  { ssr: false }
);

/**
 * Shared lazy-loaded React Sandpack runner used by both PracticeStudio (/pratique)
 * and CoursePracticeStudio (in-lesson coding exercises).
 */
export const DynamicReactSandpackRunner = dynamic(
  () =>
    import('@/components/lab/ReactSandpackRunner').then(
      (mod) => mod.ReactSandpackRunner
    ),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex items-center justify-center bg-muted text-xs font-mono text-muted-foreground">
        Initialisation du moteur React (Sandpack)…
      </div>
    ),
  }
);

/**
 * Shared Desktop / Mobile viewport switcher pill for live preview panes.
 */
export function LabViewportToggle({
  viewport,
  onChange,
}: {
  viewport: 'desktop' | 'mobile';
  onChange: (next: 'desktop' | 'mobile') => void;
}) {
  return (
    <div className="flex items-center gap-1 bg-muted p-0.5 rounded-lg">
      <button
        type="button"
        onClick={() => onChange('desktop')}
        className={`w-6 h-6 rounded-md inline-flex items-center justify-center cursor-pointer ${
          viewport === 'desktop'
            ? 'bg-card text-foreground shadow-xs'
            : 'text-muted-foreground'
        }`}
        title="Vue bureau"
        aria-label="Vue bureau"
      >
        <Monitor className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onChange('mobile')}
        className={`w-6 h-6 rounded-md inline-flex items-center justify-center cursor-pointer ${
          viewport === 'mobile'
            ? 'bg-card text-foreground shadow-xs'
            : 'text-muted-foreground'
        }`}
        title="Vue mobile"
        aria-label="Vue mobile"
      >
        <Smartphone className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

/**
 * Detects whether a standalone PracticeStudio exercise should render via ReactSandpackRunner.
 */
export function isReactPracticeWorkspace(params: {
  category?: string;
  tags?: string[];
  files: WorkspaceFiles;
}): boolean {
  const haystack = [params.category ?? '', ...(params.tags ?? [])]
    .join(' ')
    .toLowerCase();
  const code = `${params.files.js ?? ''}\n${params.files.ts ?? ''}`;
  const hasReactImportOrJsx =
    /from\s+['"]react['"]|export\s+default\s+function\s+[A-Z]|return\s*\(\s*<[A-Za-z]/.test(
      code
    );
  return (haystack.includes('react') && hasReactImportOrJsx) || /from\s+['"]react['"]/.test(code);
}

/**
 * Converts flat WorkspaceFiles (html/css/js/ts) into multi-file CourseWorkspaceFile[]
 * compatible with ReactSandpackRunner.
 */
export function workspaceFilesToSandpackFiles(
  files: WorkspaceFiles,
  primaryLanguage: string
): CourseWorkspaceFile[] {
  const isTs = primaryLanguage === 'typescript' || Boolean(files.ts?.trim());
  const appPath = isTs ? 'src/App.tsx' : 'src/App.jsx';
  const appContent = (isTs ? files.ts || files.js : files.js || files.ts) || '';
  const out: CourseWorkspaceFile[] = [
    {
      path: appPath,
      language: isTs ? 'tsx' : 'jsx',
      content: appContent,
      updatedAt: '',
    },
  ];
  if (files.css?.trim()) {
    out.push({
      path: 'src/styles.css',
      language: 'css',
      content: files.css,
      updatedAt: '',
    });
  }
  return out;
}
