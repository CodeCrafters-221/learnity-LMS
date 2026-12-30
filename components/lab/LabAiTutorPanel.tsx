'use client';

import { Bot, Lightbulb, Loader2, Sparkles, X } from 'lucide-react';
import { AiRichResponse } from '@/components/ai/AiRichResponse';
import { LiveCoachButton } from '@/components/live-coach';
import { Button } from '@/components/ui/button';

export interface LabAiTutorPanelProps {
  open: boolean;
  onClose: () => void;
  loading: boolean;
  hintLevel: 1 | 2 | 3;
  onSelectHintLevel: (level: 1 | 2 | 3) => void;
  unlockedHints: Partial<Record<1 | 2 | 3, string>>;
  feedback: string | null;
  onRequestHint: (level: 1 | 2 | 3) => void;
  onExplainError: () => void;
  loadingLabel?: string;
}

const HINT_LEVELS = [
  { level: 1 as const, label: '1 · Piste', tag: 'Piste' },
  { level: 2 as const, label: '2 · Zone', tag: 'Zone ciblée' },
  { level: 3 as const, label: '3 · Guide', tag: 'Guidage' },
];

export function LabAiTutorPanel({
  open,
  onClose,
  loading,
  hintLevel,
  onSelectHintLevel,
  unlockedHints,
  feedback,
  onRequestHint,
  onExplainError,
  loadingLabel = 'Analyse de ton code…',
}: LabAiTutorPanelProps) {
  if (!open) return null;

  return (
    <aside className="absolute inset-y-0 left-0 z-20 w-full max-w-[360px] lg:static lg:z-auto lg:w-[340px] lg:max-w-none lg:shrink-0 bg-[#1A1916] text-[#F5F2EC] border-r border-[#262522] shadow-2xl lg:shadow-none flex flex-col">
      <div className="px-3.5 h-10 border-b border-[#262522] flex items-center justify-between gap-2 bg-[#161513] shrink-0">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#FAF8F5]">
          <Bot className="w-3.5 h-3.5 text-[#FF5218]" />
          <span>Tuteur IA</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-7 h-7 rounded-lg text-[#9C968B] hover:text-white hover:bg-[#262522] inline-flex items-center justify-center cursor-pointer transition-colors"
          aria-label="Fermer le Tuteur IA"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-3 text-xs leading-relaxed">
        {/* Progressive hint level selector */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-[#9C968B]">
            <span className="font-semibold uppercase tracking-wider">
              Indices progressifs
            </span>
            <span className="font-mono">
              {Object.keys(unlockedHints).length}/3
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-[#161513] border border-[#2F2D28]">
            {HINT_LEVELS.map(({ level, label }) => {
              const unlocked = Boolean(unlockedHints[level]);
              const selected = hintLevel === level;
              return (
                <button
                  key={level}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    onSelectHintLevel(level);
                    if (!unlocked) {
                      onRequestHint(level);
                    }
                  }}
                  className={`h-7 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                    unlocked
                      ? 'bg-[#FBBF24]/15 text-[#FCD34D]'
                      : selected
                        ? 'bg-[#2A2824] text-white'
                        : 'text-[#8C877E] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            disabled={loading}
            onClick={() => onRequestHint(hintLevel)}
            className="h-9 rounded-xl bg-[#2A2824] hover:bg-[#36332E] text-[#FAF8F5] border border-[#3B3832] text-xs font-semibold"
          >
            <Lightbulb className="w-3.5 h-3.5 mr-1.5 text-[#FBBF24]" />
            Indice {hintLevel}/3
          </Button>
          <Button
            type="button"
            disabled={loading}
            onClick={onExplainError}
            className="h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-semibold"
          >
            <Sparkles className="w-3.5 h-3.5 mr-1.5" />
            Expliquer
          </Button>
        </div>

        <LiveCoachButton variant="compact" context={{ surface: 'lab' }} />

        {loading && (
          <div className="p-4 rounded-xl bg-[#22201D] border border-[#2F2D28] flex items-center gap-2 text-[#B8B3AA]">
            <Loader2 className="w-4 h-4 animate-spin text-[#FF5218]" />
            {loadingLabel}
          </div>
        )}

        {feedback && !loading && (
          <div className="p-3.5 rounded-xl bg-[#22201D] border border-[#FF5218]/35 space-y-2">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#FF9B76]">
              <Sparkles className="w-3 h-3" />
              Explication
            </span>
            <AiRichResponse
              variant="dark"
              content={feedback}
              className="text-xs sm:text-[12.5px]"
            />
          </div>
        )}

        {HINT_LEVELS.filter(({ level }) => Boolean(unlockedHints[level])).map(
          ({ level, tag }) => (
            <div
              key={level}
              className="p-3.5 rounded-xl bg-[#22201D] border border-[#2F2D28] space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#FCD34D]">
                  <Lightbulb className="w-3 h-3" />
                  Indice {level}/3
                </span>
                <span className="text-[10px] text-[#8C877E]">{tag}</span>
              </div>
              <AiRichResponse
                variant="dark"
                content={unlockedHints[level] ?? ''}
                className="text-xs sm:text-[12.5px]"
              />
            </div>
          )
        )}
      </div>
    </aside>
  );
}
