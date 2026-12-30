'use client';

import {
  ExternalLink,
  Eye,
  Monitor,
  Smartphone,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { DynamicReactSandpackRunner as ReactSandpackRunner } from '@/components/lab/studio-shared';
import type { LabLayoutPreset } from '@/components/lab/LabLayoutSwitcher';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { CourseWorkspaceFile } from '@/lib/core/lab-types';
import { COURSE_LANG_ACCENT } from './CoursePracticeFileTabs';

export interface CourseConsoleEntry {
  level: 'log' | 'warn' | 'error';
  text: string;
}

interface CoursePracticeOutputPaneProps {
  layoutPreset: LabLayoutPreset;
  mobilePane: 'code' | 'output';
  outputTab: 'preview' | 'console';
  onOutputTabChange: (tab: 'preview' | 'console') => void;
  viewportMode: 'desktop' | 'mobile';
  onViewportModeChange: (mode: 'desktop' | 'mobile') => void;
  isReactRuntime: boolean;
  isNextjsRuntime: boolean;
  previewFiles: CourseWorkspaceFile[];
  workspaceFiles: CourseWorkspaceFile[];
  useTailwind: boolean;
  runNonce: number;
  srcDoc: string;
  logs: CourseConsoleEntry[];
  aiLoading: boolean;
  onExplainError: (errorText: string) => void;
  onOpenInCodeSandbox: () => void;
}

export function CoursePracticeOutputPane({
  layoutPreset,
  mobilePane,
  outputTab,
  onOutputTabChange,
  viewportMode,
  onViewportModeChange,
  isReactRuntime,
  isNextjsRuntime,
  previewFiles,
  workspaceFiles,
  useTailwind,
  runNonce,
  srcDoc,
  logs,
  aiLoading,
  onExplainError,
  onOpenInCodeSandbox,
}: CoursePracticeOutputPaneProps) {
  return (
    <section
      className={`flex-1 min-w-0 flex-col bg-background text-foreground ${
        layoutPreset === 'result' ? 'lg:max-w-none' : 'lg:max-w-[44%]'
      } ${mobilePane === 'code' ? 'hidden' : 'flex'} ${
        layoutPreset === 'focus' ? 'lg:hidden' : 'lg:flex'
      }`}
    >
      <div className="shrink-0 h-10 bg-white border-b border-border px-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onOutputTabChange('preview')}
            className={`h-7 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              outputTab === 'preview'
                ? 'bg-[#141413] text-white'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Aperçu
          </button>
          <button
            type="button"
            onClick={() => onOutputTabChange('console')}
            className={`h-7 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              outputTab === 'console'
                ? 'bg-[#141413] text-white'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            Console
            {!isReactRuntime && logs.length > 0 && (
              <span className="text-[10px] font-mono opacity-80">{logs.length}</span>
            )}
          </button>
        </div>

        {outputTab === 'preview' && (
          <div className="flex items-center gap-1 bg-muted p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => onViewportModeChange('desktop')}
              className={`w-6 h-6 rounded-md inline-flex items-center justify-center cursor-pointer ${
                viewportMode === 'desktop'
                  ? 'bg-white text-foreground shadow-xs'
                  : 'text-muted-foreground'
              }`}
              title="Vue bureau"
              aria-label="Vue bureau"
            >
              <Monitor className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onViewportModeChange('mobile')}
              className={`w-6 h-6 rounded-md inline-flex items-center justify-center cursor-pointer ${
                viewportMode === 'mobile'
                  ? 'bg-white text-foreground shadow-xs'
                  : 'text-muted-foreground'
              }`}
              title="Vue mobile"
              aria-label="Vue mobile"
            >
              <Smartphone className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <div
        className={`flex-1 min-h-0 overflow-auto ${
          outputTab === 'console' ? 'dark-scrollbar bg-[#181715]' : ''
        }`}
      >
        {isReactRuntime ? (
          <ReactSandpackRunner
            files={previewFiles}
            useTailwind={useTailwind}
            outputTab={outputTab}
            viewportMode={viewportMode}
            runNonce={runNonce}
          />
        ) : isNextjsRuntime ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-[#181715] text-[#FAF8F5]">
            <div className="max-w-md w-full rounded-2xl bg-[#1F1E1B] border border-[#2F2D28] p-6 space-y-5 text-center">
              <div className="space-y-1.5">
                <Badge className="bg-[#FAF8F5]/10 text-[#FAF8F5] border border-[#3D3B35] text-[10px] font-semibold">
                  Next.js App Router · Exécution Cloud
                </Badge>
                <h2 className="text-base font-extrabold text-white">
                  Exécute ton projet Next.js en 1 clic
                </h2>
                <p className="text-xs text-[#B8B3AA] leading-relaxed">
                  Écris ton code ici avec la sauvegarde automatique et le{' '}
                  <strong className="text-white">Tuteur IA</strong>, puis lance le serveur
                  Next.js complet sur CodeSandbox avec tes fichiers exacts.
                </p>
              </div>

              <div className="rounded-xl bg-[#141413] border border-[#262522] p-3 text-left space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C877E]">
                  Fichiers inclus automatiquement ({workspaceFiles.length})
                </p>
                <ul className="space-y-1 font-mono text-[11px] text-[#E8E5DE]">
                  {workspaceFiles.map((f) => (
                    <li key={f.path} className="flex items-center gap-2">
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: COURSE_LANG_ACCENT[f.language] ?? '#9C968B',
                        }}
                      />
                      <span className="truncate">{f.path}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Button
                type="button"
                onClick={onOpenInCodeSandbox}
                className="w-full h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Lancer le projet Next.js dans CodeSandbox
              </Button>
            </div>
          </div>
        ) : outputTab === 'preview' ? (
          <div className="w-full h-full flex items-stretch justify-center p-3 bg-muted">
            <iframe
              title="Aperçu en direct"
              sandbox="allow-scripts"
              srcDoc={srcDoc}
              className={`h-full bg-white rounded-xl border border-border transition-all duration-200 ${
                viewportMode === 'mobile' ? 'w-[375px] max-w-full' : 'w-full'
              }`}
            />
          </div>
        ) : (
          <div className="p-4 space-y-2 font-mono text-xs bg-[#181715] text-[#F5F2EC] min-h-full">
            {logs.length === 0 ? (
              <p className="text-[#8C877E]">Aucune sortie console.</p>
            ) : (
              logs.map((entry, idx) => (
                <div
                  key={idx}
                  className={`px-2.5 py-2 rounded-md flex items-start justify-between gap-2 ${
                    entry.level === 'error'
                      ? 'bg-red-500/15 text-red-300 border border-red-500/25'
                      : entry.level === 'warn'
                        ? 'bg-amber-500/15 text-amber-200'
                        : 'bg-[#23221F] text-[#FAF8F5]'
                  }`}
                >
                  <span className="min-w-0 break-words flex-1">{entry.text}</span>
                  {entry.level === 'error' && (
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => onExplainError(entry.text)}
                      className="shrink-0 px-2 py-0.5 rounded-md bg-red-500/20 hover:bg-red-500/35 text-red-100 text-[10px] font-sans font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                      title="Expliquer cette erreur avec le Tuteur IA"
                    >
                      <Sparkles className="w-3 h-3" />
                      Expliquer
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </section>
  );
}
