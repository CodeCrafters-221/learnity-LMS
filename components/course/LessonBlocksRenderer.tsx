'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Check, Clock, Code2, FileCode2, Maximize2, Sparkles, X, ZoomIn } from 'lucide-react';
import { AiRichResponse } from '@/components/ai/AiRichResponse';
import { FlashcardsDeckBlock } from '@/components/course/blocks/FlashcardsDeckBlock';
import { MicroCheckBlock } from '@/components/course/blocks/MicroCheckBlock';
import { SpotTheBugBlock } from '@/components/course/blocks/SpotTheBugBlock';
import { StoryScenarioBlock } from '@/components/course/blocks/StoryScenarioBlock';
import { CodeBlock } from '@/components/shared/CodeBlock';
import type {
  AtelierSignalTone,
  CalloutTone,
  ComparisonTone,
  LessonContentBlock,
  ZoneTone,
} from '@/lib/core/lesson-blocks';

/**
 * Renders lightweight inline markdown (**bold**, `code`, *italic*) inside cards, tables, and checklists.
 */
function renderInlineText(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-bold text-foreground">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="px-1.5 py-0.5 mx-0.5 rounded-md bg-muted border border-border text-[#C2410C] font-mono text-[11px] sm:text-[12px] font-semibold"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [text];
}

const COMPARISON_STYLES: Record<
  ComparisonTone,
  { wrapper: string; title: string; dot: string }
> = {
  danger: {
    wrapper: 'bg-[#FEF2F2] border-[#FECACA]',
    title: 'text-[#B91C1C]',
    dot: 'bg-[#DC2626]',
  },
  success: {
    wrapper: 'bg-[#F0FDF4] border-[#BBF7D0]',
    title: 'text-[#15803D]',
    dot: 'bg-[#16A34A]',
  },
  orange: {
    wrapper: 'bg-[#FFF7ED] border-[#FED7AA]',
    title: 'text-[#C2410C]',
    dot: 'bg-[#FF5218]',
  },
  neutral: {
    wrapper: 'bg-background border-border',
    title: 'text-foreground',
    dot: 'bg-[#141413]',
  },
};

const ZONE_STYLES: Record<ZoneTone, { wrapper: string; title: string }> = {
  green: {
    wrapper: 'bg-[#F0FDF4] border-[#BBF7D0] border-t-4 border-t-[#16A34A]',
    title: 'text-[#15803D]',
  },
  orange: {
    wrapper: 'bg-[#FFFBEB] border-[#FDE68A] border-t-4 border-t-[#D97706]',
    title: 'text-[#B45309]',
  },
  red: {
    wrapper: 'bg-[#FEF2F2] border-[#FECACA] border-t-4 border-t-[#DC2626]',
    title: 'text-[#B91C1C]',
  },
  neutral: {
    wrapper: 'bg-background border-border border-t-4 border-t-[#141413]',
    title: 'text-foreground',
  },
};

const CALLOUT_STYLES: Record<
  CalloutTone,
  { wrapper: string; title: string; body: string }
> = {
  accent: {
    wrapper: 'bg-[#FFF7ED] border-[#FED7AA] border-l-4 border-l-[#FF5218]',
    title: 'text-[#C2410C]',
    body: 'text-[#3D3B37]',
  },
  warning: {
    wrapper: 'bg-[#FFFBEB] border-[#FDE68A] border-l-4 border-l-[#D97706]',
    title: 'text-[#B45309]',
    body: 'text-[#3D3B37]',
  },
  dark: {
    wrapper: 'bg-[#141413] border-[#2A2926]',
    title: 'text-[#FBBF24]',
    body: 'text-[#EFECE6]',
  },
  info: {
    wrapper: 'bg-background border-border border-l-4 border-l-[#141413]',
    title: 'text-foreground',
    body: 'text-[#3D3B37]',
  },
};

const ATELIER_STEP_BADGE: Record<AtelierSignalTone, { badge: string; border: string }> = {
  dark: {
    badge: 'bg-[#141413] text-[#FBBF24]',
    border: 'border-t-[#141413]',
  },
  orange: {
    badge: 'bg-[#FF5218] text-white',
    border: 'border-t-[#FF5218]',
  },
  green: {
    badge: 'bg-[#15803D] text-white',
    border: 'border-t-[#15803D]',
  },
  amber: {
    badge: 'bg-[#B45309] text-white',
    border: 'border-t-[#B45309]',
  },
};

interface LessonBlocksRendererProps {
  blocks: LessonContentBlock[];
  lessonId: string;
  exerciseHref?: string;
  onOpenInIde?: (snippetCode?: string) => void;
}

export function LessonBlocksRenderer({
  blocks,
  lessonId,
  exerciseHref,
  onOpenInIde,
}: LessonBlocksRendererProps) {
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [zoomedImage, setZoomedImage] = useState<{ url: string; alt: string; caption?: string } | null>(null);

  const toggleCheck = (key: string) => {
    setCheckedItems((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-6">
      {blocks.map((block, index) => {
        const blockKey = `${lessonId}-blk-${index}`;

        if (block.type === 'markdown') {
          return (
            <div
              key={blockKey}
              data-anchor-id={`blk-${index}`}
              data-anchor-kind="markdown"
              data-anchor-label={block.title || `Section ${index + 1}`}
              className="rounded-2xl bg-white border border-border p-5 sm:p-6 space-y-3"
            >
              {block.title && (
                <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-foreground">
                  {block.title}
                </h2>
              )}
              <AiRichResponse content={block.content} />
            </div>
          );
        }

        if (block.type === 'code') {
          return (
            <div
              key={blockKey}
              data-anchor-id={`blk-${index}`}
              data-anchor-kind={`code:${block.language}`}
              data-anchor-label={block.title || `Code ${block.language}`}
              className="space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                {block.title ? (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#141413] text-[#FBBF24] text-[11px] font-extrabold uppercase tracking-wider">
                    <FileCode2 className="w-3.5 h-3.5" />
                    <span>{block.title}</span>
                  </div>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-1.5">
                  {onOpenInIde ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenInIde(block.code.trim())}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background hover:bg-[#141413] border border-border hover:border-[#141413] text-foreground hover:text-white text-[11px] font-bold transition-colors cursor-pointer"
                      >
                        <Code2 className="w-3.5 h-3.5 text-[#FF5218]" />
                        <span>Ouvrir dans l&apos;IDE du projet</span>
                      </button>
                      {exerciseHref && (
                        <Link
                          href={exerciseHref}
                          title="Ouvrir l'IDE en plein écran"
                          className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-background hover:bg-[#141413] border border-border hover:border-[#141413] text-muted-foreground hover:text-white transition-colors"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </>
                  ) : (
                    exerciseHref && (
                      <Link
                        href={exerciseHref}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background hover:bg-[#141413] border border-border hover:border-[#141413] text-foreground hover:text-white text-[11px] font-bold transition-colors"
                      >
                        <Code2 className="w-3.5 h-3.5 text-[#FF5218]" />
                        <span>Tester dans l&apos;IDE</span>
                      </Link>
                    )
                  )}
                </div>
              </div>
              <CodeBlock language={block.language} code={block.code} />
            </div>
          );
        }

        if (block.type === 'table') {
          return (
            <div
              key={blockKey}
              data-anchor-id={`blk-${index}`}
              data-anchor-kind="table"
              data-anchor-label={block.title || `Tableau ${index + 1}`}
              className="space-y-2.5"
            >
              {block.title && (
                <h3 className="text-sm sm:text-base font-extrabold text-foreground">
                  {block.title}
                </h3>
              )}
              <div className="overflow-x-auto rounded-2xl border border-border bg-white">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[#141413] text-white">
                      {block.headers.map((header, hIdx) => (
                        <th
                          key={`${blockKey}-h-${hIdx}`}
                          className="px-4 py-3 font-bold text-xs tracking-wide whitespace-nowrap"
                        >
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {block.rows.map((row, rIdx) => (
                      <tr
                        key={`${blockKey}-r-${rIdx}`}
                        data-anchor-id={`blk-${index}:row-${rIdx + 1}`}
                        data-anchor-kind="table-row"
                        className={rIdx % 2 === 1 ? 'bg-background/70' : 'bg-white'}
                      >
                        {row.map((cell, cIdx) => (
                          <td
                            key={`${blockKey}-r-${rIdx}-c-${cIdx}`}
                            className="px-4 py-3 text-[#3D3B37] align-top leading-relaxed"
                          >
                            {renderInlineText(cell, `${blockKey}-r-${rIdx}-c-${cIdx}`)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        }

        if (block.type === 'comparison') {
          const leftStyle = COMPARISON_STYLES[block.left.tone];
          const rightStyle = COMPARISON_STYLES[block.right.tone];
          return (
            <div
              key={blockKey}
              data-anchor-id={`blk-${index}`}
              data-anchor-kind="comparison"
              data-anchor-label={block.title || `Comparaison ${index + 1}`}
              className="space-y-2.5"
            >
              {block.title && (
                <h3 className="text-sm sm:text-base font-extrabold text-foreground">
                  {block.title}
                </h3>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  { col: block.left, style: leftStyle, side: 'left' },
                  { col: block.right, style: rightStyle, side: 'right' },
                ].map(({ col, style, side }) => (
                  <div
                    key={`${blockKey}-${side}`}
                    data-anchor-id={`blk-${index}:${side}`}
                    data-anchor-kind="comparison-side"
                    data-anchor-label={col.title}
                    className={`rounded-2xl border p-5 space-y-2.5 ${style.wrapper}`}
                  >
                    <p
                      className={`text-xs font-extrabold uppercase tracking-wider ${style.title}`}
                    >
                      {col.title}
                    </p>
                    <ul className="space-y-2">
                      {col.items.map((item, iIdx) => (
                        <li
                          key={`${blockKey}-${side}-${iIdx}`}
                          className="flex items-start gap-2.5 text-xs sm:text-sm text-[#2A2926] leading-relaxed"
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full mt-2 shrink-0 ${style.dot}`}
                          />
                          <span>
                            {renderInlineText(item, `${blockKey}-${side}-${iIdx}`)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (block.type === 'zones') {
          return (
            <div
              key={blockKey}
              data-anchor-id={`blk-${index}`}
              data-anchor-kind="zones"
              data-anchor-label={block.title || `Zones ${index + 1}`}
              className="space-y-2.5"
            >
              {block.title && (
                <h3 className="text-sm sm:text-base font-extrabold text-foreground">
                  {block.title}
                </h3>
              )}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {block.cards.map((card, cIdx) => {
                  const style = ZONE_STYLES[card.tone];
                  return (
                    <div
                      key={`${blockKey}-z-${cIdx}`}
                      data-anchor-id={`blk-${index}:zone-${cIdx + 1}`}
                      data-anchor-kind="zone-card"
                      data-anchor-label={card.title}
                      className={`rounded-2xl border p-4 space-y-1.5 ${style.wrapper}`}
                    >
                      <p className={`text-xs font-extrabold ${style.title}`}>
                        {card.title}
                      </p>
                      <p className="text-xs sm:text-[13px] text-[#3D3B37] leading-relaxed">
                        {renderInlineText(card.body, `${blockKey}-z-${cIdx}`)}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        }

        if (block.type === 'callout') {
          const style = CALLOUT_STYLES[block.tone];
          return (
            <div
              key={blockKey}
              data-anchor-id={`blk-${index}`}
              data-anchor-kind={`callout:${block.tone}`}
              data-anchor-label={block.title || `Encadré ${index + 1}`}
              className={`rounded-2xl border p-5 space-y-1.5 ${style.wrapper}`}
            >
              <p
                className={`text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1.5 ${style.title}`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{block.title}</span>
              </p>
              <p className={`text-xs sm:text-sm leading-relaxed ${style.body}`}>
                {renderInlineText(block.body, `${blockKey}-callout`)}
              </p>
            </div>
          );
        }

        if (block.type === 'live_coding_atelier') {
          return (
            <div
              key={blockKey}
              data-anchor-id={`blk-${index}`}
              data-anchor-kind="atelier"
              data-anchor-label={block.title || `Atelier ${index + 1}`}
              className="rounded-2xl border-2 border-[#141413] bg-white overflow-hidden"
            >
              {/* Dark Learnity Atelier Header */}
              <div className="bg-[#141413] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-[#FBBF24]">
                  {block.title}
                </p>
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[#EFECE6]">
                  {block.duration && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#FF5218]" />
                      {block.duration}
                    </span>
                  )}
                  {block.fileTarget && (
                    <span className="inline-flex items-center gap-1 font-mono text-[#FBBF24]">
                      <FileCode2 className="w-3.5 h-3.5" />
                      {block.fileTarget}
                    </span>
                  )}
                  {onOpenInIde ? (
                    <button
                      type="button"
                      onClick={() => onOpenInIde()}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>Coder à côté du cours →</span>
                    </button>
                  ) : (
                    exerciseHref && (
                      <Link
                        href={exerciseHref}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-[11px] font-bold transition-colors"
                      >
                        <Code2 className="w-3.5 h-3.5" />
                        <span>Ouvrir dans l&apos;IDE →</span>
                      </Link>
                    )
                  )}
                </div>
              </div>

              {/* 4-Signal Grid */}
              <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5 bg-background">
                {block.steps.map((step, sIdx) => {
                  const style = ATELIER_STEP_BADGE[step.tone];
                  return (
                    <div
                      key={`${blockKey}-st-${sIdx}`}
                      data-anchor-id={`blk-${index}:step-${step.number}`}
                      data-anchor-kind="atelier-step"
                      data-anchor-label={`${step.number} · ${step.label}`}
                      className={`rounded-xl bg-white border border-border border-t-2 p-4 space-y-2 ${style.border}`}
                    >
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider ${style.badge}`}
                      >
                        {step.number} · {step.label}
                      </span>
                      <p className="text-xs sm:text-[13px] text-[#2A2926] leading-relaxed whitespace-pre-line">
                        {renderInlineText(step.content, `${blockKey}-st-${sIdx}`)}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        }

        if (block.type === 'checklist') {
          const allItemKeys = block.columns.flatMap((col, cIdx) =>
            col.items.map((_, iIdx) => `${blockKey}-chk-${cIdx}-${iIdx}`)
          );
          const doneCount = allItemKeys.filter((k) => checkedItems[k]).length;

          return (
            <div
              key={blockKey}
              data-anchor-id={`blk-${index}`}
              data-anchor-kind="checklist"
              data-anchor-label={block.title || `Checklist ${index + 1}`}
              className="rounded-2xl border border-border bg-white p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-extrabold text-foreground">
                  {block.title}
                </h3>
                <span className="px-2.5 py-1 rounded-full bg-[#EAF7EF] text-[#1D9A56] text-[11px] font-bold">
                  {doneCount} / {allItemKeys.length} validés
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {block.columns.map((col, cIdx) => (
                  <div
                    key={`${blockKey}-col-${cIdx}`}
                    className="rounded-xl bg-background border border-border p-4 space-y-2.5"
                  >
                    <p className="text-xs font-extrabold text-[#C2410C]">{col.title}</p>
                    <ul className="space-y-2">
                      {col.items.map((item, iIdx) => {
                        const chkKey = `${blockKey}-chk-${cIdx}-${iIdx}`;
                        const checked = Boolean(checkedItems[chkKey]);
                        return (
                          <li key={chkKey}>
                            <button
                              type="button"
                              onClick={() => toggleCheck(chkKey)}
                              className="w-full text-left flex items-start gap-2.5 text-xs sm:text-[13px] cursor-pointer group"
                            >
                              <span
                                className={`w-4 h-4 rounded border mt-0.5 flex items-center justify-center shrink-0 transition-colors ${
                                  checked
                                    ? 'bg-[#1D9A56] border-[#1D9A56] text-white'
                                    : 'bg-white border-[#C8C3B8] group-hover:border-[#141413]'
                                }`}
                              >
                                {checked && <Check className="w-3 h-3" />}
                              </span>
                              <span
                                className={`leading-relaxed ${
                                  checked
                                    ? 'line-through text-muted-foreground'
                                    : 'text-[#2A2926]'
                                }`}
                              >
                                {renderInlineText(item, chkKey)}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          );
        }

        if (block.type === 'spaced_repetition') {
          return (
            <div
              key={blockKey}
              data-anchor-id={`blk-${index}`}
              data-anchor-kind="spaced_repetition"
              data-anchor-label={block.title || `Révision espacée ${index + 1}`}
              className="space-y-2.5"
            >
              <h3 className="text-sm sm:text-base font-extrabold text-foreground">
                {block.title}
              </h3>
              <div className="overflow-x-auto rounded-2xl border border-border bg-white">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-[#141413] text-white">
                      <th className="px-4 py-3 font-bold text-xs">Échéance</th>
                      <th className="px-4 py-3 font-bold text-xs">Défi de Rappel Actif</th>
                      <th className="px-4 py-3 font-bold text-xs whitespace-nowrap">Durée</th>
                      <th className="px-4 py-3 font-bold text-xs text-center">Fait</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {block.rows.map((row, rIdx) => {
                      const srKey = `${blockKey}-sr-${rIdx}`;
                      const checked = Boolean(checkedItems[srKey]);
                      return (
                        <tr
                          key={srKey}
                          className={checked ? 'bg-[#F2FBF6]' : rIdx % 2 === 1 ? 'bg-background/70' : 'bg-white'}
                        >
                          <td className="px-4 py-3 font-extrabold text-foreground whitespace-nowrap">
                            {row.due}
                          </td>
                          <td
                            className={`px-4 py-3 leading-relaxed ${
                              checked ? 'line-through text-muted-foreground' : 'text-[#2A2926]'
                            }`}
                          >
                            {renderInlineText(row.challenge, srKey)}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground font-semibold whitespace-nowrap">
                            {row.duration}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <button
                              type="button"
                              onClick={() => toggleCheck(srKey)}
                              aria-label={`Marquer ${row.due} comme fait`}
                              className={`w-5 h-5 rounded border inline-flex items-center justify-center cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-[#1D9A56] border-[#1D9A56] text-white'
                                  : 'bg-white border-[#C8C3B8] hover:border-[#141413]'
                              }`}
                            >
                              {checked && <Check className="w-3.5 h-3.5" />}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        }

        if (block.type === 'image') {
          const layoutClass =
            block.layout === 'compact'
              ? 'max-w-md mx-auto'
              : block.layout === 'centered'
                ? 'max-w-2xl mx-auto'
                : 'w-full';
          return (
            <figure
              key={blockKey}
              data-anchor-id={`blk-${index}`}
              data-anchor-kind="image"
              data-anchor-label={block.title || block.alt || `Illustration ${index + 1}`}
              className={`rounded-2xl bg-white border border-border p-3 sm:p-4 space-y-2.5 ${layoutClass}`}
            >
              {block.title && (
                <h3 className="text-sm sm:text-base font-extrabold text-foreground px-1">
                  {block.title}
                </h3>
              )}
              <button
                type="button"
                onClick={() =>
                  setZoomedImage({
                    url: block.url,
                    alt: block.alt || block.title || 'Illustration de la leçon',
                    caption: block.caption,
                  })
                }
                className="group relative block w-full overflow-hidden rounded-xl border border-border bg-background cursor-zoom-in text-left"
                aria-label="Agrandir l'illustration"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={block.url}
                  alt={block.alt || block.title || 'Illustration de la leçon'}
                  className="w-full h-auto max-h-[540px] object-contain mx-auto"
                />
                <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#141413]/85 text-white text-[11px] font-bold opacity-0 group-hover:opacity-100 transition-opacity">
                  <ZoomIn className="w-3.5 h-3.5" />
                  Agrandir
                </span>
              </button>
              {block.caption && (
                <figcaption className="text-xs text-muted-foreground leading-relaxed px-1">
                  {renderInlineText(block.caption, `${blockKey}-cap`)}
                </figcaption>
              )}
            </figure>
          );
        }

        if (block.type === 'story_scenario') {
          return (
            <div
              key={blockKey}
              data-anchor-id={`blk-${index}`}
              data-anchor-kind="story_scenario"
              data-anchor-label={block.title || `Mise en situation ${index + 1}`}
            >
              <StoryScenarioBlock block={block} />
            </div>
          );
        }

        if (block.type === 'flashcards_deck') {
          return (
            <div
              key={blockKey}
              data-anchor-id={`blk-${index}`}
              data-anchor-kind="flashcards_deck"
              data-anchor-label={block.title || `Flashcards ${index + 1}`}
            >
              <FlashcardsDeckBlock block={block} />
            </div>
          );
        }

        if (block.type === 'spot_the_bug') {
          return (
            <div
              key={blockKey}
              data-anchor-id={`blk-${index}`}
              data-anchor-kind="spot_the_bug"
              data-anchor-label={block.title || `Trouve l'erreur ${index + 1}`}
            >
              <SpotTheBugBlock block={block} blockIndex={index} />
            </div>
          );
        }

        if (block.type === 'micro_check') {
          return (
            <div
              key={blockKey}
              data-anchor-id={`blk-${index}`}
              data-anchor-kind="micro_check"
              data-anchor-label={block.title || `Check-in ${index + 1}`}
            >
              <MicroCheckBlock block={block} blockIndex={index} />
            </div>
          );
        }

        return null;
      })}

      {zoomedImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomedImage(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Illustration agrandie"
        >
          <div
            className="relative max-w-5xl max-h-[90vh] bg-white rounded-2xl p-3 sm:p-4 space-y-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setZoomedImage(null)}
              className="absolute top-3 right-3 w-8 h-8 rounded-full bg-[#141413] text-white flex items-center justify-center hover:bg-[#FF5218] transition-colors cursor-pointer z-10"
              aria-label="Fermer l'image"
            >
              <X className="w-4 h-4" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={zoomedImage.url}
              alt={zoomedImage.alt}
              className="max-h-[78vh] w-auto object-contain rounded-xl mx-auto"
            />
            {zoomedImage.caption && (
              <p className="text-xs text-muted-foreground text-center px-2">{zoomedImage.caption}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
