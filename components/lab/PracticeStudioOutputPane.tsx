'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  PanelBottom,
  Sparkles,
  Terminal,
  Trash2,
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
  onClearConsole?: () => void;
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
  onClearConsole,
}: PracticeStudioOutputPaneProps) {
  const [splitConsoleOpen, setSplitConsoleOpen] = useState(false);
  const [showTestsConsole, setShowTestsConsole] = useState(true);
  const consoleEndRef = useRef<HTMLDivElement | null>(null);
  const splitConsoleEndRef = useRef<HTMLDivElement | null>(null);

  const isReact = isReactPracticeWorkspace({ category, tags, files });
  const consoleCount = execution?.consoleLines.length ?? 0;
  const hasConsoleError = Boolean(
    execution?.errorMessage ||
      execution?.consoleLines.some((l) => l.level === 'error')
  );

  useEffect(() => {
    if (outputTab === 'console') {
      consoleEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    } else if (splitConsoleOpen) {
      splitConsoleEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [consoleCount, execution?.errorMessage, outputTab, splitConsoleOpen]);

  const renderExecutionConsole = (endRef: React.RefObject<HTMLDivElement | null>) => (
    <>
      {!execution ? (
        <p className="text-[#8C877E]">
          Clique sur « Lancer » (Ctrl+Entrée) pour voir la sortie console.
        </p>
      ) : (
        <>
          {execution.errorMessage && (
            <div className="p-2.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span className="break-words">{execution.errorMessage}</span>
              </div>
              <button
                type="button"
                disabled={aiActionLoading}
                onClick={() => onExplainError(execution.errorMessage)}
                className="shrink-0 px-2 py-0.5 rounded-md bg-red-500/20 hover:bg-red-500/35 text-red-100 text-[10px] font-sans font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3 h-3" />
                Expliquer
              </button>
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
                className={`px-2.5 py-1.5 rounded-md flex items-start justify-between gap-2 ${
                  line.level === 'error'
                    ? 'bg-red-500/15 text-red-300 border border-red-500/25'
                    : line.level === 'warn'
                      ? 'bg-amber-500/15 text-amber-200'
                      : 'bg-[#23221F] text-[#FAF8F5]'
                }`}
              >
                <span className="min-w-0 break-words whitespace-pre-wrap flex-1">
                  {line.text}
                </span>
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
      <div ref={endRef} />
    </>
  );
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
                  ? 'bg-success-subtle text-success-foreground'
                  : 'bg-muted text-muted-foreground'
              }`}
            >
              {passedCount}/{totalTests}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {!isReact && outputTab === 'preview' && (
            <button
              type="button"
              onClick={() => setSplitConsoleOpen((v) => !v)}
              className={`h-7 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                splitConsoleOpen
                  ? 'bg-[#141413] text-white'
                  : 'text-muted-foreground hover:bg-muted'
              }`}
              title="Afficher ou masquer la console sous l'aperçu"
            >
              <PanelBottom className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Split</span>
              {hasConsoleError && (
                <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
              )}
            </button>
          )}

          {outputTab === 'console' && onClearConsole && (consoleCount > 0 || execution?.errorMessage) && (
            <button
              type="button"
              onClick={onClearConsole}
              className="h-7 px-2 rounded-lg text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:bg-muted inline-flex items-center gap-1 cursor-pointer transition-colors"
              title="Effacer la console"
            >
              <Trash2 className="w-3 h-3" />
              <span className="hidden sm:inline">Effacer</span>
            </button>
          )}

          {outputTab === 'preview' && (
            <LabViewportToggle viewport={previewViewport} onChange={onPreviewViewportChange} />
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-auto flex flex-col">
        <div
          className={
            outputTab === 'preview'
              ? 'w-full flex-1 min-h-0 flex flex-col'
              : 'hidden'
          }
        >
          {isReact ? (
            <ReactSandpackRunner
              files={workspaceFilesToSandpackFiles(files, primaryLanguage)}
              useTailwind={true}
              outputTab="preview"
              viewportMode={previewViewport}
              runNonce={0}
            />
          ) : (
            <>
              <div className="flex-1 min-h-0 flex items-stretch justify-center p-3 bg-muted">
                <iframe
                  title="Aperçu en direct"
                  sandbox="allow-scripts"
                  srcDoc={previewDoc}
                  className={`h-full bg-white rounded-xl border border-border transition-all duration-200 ${
                    previewViewport === 'mobile' ? 'w-[375px] max-w-full' : 'w-full'
                  }`}
                />
              </div>

              <div className="shrink-0 border-t border-[#262522] bg-[#181715] text-[#F5F2EC]">
                <div className="h-8 px-3 bg-[#1F1E1B] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSplitConsoleOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#D5D1C8] hover:text-white cursor-pointer"
                  >
                    <Terminal className="w-3.5 h-3.5 text-[#FF5218]" />
                    <span>Console</span>
                    {consoleCount > 0 && (
                      <span
                        className={`text-[10px] font-mono px-1.5 rounded ${
                          hasConsoleError
                            ? 'bg-red-500/20 text-red-300'
                            : 'bg-[#2A2824] text-[#C7C2B8]'
                        }`}
                      >
                        {consoleCount}
                      </span>
                    )}
                    {splitConsoleOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[#9C968B]" />
                    ) : (
                      <ChevronUp className="w-3.5 h-3.5 text-[#9C968B]" />
                    )}
                  </button>

                  {splitConsoleOpen && onClearConsole && consoleCount > 0 && (
                    <button
                      type="button"
                      onClick={onClearConsole}
                      className="text-[10px] font-semibold text-[#9C968B] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Effacer
                    </button>
                  )}
                </div>
                {splitConsoleOpen && (
                  <div className="h-44 overflow-y-auto dark-scrollbar p-3 space-y-1.5 font-mono text-xs border-t border-[#262522]">
                    {renderExecutionConsole(splitConsoleEndRef)}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {outputTab === 'console' && (
          <div className="p-4 space-y-2 font-mono text-xs bg-[#181715] text-[#F5F2EC] flex-1 overflow-y-auto dark-scrollbar">
            {renderExecutionConsole(consoleEndRef)}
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
                      ? 'bg-success-subtle border-success-border text-success-foreground'
                      : 'bg-warning-subtle border-warning-border text-warning-foreground'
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
                      className="rounded-xl bg-white border border-border p-3 flex items-start justify-between gap-2.5 text-xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        {tr.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-semibold text-foreground">{tr.label}</p>
                          <p className="text-muted-foreground break-words">{tr.message}</p>
                          {!tr.passed && tr.hint && (
                            <p className="text-[#FF5218] pt-0.5">Indice : {tr.hint}</p>
                          )}
                        </div>
                      </div>
                      {!tr.passed && (
                        <button
                          type="button"
                          disabled={aiActionLoading}
                          onClick={() => onExplainError(`${tr.label} — ${tr.message}`)}
                          className="shrink-0 px-2 py-1 rounded-lg bg-[#FF5218]/10 hover:bg-[#FF5218]/20 text-[#FF5218] text-[10px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                          title="Expliquer cet échec avec le Tuteur IA"
                        >
                          <Sparkles className="w-3 h-3" />
                          Expliquer
                        </button>
                      )}
                    </li>
                  ))}
                </ul>

                {(execution.consoleLines.length > 0 || execution.errorMessage) && (
                  <div className="rounded-xl border border-[#262522] bg-[#181715] text-[#F5F2EC] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowTestsConsole((v) => !v)}
                      className="w-full px-3 py-2 bg-[#1F1E1B] flex items-center justify-between text-[11px] font-semibold text-[#D5D1C8] hover:text-white cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Terminal className="w-3.5 h-3.5 text-[#FF5218]" />
                        Sortie console ({execution.consoleLines.length})
                      </span>
                      {showTestsConsole ? (
                        <ChevronUp className="w-3.5 h-3.5 text-[#9C968B]" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-[#9C968B]" />
                      )}
                    </button>
                    {showTestsConsole && (
                      <div className="p-3 space-y-1.5 font-mono text-[11px] max-h-44 overflow-y-auto dark-scrollbar border-t border-[#262522]">
                        {execution.errorMessage && (
                          <div className="p-2 rounded-md bg-red-500/15 border border-red-500/30 text-red-300">
                            {execution.errorMessage}
                          </div>
                        )}
                        {execution.consoleLines.map((line, idx) => (
                          <div
                            key={idx}
                            className={`px-2 py-1 rounded ${
                              line.level === 'error'
                                ? 'bg-red-500/15 text-red-300'
                                : line.level === 'warn'
                                  ? 'bg-amber-500/15 text-amber-200'
                                  : 'bg-[#23221F] text-[#FAF8F5]'
                            }`}
                          >
                            {line.text}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
