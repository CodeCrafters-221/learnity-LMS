'use client';

import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  RotateCw,
} from 'lucide-react';
import type { FlashcardsDeckBlock as FlashcardsDeckBlockData } from '@/lib/core/lesson-blocks';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export function FlashcardsDeckBlock({ block }: { block: FlashcardsDeckBlockData }) {
  const prefersReducedMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [masteredIds, setMasteredIds] = useState<Record<string, boolean>>({});

  const cards = block.cards;
  if (cards.length === 0) return null;

  const safeIdx = Math.min(index, cards.length - 1);
  const current = cards[safeIdx];
  const isMastered = Boolean(masteredIds[current.id]);
  const masteredCount = cards.filter((c) => masteredIds[c.id]).length;

  function goTo(nextIdx: number) {
    setFlipped(false);
    setIndex((nextIdx + cards.length) % cards.length);
  }

  function toggleMastered() {
    setMasteredIds((prev) => ({ ...prev, [current.id]: !prev[current.id] }));
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-xl bg-[#FFF3EC] dark:bg-[#FF5218]/15 text-[#FF5218] flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              FLASHCARDS INTERACTIVES
            </p>
            <h3 className="text-sm sm:text-base font-extrabold text-foreground">
              {block.title}
            </h3>
          </div>
        </div>

        <Badge
          variant="secondary"
          className="rounded-full px-2.5 py-1 text-[11px] font-mono font-bold tabular-nums"
        >
          {masteredCount}/{cards.length} maîtrisée{masteredCount > 1 ? 's' : ''}
        </Badge>
      </div>

      {/* Interactive Card */}
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        className="w-full text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] rounded-2xl"
        aria-label={flipped ? 'Afficher la question' : 'Retourner la flashcard'}
      >
        <motion.div
          key={`${current.id}-${flipped ? 'back' : 'front'}`}
          initial={prefersReducedMotion ? false : { opacity: 0.25, rotateX: flipped ? -14 : 14 }}
          animate={{ opacity: 1, rotateX: 0 }}
          transition={{ duration: 0.24, ease: 'easeOut' }}
          className={`min-h-[168px] rounded-2xl border p-6 flex flex-col justify-between gap-4 transition-colors ${
            flipped
              ? 'border-[#FF5218]/45 bg-[#FFF6F2] dark:bg-[#FF5218]/10'
              : 'border-border bg-background hover:border-foreground/30'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[10px] font-extrabold uppercase tracking-wider ${
                flipped ? 'text-[#FF5218]' : 'text-muted-foreground'
              }`}
            >
              {flipped ? 'Réponse' : `Carte ${safeIdx + 1} sur ${cards.length}`}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
              <RotateCw className="w-3 h-3" />
              Cliquer pour retourner
            </span>
          </div>

          <div className="space-y-2.5">
            <p className="text-base sm:text-lg font-bold text-foreground leading-snug">
              {flipped ? current.back : current.front}
            </p>
            {flipped && current.example && (
              <pre className="rounded-xl bg-[#141413] text-[#F5F2EB] px-3.5 py-2.5 text-xs font-mono overflow-x-auto">
                <code>{current.example}</code>
              </pre>
            )}
          </div>
        </motion.div>
      </button>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => goTo(safeIdx - 1)}
            disabled={cards.length <= 1}
            className="h-8 w-8 p-0 rounded-lg cursor-pointer"
            aria-label="Carte précédente"
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <div className="flex items-center gap-1 px-1.5">
            {cards.map((c, idx) => (
              <button
                key={c.id}
                type="button"
                onClick={() => goTo(idx)}
                aria-label={`Aller à la carte ${idx + 1}`}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === safeIdx
                    ? 'w-5 bg-[#FF5218]'
                    : masteredIds[c.id]
                      ? 'w-2 bg-emerald-500'
                      : 'w-2 bg-muted-foreground/30'
                }`}
              />
            ))}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => goTo(safeIdx + 1)}
            disabled={cards.length <= 1}
            className="h-8 w-8 p-0 rounded-lg cursor-pointer"
            aria-label="Carte suivante"
          >
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>

        <Button
          type="button"
          variant={isMastered ? 'default' : 'outline'}
          size="sm"
          onClick={toggleMastered}
          className={`h-8 rounded-lg text-xs font-bold gap-1.5 cursor-pointer ${
            isMastered
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
              : ''
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          {isMastered ? 'Maîtrisée' : 'Marquer maîtrisée'}
        </Button>
      </div>
    </section>
  );
}
