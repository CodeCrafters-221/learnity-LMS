'use client';

import { useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Lightbulb,
  RotateCcw,
  RotateCw,
} from 'lucide-react';
import type { Flashcard } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { RichFlashcardText } from './RichFlashcardText';
import type { FlashcardStatus } from './FlashcardDeck';

const SWIPE_THRESHOLD = 95;
const DRAG_ACTIVATION_PX = 12;

interface FlashcardStageProps {
  activeCard: Flashcard;
  activeStatus: FlashcardStatus;
  visibleCount: number;
  isFlipped: boolean;
  showHint: boolean;
  onFlip: () => void;
  onToggleHint: () => void;
  onPrev: () => void;
  onNext: () => void;
  onRate: (status: 'known' | 'review') => Promise<void> | void;
}

export function FlashcardStage({
  activeCard,
  activeStatus,
  visibleCount,
  isFlipped,
  showHint,
  onFlip,
  onToggleHint,
  onPrev,
  onNext,
  onRate,
}: FlashcardStageProps) {
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const pointerStartRef = useRef<{ x: number; y: number; active: boolean; moved: boolean }>({
    x: 0,
    y: 0,
    active: false,
    moved: false,
  });
  const suppressClickRef = useRef(false);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button[data-hint-toggle="true"]')) return;
    pointerStartRef.current = { x: e.clientX, y: e.clientY, active: true, moved: false };
    setIsDragging(false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start.active) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (!start.moved) {
      if (Math.abs(dx) < DRAG_ACTIVATION_PX && Math.abs(dy) < DRAG_ACTIVATION_PX) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        pointerStartRef.current.active = false;
        setDragX(0);
        setIsDragging(false);
        return;
      }
      pointerStartRef.current.moved = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
    }

    setDragX(dx);
  };

  const handlePointerUp = () => {
    const start = pointerStartRef.current;
    if (!start.active) return;
    const finalDx = dragX;
    pointerStartRef.current.active = false;
    setIsDragging(false);
    setDragX(0);

    if (start.moved) {
      suppressClickRef.current = true;
      if (finalDx >= SWIPE_THRESHOLD) {
        void onRate('known');
      } else if (finalDx <= -SWIPE_THRESHOLD) {
        void onRate('review');
      }
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 80);
    }
  };

  const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button[data-hint-toggle="true"]')) return;
    if (suppressClickRef.current) return;
    onFlip();
  };

  const swipeRatio = Math.min(1, Math.abs(dragX) / SWIPE_THRESHOLD);
  const swipeDirection = dragX > 24 ? 'right' : dragX < -24 ? 'left' : null;

  return (
    <div className="space-y-5">
      <div className="relative pt-1 pb-4 overflow-x-clip">
        {visibleCount > 2 && (
          <div
            aria-hidden="true"
            className="absolute inset-x-6 top-5 bottom-0 rounded-3xl bg-muted border border-border opacity-70"
          />
        )}
        {visibleCount > 1 && (
          <div
            aria-hidden="true"
            className="absolute inset-x-3 top-3 bottom-2 rounded-3xl bg-muted border border-border"
          />
        )}

        <div
          className="relative touch-pan-y"
          style={{
            transform: `translateX(${dragX}px) rotate(${dragX * 0.035}deg)`,
            transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {swipeDirection === 'right' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-5 left-5 z-20 px-3 py-1.5 rounded-full bg-[#1D9A56] text-white text-xs font-extrabold shadow-md inline-flex items-center gap-1"
              style={{ opacity: Math.max(0.25, swipeRatio) }}
            >
              <Check className="w-3.5 h-3.5" />
              Je maîtrise
            </div>
          )}
          {swipeDirection === 'left' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-5 right-5 z-20 px-3 py-1.5 rounded-full bg-[#D97706] text-white text-xs font-extrabold shadow-md inline-flex items-center gap-1"
              style={{ opacity: Math.max(0.25, swipeRatio) }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              À revoir
            </div>
          )}

          <div className="relative [perspective:1400px]">
            <div
              role="button"
              tabIndex={0}
              aria-label={
                isFlipped
                  ? 'Réponse affichée. Cliquer pour revenir à la question.'
                  : 'Question affichée. Cliquer pour révéler la réponse.'
              }
              onClick={handleCardClick}
              onKeyDown={(e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  onFlip();
                }
              }}
              className={`relative w-full min-h-[320px] sm:min-h-[360px] cursor-pointer select-none transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] [transform-style:preserve-3d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] focus-visible:ring-offset-2 rounded-3xl ${
                isFlipped ? '[transform:rotateY(180deg)]' : ''
              }`}
            >
              {/* FRONT FACE */}
              <div className="absolute inset-0 rounded-3xl bg-white border border-border shadow-[0_14px_38px_-18px_rgba(20,20,19,0.22)] p-7 sm:p-9 flex flex-col justify-between [backface-visibility:hidden] overflow-y-auto">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="secondary"
                      className="bg-background text-muted-foreground border border-border font-mono text-[10px] font-bold px-2 py-0.5 rounded-md h-auto"
                    >
                      {activeCard.ueCode}
                    </Badge>
                    <span className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
                      Notion clé
                    </span>
                  </div>
                  {activeStatus !== 'none' && (
                    <Badge
                      variant="secondary"
                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full h-auto ${
                        activeStatus === 'known'
                          ? 'bg-[#EAF7EF] text-[#1D9A56]'
                          : 'bg-[#FEF3C7] text-[#B45309]'
                      }`}
                    >
                      {activeStatus === 'known' ? '✓ Maîtrisée' : 'À revoir'}
                    </Badge>
                  )}
                </div>

                <div className="my-auto py-5 space-y-4">
                  <div className="text-xl sm:text-[26px] font-extrabold tracking-tight text-foreground leading-snug">
                    <RichFlashcardText text={activeCard.front} tone="light" align="center" />
                  </div>

                  {activeCard.hint && (
                    <div className="flex flex-col items-center gap-2">
                      <button
                        type="button"
                        data-hint-toggle="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleHint();
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-background hover:bg-muted border border-border text-[11px] font-bold text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                      >
                        <Lightbulb className="w-3.5 h-3.5 text-[#D97706]" />
                        {showHint ? 'Masquer l’indice' : 'Afficher l’indice'}
                      </button>
                      {showHint && (
                        <div className="max-w-md w-full rounded-xl bg-[#FEF9EC] border border-[#F3E2B3] px-4 py-2.5 text-xs text-[#6B5416] text-center leading-relaxed">
                          {activeCard.hint}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-center gap-1.5 text-xs text-[#9C978F]">
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Clique pour retourner · Glisse ← / → pour évaluer</span>
                </div>
              </div>

              {/* BACK FACE */}
              <div className="absolute inset-0 rounded-3xl bg-[#141413] text-white border border-[#2A2926] shadow-[0_16px_42px_-16px_rgba(20,20,19,0.45)] p-7 sm:p-9 flex flex-col justify-between [backface-visibility:hidden] [transform:rotateY(180deg)] overflow-y-auto">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="secondary"
                      className="bg-white/10 text-[#E8E5DE] border border-white/10 font-mono text-[10px] font-bold px-2 py-0.5 rounded-md h-auto"
                    >
                      {activeCard.ueCode}
                    </Badge>
                    <span className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
                      Réponse
                    </span>
                  </div>
                  <span className="text-[11px] text-[#9C978F] font-medium truncate max-w-[180px] sm:max-w-[260px]">
                    {activeCard.front.replace(/```[\s\S]*?```/g, '[code]')}
                  </span>
                </div>

                <div className="my-auto py-5 text-base sm:text-lg font-medium text-[#FAF8F5] leading-relaxed">
                  <RichFlashcardText text={activeCard.back} tone="dark" align="center" />
                </div>

                <div className="flex items-center justify-center gap-1.5 text-xs text-[#9C978F]">
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Évalue ta maîtrise ci-dessous ou glisse ← / →</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Controls row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={onPrev}
          aria-label="Carte précédente"
          className="h-10 px-3.5 rounded-xl border-input bg-white hover:bg-muted text-xs font-bold text-foreground gap-1 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Précédente</span>
        </Button>

        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            variant="secondary"
            onClick={() => void onRate('review')}
            className={`h-10 px-4 rounded-xl text-xs font-bold gap-1.5 cursor-pointer transition-colors ${
              activeStatus === 'review'
                ? 'bg-warning-subtle text-warning-foreground ring-1 ring-warning-border'
                : 'bg-warning-subtle/70 hover:bg-warning-subtle text-warning-foreground'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            À revoir
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => void onRate('known')}
            className={`h-10 px-4 rounded-xl text-xs font-bold gap-1.5 cursor-pointer transition-colors ${
              activeStatus === 'known'
                ? 'bg-success-subtle text-success-foreground ring-1 ring-success-border'
                : 'bg-success-subtle/70 hover:bg-success-subtle text-success-foreground'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
            Je maîtrise
          </Button>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={onNext}
          aria-label="Carte suivante"
          className="h-10 px-3.5 rounded-xl border-input bg-white hover:bg-muted text-xs font-bold text-foreground gap-1 cursor-pointer"
        >
          <span className="hidden sm:inline">Suivante</span>
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>

      {/* Subtle keyboard hints */}
      <div className="hidden sm:flex items-center justify-center flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#9C978F]">
        <span>
          <kbd className="px-1.5 py-0.5 rounded bg-muted border border-input font-mono text-[10px] text-[#5C5953]">
            Espace
          </kbd>{' '}
          Retourner
        </span>
        <span>
          <kbd className="px-1.5 py-0.5 rounded bg-muted border border-input font-mono text-[10px] text-[#5C5953]">
            ←
          </kbd>{' '}
          <kbd className="px-1.5 py-0.5 rounded bg-muted border border-input font-mono text-[10px] text-[#5C5953]">
            →
          </kbd>{' '}
          Naviguer
        </span>
        {activeCard.hint && (
          <span>
            <kbd className="px-1.5 py-0.5 rounded bg-muted border border-input font-mono text-[10px] text-[#5C5953]">
              H
            </kbd>{' '}
            Indice
          </span>
        )}
        <span>
          <kbd className="px-1.5 py-0.5 rounded bg-muted border border-input font-mono text-[10px] text-[#5C5953]">
            1
          </kbd>{' '}
          À revoir
        </span>
        <span>
          <kbd className="px-1.5 py-0.5 rounded bg-muted border border-input font-mono text-[10px] text-[#5C5953]">
            2
          </kbd>{' '}
          Je maîtrise
        </span>
      </div>
    </div>
  );
}
