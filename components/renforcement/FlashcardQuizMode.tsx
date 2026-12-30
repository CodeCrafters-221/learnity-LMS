'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Lightbulb, Sparkles, X } from 'lucide-react';
import type { Flashcard } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  RichFlashcardText,
  buildFlashQuiz,
  type FlashQuizQuestion,
} from './RichFlashcardText';

interface FlashcardQuizModeProps {
  cards: Flashcard[];
  onRateCard: (cardId: string, status: 'known' | 'review') => Promise<void>;
  onBackToCards: () => void;
}

export function FlashcardQuizMode({
  cards,
  onRateCard,
  onBackToCards,
}: FlashcardQuizModeProps) {
  const buildQuestions = useCallback(
    (subset?: Flashcard[]): FlashQuizQuestion[] => {
      const source = subset && subset.length > 0 ? subset : cards;
      if (cards.length < 2) return [];
      const pool = source.length >= 4 ? source : cards;
      return buildFlashQuiz(pool).filter((q) => source.some((s) => s.id === q.card.id));
    },
    [cards]
  );

  const [quizQuestions, setQuizQuestions] = useState<FlashQuizQuestion[]>(() => buildQuestions());
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizSelectedId, setQuizSelectedId] = useState<string | null>(null);
  const [quizScore, setQuizScore] = useState(0);
  const [quizWrongIds, setQuizWrongIds] = useState<string[]>([]);
  const [quizDone, setQuizDone] = useState(false);
  const [showQuizHint, setShowQuizHint] = useState(false);

  const startQuiz = useCallback(
    (subset?: Flashcard[]) => {
      const built = buildQuestions(subset);
      setQuizQuestions(built);
      setQuizIndex(0);
      setQuizSelectedId(null);
      setQuizScore(0);
      setQuizWrongIds([]);
      setQuizDone(false);
      setShowQuizHint(false);
    },
    [buildQuestions]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (quizDone) return;

      const activeQ = quizQuestions[quizIndex];
      if ((e.key === 'h' || e.key === 'H') && activeQ?.card.hint && quizSelectedId === null) {
        e.preventDefault();
        setShowQuizHint((prev) => !prev);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [quizDone, quizIndex, quizQuestions, quizSelectedId]);

  const handleSelectQuizChoice = async (choiceId: string, isCorrect: boolean) => {
    if (quizSelectedId !== null) return;
    const activeQ = quizQuestions[quizIndex];
    if (!activeQ) return;

    setQuizSelectedId(choiceId);
    if (isCorrect) {
      setQuizScore((s) => s + 1);
      await onRateCard(activeQ.card.id, 'known');
    } else {
      setQuizWrongIds((prev) =>
        prev.includes(activeQ.card.id) ? prev : [...prev, activeQ.card.id]
      );
      await onRateCard(activeQ.card.id, 'review');
    }
  };

  const handleNextQuizQuestion = () => {
    setShowQuizHint(false);
    if (quizIndex + 1 >= quizQuestions.length) {
      setQuizDone(true);
    } else {
      setQuizIndex((i) => i + 1);
      setQuizSelectedId(null);
    }
  };

  const activeQuizQ = quizQuestions[quizIndex];

  if (quizDone) {
    return (
      <div className="rounded-3xl border border-border bg-white p-8 sm:p-10 text-center space-y-6 shadow-[0_12px_36px_-18px_rgba(20,20,19,0.18)]">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-[#FFF4EE] border border-[#F3D7B6] flex items-center justify-center">
          <Sparkles className="w-6 h-6 text-[#FF5218]" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-2xl font-extrabold tracking-tight text-foreground">
            Quiz flash terminé : {quizScore} / {quizQuestions.length}
          </h3>
          <p className="text-sm text-muted-foreground">
            {Math.round((quizScore / Math.max(1, quizQuestions.length)) * 100)} % de bonnes
            réponses. Tes statuts « Maîtrisée » et « À revoir » ont été mis à jour.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {quizWrongIds.length > 0 && (
            <Button
              type="button"
              onClick={() => startQuiz(cards.filter((c) => quizWrongIds.includes(c.id)))}
              className="h-10 px-5 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
            >
              Revoir mes erreurs ({quizWrongIds.length})
            </Button>
          )}
          <Button
            type="button"
            onClick={() => startQuiz()}
            className="h-10 px-5 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
          >
            Refaire le quiz
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onBackToCards}
            className="h-10 px-4 rounded-xl border-input bg-white hover:bg-muted text-xs font-bold text-foreground cursor-pointer"
          >
            Retour aux cartes
          </Button>
        </div>
      </div>
    );
  }

  if (!activeQuizQ) return null;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-mono font-semibold text-muted-foreground tabular-nums">
            Question {quizIndex + 1} / {quizQuestions.length}
          </span>
          <span className="text-muted-foreground tabular-nums">
            Score : <span className="font-bold text-foreground">{quizScore}</span>
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden">
          <div
            className="h-full rounded-full bg-[#FF5218] transition-all duration-300 ease-out"
            style={{
              width: `${Math.round(((quizIndex + 1) / quizQuestions.length) * 100)}%`,
            }}
          />
        </div>
      </div>

      <div className="rounded-3xl bg-white border border-border p-6 sm:p-8 space-y-6 shadow-[0_14px_38px_-18px_rgba(20,20,19,0.18)]">
        <div className="space-y-2">
          <Badge
            variant="secondary"
            className="bg-[#FFF4EE] text-[#FF5218] border border-[#F3D7B6] font-mono text-[10px] font-bold px-2 py-0.5 rounded-md h-auto"
          >
            QUIZ FLASH · {activeQuizQ.card.ueCode}
          </Badge>
          <div className="text-xl sm:text-2xl font-extrabold text-foreground leading-snug">
            <RichFlashcardText text={activeQuizQ.card.front} tone="light" align="left" />
          </div>
          {activeQuizQ.card.hint && quizSelectedId === null && (
            <div className="pt-1 flex flex-col items-start gap-2">
              <button
                type="button"
                onClick={() => setShowQuizHint((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-background hover:bg-muted border border-border text-[11px] font-bold text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <Lightbulb className="w-3.5 h-3.5 text-[#D97706]" />
                {showQuizHint ? 'Masquer l’indice' : 'Afficher l’indice'}
                <kbd className="hidden sm:inline ml-0.5 px-1 py-0 rounded bg-muted border border-input font-mono text-[9px] text-[#5C5953]">
                  H
                </kbd>
              </button>
              {showQuizHint && (
                <div className="w-full rounded-xl bg-[#FEF9EC] border border-[#F3E2B3] px-4 py-2.5 text-xs text-[#6B5416] text-left leading-relaxed">
                  {activeQuizQ.card.hint}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2.5">
          {activeQuizQ.choices.map((choice, idx) => {
            const isAnswered = quizSelectedId !== null;
            const isSelected = quizSelectedId === choice.id;
            let cls =
              'border-border bg-background hover:border-[#141413] hover:bg-white text-foreground';
            if (isAnswered && choice.isCorrect) {
              cls = 'border-[#28A766] bg-[#EAF7EF] text-foreground';
            } else if (isAnswered && isSelected && !choice.isCorrect) {
              cls = 'border-[#D9383A] bg-[#FEECEE] text-foreground';
            } else if (isAnswered) {
              cls = 'border-border bg-white opacity-60 text-muted-foreground';
            }

            return (
              <button
                key={`${choice.id}-${idx}`}
                type="button"
                disabled={isAnswered}
                onClick={() => void handleSelectQuizChoice(choice.id, choice.isCorrect)}
                className={`w-full p-4 rounded-2xl border text-left text-sm flex items-start gap-3 transition-all ${
                  isAnswered ? 'cursor-default' : 'cursor-pointer'
                } ${cls}`}
              >
                <span className="font-mono text-xs font-bold text-muted-foreground mt-0.5 shrink-0">
                  {String.fromCharCode(65 + idx)}
                </span>
                <div className="flex-1 min-w-0">
                  <RichFlashcardText text={choice.text} tone="light" align="left" />
                </div>
                {isAnswered && choice.isCorrect && (
                  <Check className="w-4 h-4 text-[#1D9A56] shrink-0 mt-0.5" />
                )}
                {isAnswered && isSelected && !choice.isCorrect && (
                  <X className="w-4 h-4 text-[#D9383A] shrink-0 mt-0.5" />
                )}
              </button>
            );
          })}
        </div>

        {quizSelectedId !== null && (
          <div className="flex justify-end pt-1">
            <Button
              type="button"
              onClick={handleNextQuizQuestion}
              className="h-10 px-5 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
            >
              {quizIndex + 1 >= quizQuestions.length
                ? 'Voir mon score →'
                : 'Question suivante →'}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
