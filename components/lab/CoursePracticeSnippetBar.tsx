'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { LessonCodeSnippet } from '@/lib/core/lesson-workspace';

interface CoursePracticeSnippetBarProps {
  snippets: LessonCodeSnippet[];
  activeIdx: number;
  onSelectSnippet: (snippet: LessonCodeSnippet, index: number) => void;
}

export function CoursePracticeSnippetBar({
  snippets,
  activeIdx,
  onSelectSnippet,
}: CoursePracticeSnippetBarProps) {
  if (snippets.length === 0) return null;
  const activeSnippet = snippets[activeIdx] ?? null;

  return (
    <footer className="shrink-0 bg-[#141413] text-[#FAF8F5] border-t border-[#262522] px-4 py-2.5">
      <div className="max-w-[1600px] mx-auto flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0 flex-1 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={activeIdx <= 0}
                onClick={() => onSelectSnippet(snippets[activeIdx - 1], activeIdx - 1)}
                className="w-7 h-7 rounded-lg bg-[#1F1E1B] border border-[#2F2D28] text-[#D5D1C8] hover:text-white disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
                aria-label="Étape précédente"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={activeIdx >= snippets.length - 1}
                onClick={() => onSelectSnippet(snippets[activeIdx + 1], activeIdx + 1)}
                className="w-7 h-7 rounded-lg bg-[#1F1E1B] border border-[#2F2D28] text-[#D5D1C8] hover:text-white disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
                aria-label="Étape suivante"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {snippets.map((snippet, index) => {
              const isActive = index === activeIdx;
              return (
                <button
                  key={snippet.id}
                  type="button"
                  onClick={() => onSelectSnippet(snippet, index)}
                  className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#FF5218] text-white border-[#FF5218]'
                      : 'bg-[#1F1E1B] text-[#C7C2B8] border-[#2F2D28] hover:text-white hover:border-[#4A4740]'
                  }`}
                >
                  {index + 1}. {snippet.title}
                </button>
              );
            })}
          </div>
        </div>

        {activeSnippet && (
          <p className="text-xs text-[#C7C2B8] truncate">
            <span className="font-semibold text-[#FF8A65] mr-1.5">
              {activeSnippet.title} :
            </span>
            Clique sur une étape pour charger son code dans{' '}
            <span className="font-mono text-[#FAF8F5]">{activeSnippet.suggestedFilePath}</span>.
          </p>
        )}
      </div>
    </footer>
  );
}
