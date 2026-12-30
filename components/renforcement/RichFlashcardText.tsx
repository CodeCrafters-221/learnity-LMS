'use client';

import { useMemo } from 'react';
import type { Flashcard } from '@/lib/core/types';

export interface FlashQuizQuestion {
  card: Flashcard;
  choices: { id: string; text: string; isCorrect: boolean }[];
}

export function shuffleList<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function buildFlashQuiz(cards: Flashcard[]): FlashQuizQuestion[] {
  const ordered = shuffleList(cards);
  return ordered.map((card) => {
    const distractors = shuffleList(
      cards.filter((other) => other.id !== card.id && other.back.trim() !== card.back.trim())
    )
      .filter(
        (candidate, idx, arr) =>
          arr.findIndex((x) => x.back.trim() === candidate.back.trim()) === idx
      )
      .slice(0, 3)
      .map((d) => ({
        id: d.id,
        text: d.back,
        isCorrect: false,
      }));

    const choices = shuffleList([
      { id: card.id, text: card.back, isCorrect: true },
      ...distractors,
    ]);

    return { card, choices };
  });
}

/**
 * Lightweight, safe renderer for fenced code blocks, inline `code`, and **bold**
 * without any HTML injection.
 */
export function RichFlashcardText({
  text,
  tone = 'light',
  align = 'center',
}: {
  text: string;
  tone?: 'light' | 'dark';
  align?: 'center' | 'left';
}) {
  const blocks = useMemo(() => {
    const parts: { type: 'text' | 'code'; content: string; lang?: string }[] = [];
    const regex = /```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push({ type: 'text', content: text.slice(lastIndex, match.index) });
      }
      parts.push({
        type: 'code',
        lang: match[1] || undefined,
        content: match[2].replace(/\n$/, ''),
      });
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < text.length) {
      parts.push({ type: 'text', content: text.slice(lastIndex) });
    }
    return parts;
  }, [text]);

  const renderInline = (segment: string, keyPrefix: string) => {
    const tokens = segment.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
    return tokens.map((tok, i) => {
      if (tok.startsWith('`') && tok.endsWith('`') && tok.length >= 2) {
        return (
          <code
            key={`${keyPrefix}-c-${i}`}
            className={`px-1.5 py-0.5 rounded-md font-mono text-[0.88em] ${
              tone === 'dark'
                ? 'bg-white/12 text-[#FFD6C4]'
                : 'bg-muted text-foreground border border-border'
            }`}
          >
            {tok.slice(1, -1)}
          </code>
        );
      }
      if (tok.startsWith('**') && tok.endsWith('**') && tok.length >= 4) {
        return (
          <strong key={`${keyPrefix}-b-${i}`} className="font-extrabold">
            {tok.slice(2, -2)}
          </strong>
        );
      }
      return <span key={`${keyPrefix}-t-${i}`}>{tok}</span>;
    });
  };

  return (
    <div
      className={`space-y-3 w-full ${align === 'center' ? 'text-center' : 'text-left'}`}
    >
      {blocks.map((block, idx) => {
        if (block.type === 'code') {
          return (
            <div
              key={`blk-${idx}`}
              className={`rounded-xl overflow-hidden text-left border ${
                tone === 'dark'
                  ? 'bg-[#0C0C0B] border-white/10'
                  : 'bg-[#141413] border-[#2A2926]'
              }`}
            >
              {block.lang && (
                <div className="px-3 py-1 border-b border-white/10 text-[10px] font-mono uppercase tracking-wider text-[#9C978F]">
                  {block.lang}
                </div>
              )}
              <pre className="p-3.5 text-xs sm:text-[13px] font-mono text-[#FAF8F5] overflow-x-auto leading-relaxed whitespace-pre">
                <code>{block.content}</code>
              </pre>
            </div>
          );
        }

        const trimmed = block.content.trim();
        if (!trimmed) return null;

        return (
          <p key={`blk-${idx}`} className="whitespace-pre-line">
            {renderInline(trimmed, `blk-${idx}`)}
          </p>
        );
      })}
    </div>
  );
}
