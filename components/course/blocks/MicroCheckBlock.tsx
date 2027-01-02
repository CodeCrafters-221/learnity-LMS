'use client';

import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, RotateCcw, XCircle, Zap } from 'lucide-react';
import type { MicroCheckBlock as MicroCheckBlockData } from '@/lib/core/lesson-blocks';

export function MicroCheckBlock({
  block,
  blockIndex,
}: {
  block: MicroCheckBlockData;
  blockIndex?: number;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const isAnswered = selectedId !== null;
  const isCorrect = selectedId === block.correctOptionId;
  const anchorPrefix = blockIndex !== undefined ? `blk-${blockIndex}:` : '';

  return (
    <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-[#FFF3EC] dark:bg-[#FF5218]/15 text-[#FF5218] flex items-center justify-center shrink-0">
            <Zap className="w-4 h-4" />
          </span>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#FF5218]">
            {block.title || 'CHECK-IN EXPRESS'}
          </p>
        </div>

        {isAnswered && (
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Refaire
          </button>
        )}
      </div>

      <p className="text-sm sm:text-base font-bold text-foreground leading-snug">
        {block.question}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {block.options.map((opt) => {
          const picked = opt.id === selectedId;
          const rightOption = opt.id === block.correctOptionId;

          let toneClass =
            'border-border bg-background hover:border-[#FF5218] text-foreground';
          if (isAnswered && rightOption) {
            toneClass =
              'border-emerald-500 bg-emerald-500/10 text-foreground';
          } else if (picked && !isCorrect) {
            toneClass = 'border-red-500 bg-red-500/10 text-foreground';
          } else if (isAnswered) {
            toneClass = 'border-border bg-muted/40 text-muted-foreground opacity-75';
          }

          return (
            <button
              key={opt.id}
              type="button"
              disabled={isAnswered}
              data-anchor-id={`${anchorPrefix}micro-opt-${opt.id}`}
              data-anchor-kind="micro-check-option"
              data-anchor-label={opt.text.slice(0, 40)}
              onClick={() => setSelectedId(opt.id)}
              className={`px-4 py-3 rounded-xl border text-left text-sm font-semibold transition-all flex items-center justify-between gap-2 cursor-pointer disabled:cursor-default ${toneClass}`}
            >
              <span>{opt.text}</span>
              {isAnswered && rightOption && (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
              {picked && !isCorrect && (
                <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
              )}
            </button>
          );
        })}
      </div>

      {isAnswered && (
        <motion.div
          initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className={`rounded-xl border px-4 py-3 text-xs sm:text-sm leading-relaxed ${
            isCorrect
              ? 'border-emerald-500/35 bg-emerald-500/10 text-foreground'
              : 'border-amber-500/35 bg-amber-500/10 text-foreground'
          }`}
        >
          <span className="font-extrabold mr-1.5">
            {isCorrect ? 'Exact !' : 'Presque !'}
          </span>
          {block.explanation}
        </motion.div>
      )}
    </section>
  );
}
