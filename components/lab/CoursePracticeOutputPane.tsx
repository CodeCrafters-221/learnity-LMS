'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  Monitor,
  PanelBottom,
  Smartphone,
  Sparkles,
  Terminal,
  Trash2,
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
  timestamp?: string;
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
  onClearLogs?: () => void;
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
  onClearLogs,
  aiLoading,
  onExplainError,
  onOpenInCodeSandbox,
}: CoursePracticeOutputPaneProps) {
  const [splitConsoleOpen, setSplitConsoleOpen] = useState(false);
  const consoleEndRef = useRef<HTMLDivElement | null>(null);
  const splitConsoleEndRef = useRef<HTMLDivElement | null>(null);

  const errorCount = logs.filter((l) => l.level === 'error').length;

  useEffect(() => {
    if (outputTab === 'console') {
      consoleEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    } else if (splitConsoleOpen) {
      splitConsoleEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [logs.length, outputTab, splitConsoleOpen]);

  const renderConsoleEntries = (endRef: React.RefObject<HTMLDivElement | null>) => (
    <>
      {logs.length === 0 ? (
        <p className="text-[#8C877E]">Aucune sortie console.</p>
      ) : (
        logs.map((entry, idx) => (
          <div
            key={idx}
            className={`px-2.5 py-1.5 rounded-md flex items-start justify-between gap-2 ${
              entry.level === 'error'
                ? 'bg-red-500/15 text-red-300 border border-red-500/25'
                : entry.level === 'warn'
                  ? 'bg-amber-500/15 text-amber-200'
                  : 'bg-[#23221F] text-[#FAF8F5]'
            }`}
          >
            {entry.timestamp && (
              <span className="text-[10px] text-[#7D786F] shrink-0 select-none pt-0.5 tabular-nums">
                {entry.timestamp}
              </span>
            )}
            <span className="min-w-0 break-words whitespace-pre-wrap flex-1">
              {entry.text}
            </span>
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
      <div ref={endRef} />
    </>
  );
  return (
    <section
      data-anchor-id="lab-output"
      data-anchor-kind="output"
      data-anchor-label={outputTab === 'console' ? 'Console de sortie' : 'Aperçu en direct'}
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
              <span
                className={`text-[10px] font-mono px-1 rounded ${
                  errorCount > 0
                    ? 'bg-red-500/20 text-red-400'
                    : 'opacity-80'
                }`}
              >
                {logs.length}
              </span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {!isReactRuntime && !isNextjsRuntime && outputTab === 'preview' && (
            <button
              type="button"
              onClick={() => setSplitConsoleOpen((v) => !v)}
              className={`h-7 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                splitConsoleOpen
                  ? 'bg-[#141413] text-white'
                  : 'text-muted-foreground hover:bg-muted'
              }`}
              title="Afficher ou masquer la console sous l'aperçu (vue fractionnée)"
            >
              <PanelBottom className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Split</span>
              {errorCount > 0 && (
                <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
              )}
            </button>
          )}

          {!isReactRuntime && !isNextjsRuntime && outputTab === 'console' && onClearLogs && logs.length > 0 && (
            <button
              type="button"
              onClick={onClearLogs}
              className="h-7 px-2 rounded-lg text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:bg-muted inline-flex items-center gap-1 cursor-pointer transition-colors"
              title="Effacer la console"
            >
              <Trash2 className="w-3 h-3" />
              <span className="hidden sm:inline">Effacer</span>
            </button>
          )}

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
        ) : (
          <div className="w-full h-full flex flex-col min-h-0">
            {/* Keep preview iframe mounted while on Console tab so JS executes and streams logs live */}
            <div
              className={`flex-1 min-h-0 flex-col ${
                outputTab === 'preview' ? 'flex' : 'hidden'
              }`}
            >
              <div className="flex-1 min-h-0 flex items-stretch justify-center p-3 bg-muted">
                <iframe
                  key={runNonce}
                  title="Aperçu en direct"
                  sandbox="allow-scripts"
                  srcDoc={srcDoc}
                  className={`h-full bg-white rounded-xl border border-border transition-all duration-200 ${
                    viewportMode === 'mobile' ? 'w-[375px] max-w-full' : 'w-full'
                  }`}
                />
              </div>

              {/* Collapsible split-view console drawer below preview */}
              <div className="shrink-0 border-t border-[#262522] bg-[#181715] text-[#F5F2EC]">
                <div className="h-8 px-3 bg-[#1F1E1B] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSplitConsoleOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#D5D1C8] hover:text-white cursor-pointer"
                  >
                    <Terminal className="w-3.5 h-3.5 text-[#FF5218]" />
                    <span>Console</span>
                    {logs.length > 0 && (
                      <span
                        className={`text-[10px] font-mono px-1.5 rounded ${
                          errorCount > 0
                            ? 'bg-red-500/20 text-red-300'
                            : 'bg-[#2A2824] text-[#C7C2B8]'
                        }`}
                      >
                        {logs.length}
                      </span>
                    )}
                    {splitConsoleOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[#9C968B]" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5 text-[#9C968B]" />
                    )}
                  </button>

                  {splitConsoleOpen && onClearLogs && logs.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearLogs}
                      className="text-[10px] font-semibold text-[#9C968B] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                      title="Effacer la console"
                    >
                      <Trash2 className="w-3 h-3" />
                      Effacer
                    </button>
                  )}
                </div>

                {splitConsoleOpen && (
                  <div className="h-44 overflow-y-auto dark-scrollbar p-3 space-y-1.5 font-mono text-xs border-t border-[#262522]">
                    {renderConsoleEntries(splitConsoleEndRef)}
                  </div>
                )}
              </div>
            </div>

            <div
              className={`p-4 space-y-2 font-mono text-xs bg-[#181715] text-[#F5F2EC] flex-1 overflow-y-auto dark-scrollbar ${
                outputTab === 'console' ? 'block' : 'hidden'
              }`}
            >
              {renderConsoleEntries(consoleEndRef)}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
