'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Layers,
  Lightbulb,
  Maximize2,
  Minimize2,
  RotateCcw,
  RotateCw,
  Shuffle,
  Sparkles,
  X,
} from 'lucide-react';
import type { Flashcard } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export type FlashcardStatus = 'known' | 'review' | 'none';
type DeckFilter = 'all' | 'review' | 'known';
type DeckMode = 'cards' | 'quiz';

interface FlashcardDeckProps {
  ueCode: string;
  ueTitle: string;
  cards: Flashcard[];
  knownIds: string[];
  reviewIds: string[];
  isSignedIn: boolean;
  onMarkCard: (cardId: string, status: FlashcardStatus) => Promise<void> | void;
  onResetMastery: (cardIds: string[]) => Promise<void> | void;
}

interface FlashQuizQuestion {
  card: Flashcard;
  choices: { id: string; text: string; isCorrect: boolean }[];
}

function shuffleList<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Lightweight, safe renderer for fenced code blocks, inline `code`, and **bold**
 * without any HTML injection.
 */
function RichFlashcardText({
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
                : 'bg-[#F1EFEA] text-[#141413] border border-[#E5E1D9]'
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

function buildFlashQuiz(cards: Flashcard[]): FlashQuizQuestion[] {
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

const SWIPE_THRESHOLD = 95;
const DRAG_ACTIVATION_PX = 12;

export function FlashcardDeck({
  ueCode,
  ueTitle,
  cards,
  knownIds,
  reviewIds,
  isSignedIn,
  onMarkCard,
  onResetMastery,
}: FlashcardDeckProps) {
  const [mode, setMode] = useState<DeckMode>('cards');
  const [filter, setFilter] = useState<DeckFilter>('all');
  const [orderIds, setOrderIds] = useState<string[]>(() => cards.map((c) => c.id));
  const [isShuffled, setIsShuffled] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [localStatus, setLocalStatus] = useState<Record<string, FlashcardStatus>>({});

  // Swipe / drag state (mobile & mouse)
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const pointerStartRef = useRef<{ x: number; y: number; active: boolean; moved: boolean }>({
    x: 0,
    y: 0,
    active: false,
    moved: false,
  });
  const suppressClickRef = useRef(false);

  // Flash Quiz mode state
  const [quizQuestions, setQuizQuestions] = useState<FlashQuizQuestion[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizSelectedId, setQuizSelectedId] = useState<string | null>(null);
  const [quizScore, setQuizScore] = useState(0);
  const [quizWrongIds, setQuizWrongIds] = useState<string[]>([]);
  const [quizDone, setQuizDone] = useState(false);
  const [showQuizHint, setShowQuizHint] = useState(false);

  // Sync card order only when the actual set of flashcard IDs changes
  const cardsSignature = useMemo(() => cards.map((c) => c.id).join('|'), [cards]);
  useEffect(() => {
    setOrderIds(cardsSignature ? cardsSignature.split('|') : []);
    setIsShuffled(false);
    setCurrentIndex(0);
    setIsFlipped(false);
    setShowHint(false);
    setIsCompleted(false);
    setMode('cards');
  }, [cardsSignature]);

  // Clear hint whenever card changes
  useEffect(() => {
    setShowHint(false);
  }, [currentIndex, filter, isCompleted]);

  const persistedKnownSet = useMemo(() => new Set(knownIds), [knownIds]);
  const persistedReviewSet = useMemo(() => new Set(reviewIds), [reviewIds]);

  const getStatus = useCallback(
    (cardId: string): FlashcardStatus => {
      if (cardId in localStatus) return localStatus[cardId];
      if (persistedKnownSet.has(cardId)) return 'known';
      if (persistedReviewSet.has(cardId)) return 'review';
      return 'none';
    },
    [localStatus, persistedKnownSet, persistedReviewSet]
  );

  // Ordered deck objects
  const orderedCards = useMemo(() => {
    const byId = new Map(cards.map((c) => [c.id, c]));
    const ordered: Flashcard[] = [];
    for (const id of orderIds) {
      const card = byId.get(id);
      if (card) ordered.push(card);
    }
    for (const card of cards) {
      if (!ordered.some((c) => c.id === card.id)) ordered.push(card);
    }
    return ordered;
  }, [cards, orderIds]);

  // Summary counts over all UE cards
  const stats = useMemo(() => {
    let known = 0;
    let review = 0;
    for (const card of cards) {
      const s = getStatus(card.id);
      if (s === 'known') known++;
      else if (s === 'review') review++;
    }
    return {
      total: cards.length,
      known,
      review,
      remaining: Math.max(0, cards.length - known - review),
      masteryPercent: cards.length > 0 ? Math.round((known / cards.length) * 100) : 0,
    };
  }, [cards, getStatus]);

  // Active deck based on filter
  const visibleCards = useMemo(() => {
    if (filter === 'all') return orderedCards;
    return orderedCards.filter((card) => getStatus(card.id) === filter);
  }, [orderedCards, filter, getStatus]);

  const safeIndex = visibleCards.length > 0 ? Math.min(currentIndex, visibleCards.length - 1) : 0;
  const activeCard = visibleCards[safeIndex];
  const activeStatus = activeCard ? getStatus(activeCard.id) : 'none';

  const handleFlip = useCallback(() => {
    if (!activeCard || isCompleted) return;
    setIsFlipped((prev) => !prev);
  }, [activeCard, isCompleted]);

  const handlePrev = useCallback(() => {
    if (visibleCards.length === 0) return;
    setIsCompleted(false);
    setIsFlipped(false);
    setShowHint(false);
    setCurrentIndex((prev) => (prev > 0 ? prev - 1 : visibleCards.length - 1));
  }, [visibleCards.length]);

  const handleNext = useCallback(() => {
    if (visibleCards.length === 0) return;
    setIsFlipped(false);
    setShowHint(false);
    if (safeIndex + 1 >= visibleCards.length) {
      setIsCompleted(true);
    } else {
      setCurrentIndex(safeIndex + 1);
    }
  }, [visibleCards.length, safeIndex]);

  const handleRate = useCallback(
    async (status: 'known' | 'review') => {
      if (!activeCard) return;
      setLocalStatus((prev) => ({ ...prev, [activeCard.id]: status }));

      const willRemoveFromFilter = filter !== 'all' && filter !== status;
      const isLast = safeIndex + 1 >= visibleCards.length;

      if (isSignedIn) {
        try {
          await onMarkCard(activeCard.id, status);
        } catch {
          // Keep optimistic local state silently
        }
      }

      setIsFlipped(false);
      setShowHint(false);

      if (willRemoveFromFilter) {
        const nextLen = visibleCards.length - 1;
        if (nextLen <= 0) {
          setIsCompleted(true);
        } else if (safeIndex >= nextLen) {
          setCurrentIndex(Math.max(0, nextLen - 1));
        }
      } else if (isLast) {
        setIsCompleted(true);
      } else {
        setCurrentIndex(safeIndex + 1);
      }
    },
    [activeCard, filter, isSignedIn, onMarkCard, safeIndex, visibleCards.length]
  );

  // Pointer/touch swipe handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isCompleted || !activeCard) return;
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
      // Ignore predominantly vertical scrolling gestures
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
        void handleRate('known');
      } else if (finalDx <= -SWIPE_THRESHOLD) {
        void handleRate('review');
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
    handleFlip();
  };

  const handleToggleShuffle = () => {
    setIsFlipped(false);
    setShowHint(false);
    setIsCompleted(false);
    setCurrentIndex(0);
    if (isShuffled) {
      setOrderIds(cards.map((c) => c.id));
      setIsShuffled(false);
    } else {
      setOrderIds(shuffleList(cards.map((c) => c.id)));
      setIsShuffled(true);
    }
  };

  const handleRestart = (nextFilter?: DeckFilter) => {
    if (nextFilter) setFilter(nextFilter);
    setMode('cards');
    setIsCompleted(false);
    setIsFlipped(false);
    setShowHint(false);
    setCurrentIndex(0);
  };

  const handleResetAllMastery = async () => {
    const ids = cards.map((c) => c.id);
    const cleared: Record<string, FlashcardStatus> = {};
    for (const id of ids) cleared[id] = 'none';
    setLocalStatus((prev) => ({ ...prev, ...cleared }));
    if (isSignedIn) {
      try {
        await onResetMastery(ids);
      } catch {
        // Keep local reset
      }
    }
    setFilter('all');
    setIsCompleted(false);
    setIsFlipped(false);
    setShowHint(false);
    setCurrentIndex(0);
  };

  const handleSwitchFilter = (next: DeckFilter) => {
    setMode('cards');
    setFilter(next);
    setCurrentIndex(0);
    setIsFlipped(false);
    setShowHint(false);
    setIsCompleted(false);
  };

  // Start Flash Quiz
  const startFlashQuiz = useCallback(
    (subset?: Flashcard[]) => {
      const source = subset && subset.length > 0 ? subset : cards;
      if (cards.length < 2) return;
      const pool = source.length >= 4 ? source : cards;
      const built = buildFlashQuiz(pool).filter((q) => source.some((s) => s.id === q.card.id));
      setQuizQuestions(built);
      setQuizIndex(0);
      setQuizSelectedId(null);
      setQuizScore(0);
      setQuizWrongIds([]);
      setQuizDone(false);
      setShowQuizHint(false);
      setMode('quiz');
    },
    [cards]
  );

  const handleSelectQuizChoice = async (choiceId: string, isCorrect: boolean) => {
    if (quizSelectedId !== null) return;
    const activeQ = quizQuestions[quizIndex];
    if (!activeQ) return;

    setQuizSelectedId(choiceId);
    if (isCorrect) {
      setQuizScore((s) => s + 1);
      setLocalStatus((prev) => ({ ...prev, [activeQ.card.id]: 'known' }));
      if (isSignedIn) {
        try {
          await onMarkCard(activeQ.card.id, 'known');
        } catch {
          // ignore
        }
      }
    } else {
      setQuizWrongIds((prev) =>
        prev.includes(activeQ.card.id) ? prev : [...prev, activeQ.card.id]
      );
      setLocalStatus((prev) => ({ ...prev, [activeQ.card.id]: 'review' }));
      if (isSignedIn) {
        try {
          await onMarkCard(activeQ.card.id, 'review');
        } catch {
          // ignore
        }
      }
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

  // Keyboard shortcuts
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

      if (e.key === 'Escape' && isFullscreen) {
        e.preventDefault();
        setIsFullscreen(false);
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const isHintKey = e.key === 'h' || e.key === 'H';

      if (mode === 'quiz' && !quizDone) {
        const activeQ = quizQuestions[quizIndex];
        if (isHintKey && activeQ?.card.hint && quizSelectedId === null) {
          e.preventDefault();
          setShowQuizHint((prev) => !prev);
        }
        return;
      }

      if (mode !== 'cards' || isCompleted || !activeCard) return;

      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        handleFlip();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === '1') {
        e.preventDefault();
        void handleRate('review');
      } else if (e.key === '2') {
        e.preventDefault();
        void handleRate('known');
      } else if (isHintKey && activeCard.hint) {
        e.preventDefault();
        if (isFlipped) {
          setIsFlipped(false);
          setShowHint(true);
        } else {
          setShowHint((prev) => !prev);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeCard,
    handleFlip,
    handleNext,
    handlePrev,
    handleRate,
    isCompleted,
    isFlipped,
    isFullscreen,
    mode,
    quizDone,
    quizIndex,
    quizQuestions,
    quizSelectedId,
  ]);

  // Empty state when the UE has no flashcards yet
  if (cards.length === 0) {
    return (
      <div className="max-w-2xl mx-auto rounded-3xl border border-[#E8E5DE] bg-white p-10 sm:p-12 text-center space-y-4">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-[#FAF8F5] border border-[#E8E5DE] flex items-center justify-center">
          <Layers className="w-5 h-5 text-[#6E6B65]" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-lg font-extrabold text-[#141413]">
            Aucune flashcard pour {ueCode} pour l&apos;instant
          </h3>
          <p className="text-sm text-[#6E6B65] max-w-md mx-auto leading-relaxed">
            L&apos;équipe Learnity prépare les cartes de révision pour {ueTitle}. Reviens bientôt
            ou entraîne-toi avec l&apos;examen blanc.
          </p>
        </div>
      </div>
    );
  }

  const progressRatio =
    visibleCards.length > 0 ? ((safeIndex + (isCompleted ? 1 : 0)) / visibleCards.length) * 100 : 0;

  const swipeRatio = Math.min(1, Math.abs(dragX) / SWIPE_THRESHOLD);
  const swipeDirection = dragX > 24 ? 'right' : dragX < -24 ? 'left' : null;

  const activeQuizQ = quizQuestions[quizIndex];

  const deckBody = (
    <div
      className={`w-full ${
        isFullscreen ? 'max-w-3xl mx-auto flex flex-col justify-center min-h-[82vh]' : 'max-w-2xl mx-auto'
      } space-y-5`}
    >
      {/* Top toolbar: mode switch + filters + deck actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Mode switcher: Cartes / Quiz flash */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#141413]">
            <button
              type="button"
              onClick={() => setMode('cards')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                mode === 'cards'
                  ? 'bg-white text-[#141413]'
                  : 'text-[#A6A199] hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Cartes
            </button>
            <button
              type="button"
              disabled={cards.length < 2}
              onClick={() => startFlashQuiz()}
              title={cards.length < 2 ? 'Ajoute au moins 2 flashcards pour lancer le quiz' : 'Lancer un quiz QCM depuis les flashcards'}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap inline-flex items-center gap-1.5 ${
                cards.length < 2
                  ? 'text-[#6E6B65] cursor-not-allowed'
                  : mode === 'quiz'
                    ? 'bg-[#FF5218] text-white cursor-pointer'
                    : 'text-[#A6A199] hover:text-white cursor-pointer'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              Quiz flash
            </button>
          </div>

          {mode === 'cards' && (
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EFECE6]">
              <button
                type="button"
                onClick={() => handleSwitchFilter('all')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  filter === 'all'
                    ? 'bg-white text-[#141413] shadow-xs'
                    : 'text-[#6E6B65] hover:text-[#141413]'
                }`}
              >
                Toutes ({stats.total})
              </button>
              <button
                type="button"
                onClick={() => handleSwitchFilter('review')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  filter === 'review'
                    ? 'bg-white text-[#B45309] shadow-xs'
                    : 'text-[#6E6B65] hover:text-[#141413]'
                }`}
              >
                À revoir ({stats.review})
              </button>
              <button
                type="button"
                onClick={() => handleSwitchFilter('known')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  filter === 'known'
                    ? 'bg-white text-[#1D9A56] shadow-xs'
                    : 'text-[#6E6B65] hover:text-[#141413]'
                }`}
              >
                Maîtrisées ({stats.known})
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {mode === 'cards' && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleToggleShuffle}
                title="Mélanger les cartes"
                className={`h-8 px-2.5 rounded-xl border-[#E8E5DE] text-xs font-semibold gap-1.5 cursor-pointer ${
                  isShuffled
                    ? 'bg-[#141413] text-white border-[#141413] hover:bg-[#2A2926]'
                    : 'bg-white text-[#141413] hover:bg-[#F1EFEA]'
                }`}
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Mélanger</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleRestart()}
                title="Recommencer le paquet"
                className="h-8 px-2.5 rounded-xl border-[#E8E5DE] bg-white hover:bg-[#F1EFEA] text-xs font-semibold text-[#141413] gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Recommencer</span>
              </Button>
            </>
          )}
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => setIsFullscreen((f) => !f)}
            title={isFullscreen ? 'Quitter le mode focus (Échap)' : 'Mode focus'}
            aria-label={isFullscreen ? 'Quitter le mode focus' : 'Mode focus'}
            className="h-8 w-8 rounded-xl border-[#E8E5DE] bg-white hover:bg-[#F1EFEA] text-[#141413] cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </Button>
        </div>
      </div>

      {/* ================== QUIZ FLASH MODE ================== */}
      {mode === 'quiz' && (
        <div className="space-y-5">
          {quizDone ? (
            <div className="rounded-3xl border border-[#E8E5DE] bg-white p-8 sm:p-10 text-center space-y-6 shadow-[0_12px_36px_-18px_rgba(20,20,19,0.18)]">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-[#FFF4EE] border border-[#F3D7B6] flex items-center justify-center">
                <Sparkles className="w-6 h-6 text-[#FF5218]" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-2xl font-extrabold tracking-tight text-[#141413]">
                  Quiz flash terminé : {quizScore} / {quizQuestions.length}
                </h3>
                <p className="text-sm text-[#6E6B65]">
                  {Math.round((quizScore / Math.max(1, quizQuestions.length)) * 100)} % de bonnes
                  réponses. Tes statuts « Maîtrisée » et « À revoir » ont été mis à jour.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                {quizWrongIds.length > 0 && (
                  <Button
                    type="button"
                    onClick={() =>
                      startFlashQuiz(cards.filter((c) => quizWrongIds.includes(c.id)))
                    }
                    className="h-10 px-5 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
                  >
                    Revoir mes erreurs ({quizWrongIds.length})
                  </Button>
                )}
                <Button
                  type="button"
                  onClick={() => startFlashQuiz()}
                  className="h-10 px-5 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  Refaire le quiz
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setMode('cards')}
                  className="h-10 px-4 rounded-xl border-[#D8D4CC] bg-white hover:bg-[#F1EFEA] text-xs font-bold text-[#141413] cursor-pointer"
                >
                  Retour aux cartes
                </Button>
              </div>
            </div>
          ) : activeQuizQ ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-[#6E6B65] tabular-nums">
                    Question {quizIndex + 1} / {quizQuestions.length}
                  </span>
                  <span className="text-[#6E6B65] tabular-nums">
                    Score : <span className="font-bold text-[#141413]">{quizScore}</span>
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#E8E5DE] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#FF5218] transition-all duration-300 ease-out"
                    style={{
                      width: `${Math.round(((quizIndex + 1) / quizQuestions.length) * 100)}%`,
                    }}
                  />
                </div>
              </div>

              <div className="rounded-3xl bg-white border border-[#E8E5DE] p-6 sm:p-8 space-y-6 shadow-[0_14px_38px_-18px_rgba(20,20,19,0.18)]">
                <div className="space-y-2">
                  <Badge
                    variant="secondary"
                    className="bg-[#FFF4EE] text-[#FF5218] border border-[#F3D7B6] font-mono text-[10px] font-bold px-2 py-0.5 rounded-md h-auto"
                  >
                    QUIZ FLASH · {activeQuizQ.card.ueCode}
                  </Badge>
                  <div className="text-xl sm:text-2xl font-extrabold text-[#141413] leading-snug">
                    <RichFlashcardText text={activeQuizQ.card.front} tone="light" align="left" />
                  </div>
                  {activeQuizQ.card.hint && quizSelectedId === null && (
                    <div className="pt-1 flex flex-col items-start gap-2">
                      <button
                        type="button"
                        onClick={() => setShowQuizHint((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF8F5] hover:bg-[#EFECE6] border border-[#E8E5DE] text-[11px] font-bold text-[#6E6B65] hover:text-[#141413] transition-colors cursor-pointer"
                      >
                        <Lightbulb className="w-3.5 h-3.5 text-[#D97706]" />
                        {showQuizHint ? 'Masquer l’indice' : 'Afficher l’indice'}
                        <kbd className="hidden sm:inline ml-0.5 px-1 py-0 rounded bg-[#EFECE6] border border-[#DFDBD2] font-mono text-[9px] text-[#5C5953]">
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
                      'border-[#E8E5DE] bg-[#FAF8F5] hover:border-[#141413] hover:bg-white text-[#141413]';
                    if (isAnswered && choice.isCorrect) {
                      cls = 'border-[#28A766] bg-[#EAF7EF] text-[#141413]';
                    } else if (isAnswered && isSelected && !choice.isCorrect) {
                      cls = 'border-[#D9383A] bg-[#FEECEE] text-[#141413]';
                    } else if (isAnswered) {
                      cls = 'border-[#E8E5DE] bg-white opacity-60 text-[#6E6B65]';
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
                        <span className="font-mono text-xs font-bold text-[#6E6B65] mt-0.5 shrink-0">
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
          ) : null}
        </div>
      )}

      {/* ================== CARDS MODE ================== */}
      {mode === 'cards' && (
        <>
          {/* Progress strip */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono font-semibold text-[#6E6B65] tabular-nums">
                {visibleCards.length === 0
                  ? '0 / 0'
                  : isCompleted
                    ? `${visibleCards.length} / ${visibleCards.length} terminées`
                    : `Carte ${safeIndex + 1} / ${visibleCards.length}`}
              </span>
              <span className="text-[#6E6B65] tabular-nums">
                Maîtrise :{' '}
                <span className="font-bold text-[#141413]">{stats.masteryPercent} %</span>
                {!isSignedIn && (
                  <span className="ml-2 text-[11px] text-[#9C978F]">(session locale)</span>
                )}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#E8E5DE] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#FF5218] transition-all duration-300 ease-out"
                style={{
                  width: `${visibleCards.length > 0 ? Math.min(100, Math.max(4, progressRatio)) : 0}%`,
                }}
              />
            </div>
          </div>

          {/* Empty filter state */}
          {visibleCards.length === 0 && !isCompleted && (
            <div className="rounded-3xl border border-[#E8E5DE] bg-white p-10 text-center space-y-4">
              <p className="text-base font-extrabold text-[#141413]">
                {filter === 'review'
                  ? 'Aucune carte marquée « À revoir ».'
                  : 'Aucune carte marquée « Maîtrisée » pour le moment.'}
              </p>
              <p className="text-xs text-[#6E6B65]">
                {filter === 'review'
                  ? 'Bravo, tu peux parcourir tout le paquet pour consolider tes acquis.'
                  : 'Retourne les cartes et clique sur « Je maîtrise » pour suivre ta progression.'}
              </p>
              <Button
                type="button"
                onClick={() => handleSwitchFilter('all')}
                className="h-9 px-4 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Voir toutes les cartes
              </Button>
            </div>
          )}

          {/* End-of-session summary */}
          {isCompleted && (
            <div className="rounded-3xl border border-[#E8E5DE] bg-white p-8 sm:p-10 text-center space-y-6 shadow-[0_12px_36px_-18px_rgba(20,20,19,0.18)]">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-[#EAF7EF] border border-[#CBEAD6] flex items-center justify-center">
                <Sparkles className="w-6 h-6 text-[#1D9A56]" />
              </div>

              <div className="space-y-1.5">
                <h3 className="text-2xl font-extrabold tracking-tight text-[#141413]">
                  Série terminée !
                </h3>
                <p className="text-sm text-[#6E6B65]">
                  Voici ton bilan actuel sur les flashcards de {ueCode}.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3 max-w-md mx-auto">
                <div className="rounded-2xl bg-[#EAF7EF] border border-[#CBEAD6] p-3.5">
                  <p className="text-2xl font-extrabold text-[#1D9A56] tabular-nums">{stats.known}</p>
                  <p className="text-[11px] font-semibold text-[#1D9A56]">Maîtrisées</p>
                </div>
                <div className="rounded-2xl bg-[#FEF3C7] border border-[#FDE68A] p-3.5">
                  <p className="text-2xl font-extrabold text-[#B45309] tabular-nums">{stats.review}</p>
                  <p className="text-[11px] font-semibold text-[#B45309]">À revoir</p>
                </div>
                <div className="rounded-2xl bg-[#FAF8F5] border border-[#E8E5DE] p-3.5">
                  <p className="text-2xl font-extrabold text-[#141413] tabular-nums">
                    {stats.remaining}
                  </p>
                  <p className="text-[11px] font-semibold text-[#6E6B65]">Non évaluées</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                {stats.review > 0 && (
                  <Button
                    type="button"
                    onClick={() => handleRestart('review')}
                    className="h-10 px-5 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
                  >
                    Réviser les cartes à revoir ({stats.review})
                  </Button>
                )}
                {cards.length >= 2 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => startFlashQuiz()}
                    className="h-10 px-4 rounded-xl border-[#141413] bg-white hover:bg-[#FAF8F5] text-xs font-bold text-[#141413] gap-1.5 cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    Tester en Quiz flash
                  </Button>
                )}
                <Button
                  type="button"
                  onClick={() => handleRestart('all')}
                  className="h-10 px-5 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  Revoir tout le paquet
                </Button>
                {(stats.known > 0 || stats.review > 0) && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleResetAllMastery()}
                    className="h-10 px-4 rounded-xl border-[#D8D4CC] bg-white hover:bg-[#F1EFEA] text-xs font-bold text-[#6E6B65] cursor-pointer"
                  >
                    Réinitialiser la maîtrise
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Main 3D Flashcard with stacked depth & touch swipe */}
          {!isCompleted && activeCard && (
            <div className="space-y-5">
              <div className="relative pt-1 pb-4 overflow-x-clip">
                {/* Background stack layers */}
                {visibleCards.length > 2 && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-6 top-5 bottom-0 rounded-3xl bg-[#EFECE6] border border-[#E2DDD4] opacity-70"
                  />
                )}
                {visibleCards.length > 1 && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-3 top-3 bottom-2 rounded-3xl bg-[#F6F4EF] border border-[#E5E1D9]"
                  />
                )}

                {/* Swipe wrapper */}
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
                  {/* Floating swipe feedback badge */}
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

                  {/* 3D Flip scene */}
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
                          handleFlip();
                        }
                      }}
                      className={`relative w-full min-h-[320px] sm:min-h-[360px] cursor-pointer select-none transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] [transform-style:preserve-3d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] focus-visible:ring-offset-2 rounded-3xl ${
                        isFlipped ? '[transform:rotateY(180deg)]' : ''
                      }`}
                    >
                      {/* FRONT FACE (Light & crisp) */}
                      <div className="absolute inset-0 rounded-3xl bg-white border border-[#E8E5DE] shadow-[0_14px_38px_-18px_rgba(20,20,19,0.22)] p-7 sm:p-9 flex flex-col justify-between [backface-visibility:hidden] overflow-y-auto">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Badge
                              variant="secondary"
                              className="bg-[#FAF8F5] text-[#6E6B65] border border-[#E8E5DE] font-mono text-[10px] font-bold px-2 py-0.5 rounded-md h-auto"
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
                          <div className="text-xl sm:text-[26px] font-extrabold tracking-tight text-[#141413] leading-snug">
                            <RichFlashcardText text={activeCard.front} tone="light" align="center" />
                          </div>

                          {/* Optional progressive hint */}
                          {activeCard.hint && (
                            <div className="flex flex-col items-center gap-2">
                              <button
                                type="button"
                                data-hint-toggle="true"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setShowHint((prev) => !prev);
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF8F5] hover:bg-[#EFECE6] border border-[#E8E5DE] text-[11px] font-bold text-[#6E6B65] hover:text-[#141413] transition-colors cursor-pointer"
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
                          <span>
                            Clique pour retourner · Glisse ← / → pour évaluer
                          </span>
                        </div>
                      </div>

                      {/* BACK FACE (Dark charcoal & warm orange accent) */}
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
                  onClick={handlePrev}
                  aria-label="Carte précédente"
                  className="h-10 px-3.5 rounded-xl border-[#D8D4CC] bg-white hover:bg-[#F1EFEA] text-xs font-bold text-[#141413] gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span className="hidden sm:inline">Précédente</span>
                </Button>

                <div className="flex items-center gap-2.5">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => void handleRate('review')}
                    className={`h-10 px-4 rounded-xl text-xs font-bold gap-1.5 cursor-pointer transition-colors ${
                      activeStatus === 'review'
                        ? 'bg-[#FDE68A] text-[#92400E] ring-1 ring-[#D97706]'
                        : 'bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#B45309]'
                    }`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    À revoir
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => void handleRate('known')}
                    className={`h-10 px-4 rounded-xl text-xs font-bold gap-1.5 cursor-pointer transition-colors ${
                      activeStatus === 'known'
                        ? 'bg-[#CBEAD6] text-[#166534] ring-1 ring-[#1D9A56]'
                        : 'bg-[#EAF7EF] hover:bg-[#D9F2E2] text-[#1D9A56]'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    Je maîtrise
                  </Button>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleNext}
                  aria-label="Carte suivante"
                  className="h-10 px-3.5 rounded-xl border-[#D8D4CC] bg-white hover:bg-[#F1EFEA] text-xs font-bold text-[#141413] gap-1 cursor-pointer"
                >
                  <span className="hidden sm:inline">Suivante</span>
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>

              {/* Subtle keyboard hints */}
              <div className="hidden sm:flex items-center justify-center flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#9C978F]">
                <span>
                  <kbd className="px-1.5 py-0.5 rounded bg-[#EFECE6] border border-[#DFDBD2] font-mono text-[10px] text-[#5C5953]">
                    Espace
                  </kbd>{' '}
                  Retourner
                </span>
                <span>
                  <kbd className="px-1.5 py-0.5 rounded bg-[#EFECE6] border border-[#DFDBD2] font-mono text-[10px] text-[#5C5953]">
                    ←
                  </kbd>{' '}
                  <kbd className="px-1.5 py-0.5 rounded bg-[#EFECE6] border border-[#DFDBD2] font-mono text-[10px] text-[#5C5953]">
                    →
                  </kbd>{' '}
                  Naviguer
                </span>
                {activeCard.hint && (
                  <span>
                    <kbd className="px-1.5 py-0.5 rounded bg-[#EFECE6] border border-[#DFDBD2] font-mono text-[10px] text-[#5C5953]">
                      H
                    </kbd>{' '}
                    Indice
                  </span>
                )}
                <span>
                  <kbd className="px-1.5 py-0.5 rounded bg-[#EFECE6] border border-[#DFDBD2] font-mono text-[10px] text-[#5C5953]">
                    1
                  </kbd>{' '}
                  À revoir
                </span>
                <span>
                  <kbd className="px-1.5 py-0.5 rounded bg-[#EFECE6] border border-[#DFDBD2] font-mono text-[10px] text-[#5C5953]">
                    2
                  </kbd>{' '}
                  Je maîtrise
                </span>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );

  if (isFullscreen) {
    return (
      <div className="fixed inset-0 z-50 bg-[#FAF8F5]/98 backdrop-blur-sm overflow-y-auto px-4 sm:px-6 py-8">
        <div className="max-w-3xl mx-auto mb-6 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#FF5218]">
              MODE FOCUS · {ueCode}
            </p>
            <p className="text-sm font-extrabold text-[#141413]">{ueTitle}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsFullscreen(false)}
            className="h-8 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs font-bold text-[#141413] gap-1.5 cursor-pointer"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            Fermer
          </Button>
        </div>
        {deckBody}
      </div>
    );
  }

  return deckBody;
}
