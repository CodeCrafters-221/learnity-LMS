'use client';

import { useCallback, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Check,
  Code2,
  Copy,
  GitBranch,
  ListOrdered,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { useHighlightedCode } from '@/hooks/use-highlighted-code';
import type {
  CodeSpotlightHighlight,
  SketchCardPayload,
  SketchFlowNode,
} from '@/lib/live/illustrator-tools';

export interface IllustratorSketchCardProps {
  card: SketchCardPayload;
  activeStepIndex: number;
  onSelectStep?: (stepIndex: number) => void;
  expanded?: boolean;
}

export function getSketchCardStepCount(card: SketchCardPayload): number {
  switch (card.kind) {
    case 'step_trace':
      return card.steps.length;
    case 'sketch_flow':
      return card.nodes.length;
    case 'code_spotlight':
      return card.highlights.length;
  }
}

export function getSketchCardKindMeta(kind: SketchCardPayload['kind']): {
  label: string;
  Icon: typeof ListOrdered;
} {
  switch (kind) {
    case 'step_trace':
      return { label: 'Trace pas-à-pas', Icon: ListOrdered };
    case 'sketch_flow':
      return { label: 'Schéma mental', Icon: GitBranch };
    case 'code_spotlight':
      return { label: 'Zoom code', Icon: Code2 };
  }
}

function StepTraceCardView({
  card,
  activeStepIndex,
  onSelectStep,
  expanded = false,
}: {
  card: Extract<SketchCardPayload, { kind: 'step_trace' }>;
  activeStepIndex: number;
  onSelectStep?: (stepIndex: number) => void;
  expanded?: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();
  const safeIndex = Math.max(0, Math.min(card.steps.length - 1, activeStepIndex));
  const currentStep = card.steps[safeIndex];

  return (
    <div className="space-y-3">
      {/* Stepper pills */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
        role="tablist"
        aria-label="Étapes de la trace"
      >
        {card.steps.map((step, idx) => {
          const isActive = idx === safeIndex;
          const isPast = idx < safeIndex;
          return (
            <button
              key={`${idx}-${step.label}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectStep?.(idx)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer border ${
                isActive
                  ? 'bg-[#FF5218] text-white border-[#FF5218] shadow-xs'
                  : isPast
                    ? 'bg-success-subtle text-success-foreground border-success-border hover:opacity-90'
                    : 'bg-card text-muted-foreground border-border hover:text-foreground'
              }`}
            >
              <span className="font-mono text-[10px] tabular-nums opacity-85">
                {idx + 1}
              </span>
              <span className="max-w-[140px] truncate">{step.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active step detail */}
      {currentStep && (
        <motion.div
          key={safeIndex}
          initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
          className="rounded-xl border border-border bg-card p-3 space-y-2.5 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex h-5 min-w-5 px-1.5 items-center justify-center rounded-md bg-[#FF5218]/15 text-[#FF5218] font-mono text-[11px] font-bold tabular-nums">
                #{safeIndex + 1}
              </span>
              <p className="text-xs sm:text-[13px] font-bold text-foreground truncate">
                {currentStep.label}
              </p>
            </div>
            <span className="text-[10px] font-mono text-muted-foreground tabular-nums shrink-0">
              {safeIndex + 1}/{card.steps.length}
            </span>
          </div>

          {currentStep.variables && currentStep.variables.length > 0 && (
            <div
              className={`grid gap-1.5 ${
                expanded
                  ? 'grid-cols-2 sm:grid-cols-3'
                  : 'grid-cols-2 sm:grid-cols-3'
              }`}
            >
              {currentStep.variables.map((variable, vIdx) => (
                <div
                  key={`${variable.name}-${vIdx}`}
                  className="rounded-lg border border-border bg-background px-2.5 py-1.5 flex items-baseline justify-between gap-2 min-w-0"
                >
                  <span className="font-mono text-[11px] font-semibold text-muted-foreground truncate">
                    {variable.name}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-foreground px-1.5 py-0.5 rounded bg-[#FCE068]/70 dark:bg-[#FCE068]/20 dark:text-[#F7E599] truncate">
                    {variable.value}
                  </span>
                </div>
              ))}
            </div>
          )}

          {currentStep.output && (
            <div className="rounded-lg bg-[#141413] text-[#F5F3EE] border border-[#2A2926] px-2.5 py-1.5 flex items-start gap-2 font-mono text-[11px]">
              <Terminal className="w-3.5 h-3.5 text-[#4ADE80] shrink-0 mt-0.5" />
              <span className="break-words">{currentStep.output}</span>
            </div>
          )}

          {currentStep.note && (
            <p className="text-[11.5px] leading-relaxed text-muted-foreground flex items-start gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#FF5218] shrink-0 mt-0.5" />
              <span>{currentStep.note}</span>
            </p>
          )}
        </motion.div>
      )}
    </div>
  );
}

function getFlowNodeClasses(
  tone: SketchFlowNode['tone'],
  isActive: boolean
): string {
  const ring = isActive
    ? 'ring-2 ring-[#FF5218] ring-offset-1 ring-offset-background shadow-sm'
    : '';
  switch (tone) {
    case 'accent':
      return `bg-[#FFEFE8] dark:bg-[#FF5218]/15 border-[#FF5218]/50 text-foreground ${ring}`;
    case 'success':
      return `bg-success-subtle border-success-border text-success-foreground ${ring}`;
    case 'warning':
      return `bg-warning-subtle border-warning-border text-warning-foreground ${ring}`;
    default:
      return `bg-card border-border text-foreground ${ring}`;
  }
}

function SketchFlowArrow({
  label,
  reducedMotion,
  delay,
}: {
  label?: string;
  reducedMotion: boolean;
  delay: number;
}) {
  return (
    <div className="flex flex-col items-center justify-center shrink-0 px-0.5">
      {label && (
        <span className="text-[9.5px] font-semibold text-[#FF5218] max-w-[78px] truncate mb-0.5">
          {label}
        </span>
      )}
      <svg
        width="36"
        height="18"
        viewBox="0 0 36 18"
        fill="none"
        aria-hidden="true"
        className="text-[#FF5218] overflow-visible"
      >
        <motion.path
          d="M2 10 C 11 4, 21 13, 31 9"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          initial={reducedMotion ? false : { pathLength: 0, opacity: 0.3 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.35, delay, ease: 'easeOut' }}
        />
        <motion.path
          d="M26 5.5 L 32.5 9 L 26.5 13"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.2, delay: delay + 0.25, ease: 'easeOut' }}
        />
      </svg>
    </div>
  );
}

function SketchFlowCardView({
  card,
  activeStepIndex,
  onSelectStep,
  expanded = false,
}: {
  card: Extract<SketchCardPayload, { kind: 'sketch_flow' }>;
  activeStepIndex: number;
  onSelectStep?: (stepIndex: number) => void;
  expanded?: boolean;
}) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const safeIndex = Math.max(0, Math.min(card.nodes.length - 1, activeStepIndex));

  const edgeByPair = useMemo(() => {
    const map = new Map<string, string | undefined>();
    for (const edge of card.edges) {
      map.set(`${edge.from}->${edge.to}`, edge.label);
    }
    return map;
  }, [card.edges]);

  const extraEdges = useMemo(() => {
    const sequentialPairs = new Set<string>();
    for (let i = 0; i < card.nodes.length - 1; i += 1) {
      sequentialPairs.add(`${card.nodes[i].id}->${card.nodes[i + 1].id}`);
    }
    const labelById = new Map(card.nodes.map((n) => [n.id, n.label]));
    return card.edges
      .filter((e) => !sequentialPairs.has(`${e.from}->${e.to}`))
      .map((e) => ({
        ...e,
        fromLabel: labelById.get(e.from) ?? e.from,
        toLabel: labelById.get(e.to) ?? e.to,
      }));
  }, [card.edges, card.nodes]);

  return (
    <div className="space-y-2.5">
      <div
        className={`flex items-center gap-1 overflow-x-auto no-scrollbar py-1.5 ${
          expanded ? 'flex-wrap justify-center gap-y-3' : ''
        }`}
      >
        {card.nodes.map((node, idx) => {
          const isActive = idx === safeIndex;
          const nextNode = card.nodes[idx + 1];
          const pairKey = nextNode ? `${node.id}->${nextNode.id}` : '';
          const hasForwardEdge = nextNode ? edgeByPair.has(pairKey) : false;
          const edgeLabel = nextNode ? edgeByPair.get(pairKey) : undefined;

          return (
            <div key={node.id} className="flex items-center shrink-0">
              <motion.button
                type="button"
                onClick={() => onSelectStep?.(idx)}
                initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.22, delay: idx * 0.06 }}
                className={`text-left rounded-xl border-2 px-3 py-2 min-w-[116px] max-w-[180px] transition-all cursor-pointer ${getFlowNodeClasses(
                  node.tone,
                  isActive
                )}`}
              >
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#FF5218]/15 text-[#FF5218] font-mono text-[9.5px] font-bold shrink-0">
                    {idx + 1}
                  </span>
                  <span className="text-[11.5px] font-bold leading-snug line-clamp-2">
                    {node.label}
                  </span>
                </div>
                {node.detail && (
                  <p className="mt-1 text-[10.5px] leading-snug text-muted-foreground line-clamp-2">
                    {node.detail}
                  </p>
                )}
              </motion.button>

              {nextNode && hasForwardEdge && (
                <SketchFlowArrow
                  label={edgeLabel}
                  reducedMotion={prefersReducedMotion}
                  delay={idx * 0.08 + 0.05}
                />
              )}
            </div>
          );
        })}
      </div>

      {extraEdges.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {extraEdges.map((edge, idx) => (
            <span
              key={`${edge.from}-${edge.to}-${idx}`}
              className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-0.5 text-[10.5px] text-muted-foreground"
            >
              <span className="font-semibold text-foreground">{edge.fromLabel}</span>
              <span className="text-[#FF5218] font-bold">→</span>
              <span className="font-semibold text-foreground">{edge.toLabel}</span>
              {edge.label && (
                <span className="text-[#FF5218] font-medium">({edge.label})</span>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function CodeSpotlightCardView({
  card,
  activeStepIndex,
  onSelectStep,
  expanded = false,
}: {
  card: Extract<SketchCardPayload, { kind: 'code_spotlight' }>;
  activeStepIndex: number;
  onSelectStep?: (stepIndex: number) => void;
  expanded?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const highlightedLines = useHighlightedCode(card.code, card.language);

  const highlightByLine = useMemo(() => {
    const map = new Map<number, { item: CodeSpotlightHighlight; index: number }>();
    card.highlights.forEach((item, index) => {
      map.set(item.line, { item, index });
    });
    return map;
  }, [card.highlights]);

  const activeHighlightIndex =
    card.highlights.length > 0
      ? Math.max(0, Math.min(card.highlights.length - 1, activeStepIndex))
      : -1;

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(card.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard failures
    }
  }, [card.code]);

  return (
    <div className="rounded-xl border border-[#2A2926] bg-[#141413] text-[#F5F3EE] overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[#262522] bg-[#1B1A18]">
        <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#FF9B76]">
          {card.language}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-semibold bg-[#262522] text-[#E8E5DE] hover:bg-[#35332F] hover:text-white transition-colors cursor-pointer"
          title="Copier l'extrait"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-[#4ADE80]" />
              <span>Copié</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Copier</span>
            </>
          )}
        </button>
      </div>

      <div
        className={`dark-scrollbar overflow-x-auto py-2 font-mono text-[12px] leading-relaxed ${
          expanded ? 'max-h-[44vh] overflow-y-auto' : 'max-h-[175px] overflow-y-auto'
        }`}
      >
        {highlightedLines.map((lineNode, idx) => {
          const lineNumber = idx + 1;
          const match = highlightByLine.get(lineNumber);
          const isFocused = match ? match.index === activeHighlightIndex : false;
          const isYellow = match?.item.tone === 'highlight';

          const rowBg = match
            ? isYellow
              ? 'bg-[#FCE068]/15 border-l-3 border-[#FCE068]'
              : 'bg-[#FF5218]/18 border-l-3 border-[#FF5218]'
            : 'border-l-3 border-transparent';

          return (
            <div
              key={lineNumber}
              onClick={match ? () => onSelectStep?.(match.index) : undefined}
              className={`px-3 py-0.5 flex items-baseline gap-3 ${rowBg} ${
                match ? 'cursor-pointer' : ''
              } ${isFocused ? 'ring-1 ring-inset ring-[#FF5218]/45' : ''}`}
            >
              <span className="w-5 text-right text-[10.5px] text-[#7D7870] select-none shrink-0 tabular-nums">
                {lineNumber}
              </span>
              <span className="whitespace-pre flex-1 min-w-0">
                {lineNode || ' '}
              </span>
              {match?.item.note && (
                <span
                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-sans font-semibold ${
                    isYellow
                      ? 'bg-[#FCE068]/20 text-[#FCE068]'
                      : 'bg-[#FF5218]/25 text-[#FFB094]'
                  }`}
                >
                  ← {match.item.note}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function IllustratorSketchCard({
  card,
  activeStepIndex,
  onSelectStep,
  expanded = false,
}: IllustratorSketchCardProps) {
  switch (card.kind) {
    case 'step_trace':
      return (
        <StepTraceCardView
          card={card}
          activeStepIndex={activeStepIndex}
          onSelectStep={onSelectStep}
          expanded={expanded}
        />
      );
    case 'sketch_flow':
      return (
        <SketchFlowCardView
          card={card}
          activeStepIndex={activeStepIndex}
          onSelectStep={onSelectStep}
          expanded={expanded}
        />
      );
    case 'code_spotlight':
      return (
        <CodeSpotlightCardView
          card={card}
          activeStepIndex={activeStepIndex}
          onSelectStep={onSelectStep}
          expanded={expanded}
        />
      );
  }
}
