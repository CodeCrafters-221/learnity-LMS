'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Layers,
  Maximize2,
  Minimize2,
  RotateCcw,
  RotateCw,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import type { Flashcard } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

export type FlashcardStatus = 'known' | 'review' | 'none';
type DeckFilter = 'all' | 'review' | 'known';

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

function shuffleList<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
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
  const [filter, setFilter] = useState<DeckFilter>('all');
  const [orderIds, setOrderIds] = useState<string[]>(() => cards.map((c) => c.id));
  const [isShuffled, setIsShuffled] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [localStatus, setLocalStatus] = useState<Record<string, FlashcardStatus>>({});

  // Sync card order only when the actual set of flashcard IDs changes
  const cardsSignature = useMemo(() => cards.map((c) => c.id).join('|'), [cards]);
  useEffect(() => {
    setOrderIds(cardsSignature ? cardsSignature.split('|') : []);
    setIsShuffled(false);
    setCurrentIndex(0);
    setIsFlipped(false);
    setIsCompleted(false);
  }, [cardsSignature]);

  // Clear local optimistic overrides once persisted sets update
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
    setCurrentIndex((prev) => (prev > 0 ? prev - 1 : visibleCards.length - 1));
  }, [visibleCards.length]);

  const handleNext = useCallback(() => {
    if (visibleCards.length === 0) return;
    setIsFlipped(false);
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

      // If filtering by 'review' and user marks as 'known', avoid jumping past next card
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

  const handleToggleShuffle = () => {
    setIsFlipped(false);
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
    setIsCompleted(false);
    setIsFlipped(false);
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
    setCurrentIndex(0);
  };

  const handleSwitchFilter = (next: DeckFilter) => {
    setFilter(next);
    setCurrentIndex(0);
    setIsFlipped(false);
    setIsCompleted(false);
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

      if (isCompleted || !activeCard) return;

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
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeCard, handleFlip, handleNext, handlePrev, handleRate, isCompleted, isFullscreen]);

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

  const deckBody = (
    <div
      className={`w-full ${
        isFullscreen ? 'max-w-3xl mx-auto flex flex-col justify-center min-h-[82vh]' : 'max-w-2xl mx-auto'
      } space-y-5`}
    >
      {/* Top toolbar: filters + deck actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#EFECE6]">
          <button
            type="button"
            onClick={() => handleSwitchFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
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
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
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
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              filter === 'known'
                ? 'bg-white text-[#1D9A56] shadow-xs'
                : 'text-[#6E6B65] hover:text-[#141413]'
            }`}
          >
            Maîtrisées ({stats.known})
          </button>
        </div>

        <div className="flex items-center gap-1.5">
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
            style={{ width: `${visibleCards.length > 0 ? Math.min(100, Math.max(4, progressRatio)) : 0}%` }}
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

      {/* Main 3D Flashcard with stacked depth */}
      {!isCompleted && activeCard && (
        <div className="space-y-5">
          <div className="relative pt-1 pb-4">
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
                onClick={handleFlip}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    handleFlip();
                  }
                }}
                className={`relative w-full min-h-[300px] sm:min-h-[340px] cursor-pointer select-none transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] [transform-style:preserve-3d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] focus-visible:ring-offset-2 rounded-3xl ${
                  isFlipped ? '[transform:rotateY(180deg)]' : ''
                }`}
              >
                {/* FRONT FACE (Light & crisp) */}
                <div className="absolute inset-0 rounded-3xl bg-white border border-[#E8E5DE] shadow-[0_14px_38px_-18px_rgba(20,20,19,0.22)] p-7 sm:p-9 flex flex-col justify-between [backface-visibility:hidden]">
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

                  <div className="my-auto py-6 text-center">
                    <p className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#141413] leading-snug">
                      {activeCard.front}
                    </p>
                  </div>

                  <div className="flex items-center justify-center gap-1.5 text-xs text-[#9C978F]">
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Clique ou appuie sur Espace pour voir la réponse</span>
                  </div>
                </div>

                {/* BACK FACE (Dark charcoal & warm orange accent) */}
                <div className="absolute inset-0 rounded-3xl bg-[#141413] text-white border border-[#2A2926] shadow-[0_16px_42px_-16px_rgba(20,20,19,0.45)] p-7 sm:p-9 flex flex-col justify-between [backface-visibility:hidden] [transform:rotateY(180deg)]">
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
                      {activeCard.front}
                    </span>
                  </div>

                  <div className="my-auto py-6 text-center">
                    <p className="text-lg sm:text-xl font-medium text-[#FAF8F5] leading-relaxed">
                      {activeCard.back}
                    </p>
                  </div>

                  <div className="flex items-center justify-center gap-1.5 text-xs text-[#9C978F]">
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Évalue ta maîtrise ou clique pour retourner</span>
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
