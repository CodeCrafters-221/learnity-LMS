'use client';

import type { ReactNode } from 'react';
import { Edit, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { Flashcard, ProbableQuestion, UeDirectoryItem } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export interface QuestionsTabProps {
  filteredPqs: ProbableQuestion[];
  filteredFcs: Flashcard[];
  ueCodes: string[];
  ueByCode: Map<string, UeDirectoryItem>;
  pqFilterUe: string;
  setPqFilterUe: (v: string) => void;
  fcFilterUe: string;
  setFcFilterUe: (v: string) => void;
  formatUeLabel: (code: string) => string;
  renderUeOption: (code: string) => ReactNode;
  onOpenAddPq: () => void;
  onEditPq: (pq: ProbableQuestion) => void;
  onDeletePq: (id: string) => void;
  onOpenAiFlashcardsModal: (courseId?: string, ueCode?: string) => void;
  onOpenAddFlashcard: (ueCode?: string) => void;
  onEditFc: (fc: Flashcard) => void;
  onDeleteFc: (id: string) => void;
}

export function QuestionsTab({
  filteredPqs,
  filteredFcs,
  ueCodes,
  ueByCode,
  pqFilterUe,
  setPqFilterUe,
  fcFilterUe,
  setFcFilterUe,
  formatUeLabel,
  renderUeOption,
  onOpenAddPq,
  onEditPq,
  onDeletePq,
  onOpenAiFlashcardsModal,
  onOpenAddFlashcard,
  onEditFc,
  onDeleteFc,
}: QuestionsTabProps) {
  return (
    <div className="space-y-6">
      <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
        <CardContent className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-foreground">
                Questions probables d&apos;examen ({filteredPqs.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Sujets récurrents et corrigés modèles affichés dans la prépa examen UNCHK.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              <Select
                value={pqFilterUe}
                onValueChange={(v) => {
                  if (v !== null) setPqFilterUe(v);
                }}
              >
                <SelectTrigger className="w-full sm:w-52 sm:max-w-[260px] !h-10 sm:!h-9 px-3 rounded-xl border-input bg-white text-xs">
                  <SelectValue className="truncate">
                    {pqFilterUe === 'Tous' ? 'Toutes UE' : formatUeLabel(pqFilterUe)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent
                  align="start"
                  alignItemWithTrigger={false}
                  className="w-auto min-w-72 max-w-[min(92vw,420px)] rounded-xl border-border bg-white"
                >
                  <SelectItem value="Tous" className="text-xs">
                    Toutes UE
                  </SelectItem>
                  {ueCodes.map((c) => (
                    <SelectItem key={c} value={c} className="text-xs">
                      {renderUeOption(c)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                type="button"
                onClick={onOpenAddPq}
                className="w-full sm:w-auto px-3.5 h-10 sm:h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Question probable</span>
              </Button>
            </div>
          </div>

          <div className="space-y-3">
            {filteredPqs.map((pq) => (
              <div
                key={pq.id}
                className="p-4 rounded-xl border border-border flex items-start justify-between gap-4"
              >
                <div className="space-y-1">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    <span className="font-mono font-bold text-[#FF5218]">{pq.ueCode}</span>
                    {ueByCode.get(pq.ueCode)?.title ? (
                      <span> · {ueByCode.get(pq.ueCode)?.title}</span>
                    ) : null}
                  </p>
                  <p className="text-sm font-bold text-foreground">{pq.question}</p>
                  <p className="text-xs text-muted-foreground leading-relaxed">{pq.modelAnswer}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => onEditPq({ ...pq })}
                    aria-label="Modifier cette question"
                    className="h-8 w-8 rounded-lg text-foreground hover:bg-muted cursor-pointer"
                  >
                    <Edit className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => onDeletePq(pq.id)}
                    aria-label="Supprimer cette question"
                    className="h-8 w-8 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
        <CardContent className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-foreground">
                Flashcards de révision ({filteredFcs.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Cartes recto / verso pour la mémorisation rapide avant partiels.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <Select
                value={fcFilterUe}
                onValueChange={(v) => {
                  if (v !== null) setFcFilterUe(v);
                }}
              >
                <SelectTrigger className="w-full sm:w-52 sm:max-w-[260px] !h-10 sm:!h-9 px-3 rounded-xl border-input bg-white text-xs">
                  <SelectValue className="truncate">
                    {fcFilterUe === 'Tous' ? 'Toutes UE' : formatUeLabel(fcFilterUe)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent
                  align="start"
                  alignItemWithTrigger={false}
                  className="w-auto min-w-72 max-w-[min(92vw,420px)] rounded-xl border-border bg-white"
                >
                  <SelectItem value="Tous" className="text-xs">
                    Toutes UE
                  </SelectItem>
                  {ueCodes.map((c) => (
                    <SelectItem key={c} value={c} className="text-xs">
                      {renderUeOption(c)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  onOpenAiFlashcardsModal(
                    undefined,
                    fcFilterUe !== 'Tous' ? fcFilterUe : undefined
                  )
                }
                className="px-3.5 h-9 rounded-xl border-[#F3D7B6] bg-[#FFF4EE] hover:bg-[#FFE8DC] text-[#FF5218] text-xs font-bold gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Générer par IA</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenAddFlashcard(fcFilterUe !== 'Tous' ? fcFilterUe : undefined)}
                className="px-3.5 h-9 rounded-xl border-input text-xs font-bold gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouvelle flashcard</span>
              </Button>
            </div>
          </div>

          {filteredFcs.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4 text-center border border-dashed border-border rounded-xl bg-background">
              Aucune flashcard pour ce filtre.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredFcs.map((fc) => (
                <div
                  key={fc.id}
                  className="p-4 rounded-xl border border-border bg-background flex items-start justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="secondary"
                        className="bg-white text-foreground font-mono text-[10px] font-bold px-2 py-0.5 rounded h-auto"
                      >
                        {fc.ueCode}
                      </Badge>
                      {ueByCode.get(fc.ueCode)?.title ? (
                        <span className="text-[11px] text-muted-foreground truncate max-w-[220px]">
                          {ueByCode.get(fc.ueCode)?.title}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs font-bold text-foreground pt-1">{fc.front}</p>
                    <p className="text-xs text-muted-foreground">{fc.back}</p>
                    {fc.hint && (
                      <p className="text-[11px] text-[#B45309] italic pt-0.5">
                        Indice : {fc.hint}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => onEditFc({ ...fc })}
                      aria-label="Modifier flashcard"
                      className="h-7 w-7 rounded-lg text-foreground hover:bg-secondary cursor-pointer"
                    >
                      <Edit className="w-3 h-3" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => onDeleteFc(fc.id)}
                      aria-label="Supprimer flashcard"
                      className="h-7 w-7 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
