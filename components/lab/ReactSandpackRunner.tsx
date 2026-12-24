'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  SandpackConsole,
  SandpackPreview,
  SandpackProvider,
  useSandpack,
  useSandpackNavigation,
} from '@codesandbox/sandpack-react';
import type { CourseWorkspaceFile } from '@/lib/core/lab-types';

export interface ReactSandpackRunnerProps {
  files: CourseWorkspaceFile[];
  useTailwind: boolean;
  outputTab: 'preview' | 'console';
  viewportMode: 'desktop' | 'mobile';
  runNonce: number;
}

function buildSandpackFilesMap(
  files: CourseWorkspaceFile[],
  isTs: boolean
): Record<string, string> {
  const map: Record<string, string> = {};
  const hasAppJs = files.some((f) => f.path.toLowerCase() === 'app.js');

  for (const file of files) {
    const clean = file.path.replace(/^\/+/, '');
    if (!isTs && clean.toLowerCase() === 'app.jsx' && !hasAppJs) {
      // Sandpack's built-in "react" template boots from /App.js
      map['/App.js'] = file.content;
    } else {
      map[`/${clean}`] = file.content;
    }
  }

  return map;
}

function detectSandpackDependencies(
  files: CourseWorkspaceFile[]
): Record<string, string> {
  const deps: Record<string, string> = {};
  const joined = files
    .filter((f) => f.language !== 'css' && f.language !== 'html')
    .map((f) => f.content)
    .join('\n');

  if (/from\s+['"]lucide-react['"]/.test(joined)) {
    deps['lucide-react'] = 'latest';
  }
  if (/from\s+['"]clsx['"]/.test(joined)) {
    deps.clsx = 'latest';
  }
  return deps;
}

function SandpackWorkspaceBridge({
  sandpackFiles,
  runNonce,
}: {
  sandpackFiles: Record<string, string>;
  runNonce: number;
}) {
  const { sandpack } = useSandpack();
  const { refresh } = useSandpackNavigation();
  const prevFilesRef = useRef<Record<string, string>>(sandpackFiles);
  const lastNonceRef = useRef<number>(runNonce);

  useEffect(() => {
    const prev = prevFilesRef.current;

    for (const [path, code] of Object.entries(sandpackFiles)) {
      if (prev[path] !== code) {
        sandpack.updateFile(path, code);
      }
    }

    for (const oldPath of Object.keys(prev)) {
      if (!(oldPath in sandpackFiles)) {
        sandpack.deleteFile(oldPath);
      }
    }

    prevFilesRef.current = sandpackFiles;
  }, [sandpack, sandpackFiles]);

  useEffect(() => {
    if (runNonce !== lastNonceRef.current) {
      lastNonceRef.current = runNonce;
      refresh();
    }
  }, [runNonce, refresh]);

  return null;
}

function SandpackInstance({
  template,
  useTailwind,
  dependencies,
  sandpackFiles,
  outputTab,
  viewportMode,
  runNonce,
}: {
  template: 'react' | 'react-ts';
  useTailwind: boolean;
  dependencies: Record<string, string>;
  sandpackFiles: Record<string, string>;
  outputTab: 'preview' | 'console';
  viewportMode: 'desktop' | 'mobile';
  runNonce: number;
}) {
  // Capture initial files once per mounted instance so SandpackProvider stays warm on edits.
  const [initialFiles] = useState<Record<string, string>>(() => sandpackFiles);

  const externalResources = useMemo(
    () => (useTailwind ? ['https://cdn.tailwindcss.com'] : []),
    [useTailwind]
  );

  return (
    <SandpackProvider
      template={template}
      theme="dark"
      files={initialFiles}
      customSetup={
        Object.keys(dependencies).length > 0 ? { dependencies } : undefined
      }
      options={{
        externalResources,
        autorun: true,
        autoReload: true,
        recompileMode: 'delayed',
        recompileDelay: 400,
      }}
      style={{
        height: '100%',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <SandpackWorkspaceBridge
        sandpackFiles={sandpackFiles}
        runNonce={runNonce}
      />

      {/* Keep SandpackPreview mounted so switching to Console preserves live React state & logs */}
      <div
        className={`w-full h-full flex items-stretch justify-center p-3 bg-[#F3F0EA] ${
          outputTab === 'preview' ? 'flex' : 'hidden'
        }`}
      >
        <div
          className={`h-full bg-white rounded-xl border border-[#E8E5DE] overflow-hidden transition-all duration-200 ${
            viewportMode === 'mobile' ? 'w-[375px] max-w-full' : 'w-full'
          }`}
        >
          <SandpackPreview
            showOpenInCodeSandbox={false}
            showRefreshButton={true}
            showNavigator={false}
            showSandpackErrorOverlay={true}
            style={{ height: '100%', width: '100%' }}
          />
        </div>
      </div>

      <div
        className={`w-full h-full bg-[#181715] ${
          outputTab === 'console' ? 'flex flex-col' : 'hidden'
        }`}
      >
        <SandpackConsole
          showHeader={false}
          showResetConsoleButton={true}
          style={{ height: '100%', width: '100%' }}
        />
      </div>
    </SandpackProvider>
  );
}

export function ReactSandpackRunner({
  files,
  useTailwind,
  outputTab,
  viewportMode,
  runNonce,
}: ReactSandpackRunnerProps) {
  const isTs = useMemo(
    () =>
      files.some((f) => f.language === 'tsx' || f.language === 'typescript'),
    [files]
  );

  const template = isTs ? 'react-ts' : 'react';

  const sandpackFiles = useMemo(
    () => buildSandpackFilesMap(files, isTs),
    [files, isTs]
  );

  const dependencies = useMemo(
    () => detectSandpackDependencies(files),
    [files]
  );

  const depsKey = useMemo(
    () => Object.keys(dependencies).sort().join(','),
    [dependencies]
  );

  const providerKey = `${template}:${useTailwind ? 'tw' : 'notw'}:${depsKey}`;

  return (
    <SandpackInstance
      key={providerKey}
      template={template}
      useTailwind={useTailwind}
      dependencies={dependencies}
      sandpackFiles={sandpackFiles}
      outputTab={outputTab}
      viewportMode={viewportMode}
      runNonce={runNonce}
    />
  );
}
