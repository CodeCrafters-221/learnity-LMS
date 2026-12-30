'use client';

import { Check, ChevronRight, Lightbulb, X } from 'lucide-react';
import { AiRichResponse } from '@/components/ai/AiRichResponse';
import { LabMissionModal } from '@/components/lab/LabMissionModal';
import type { WorkspaceFileLanguage } from '@/lib/core/lab-types';

interface AtelierStep {
  number: number;
  label: string;
  content: string;
}

interface CoursePracticeMissionModalProps {
  open: boolean;
  courseTitle: string;
  lessonTitle: string;
  missionSourceText: string;
  exerciseHint?: string;
  showExerciseHint: boolean;
  onToggleExerciseHint: () => void;
  errorCount: number;
  outputCount: number;
  activeFileLanguage: WorkspaceFileLanguage;
  steps?: AtelierStep[];
  checkedSteps: number[];
  onToggleStep: (stepNumber: number) => void;
  onClose: () => void;
  onOpenAiTutor: () => void;
  onDockToSidebar?: () => void;
  onOpenConsole: () => void;
}

export function CoursePracticeMissionModal({
  open,
  courseTitle,
  lessonTitle,
  missionSourceText,
  exerciseHint,
  showExerciseHint,
  onToggleExerciseHint,
  errorCount,
  outputCount,
  activeFileLanguage,
  steps,
  checkedSteps,
  onToggleStep,
  onClose,
  onOpenAiTutor,
  onDockToSidebar,
  onOpenConsole,
}: CoursePracticeMissionModalProps) {
  const totalSteps = steps?.length ?? 0;
  const completedStepsCount = steps
    ? steps.filter((s) => checkedSteps.includes(s.number)).length
    : 0;
  const stepsProgressPct =
    totalSteps > 0 ? Math.round((completedStepsCount / totalSteps) * 100) : 0;

  return (
    <LabMissionModal
      open={open}
      onClose={onClose}
      onOpenAiTutor={onOpenAiTutor}
      onDockToSidebar={onDockToSidebar}
      subtitle={courseTitle}
      title={lessonTitle}
      progressLabel={
        totalSteps > 0 ? `${completedStepsCount}/${totalSteps} étapes` : undefined
      }
      progressDone={totalSteps > 0 && completedStepsCount === totalSteps}
      leftContent={
        <>
          <div className="p-4 sm:p-5 rounded-2xl bg-[#201F1C] border border-[#2F2D28]">
            <AiRichResponse
              variant="dark"
              content={missionSourceText}
              className="text-sm leading-relaxed"
            />
          </div>

          {exerciseHint && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={onToggleExerciseHint}
                className="w-full px-4 py-2.5 rounded-xl bg-[#201F1C] border border-[#2F2D28] hover:border-[#FBBF24]/50 text-left text-xs font-semibold text-[#FCD34D] inline-flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <Lightbulb className="w-4 h-4" />
                  {showExerciseHint
                    ? 'Masquer l’indice de l’exercice'
                    : 'Voir l’indice de l’exercice'}
                </span>
                <ChevronRight
                  className={`w-4 h-4 transition-transform ${
                    showExerciseHint ? 'rotate-90' : ''
                  }`}
                />
              </button>
              {showExerciseHint && (
                <div className="p-4 rounded-xl bg-[#FBBF24]/10 border border-[#FBBF24]/25">
                  <AiRichResponse
                    variant="dark"
                    content={exerciseHint}
                    className="text-xs sm:text-[13px]"
                  />
                </div>
              )}
            </div>
          )}
        </>
      }
      rightContent={
        <>
          <div className="p-4 rounded-2xl bg-[#141413] border border-[#2F2D28] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#9C968B]">
                Vérifications en direct
              </h3>
              {errorCount === 0 ? (
                <span className="text-[11px] font-semibold text-emerald-400">OK</span>
              ) : (
                <button
                  type="button"
                  onClick={onOpenConsole}
                  className="text-[11px] font-semibold text-red-400 hover:underline cursor-pointer"
                >
                  Voir console
                </button>
              )}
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
                  {errorCount === 0 ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <X className="w-3 h-3" />
                  )}
                </span>
                <span className={errorCount === 0 ? 'text-[#EAE5DC]' : 'text-red-300'}>
                  {errorCount === 0
                    ? 'Aucune erreur console'
                    : `${errorCount} erreur${errorCount > 1 ? 's' : ''} détectée${errorCount > 1 ? 's' : ''}`}
                </span>
              </li>
              {(activeFileLanguage === 'javascript' ||
                activeFileLanguage === 'typescript' ||
                outputCount > 0) && (
                <li className="flex items-center gap-2.5">
                  <span
                    className={`w-4.5 h-4.5 rounded-full inline-flex items-center justify-center shrink-0 ${
                      outputCount > 0
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-[#2A2824] text-[#8C877E]'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                  </span>
                  <span className={outputCount > 0 ? 'text-[#EAE5DC]' : 'text-[#8C877E]'}>
                    {outputCount > 0
                      ? `Sortie console (${outputCount} ligne${outputCount > 1 ? 's' : ''})`
                      : 'En attente d’une sortie console'}
                  </span>
                </li>
              )}
            </ul>
          </div>

          {steps && steps.length > 0 && (
            <div className="space-y-2.5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#9C968B]">
                    Étapes à valider
                  </h3>
                  <span
                    className={`text-[11px] font-mono font-semibold ${
                      completedStepsCount === totalSteps
                        ? 'text-emerald-400'
                        : 'text-[#C7C2B8]'
                    }`}
                  >
                    {completedStepsCount}/{totalSteps}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#2A2824] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      completedStepsCount === totalSteps ? 'bg-emerald-400' : 'bg-[#FF5218]'
                    }`}
                    style={{ width: `${stepsProgressPct}%` }}
                  />
                </div>
              </div>
              <ol className="space-y-2">
                {steps.map((step) => {
                  const isChecked = checkedSteps.includes(step.number);
                  return (
                    <li
                      key={step.number}
                      className={`rounded-xl border p-3 transition-colors ${
                        isChecked
                          ? 'bg-emerald-500/10 border-emerald-500/35'
                          : 'bg-[#201F1C] border-[#2F2D28]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleStep(step.number)}
                        className="w-full text-left flex items-start gap-2.5 cursor-pointer"
                      >
                        <span
                          className={`mt-0.5 w-5 h-5 rounded-md border inline-flex items-center justify-center shrink-0 transition-colors ${
                            isChecked
                              ? 'bg-emerald-500 border-emerald-500 text-white'
                              : 'bg-[#181715] border-[#3B3832] text-[#9C968B] text-[10px] font-mono font-bold'
                          }`}
                        >
                          {isChecked ? <Check className="w-3 h-3" /> : step.number}
                        </span>
                        <span className="min-w-0 flex-1 space-y-1">
                          <span
                            className={`block text-xs font-bold ${
                              isChecked
                                ? 'text-emerald-200 line-through decoration-emerald-400/50'
                                : 'text-[#FAF8F5]'
                            }`}
                          >
                            {step.label}
                          </span>
                          <AiRichResponse
                            variant="dark"
                            content={step.content}
                            className="text-xs"
                          />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </>
      }
    />
  );
}
