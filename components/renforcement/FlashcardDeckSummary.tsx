'use client';

import { HelpCircle, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface FlashcardDeckSummaryProps {
  ueCode: string;
  totalCards: number;
  stats: {
    known: number;
    review: number;
    remaining: number;
  };
  onRestart: (filter?: 'all' | 'review' | 'known') => void;
  onStartQuiz: () => void;
  onResetAllMastery: () => void;
}

export function FlashcardDeckSummary({
  ueCode,
  totalCards,
  stats,
  onRestart,
  onStartQuiz,
  onResetAllMastery,
}: FlashcardDeckSummaryProps) {
  return (
    <div className="rounded-3xl border border-border bg-white p-8 sm:p-10 text-center space-y-6 shadow-[0_12px_36px_-18px_rgba(20,20,19,0.18)]">
      <div className="mx-auto w-14 h-14 rounded-2xl bg-[#EAF7EF] border border-[#CBEAD6] flex items-center justify-center">
        <Sparkles className="w-6 h-6 text-[#1D9A56]" />
      </div>

      <div className="space-y-1.5">
        <h3 className="text-2xl font-extrabold tracking-tight text-foreground">
          Série terminée !
        </h3>
        <p className="text-sm text-muted-foreground">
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
        <div className="rounded-2xl bg-background border border-border p-3.5">
          <p className="text-2xl font-extrabold text-foreground tabular-nums">
            {stats.remaining}
          </p>
          <p className="text-[11px] font-semibold text-muted-foreground">Non évaluées</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
        {stats.review > 0 && (
          <Button
            type="button"
            onClick={() => onRestart('review')}
            className="h-10 px-5 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
          >
            Réviser les cartes à revoir ({stats.review})
          </Button>
        )}
        {totalCards >= 2 && (
          <Button
            type="button"
            variant="outline"
            onClick={onStartQuiz}
            className="h-10 px-4 rounded-xl border-[#141413] bg-white hover:bg-background text-xs font-bold text-foreground gap-1.5 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            Tester en Quiz flash
          </Button>
        )}
        <Button
          type="button"
          onClick={() => onRestart('all')}
          className="h-10 px-5 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
        >
          Revoir tout le paquet
        </Button>
        {(stats.known > 0 || stats.review > 0) && (
          <Button
            type="button"
            variant="outline"
            onClick={onResetAllMastery}
            className="h-10 px-4 rounded-xl border-input bg-white hover:bg-muted text-xs font-bold text-muted-foreground cursor-pointer"
          >
            Réinitialiser la maîtrise
          </Button>
        )}
      </div>
    </div>
  );
}
