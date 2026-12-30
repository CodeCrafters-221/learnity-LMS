'use client';

import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CheckCircle2,
  Compass,
  Info,
  MessageSquareQuote,
  RotateCcw,
  UserRound,
} from 'lucide-react';
import type { StoryScenarioBlock as StoryScenarioBlockData } from '@/lib/core/lesson-blocks';
import { Badge } from '@/components/ui/badge';

export function StoryScenarioBlock({ block }: { block: StoryScenarioBlockData }) {
  const prefersReducedMotion = useReducedMotion();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedChoice = block.choices.find((c) => c.id === selectedId) ?? null;

  return (
    <section className="rounded-2xl border border-border bg-card overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 bg-[#141413] text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-[#FF5218]/20 text-[#FF5218] flex items-center justify-center shrink-0">
            <MessageSquareQuote className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5218]">
              MISE EN SITUATION
            </p>
            <h3 className="text-sm sm:text-base font-extrabold truncate">{block.title}</h3>
          </div>
        </div>
        {block.character && (
          <Badge
            variant="secondary"
            className="inline-flex items-center gap-1.5 rounded-full bg-white/10 text-white border border-white/15 px-3 py-1 text-[11px] font-semibold h-auto"
          >
            <UserRound className="w-3.5 h-3.5 text-[#FF5218]" />
            {block.character}
          </Badge>
        )}
      </div>

      {/* Story body */}
      <div className="p-5 sm:p-6 space-y-5">
        <p className="text-sm sm:text-[15px] leading-relaxed text-foreground bg-muted/50 border-l-4 border-[#FF5218] rounded-r-xl px-4 py-3">
          {block.context}
        </p>

        <div className="space-y-3">
          <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-[#FF5218]" />
            {block.question}
          </p>

          <div className="grid grid-cols-1 gap-2.5">
            {block.choices.map((choice) => {
              const isSelected = choice.id === selectedId;
              const showOutcomeTone = Boolean(selectedChoice) && isSelected;
              const isGood = Boolean(choice.isRecommended);

              return (
                <button
                  key={choice.id}
                  type="button"
                  onClick={() => setSelectedId(choice.id)}
                  className={`w-full text-left px-4 py-3.5 rounded-xl border transition-all flex items-center justify-between gap-3 cursor-pointer ${
                    showOutcomeTone
                      ? isGood
                        ? 'border-emerald-500 bg-emerald-500/10 text-foreground'
                        : 'border-amber-500 bg-amber-500/10 text-foreground'
                      : selectedChoice
                        ? 'border-border bg-background/50 text-muted-foreground hover:border-foreground/30 hover:text-foreground'
                        : 'border-border bg-background hover:border-[#FF5218] hover:bg-[#FFF6F2] dark:hover:bg-[#FF5218]/10 text-foreground'
                  }`}
                >
                  <span className="text-sm font-semibold">{choice.label}</span>
                  {showOutcomeTone &&
                    (isGood ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    ))}
                </button>
              );
            })}
          </div>
        </div>

        <AnimatePresence mode="wait">
          {selectedChoice && (
            <motion.div
              key={selectedChoice.id}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: 0.22 }}
              className={`rounded-xl border p-4 space-y-2 ${
                selectedChoice.isRecommended
                  ? 'border-emerald-500/35 bg-emerald-500/10'
                  : 'border-amber-500/35 bg-amber-500/10'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p
                  className={`text-xs font-extrabold uppercase tracking-wider ${
                    selectedChoice.isRecommended
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {selectedChoice.isRecommended ? 'Bon réflexe' : 'Piste à affiner'}
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Réessayer
                </button>
              </div>
              <p className="text-sm text-foreground leading-relaxed">{selectedChoice.outcome}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
