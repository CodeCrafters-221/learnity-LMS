'use client';

import { Check, CheckCircle2, ChevronRight, Lightbulb, X } from 'lucide-react';
import { LabMissionModal } from '@/components/lab/LabMissionModal';
import { languageToTab } from '@/components/lab/studio-checkpoints';
import { CodeBlock } from '@/components/shared/CodeBlock';
import { Button } from '@/components/ui/button';
import type {
  CodeLanguage,
  ExecutionResult,
  WorkspaceFiles,
} from '@/lib/core/lab-types';

interface PracticeStudioMissionModalProps {
  open: boolean;
  modeLabel: string;
  difficulty: string;
  durationLabel: string;
  xpReward: number;
  title: string;
  description: string;
  primaryLanguage: CodeLanguage;
  objectives: string[];
  instructions: string[];
  validationCriteria: string[];
  solutionFiles: WorkspaceFiles;
  solutionExplanation: string;
  solutionUnlocked: boolean;
  showSolution: boolean;
  onToggleShowSolution: () => void;
  onRevealSolution: () => void;
  execution: ExecutionResult | null;
  errorCount: number;
  passedCount: number;
  totalTests: number;
  onClose: () => void;
  onOpenAiTutor: () => void;
  onDockToSidebar?: () => void;
  onOpenConsole: () => void;
}

export function PracticeStudioMissionModal({
  open,
  modeLabel,
  difficulty,
  durationLabel,
  xpReward,
  title,
  description,
  primaryLanguage,
  objectives,
  instructions,
  validationCriteria,
  solutionFiles,
  solutionExplanation,
  solutionUnlocked,
  showSolution,
  onToggleShowSolution,
  onRevealSolution,
  execution,
  errorCount,
  passedCount,
  totalTests,
  onClose,
  onOpenAiTutor,
  onDockToSidebar,
  onOpenConsole,
}: PracticeStudioMissionModalProps) {
  return (
    <LabMissionModal
      open={open}
      onClose={onClose}
      onOpenAiTutor={onOpenAiTutor}
      onDockToSidebar={onDockToSidebar}
      badgeLabel={modeLabel}
      subtitle={`${difficulty} · ${durationLabel} · +${xpReward} XP`}
      title={title}
      progressLabel={totalTests > 0 ? `${passedCount}/${totalTests} tests` : undefined}
      progressDone={Boolean(execution?.allPassed && totalTests > 0)}
      leftContent={
        <>
          <div className="p-4 sm:p-5 rounded-2xl bg-[#201F1C] border border-[#2F2D28] space-y-3">
            <p className="text-sm leading-relaxed text-[#EAE5DC]">{description}</p>
            {objectives.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[#2F2D28]">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#9C968B]">
                  Objectifs
                </h3>
                <ul className="space-y-1.5 text-xs">
                  {objectives.map((obj, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-[#EAE5DC]">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#FF5218] shrink-0 mt-0.5" />
                      <span>{obj}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {instructions.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#9C968B]">
                Étapes à suivre
              </h3>
              <ol className="space-y-2">
                {instructions.map((step, idx) => (
                  <li
                    key={idx}
                    className="rounded-xl bg-[#201F1C] border border-[#2F2D28] p-3 flex items-start gap-2.5 text-xs text-[#EAE5DC]"
                  >
                    <span className="mt-0.5 w-5 h-5 rounded-md bg-[#181715] border border-[#3B3832] text-[#9C968B] text-[10px] font-mono font-bold inline-flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div className="space-y-2">
            <button
              type="button"
              onClick={onToggleShowSolution}
              className="w-full px-4 py-2.5 rounded-xl bg-[#201F1C] border border-[#2F2D28] hover:border-[#FBBF24]/50 text-left text-xs font-semibold text-[#FCD34D] inline-flex items-center justify-between gap-2 cursor-pointer transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <Lightbulb className="w-4 h-4" />
                {showSolution ? 'Masquer la solution' : 'Voir la solution guidée'}
              </span>
              <ChevronRight
                className={`w-4 h-4 transition-transform ${showSolution ? 'rotate-90' : ''}`}
              />
            </button>
            {showSolution && (
              <div className="p-4 rounded-xl bg-[#141413] border border-[#2F2D28] space-y-3 text-xs">
                {!solutionUnlocked ? (
                  <div className="text-center space-y-2.5 py-1">
                    <p className="text-[#B8B3AA]">
                      Essaie d’abord par toi-même. Tu peux aussi débloquer la solution
                      directement sur la timeline en bas.
                    </p>
                    <Button
                      type="button"
                      onClick={onRevealSolution}
                      className="h-8 px-3.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-semibold"
                    >
                      Révéler et charger la solution
                    </Button>
                  </div>
                ) : (
                  <>
                    {solutionExplanation && (
                      <p className="text-[#D8D3C9] leading-relaxed">{solutionExplanation}</p>
                    )}
                    <CodeBlock
                      language={primaryLanguage}
                      code={
                        solutionFiles[languageToTab(primaryLanguage)] ||
                        solutionFiles.js ||
                        solutionFiles.html
                      }
                    />
                  </>
                )}
              </div>
            )}
          </div>
        </>
      }
      rightContent={
        <>
          <div className="p-4 rounded-2xl bg-[#141413] border border-[#2F2D28] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#9C968B]">
                Vérifications en direct
              </h3>
              {execution?.allPassed ? (
                <span className="text-[11px] font-semibold text-emerald-400">OK</span>
              ) : errorCount > 0 ? (
                <button
                  type="button"
                  onClick={onOpenConsole}
                  className="text-[11px] font-semibold text-red-400 hover:underline cursor-pointer"
                >
                  Voir console
                </button>
              ) : null}
            </div>
            <ul className="space-y-2 text-xs">
              <li className="flex items-center gap-2.5">
                <span
                  className={`w-4.5 h-4.5 rounded-full inline-flex items-center justify-center shrink-0 ${
                    errorCount === 0
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'bg-red-500/20 text-red-400'
                  }`}
                >
                  {errorCount === 0 ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                </span>
                <span className={errorCount === 0 ? 'text-[#EAE5DC]' : 'text-red-300'}>
                  {errorCount === 0
                    ? 'Aucune erreur console'
                    : `${errorCount} erreur${errorCount > 1 ? 's' : ''} détectée${errorCount > 1 ? 's' : ''}`}
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <span
                  className={`w-4.5 h-4.5 rounded-full inline-flex items-center justify-center shrink-0 ${
                    execution?.allPassed
                      ? 'bg-emerald-500/20 text-emerald-400'
                      : 'bg-[#2A2824] text-[#8C877E]'
                  }`}
                >
                  <Check className="w-3 h-3" />
                </span>
                <span
                  className={execution?.allPassed ? 'text-emerald-200' : 'text-[#C7C2B8]'}
                >
                  Tests : {passedCount}/{totalTests} validé(s)
                </span>
              </li>
            </ul>
          </div>

          {validationCriteria.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#9C968B]">
                Critères de réussite
              </h3>
              <ul className="space-y-2">
                {validationCriteria.map((c, idx) => (
                  <li
                    key={idx}
                    className="rounded-xl bg-[#201F1C] border border-[#2F2D28] p-3 flex items-start gap-2 text-xs text-[#D8D3C9]"
                  >
                    <span className="text-[#FF5218] shrink-0">•</span>
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      }
    />
  );
}
