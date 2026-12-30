'use client';

import type { ReactNode } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import type { Course, Flashcard, ProbableQuestion } from '@/lib/core/types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

interface QuestionsModalsProps {
  ueCodes: string[];
  renforcementCourses: Course[];
  formatUeLabel: (ueCode: string) => string;
  renderUeOption: (ueCode: string) => ReactNode;

  addPqOpen: boolean;
  setAddPqOpen: (open: boolean) => void;
  pqUe: string;
  setPqUe: (value: string) => void;
  pqQuestion: string;
  setPqQuestion: (value: string) => void;
  pqAnswer: string;
  setPqAnswer: (value: string) => void;
  onAddProbableQuestion: (e: React.FormEvent) => void;

  editPq: ProbableQuestion | null;
  setEditPq: (value: ProbableQuestion | null) => void;
  onUpdateProbableQuestion: (e: React.FormEvent) => void;

  addFcOpen: boolean;
  setAddFcOpen: (open: boolean) => void;
  fcUe: string;
  setFcUe: (value: string) => void;
  fcFront: string;
  setFcFront: (value: string) => void;
  fcBack: string;
  setFcBack: (value: string) => void;
  fcHint: string;
  setFcHint: (value: string) => void;
  onAddFlashcard: (e: React.FormEvent) => void;

  editFc: Flashcard | null;
  setEditFc: (value: Flashcard | null) => void;
  onUpdateFlashcard: (e: React.FormEvent) => void;

  aiFcOpen: boolean;
  setAiFcOpen: (open: boolean) => void;
  aiFcCourseId: string;
  setAiFcCourseId: (value: string) => void;
  setAiFcUeCode: (value: string) => void;
  aiFcChapterId: string;
  setAiFcChapterId: (value: string) => void;
  aiFcCount: string;
  setAiFcCount: (value: string) => void;
  aiFcFocus: string;
  setAiFcFocus: (value: string) => void;
  aiFcLoading: boolean;
  onGenerateAiFlashcards: (e: React.FormEvent) => void;
}

export function QuestionsModals({
  ueCodes,
  renforcementCourses,
  formatUeLabel,
  renderUeOption,
  addPqOpen,
  setAddPqOpen,
  pqUe,
  setPqUe,
  pqQuestion,
  setPqQuestion,
  pqAnswer,
  setPqAnswer,
  onAddProbableQuestion,
  editPq,
  setEditPq,
  onUpdateProbableQuestion,
  addFcOpen,
  setAddFcOpen,
  fcUe,
  setFcUe,
  fcFront,
  setFcFront,
  fcBack,
  setFcBack,
  fcHint,
  setFcHint,
  onAddFlashcard,
  editFc,
  setEditFc,
  onUpdateFlashcard,
  aiFcOpen,
  setAiFcOpen,
  aiFcCourseId,
  setAiFcCourseId,
  setAiFcUeCode,
  aiFcChapterId,
  setAiFcChapterId,
  aiFcCount,
  setAiFcCount,
  aiFcFocus,
  setAiFcFocus,
  aiFcLoading,
  onGenerateAiFlashcards,
}: QuestionsModalsProps) {
  const selectedAiCourse = renforcementCourses.find((c) => c.id === aiFcCourseId);

  return (
    <>
      {/* Add Probable Question Dialog */}
      <Dialog open={addPqOpen} onOpenChange={setAddPqOpen}>
        <DialogContent className="sm:max-w-lg rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Ajouter une question probable d&apos;examen
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={onAddProbableQuestion} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="pq-ue" className="text-xs font-semibold text-foreground">
                UE ciblée
              </Label>
              <Select
                value={pqUe}
                onValueChange={(v) => {
                  if (v !== null) setPqUe(v);
                }}
              >
                <SelectTrigger id="pq-ue" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                  <SelectValue className="truncate">{formatUeLabel(pqUe)}</SelectValue>
                </SelectTrigger>
                <SelectContent
                  align="start"
                  alignItemWithTrigger={false}
                  className="w-auto min-w-72 max-w-[min(92vw,420px)] rounded-xl border-border bg-white"
                >
                  {ueCodes.map((c) => (
                    <SelectItem key={c} value={c} className="text-xs">
                      {renderUeOption(c)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pq-q" className="text-xs font-semibold text-foreground">
                Question d&apos;examen
              </Label>
              <Textarea
                id="pq-q"
                rows={2}
                required
                value={pqQuestion}
                onChange={(e) => setPqQuestion(e.target.value)}
                placeholder="Ex. Expliquer le modèle OSI et le rôle du protocole TCP."
                className="p-3 rounded-xl border-input text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pq-a" className="text-xs font-semibold text-foreground">
                Réponse modèle / barème
              </Label>
              <Textarea
                id="pq-a"
                rows={3}
                required
                value={pqAnswer}
                onChange={(e) => setPqAnswer(e.target.value)}
                placeholder="Points attendus par le correcteur..."
                className="p-3 rounded-xl border-input text-xs"
              />
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddPqOpen(false)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Ajouter la question
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Probable Question Dialog */}
      <Dialog open={Boolean(editPq)} onOpenChange={(o) => !o && setEditPq(null)}>
        <DialogContent className="sm:max-w-lg rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Modifier la question probable ({editPq ? formatUeLabel(editPq.ueCode) : ''})
            </DialogTitle>
          </DialogHeader>
          {editPq && (
            <form onSubmit={onUpdateProbableQuestion} className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="epq-ue" className="text-xs font-semibold text-foreground">UE</Label>
                {ueCodes.length > 0 ? (
                  <Select
                    value={editPq.ueCode}
                    onValueChange={(v) => {
                      if (v !== null) setEditPq({ ...editPq, ueCode: v });
                    }}
                  >
                    <SelectTrigger id="epq-ue" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                      <SelectValue className="truncate">{formatUeLabel(editPq.ueCode)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent
                      align="start"
                      alignItemWithTrigger={false}
                      className="w-auto min-w-72 max-w-[min(92vw,420px)] rounded-xl border-border bg-white"
                    >
                      {ueCodes.map((c) => (
                        <SelectItem key={c} value={c} className="text-xs">
                          {renderUeOption(c)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="epq-ue"
                    value={editPq.ueCode}
                    onChange={(e) => setEditPq({ ...editPq, ueCode: e.target.value.toUpperCase() })}
                    className="h-10 px-3 rounded-xl border-input text-xs font-mono uppercase"
                  />
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="epq-q" className="text-xs font-semibold text-foreground">Énoncé de la question</Label>
                <Textarea
                  id="epq-q"
                  rows={3}
                  required
                  value={editPq.question}
                  onChange={(e) => setEditPq({ ...editPq, question: e.target.value })}
                  className="p-3 rounded-xl border-input text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="epq-a" className="text-xs font-semibold text-foreground">Corrigé modèle</Label>
                <Textarea
                  id="epq-a"
                  rows={4}
                  required
                  value={editPq.modelAnswer}
                  onChange={(e) => setEditPq({ ...editPq, modelAnswer: e.target.value })}
                  className="p-3 rounded-xl border-input text-xs"
                />
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditPq(null)}
                  className="rounded-xl border-input text-xs font-bold cursor-pointer"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  Enregistrer
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Flashcard Dialog */}
      <Dialog open={addFcOpen} onOpenChange={setAddFcOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Nouvelle flashcard UNCHK
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={onAddFlashcard} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="fc-ue" className="text-xs font-semibold text-foreground">
                UE
              </Label>
              <Select
                value={fcUe}
                onValueChange={(v) => {
                  if (v !== null) setFcUe(v);
                }}
              >
                <SelectTrigger id="fc-ue" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                  <SelectValue className="truncate">{formatUeLabel(fcUe)}</SelectValue>
                </SelectTrigger>
                <SelectContent
                  align="start"
                  alignItemWithTrigger={false}
                  className="w-auto min-w-72 max-w-[min(92vw,420px)] rounded-xl border-border bg-white"
                >
                  {ueCodes.map((c) => (
                    <SelectItem key={c} value={c} className="text-xs">
                      {renderUeOption(c)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fc-front" className="text-xs font-semibold text-foreground">
                Recto (question courte)
              </Label>
              <Input
                id="fc-front"
                type="text"
                required
                value={fcFront}
                onChange={(e) => setFcFront(e.target.value)}
                className="h-10 px-3 rounded-xl border-input text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fc-back" className="text-xs font-semibold text-foreground">
                Verso (réponse clé)
              </Label>
              <Textarea
                id="fc-back"
                rows={2}
                required
                value={fcBack}
                onChange={(e) => setFcBack(e.target.value)}
                className="p-3 rounded-xl border-input text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fc-hint" className="text-xs font-semibold text-foreground">
                Indice (facultatif)
              </Label>
              <Input
                id="fc-hint"
                type="text"
                value={fcHint}
                onChange={(e) => setFcHint(e.target.value)}
                placeholder="Ex. Pense à la différence entre création et lecture…"
                className="h-10 px-3 rounded-xl border-input text-xs"
              />
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddFcOpen(false)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Ajouter
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Flashcard Dialog */}
      <Dialog open={Boolean(editFc)} onOpenChange={(o) => !o && setEditFc(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Modifier la flashcard ({editFc ? formatUeLabel(editFc.ueCode) : ''})
            </DialogTitle>
          </DialogHeader>
          {editFc && (
            <form onSubmit={onUpdateFlashcard} className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="efc-ue" className="text-xs font-semibold text-foreground">UE</Label>
                {ueCodes.length > 0 ? (
                  <Select
                    value={editFc.ueCode}
                    onValueChange={(v) => {
                      if (v !== null) setEditFc({ ...editFc, ueCode: v });
                    }}
                  >
                    <SelectTrigger id="efc-ue" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                      <SelectValue className="truncate">{formatUeLabel(editFc.ueCode)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent
                      align="start"
                      alignItemWithTrigger={false}
                      className="w-auto min-w-72 max-w-[min(92vw,420px)] rounded-xl border-border bg-white"
                    >
                      {ueCodes.map((c) => (
                        <SelectItem key={c} value={c} className="text-xs">
                          {renderUeOption(c)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="efc-ue"
                    value={editFc.ueCode}
                    onChange={(e) => setEditFc({ ...editFc, ueCode: e.target.value.toUpperCase() })}
                    className="h-10 px-3 rounded-xl border-input text-xs font-mono uppercase"
                  />
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="efc-front" className="text-xs font-semibold text-foreground">Recto (Question / Notion)</Label>
                <Textarea
                  id="efc-front"
                  rows={2}
                  required
                  value={editFc.front}
                  onChange={(e) => setEditFc({ ...editFc, front: e.target.value })}
                  className="p-3 rounded-xl border-input text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="efc-back" className="text-xs font-semibold text-foreground">Verso (Réponse / Définition)</Label>
                <Textarea
                  id="efc-back"
                  rows={3}
                  required
                  value={editFc.back}
                  onChange={(e) => setEditFc({ ...editFc, back: e.target.value })}
                  className="p-3 rounded-xl border-input text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="efc-hint" className="text-xs font-semibold text-foreground">Indice (facultatif)</Label>
                <Input
                  id="efc-hint"
                  type="text"
                  value={editFc.hint ?? ''}
                  onChange={(e) => setEditFc({ ...editFc, hint: e.target.value })}
                  placeholder="Indice affiché avant de retourner la carte"
                  className="h-10 px-3 rounded-xl border-input text-xs"
                />
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditFc(null)}
                  className="rounded-xl border-input text-xs font-bold cursor-pointer"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  Enregistrer
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* AI Generate Flashcards Dialog */}
      <Dialog open={aiFcOpen} onOpenChange={(o) => !aiFcLoading && setAiFcOpen(o)}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#FF5218]" />
              Générer des flashcards par IA
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={onGenerateAiFlashcards} className="space-y-4 pt-1">
            <div className="space-y-1.5">
              <Label htmlFor="aifc-course" className="text-xs font-semibold text-foreground">
                Cours / UE source
              </Label>
              <Select
                value={aiFcCourseId}
                onValueChange={(v) => {
                  if (v !== null) {
                    setAiFcCourseId(v);
                    const match = renforcementCourses.find((c) => c.id === v);
                    if (match?.ueCode) setAiFcUeCode(match.ueCode);
                    setAiFcChapterId('__all__');
                  }
                }}
              >
                <SelectTrigger id="aifc-course" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                  <SelectValue>
                    {selectedAiCourse
                      ? `${selectedAiCourse.ueCode} — ${selectedAiCourse.title}`
                      : 'Choisir un cours'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  {renforcementCourses.map((rc) => (
                    <SelectItem key={rc.id} value={rc.id} className="text-xs">
                      {rc.ueCode} — {rc.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="aifc-chapter" className="text-xs font-semibold text-foreground">
                  Périmètre
                </Label>
                <Select
                  value={aiFcChapterId}
                  onValueChange={(v) => {
                    if (v !== null) setAiFcChapterId(v);
                  }}
                >
                  <SelectTrigger id="aifc-chapter" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                    <SelectValue>
                      {aiFcChapterId === '__all__'
                        ? 'Tout le cours'
                        : selectedAiCourse?.chapters.find((c) => c.id === aiFcChapterId)?.title ?? 'Chapitre'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    <SelectItem value="__all__" className="text-xs">Tout le cours</SelectItem>
                    {(selectedAiCourse?.chapters ?? []).map((ch) => (
                      <SelectItem key={ch.id} value={ch.id} className="text-xs">
                        Ch. {ch.order} · {ch.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="aifc-count" className="text-xs font-semibold text-foreground">
                  Nombre de cartes
                </Label>
                <Select
                  value={aiFcCount}
                  onValueChange={(v) => {
                    if (v !== null) setAiFcCount(v);
                  }}
                >
                  <SelectTrigger id="aifc-count" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                    <SelectValue>{aiFcCount} cartes</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    {['3', '5', '6', '8', '10', '12'].map((n) => (
                      <SelectItem key={n} value={n} className="text-xs">
                        {n} cartes
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="aifc-focus" className="text-xs font-semibold text-foreground">
                Consigne spécifique (facultatif)
              </Label>
              <Textarea
                id="aifc-focus"
                rows={2}
                value={aiFcFocus}
                onChange={(e) => setAiFcFocus(e.target.value)}
                placeholder="Ex. Insiste sur les requêtes HTTP, les codes d’erreur et le JWT…"
                className="p-3 rounded-xl border-input text-xs"
              />
            </div>

            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={aiFcLoading}
                onClick={() => setAiFcOpen(false)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                disabled={aiFcLoading || !aiFcCourseId}
                className="rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-1.5 cursor-pointer"
              >
                {aiFcLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Génération…
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    Générer et ajouter
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
