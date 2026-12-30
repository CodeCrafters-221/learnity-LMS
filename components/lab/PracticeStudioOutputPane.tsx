'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Sparkles,
  Terminal,
  XCircle,
} from 'lucide-react';
import {
  DynamicReactSandpackRunner as ReactSandpackRunner,
  LabViewportToggle,
  isReactPracticeWorkspace,
  workspaceFilesToSandpackFiles,
} from '@/components/lab/studio-shared';
import type { LabLayoutPreset } from '@/components/lab/LabLayoutSwitcher';
import type {
  AutomatedTestCase,
  CodeLanguage,
  ExecutionResult,
  WorkspaceFiles,
} from '@/lib/core/lab-types';

export type PracticeOutputTab = 'preview' | 'console' | 'tests';

interface PracticeStudioOutputPaneProps {
  layoutPreset: LabLayoutPreset;
  mobilePane: 'code' | 'output';
  outputTab: PracticeOutputTab;
  onOutputTabChange: (tab: PracticeOutputTab) => void;
  previewViewport: 'desktop' | 'mobile';
  onPreviewViewportChange: (viewport: 'desktop' | 'mobile') => void;
  category?: string;
  tags?: string[];
  primaryLanguage: CodeLanguage;
  files: WorkspaceFiles;
  previewDoc: string;
  execution: ExecutionResult | null;
  tests: AutomatedTestCase[];
  passedCount: number;
  totalTests: number;
  aiActionLoading: boolean;
  onExplainError: (errorText?: string) => void;
}

export function PracticeStudioOutputPane({
  layoutPreset,
  mobilePane,
  outputTab,
  onOutputTabChange,
  previewViewport,
  onPreviewViewportChange,
  category,
  tags,
  primaryLanguage,
  files,
  previewDoc,
  execution,
  tests,
  passedCount,
  totalTests,
  aiActionLoading,
  onExplainError,
}: PracticeStudioOutputPaneProps) {
  return (
    <section
      className={`flex-1 min-w-0 flex-col bg-background text-foreground ${
        layoutPreset === 'result' ? 'lg:max-w-none' : 'lg:max-w-[46%]'
      } ${mobilePane === 'code' ? 'hidden' : 'flex'} ${
        layoutPreset === 'focus' ? 'lg:hidden' : 'lg:flex'
      }`}
    >
      <div className="shrink-0 h-10 bg-white border-b border-border px-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onOutputTabChange('preview')}
            className={`h-7 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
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
            className={`h-7 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              outputTab === 'console'
                ? 'bg-[#141413] text-white'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            Console
            {execution && execution.consoleLines.length > 0 && (
              <span className="text-[10px] font-mono opacity-80">
                {execution.consoleLines.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onOutputTabChange('tests')}
            className={`h-7 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              outputTab === 'tests'
                ? 'bg-[#141413] text-white'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Tests
            <span
              className={`text-[10px] font-mono px-1 rounded ${
                execution?.allPassed
                  ? 'bg-emerald-500/20 text-emerald-700'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              {passedCount}/{totalTests}
            </span>
          </button>
        </div>

        {outputTab === 'preview' && (
          <LabViewportToggle viewport={previewViewport} onChange={onPreviewViewportChange} />
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-auto">
        {outputTab === 'preview' &&
          (isReactPracticeWorkspace({ category, tags, files }) ? (
            <ReactSandpackRunner
              files={workspaceFilesToSandpackFiles(files, primaryLanguage)}
              useTailwind={true}
              outputTab="preview"
              viewportMode={previewViewport}
              runNonce={0}
            />
          ) : (
            <div className="w-full h-full flex items-stretch justify-center p-3 bg-muted">
              <iframe
                title="Aperçu en direct"
                sandbox="allow-scripts"
                srcDoc={previewDoc}
                className={`h-full bg-white rounded-xl border border-border transition-all duration-200 ${
                  previewViewport === 'mobile' ? 'w-[375px] max-w-full' : 'w-full'
                }`}
              />
            </div>
          ))}

        {outputTab === 'console' && (
          <div className="p-4 space-y-2 font-mono text-xs bg-[#181715] text-[#F5F2EC] min-h-full">
            {!execution ? (
              <p className="text-[#8C877E]">
                Clique sur « Lancer » (Ctrl+Entrée) pour voir la sortie console.
              </p>
            ) : (
              <>
                {execution.errorMessage && (
                  <div className="p-2.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{execution.errorMessage}</span>
                  </div>
                )}
                {execution.consoleLines.length === 0 && !execution.errorMessage ? (
                  <p className="text-[#8C877E]">
                    Aucune sortie console ({execution.durationMs} ms).
                  </p>
                ) : (
                  execution.consoleLines.map((line, i) => (
                    <div
                      key={i}
                      className={`px-2.5 py-2 rounded-md flex items-start justify-between gap-2 ${
                        line.level === 'error'
                          ? 'bg-red-500/15 text-red-300 border border-red-500/25'
                          : line.level === 'warn'
                            ? 'bg-amber-500/15 text-amber-200'
                            : 'bg-[#23221F] text-[#FAF8F5]'
                      }`}
                    >
                      <span className="min-w-0 break-words flex-1">{line.text}</span>
                      {line.level === 'error' && (
                        <button
                          type="button"
                          disabled={aiActionLoading}
                          onClick={() => onExplainError(line.text)}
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
              </>
            )}
          </div>
        )}

        {outputTab === 'tests' && (
          <div className="p-4 space-y-3">
            {!execution ? (
              <div className="rounded-xl bg-white border border-border p-4 space-y-2 text-xs text-muted-foreground">
                <p className="font-semibold text-foreground">
                  {tests.length} test(s) prêt(s) à vérifier
                </p>
                <p>
                  Clique sur « Valider » (Ctrl+Maj+Entrée) pour lancer les vérifications
                  automatiques.
                </p>
              </div>
            ) : (
              <>
                <div
                  className={`rounded-xl p-3 border text-xs font-semibold flex items-center justify-between ${
                    execution.allPassed
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <span>
                    {execution.allPassed
                      ? 'Tous les tests sont validés !'
                      : `${execution.passedCount}/${execution.totalTests} test(s) validé(s)`}
                  </span>
                  {!execution.allPassed && (
                    <button
                      type="button"
                      onClick={() => onExplainError()}
                      className="text-[11px] underline text-[#FF5218] cursor-pointer"
                    >
                      Demander un indice IA
                    </button>
                  )}
                </div>

                <ul className="space-y-2">
                  {execution.testResults.map((tr) => (
                    <li
                      key={tr.id}
                      className="rounded-xl bg-white border border-border p-3 flex items-start gap-2.5 text-xs"
                    >
                      {tr.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-semibold text-foreground">{tr.label}</p>
                        <p className="text-muted-foreground">{tr.message}</p>
                        {!tr.passed && tr.hint && (
                          <p className="text-[#FF5218] pt-0.5">Indice : {tr.hint}</p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
