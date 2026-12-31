'use client';

import { Compass, Layers, Navigation, X } from 'lucide-react';
import type { LiveLessonFocusState } from '@/lib/live/visual-tools';

export interface LiveLessonFocusBarProps {
  activeFocus: LiveLessonFocusState | null;
  isAutoFollow: boolean;
  whiteboardCount: number;
  whiteboardOpen: boolean;
  onResumeAutoFollow: () => void;
  onClearFocus: () => void;
  onToggleWhiteboard: () => void;
}

/**
 * Floating synchronized reading cursor indicator for Learnity lessons.
 * Shows the currently focused section and surfaces "Revenir au suivi auto"
 * whenever the student scrolls manually.
 */
export function LiveLessonFocusBar({
  activeFocus,
  isAutoFollow,
  whiteboardCount,
  whiteboardOpen,
  onResumeAutoFollow,
  onClearFocus,
  onToggleWhiteboard,
}: LiveLessonFocusBarProps) {
  if (!activeFocus && whiteboardCount === 0) return null;

  return (
    <div
      data-live-coach-panel="true"
      className="sticky top-16 sm:top-[68px] z-20 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#FF5218]/35 bg-card/95 backdrop-blur-md px-3.5 py-2 shadow-sm"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="relative flex h-2.5 w-2.5 shrink-0">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FF5218] opacity-75" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#FF5218]" />
        </span>

        {activeFocus ? (
          <div className="min-w-0 flex items-center gap-1.5 text-xs">
            <span className="font-bold text-[#FF5218] shrink-0">
              Suivi Coach :
            </span>
            <span className="font-semibold text-foreground truncate max-w-[180px] sm:max-w-[300px]">
              {activeFocus.sectionLabel || activeFocus.sectionId}
            </span>
          </div>
        ) : (
          <span className="text-xs font-semibold text-muted-foreground">
            Supports visuels du Coach disponibles
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {!isAutoFollow && activeFocus && (
          <button
            type="button"
            onClick={onResumeAutoFollow}
            className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-[11px] font-bold transition-colors cursor-pointer"
          >
            <Navigation className="w-3 h-3" />
            <span>Revenir au suivi auto</span>
          </button>
        )}

        {isAutoFollow && activeFocus && (
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFEFE8] text-[#C93B10] text-[10px] font-bold">
            <Compass className="w-3 h-3" />
            Suivi auto actif
          </span>
        )}

        {whiteboardCount > 0 && (
          <button
            type="button"
            onClick={onToggleWhiteboard}
            className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
              whiteboardOpen
                ? 'bg-[#141413] text-white border-[#141413]'
                : 'bg-background hover:bg-muted text-foreground border-border'
            }`}
          >
            <Layers className="w-3 h-3 text-[#FF5218]" />
            <span>Tableau blanc ({whiteboardCount})</span>
          </button>
        )}

        {activeFocus && (
          <button
            type="button"
            onClick={onClearFocus}
            title="Masquer le marqueur de section"
            aria-label="Masquer le marqueur de section"
            className="w-7 h-7 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
