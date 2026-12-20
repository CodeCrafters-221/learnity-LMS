'use client';

import {
  ArrowLeft,
  ArrowRight,
  GitCompare,
  Plus,
  Trash2,
  Volume2,
} from 'lucide-react';
import { AudioNoteRecorder } from '@/components/lab/AudioNoteRecorder';
import { ALL_FILE_TABS } from '@/components/lab/studio-checkpoints';
import type { ScrimCheckpoint, WorkspaceTabKey } from '@/lib/core/lab-types';

interface ScrimTimelineEditorProps {
  steps: ScrimCheckpoint[];
  activeIndex: number;
  compareEnabled: boolean;
  changedLinesCount: number;
  onSelectStep: (index: number) => void;
  onCaptureStep: () => void;
  onUpdateStep: (index: number, patch: Partial<ScrimCheckpoint>) => void;
  onMoveStep: (index: number, direction: -1 | 1) => void;
  onDeleteStep: (index: number) => void;
  onToggleCompare: () => void;
}

export function ScrimTimelineEditor({
  steps,
  activeIndex,
  compareEnabled,
  changedLinesCount,
  onSelectStep,
  onCaptureStep,
  onUpdateStep,
  onMoveStep,
  onDeleteStep,
  onToggleCompare,
}: ScrimTimelineEditorProps) {
  const active = steps[activeIndex] ?? steps[0];
  if (!active) return null;

  const isEndpoint = active.kind === 'start' || active.kind === 'solution';
  const canMoveLeft = !isEndpoint && activeIndex > 1;
  const canMoveRight = !isEndpoint && activeIndex < steps.length - 2;

  return (
    <footer className="shrink-0 bg-[#141413] text-[#FAF8F5] border-t border-[#262522] px-4 py-2.5">
      <div className="max-w-[1800px] mx-auto flex flex-col gap-2">
        {/* Track Row */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 min-w-0 flex-1">
            {steps.map((step, index) => {
              const isActive = index === activeIndex;
              const isSolution = step.kind === 'solution';
              return (
                <div key={step.id} className="flex items-center gap-1.5 shrink-0">
                  {index > 0 && (
                    <span
                      className={`w-4 sm:w-6 h-[2px] rounded-full ${
                        index <= activeIndex ? 'bg-[#FF5218]' : 'bg-[#2E2C27]'
                      }`}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectStep(index)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[#FF5218] text-white border-[#FF5218]'
                        : isSolution
                          ? 'bg-[#262522] text-emerald-300 border-emerald-500/30 hover:border-emerald-400'
                          : 'bg-[#1C1B18] text-[#C7C2B8] border-[#2C2A25] hover:text-white hover:border-[#4A4740]'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isActive ? 'bg-white' : isSolution ? 'bg-emerald-400' : 'bg-[#5A564E]'
                      }`}
                    />
                    <span>{step.label}</span>
                    {step.audioUrl && <Volume2 className="w-3 h-3 opacity-85" />}
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              onClick={onCaptureStep}
              className="ml-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#1F1E1B] border border-dashed border-[#FF5218]/60 text-[#FF9B76] hover:bg-[#FF5218]/15 hover:text-white cursor-pointer shrink-0 transition-colors"
              title="Capturer l’état actuel du code comme nouvelle étape intermédiaire"
            >
              <Plus className="w-3 h-3" />
              Capturer une étape
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeIndex > 0 && (
              <button
                type="button"
                onClick={onToggleCompare}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 border cursor-pointer ${
                  compareEnabled
                    ? 'bg-[#FF5218]/18 border-[#FF5218]/60 text-[#FF9B76]'
                    : 'bg-[#1F1E1B] border-[#2F2D28] text-[#B8B3AA] hover:text-white'
                }`}
                title="Surligner les lignes modifiées par rapport à l’étape précédente"
              >
                <GitCompare className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Diff</span>
                {compareEnabled && changedLinesCount > 0 && (
                  <span className="text-[10px] font-mono bg-[#FF5218]/30 px-1 rounded">
                    {changedLinesCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Active Step Quick Editor Row */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="text"
            value={active.label}
            onChange={(e) => onUpdateStep(activeIndex, { label: e.target.value })}
            aria-label="Nom de l’étape"
            className="h-7 w-32 sm:w-36 px-2.5 rounded-lg bg-[#1F1E1B] border border-[#32302B] text-[11px] font-bold text-[#FF9B76] focus:outline-none focus:border-[#FF5218]"
          />
          <input
            type="text"
            value={active.note}
            onChange={(e) => onUpdateStep(activeIndex, { note: e.target.value })}
            placeholder="Consigne courte affichée sous la timeline..."
            aria-label="Note pédagogique de l’étape"
            className="h-7 flex-1 min-w-[180px] px-2.5 rounded-lg bg-[#1F1E1B] border border-[#32302B] text-[11px] text-[#E5E0D7] placeholder:text-[#6E6B65] focus:outline-none focus:border-[#FF5218]"
          />

          <select
            value={active.focusFile ?? ''}
            onChange={(e) =>
              onUpdateStep(activeIndex, {
                focusFile: e.target.value ? (e.target.value as WorkspaceTabKey) : undefined,
              })
            }
            aria-label="Fichier focus"
            title="Fichier ouvert automatiquement sur cette étape"
            className="h-7 px-2 rounded-lg bg-[#1F1E1B] border border-[#32302B] text-[11px] text-[#C7C2B8]"
          >
            <option value="">Focus auto</option>
            {ALL_FILE_TABS.map((tab) => (
              <option key={tab.key} value={tab.key}>
                {tab.fileName}
              </option>
            ))}
          </select>

          <AudioNoteRecorder
            audioUrl={active.audioUrl}
            audioDurationSec={active.audioDurationSec}
            onChange={(audioPatch) => onUpdateStep(activeIndex, audioPatch)}
          />

          {!isEndpoint && (
            <div className="flex items-center gap-1 ml-auto">
              <button
                type="button"
                disabled={!canMoveLeft}
                onClick={() => onMoveStep(activeIndex, -1)}
                className="w-7 h-7 rounded-lg bg-[#1F1E1B] border border-[#32302B] text-[#C7C2B8] hover:text-white disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
                title="Déplacer à gauche"
                aria-label="Déplacer l’étape à gauche"
              >
                <ArrowLeft className="w-3 h-3" />
              </button>
              <button
                type="button"
                disabled={!canMoveRight}
                onClick={() => onMoveStep(activeIndex, 1)}
                className="w-7 h-7 rounded-lg bg-[#1F1E1B] border border-[#32302B] text-[#C7C2B8] hover:text-white disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
                title="Déplacer à droite"
                aria-label="Déplacer l’étape à droite"
              >
                <ArrowRight className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteStep(activeIndex)}
                className="w-7 h-7 rounded-lg bg-[#1F1E1B] border border-[#32302B] text-red-400 hover:bg-red-500/15 inline-flex items-center justify-center cursor-pointer"
                title="Supprimer cette étape"
                aria-label="Supprimer cette étape"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      </div>
    </footer>
  );
}
