'use client';

import { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Bug, CheckCircle2, Lightbulb, RotateCcw } from 'lucide-react';
import type { SpotTheBugBlock as SpotTheBugBlockData } from '@/lib/core/lesson-blocks';
import { Badge } from '@/components/ui/badge';

export function SpotTheBugBlock({
  block,
  blockIndex,
}: {
  block: SpotTheBugBlockData;
  blockIndex?: number;
}) {
  const prefersReducedMotion = useReducedMotion();
  const [clickedLine, setClickedLine] = useState<number | null>(null);
  const [wrongLines, setWrongLines] = useState<number[]>([]);
  const [showHint, setShowHint] = useState(false);

  const lines = block.code.split('\n');
  const solved = clickedLine === block.bugLine;
  const anchorPrefix = blockIndex !== undefined ? `blk-${blockIndex}:` : '';

  function handleLineClick(lineNumber: number) {
    if (solved) return;
    setClickedLine(lineNumber);
    if (lineNumber !== block.bugLine && !wrongLines.includes(lineNumber)) {
      setWrongLines((prev) => [...prev, lineNumber]);
    }
  }

  function handleReset() {
    setClickedLine(null);
    setWrongLines([]);
    setShowHint(false);
  }

  return (
    <section className="rounded-2xl border border-border bg-card overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
              solved
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-[#FFF3EC] dark:bg-[#FF5218]/15 text-[#FF5218]'
            }`}
          >
            {solved ? <CheckCircle2 className="w-4 h-4" /> : <Bug className="w-4 h-4" />}
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              TROUVE L&apos;ERREUR · {block.language}
            </p>
            <h3 className="text-sm sm:text-base font-extrabold text-foreground truncate">
              {block.title}
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {block.hint && !solved && (
            <button
              type="button"
              onClick={() => setShowHint((h) => !h)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-background hover:border-[#FF5218] text-[11px] font-bold text-foreground cursor-pointer"
            >
              <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
              Indice
            </button>
          )}
          {(solved || wrongLines.length > 0) && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-background hover:border-foreground/40 text-[11px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Réinitialiser
            </button>
          )}
        </div>
      </div>

      <div className="p-5 space-y-4">
        <p className="text-sm text-muted-foreground">{block.prompt}</p>

        {showHint && block.hint && !solved && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-foreground flex items-start gap-2">
            <Lightbulb className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <span>{block.hint}</span>
          </div>
        )}

        {/* Clickable code lines */}
        <div className="rounded-xl bg-[#141413] text-[#F5F2EB] p-3 font-mono text-xs sm:text-[13px] overflow-x-auto space-y-0.5">
          {lines.map((line, idx) => {
            const lineNumber = idx + 1;
            const isSolvedLine = solved && lineNumber === block.bugLine;
            const isWrong = wrongLines.includes(lineNumber);

            return (
              <button
                key={lineNumber}
                type="button"
                data-anchor-id={`${anchorPrefix}bug-line-${lineNumber}`}
                data-anchor-kind="spot-bug-line"
                data-anchor-label={`Ligne ${lineNumber}`}
                onClick={() => handleLineClick(lineNumber)}
                className={`w-full text-left flex items-start gap-3 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  isSolvedLine
                    ? 'bg-emerald-500/25 ring-1 ring-emerald-400 text-white'
                    : isWrong
                      ? 'bg-red-500/20 text-red-200'
                      : 'hover:bg-white/10'
                }`}
              >
                <span className="w-5 text-right text-[#8D8982] select-none shrink-0 tabular-nums">
                  {lineNumber}
                </span>
                <span className="whitespace-pre flex-1">{line || ' '}</span>
                {isSolvedLine && (
                  <Badge className="bg-emerald-500 text-white text-[10px] font-bold h-auto py-0.5 px-2 shrink-0">
                    Bug trouvé
                  </Badge>
                )}
              </button>
            );
          })}
        </div>

        {/* Feedback */}
        {solved && (
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 space-y-2.5"
          >
            <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Bien vu ! Ligne {block.bugLine} identifiée
            </p>
            <p className="text-sm text-foreground leading-relaxed">{block.explanation}</p>
            {block.fixedLine && (
              <div className="rounded-lg bg-[#141413] text-emerald-300 px-3 py-2 font-mono text-xs overflow-x-auto">
                <span className="text-[#8D8982] mr-2">Correction :</span>
                <code>{block.fixedLine}</code>
              </div>
            )}
          </motion.div>
        )}

        {!solved && wrongLines.length > 0 && (
          <p className="text-xs font-medium text-muted-foreground">
            Pas celle-là ! Essaie une autre ligne{block.hint ? ' ou clique sur Indice.' : '.'}
          </p>
        )}
      </div>
    </section>
  );
}
