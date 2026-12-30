'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  HelpCircle,
  Layers,
  Maximize2,
  Minimize2,
  RotateCcw,
  Shuffle,
} from 'lucide-react';
import type { Flashcard } from '@/lib/core/types';
import { Button } from '@/components/ui/button';
import { shuffleList } from './RichFlashcardText';
import { FlashcardStage } from './FlashcardStage';
import { FlashcardDeckSummary } from './FlashcardDeckSummary';

const FlashcardQuizMode = dynamic(
  () => import('./FlashcardQuizMode').then((m) => m.FlashcardQuizMode),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-3xl border border-border bg-white p-10 text-center text-xs text-muted-foreground animate-pulse">
        Préparation du quiz flash…
      </div>
    ),
  }
);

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

  const visibleCards = useMemo(() => {
    if (filter === 'all') return orderedCards;
    return orderedCards.filter((card) => getStatus(card.id) === filter);
  }, [orderedCards, filter, getStatus]);

  const safeIndex = visibleCards.length > 0 ? Math.min(currentIndex, visibleCards.length - 1) : 0;
  const activeCard = visibleCards[safeIndex];
  const activeStatus = activeCard ? getStatus(activeCard.id) : 'none';

  const persistRating = useCallback(
    async (cardId: string, status: 'known' | 'review') => {
      setLocalStatus((prev) => ({ ...prev, [cardId]: status }));
      if (isSignedIn) {
        try {
          await onMarkCard(cardId, status);
        } catch {
          // Keep optimistic local state silently
        }
      }
    },
    [isSignedIn, onMarkCard]
  );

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
      const willRemoveFromFilter = filter !== 'all' && filter !== status;
      const isLast = safeIndex + 1 >= visibleCards.length;

      await persistRating(activeCard.id, status);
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
    [activeCard, filter, persistRating, safeIndex, visibleCards.length]
  );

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
      } else if ((e.key === 'h' || e.key === 'H') && activeCard.hint) {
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
  }, [activeCard, handleFlip, handleNext, handlePrev, handleRate, isCompleted, isFlipped, isFullscreen, mode]);

  if (cards.length === 0) {
    return (
      <div className="max-w-2xl mx-auto rounded-3xl border border-border bg-white p-10 sm:p-12 text-center space-y-4">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-background border border-border flex items-center justify-center">
          <Layers className="w-5 h-5 text-muted-foreground" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-lg font-extrabold text-foreground">
            Aucune flashcard pour {ueCode} pour l&apos;instant
          </h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
            L&apos;équipe Learnity prépare les cartes de révision pour {ueTitle}. Reviens bientôt
            ou entraîne-toi avec l&apos;examen blanc.
          </p>
        </div>
      </div>
    );
  }

  const progressRatio =
    visibleCards.length > 0 ? ((safeIndex + (isCompleted ? 1 : 0)) / visibleCards.length) * 100 : 0;

  const deckBody = (
    <div
      className={`w-full ${
        isFullscreen ? 'max-w-3xl mx-auto flex flex-col justify-center min-h-[82vh]' : 'max-w-2xl mx-auto'
      } space-y-5`}
    >
      {/* Top toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#141413]">
            <button
              type="button"
              onClick={() => setMode('cards')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                mode === 'cards' ? 'bg-white text-foreground' : 'text-[#A6A199] hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Cartes
            </button>
            <button
              type="button"
              disabled={cards.length < 2}
              onClick={() => setMode('quiz')}
              title={
                cards.length < 2
                  ? 'Ajoute au moins 2 flashcards pour lancer le quiz'
                  : 'Lancer un quiz QCM depuis les flashcards'
              }
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap inline-flex items-center gap-1.5 ${
                cards.length < 2
                  ? 'text-muted-foreground cursor-not-allowed'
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
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-muted">
              <button
                type="button"
                onClick={() => handleSwitchFilter('all')}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  filter === 'all'
                    ? 'bg-white text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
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
                    : 'text-muted-foreground hover:text-foreground'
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
                    : 'text-muted-foreground hover:text-foreground'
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
                className={`h-8 px-2.5 rounded-xl border-border text-xs font-semibold gap-1.5 cursor-pointer ${
                  isShuffled
                    ? 'bg-[#141413] text-white border-[#141413] hover:bg-[#2A2926]'
                    : 'bg-white text-foreground hover:bg-muted'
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
                className="h-8 px-2.5 rounded-xl border-border bg-white hover:bg-muted text-xs font-semibold text-foreground gap-1.5 cursor-pointer"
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
            className="h-8 w-8 rounded-xl border-border bg-white hover:bg-muted text-foreground cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </Button>
        </div>
      </div>

      {mode === 'quiz' && (
        <FlashcardQuizMode
          cards={cards}
          onRateCard={persistRating}
          onBackToCards={() => setMode('cards')}
        />
      )}

      {mode === 'cards' && (
        <>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono font-semibold text-muted-foreground tabular-nums">
                {visibleCards.length === 0
                  ? '0 / 0'
                  : isCompleted
                    ? `${visibleCards.length} / ${visibleCards.length} terminées`
                    : `Carte ${safeIndex + 1} / ${visibleCards.length}`}
              </span>
              <span className="text-muted-foreground tabular-nums">
                Maîtrise :{' '}
                <span className="font-bold text-foreground">{stats.masteryPercent} %</span>
                {!isSignedIn && (
                  <span className="ml-2 text-[11px] text-[#9C978F]">(session locale)</span>
                )}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden">
              <div
                className="h-full rounded-full bg-[#FF5218] transition-all duration-300 ease-out"
                style={{
                  width: `${visibleCards.length > 0 ? Math.min(100, Math.max(4, progressRatio)) : 0}%`,
                }}
              />
            </div>
          </div>

          {visibleCards.length === 0 && !isCompleted && (
            <div className="rounded-3xl border border-border bg-white p-10 text-center space-y-4">
              <p className="text-base font-extrabold text-foreground">
                {filter === 'review'
                  ? 'Aucune carte marquée « À revoir ».'
                  : 'Aucune carte marquée « Maîtrisée » pour le moment.'}
              </p>
              <p className="text-xs text-muted-foreground">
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

          {isCompleted && (
            <FlashcardDeckSummary
              ueCode={ueCode}
              totalCards={cards.length}
              stats={stats}
              onRestart={handleRestart}
              onStartQuiz={() => setMode('quiz')}
              onResetAllMastery={() => void handleResetAllMastery()}
            />
          )}

          {!isCompleted && activeCard && (
            <FlashcardStage
              activeCard={activeCard}
              activeStatus={activeStatus}
              visibleCount={visibleCards.length}
              isFlipped={isFlipped}
              showHint={showHint}
              onFlip={handleFlip}
              onToggleHint={() => setShowHint((prev) => !prev)}
              onPrev={handlePrev}
              onNext={handleNext}
              onRate={handleRate}
            />
          )}
        </>
      )}
    </div>
  );

  if (isFullscreen) {
    return (
      <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur-sm overflow-y-auto px-4 sm:px-6 py-8">
        <div className="max-w-3xl mx-auto mb-6 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#FF5218]">
              MODE FOCUS · {ueCode}
            </p>
            <p className="text-sm font-extrabold text-foreground">{ueTitle}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsFullscreen(false)}
            className="h-8 px-3 rounded-xl border-input bg-white text-xs font-bold text-foreground gap-1.5 cursor-pointer"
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
