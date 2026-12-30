'use client';

import { Loader2, Sparkles, Trash2 } from 'lucide-react';
import type { ClientQuiz } from '@/components/providers/AppProvider';
import type { Course, QuizQuestion } from '@/lib/core/types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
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
import type { EditQuestionTargetState, EditQuizMetaState } from './QuizTab';

interface QuizModalsProps {
  allCourses: Course[];
  activeQuiz: ClientQuiz | undefined;
  busyAction: string | null;

  createQuizOpen: boolean;
  setCreateQuizOpen: (open: boolean) => void;
  newQuizTitle: string;
  setNewQuizTitle: (value: string) => void;
  effectiveNewQuizCourseId: string;
  setNewQuizCourseId: (value: string) => void;
  newQuizChapterId: string;
  setNewQuizChapterId: (value: string) => void;
  newQuizPass: string;
  setNewQuizPass: (value: string) => void;
  newQuizXp: string;
  setNewQuizXp: (value: string) => void;
  onCreateQuiz: (e: React.FormEvent) => void;

  editQuizMeta: EditQuizMetaState | null;
  setEditQuizMeta: (value: EditQuizMetaState | null) => void;
  onUpdateQuiz: (e: React.FormEvent) => void;

  editQuestionTarget: EditQuestionTargetState | null;
  setEditQuestionTarget: (value: EditQuestionTargetState | null) => void;
  onUpdateQuestion: (e: React.FormEvent) => void;

  aiGenOpen: boolean;
  setAiGenOpen: (open: boolean) => void;
  aiGenCount: string;
  setAiGenCount: (value: string) => void;
  aiGenFocus: string;
  setAiGenFocus: (value: string) => void;
  aiGenLoading: boolean;
  aiGenSaving: boolean;
  aiGenDraftId: string | null;
  aiGenDraft: (QuizQuestion & { verified?: boolean })[];
  setAiGenDraft: React.Dispatch<
    React.SetStateAction<(QuizQuestion & { verified?: boolean })[]>
  >;
  onGenerateQuestions: () => void;
  onVerifyDraftQuestion: (draftId: string, questionId: string, verified: boolean) => void;
  onSaveGeneratedQuestions: () => void;
}

export function QuizModals({
  allCourses,
  activeQuiz,
  busyAction,
  createQuizOpen,
  setCreateQuizOpen,
  newQuizTitle,
  setNewQuizTitle,
  effectiveNewQuizCourseId,
  setNewQuizCourseId,
  newQuizChapterId,
  setNewQuizChapterId,
  newQuizPass,
  setNewQuizPass,
  newQuizXp,
  setNewQuizXp,
  onCreateQuiz,
  editQuizMeta,
  setEditQuizMeta,
  onUpdateQuiz,
  editQuestionTarget,
  setEditQuestionTarget,
  onUpdateQuestion,
  aiGenOpen,
  setAiGenOpen,
  aiGenCount,
  setAiGenCount,
  aiGenFocus,
  setAiGenFocus,
  aiGenLoading,
  aiGenSaving,
  aiGenDraftId,
  aiGenDraft,
  setAiGenDraft,
  onGenerateQuestions,
  onVerifyDraftQuestion,
  onSaveGeneratedQuestions,
}: QuizModalsProps) {
  return (
    <>
      {/* Create Quiz Dialog */}
      <Dialog open={createQuizOpen} onOpenChange={setCreateQuizOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Créer un nouveau quiz
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={onCreateQuiz} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cq-title" className="text-xs font-semibold text-foreground">
                Titre du quiz
              </Label>
              <Input
                id="cq-title"
                type="text"
                required
                value={newQuizTitle}
                onChange={(e) => setNewQuizTitle(e.target.value)}
                placeholder="Ex. Quiz · Paiement Mobile Money"
                className="h-10 px-3 rounded-xl border-input text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cq-course" className="text-xs font-semibold text-foreground">
                Formation associée
              </Label>
              <Select
                value={effectiveNewQuizCourseId}
                onValueChange={(v) => {
                  if (v !== null) {
                    setNewQuizCourseId(v);
                    const chs = allCourses.find((c) => c.id === v)?.chapters ?? [];
                    setNewQuizChapterId(chs[0]?.id ?? '__all__');
                  }
                }}
              >
                <SelectTrigger id="cq-course" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                  <SelectValue>
                    {allCourses.find((c) => c.id === effectiveNewQuizCourseId)?.title ?? 'Formation'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  {allCourses.map((c) => (
                    <SelectItem key={c.id} value={c.id} className="text-xs">
                      {c.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cq-ch" className="text-xs font-semibold text-foreground">
                Section / Chapitre ciblé
              </Label>
              <Select
                value={newQuizChapterId}
                onValueChange={(v) => {
                  if (v !== null) setNewQuizChapterId(v);
                }}
              >
                <SelectTrigger id="cq-ch" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                  <SelectValue>
                    {newQuizChapterId === '__all__'
                      ? 'Tous les chapitres (Test final)'
                      : (allCourses
                          .find((c) => c.id === effectiveNewQuizCourseId)
                          ?.chapters.find((ch) => ch.id === newQuizChapterId)?.title ?? 'Chapitre')}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  {(allCourses.find((c) => c.id === effectiveNewQuizCourseId)?.chapters ?? []).map((ch) => (
                    <SelectItem key={ch.id} value={ch.id} className="text-xs">
                      {String(ch.order).padStart(2, '0')} · {ch.title}
                    </SelectItem>
                  ))}
                  <SelectItem value="__all__" className="text-xs font-bold">
                    Tous les chapitres (Test final)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="cq-pass" className="text-xs font-semibold text-foreground">
                  Seuil réussite (%)
                </Label>
                <Input
                  id="cq-pass"
                  type="number"
                  min={10}
                  max={100}
                  value={newQuizPass}
                  onChange={(e) => setNewQuizPass(e.target.value)}
                  className="h-10 px-3 rounded-xl border-input text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cq-xp" className="text-xs font-semibold text-foreground">
                  Récompense XP
                </Label>
                <Input
                  id="cq-xp"
                  type="number"
                  min={10}
                  value={newQuizXp}
                  onChange={(e) => setNewQuizXp(e.target.value)}
                  className="h-10 px-3 rounded-xl border-input text-xs font-mono"
                />
              </div>
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateQuizOpen(false)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                loading={busyAction === 'create_quiz'}
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Créer le quiz
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Spacious Edit Quiz Settings Drawer */}
      <Sheet open={Boolean(editQuizMeta)} onOpenChange={(o) => !o && setEditQuizMeta(null)}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-lg bg-background border-l border-border p-0 flex flex-col"
        >
          <SheetHeader className="px-6 py-5 bg-white border-b border-border">
            <SheetTitle className="text-lg font-extrabold text-foreground">
              Paramètres du quiz
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              Ajuste le rattachement, le seuil de réussite, les XP et le chronomètre.
            </SheetDescription>
          </SheetHeader>

          {editQuizMeta && (
            <form
              id="edit-quiz-settings-form"
              onSubmit={onUpdateQuiz}
              className="flex-1 overflow-y-auto px-6 py-6 space-y-6"
            >
              <div className="rounded-2xl bg-[#141413] text-white p-5 space-y-3">
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#FF8A65]">
                  Aperçu étudiant
                </p>
                <div className="space-y-1">
                  <p className="text-base font-extrabold leading-snug">
                    {editQuizMeta.title || 'Titre du quiz'}
                  </p>
                  <p className="text-xs text-[#A6A199]">
                    {allCourses.find((c) => c.id === editQuizMeta.courseId)?.title ?? 'Formation'} ·{' '}
                    {editQuizMeta.chapterId === '__all__'
                      ? 'Test final'
                      : (allCourses
                          .find((c) => c.id === editQuizMeta.courseId)
                          ?.chapters.find((ch) => ch.id === editQuizMeta.chapterId)?.title ??
                        'Chapitre')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono pt-1">
                  <span className="px-2.5 py-1 rounded-full bg-[#262522] text-[#FAF8F5]">
                    Seuil {editQuizMeta.passScorePercent}%
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-[#FF5218]/20 text-[#FF9B76]">
                    +{editQuizMeta.xpReward} XP
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-[#262522] text-[#D8D4CC]">
                    {Math.floor(editQuizMeta.durationSeconds / 60)} min{' '}
                    {editQuizMeta.durationSeconds % 60 > 0
                      ? `${editQuizMeta.durationSeconds % 60} s`
                      : ''}
                  </span>
                </div>
              </div>

              <div className="rounded-2xl bg-white border border-border p-5 space-y-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Identité &amp; rattachement
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="eq-title" className="text-xs font-bold text-foreground">
                    Titre du quiz
                  </Label>
                  <Input
                    id="eq-title"
                    type="text"
                    required
                    value={editQuizMeta.title}
                    onChange={(e) => setEditQuizMeta({ ...editQuizMeta, title: e.target.value })}
                    className="h-11 px-3.5 rounded-xl border-input bg-white text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="eq-course" className="text-xs font-bold text-foreground">
                    Formation liée
                  </Label>
                  <Select
                    value={editQuizMeta.courseId}
                    onValueChange={(v) => {
                      if (v !== null) {
                        const chs = allCourses.find((c) => c.id === v)?.chapters ?? [];
                        setEditQuizMeta({
                          ...editQuizMeta,
                          courseId: v,
                          chapterId: chs[0]?.id ?? '__all__',
                        });
                      }
                    }}
                  >
                    <SelectTrigger
                      id="eq-course"
                      className="w-full !h-11 px-3.5 rounded-xl border-input bg-white text-sm"
                    >
                      <SelectValue>
                        {allCourses.find((c) => c.id === editQuizMeta.courseId)?.title ?? 'Formation'}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border bg-white">
                      {allCourses.map((c) => (
                        <SelectItem key={c.id} value={c.id} className="text-sm">
                          {c.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="eq-ch" className="text-xs font-bold text-foreground">
                    Chapitre / Scope
                  </Label>
                  <Select
                    value={editQuizMeta.chapterId}
                    onValueChange={(v) => {
                      if (v !== null) setEditQuizMeta({ ...editQuizMeta, chapterId: v });
                    }}
                  >
                    <SelectTrigger
                      id="eq-ch"
                      className="w-full !h-11 px-3.5 rounded-xl border-input bg-white text-sm"
                    >
                      <SelectValue>
                        {editQuizMeta.chapterId === '__all__'
                          ? 'Tous les chapitres (Test final)'
                          : (allCourses
                              .find((c) => c.id === editQuizMeta.courseId)
                              ?.chapters.find((ch) => ch.id === editQuizMeta.chapterId)?.title ??
                            'Chapitre')}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border bg-white">
                      {(allCourses.find((c) => c.id === editQuizMeta.courseId)?.chapters ?? []).map(
                        (ch) => (
                          <SelectItem key={ch.id} value={ch.id} className="text-sm">
                            {String(ch.order).padStart(2, '0')} · {ch.title}
                          </SelectItem>
                        )
                      )}
                      <SelectItem value="__all__" className="text-sm font-bold">
                        Tous les chapitres (Test final)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="rounded-2xl bg-white border border-border p-5 space-y-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Barème &amp; chronomètre
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="eq-pass" className="text-xs font-bold text-foreground">
                      Seuil de réussite (%)
                    </Label>
                    <Input
                      id="eq-pass"
                      type="number"
                      min={10}
                      max={100}
                      value={editQuizMeta.passScorePercent}
                      onChange={(e) =>
                        setEditQuizMeta({
                          ...editQuizMeta,
                          passScorePercent: Number(e.target.value) || 60,
                        })
                      }
                      className="h-11 px-3.5 rounded-xl border-input text-sm font-mono"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="eq-xp" className="text-xs font-bold text-foreground">
                      Récompense XP
                    </Label>
                    <Input
                      id="eq-xp"
                      type="number"
                      min={0}
                      value={editQuizMeta.xpReward}
                      onChange={(e) =>
                        setEditQuizMeta({
                          ...editQuizMeta,
                          xpReward: Number(e.target.value) || 50,
                        })
                      }
                      className="h-11 px-3.5 rounded-xl border-input text-sm font-mono"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="eq-dur" className="text-xs font-bold text-foreground">
                      Durée (en secondes)
                    </Label>
                    <span className="text-[11px] font-mono text-muted-foreground">
                      ≈ {Math.round(editQuizMeta.durationSeconds / 60)} min
                    </span>
                  </div>
                  <Input
                    id="eq-dur"
                    type="number"
                    min={60}
                    step={30}
                    value={editQuizMeta.durationSeconds}
                    onChange={(e) =>
                      setEditQuizMeta({
                        ...editQuizMeta,
                        durationSeconds: Number(e.target.value) || 600,
                      })
                    }
                    className="h-11 px-3.5 rounded-xl border-input text-sm font-mono"
                  />
                </div>
              </div>
            </form>
          )}

          <SheetFooter className="px-6 py-4 bg-white border-t border-border flex-row justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditQuizMeta(null)}
              className="px-5 h-10 rounded-xl border-input text-xs font-bold cursor-pointer"
            >
              Annuler
            </Button>
            <Button
              type="submit"
              form="edit-quiz-settings-form"
              loading={busyAction === 'update_quiz'}
              className="px-6 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
            >
              Enregistrer
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {/* Edit Question Dialog */}
      <Dialog
        open={Boolean(editQuestionTarget)}
        onOpenChange={(o) => !o && setEditQuestionTarget(null)}
      >
        <DialogContent className="sm:max-w-lg rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Modifier la question
            </DialogTitle>
          </DialogHeader>
          {editQuestionTarget && (
            <form onSubmit={onUpdateQuestion} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="edq-prompt" className="text-xs font-semibold text-foreground">Énoncé</Label>
                <Textarea
                  id="edq-prompt"
                  rows={2}
                  required
                  value={editQuestionTarget.prompt}
                  onChange={(e) =>
                    setEditQuestionTarget({ ...editQuestionTarget, prompt: e.target.value })
                  }
                  className="p-3 rounded-xl border-input text-xs"
                />
              </div>
              <div className="space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  OPTIONS · COCHER LA BONNE RÉPONSE
                </p>
                {(['opt1', 'opt2', 'opt3'] as const).map((field, idx) => (
                  <div key={field} className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="editCorrectOpt"
                      checked={editQuestionTarget.correctIdx === idx}
                      onChange={() =>
                        setEditQuestionTarget({ ...editQuestionTarget, correctIdx: idx })
                      }
                      className="w-4 h-4 accent-[#1D9A56] cursor-pointer"
                    />
                    <Input
                      type="text"
                      value={editQuestionTarget[field]}
                      onChange={(e) =>
                        setEditQuestionTarget({ ...editQuestionTarget, [field]: e.target.value })
                      }
                      className="flex-1 h-9 px-3 rounded-xl border-input text-xs font-mono"
                    />
                  </div>
                ))}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edq-hint" className="text-xs font-semibold text-foreground">
                  Indice pédagogique (optionnel)
                </Label>
                <Input
                  id="edq-hint"
                  type="text"
                  value={editQuestionTarget.hint}
                  onChange={(e) =>
                    setEditQuestionTarget({ ...editQuestionTarget, hint: e.target.value })
                  }
                  placeholder="Laisser vide pour conserver l'indice existant"
                  className="h-9 px-3 rounded-xl border-input text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edq-exp" className="text-xs font-semibold text-foreground">
                  Explication (optionnel)
                </Label>
                <Textarea
                  id="edq-exp"
                  rows={2}
                  value={editQuestionTarget.explanation}
                  onChange={(e) =>
                    setEditQuestionTarget({ ...editQuestionTarget, explanation: e.target.value })
                  }
                  placeholder="Laisser vide pour conserver l'explication existante"
                  className="p-3 rounded-xl border-input text-xs"
                />
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditQuestionTarget(null)}
                  className="rounded-xl border-input text-xs font-bold cursor-pointer"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  loading={busyAction === 'update_question'}
                  className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  Enregistrer
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* AI Question Generator for Active Quiz */}
      <Dialog open={aiGenOpen} onOpenChange={setAiGenOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FF5218]" />
              <span>Générer des questions pour « {activeQuiz?.title} »</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Basé sur le contenu du cours « {activeQuiz?.courseLabel} » (
              {activeQuiz?.isFinalTest
                ? 'tous les chapitres'
                : activeQuiz?.chapterTitle ?? 'chapitre lié'}
              ).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="aig-cnt" className="text-xs font-semibold text-foreground">
                  Nombre
                </Label>
                <Select
                  value={aiGenCount}
                  onValueChange={(v) => {
                    if (v !== null) setAiGenCount(v);
                  }}
                >
                  <SelectTrigger id="aig-cnt" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                    <SelectValue>{aiGenCount} questions</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    {['2', '3', '4', '5'].map((n) => (
                      <SelectItem key={n} value={n} className="text-xs">
                        {n} questions
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="aig-focus" className="text-xs font-semibold text-foreground">
                  Focus souhaité (optionnel)
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="aig-focus"
                    type="text"
                    value={aiGenFocus}
                    onChange={(e) => setAiGenFocus(e.target.value)}
                    placeholder="Ex. Cas limites, syntaxe, erreurs classiques..."
                    className="h-10 px-3 rounded-xl border-input text-xs flex-1"
                  />
                  <Button
                    type="button"
                    disabled={aiGenLoading}
                    onClick={onGenerateQuestions}
                    className="h-10 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-1.5 shrink-0 cursor-pointer"
                  >
                    {aiGenLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{aiGenLoading ? 'Génération…' : 'Proposer'}</span>
                  </Button>
                </div>
              </div>
            </div>

            {aiGenDraft.length > 0 && (
              <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                {aiGenDraft.map((q, idx) => (
                  <div
                    key={q.id}
                    className="p-3.5 rounded-xl border border-border bg-background space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-foreground">
                        {idx + 1}. {q.prompt}
                      </p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() =>
                          setAiGenDraft((prev) => prev.filter((item) => item.id !== q.id))
                        }
                        aria-label="Retirer"
                        className="h-6 w-6 text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {q.choices.map((ch) => (
                        <div
                          key={ch.id}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] border ${
                            q.correctChoiceIds.includes(ch.id)
                              ? 'bg-[#EAF7EF] border-[#28A766] text-[#14532D] font-bold'
                              : 'bg-white border-border text-[#5C5953]'
                          }`}
                        >
                          {ch.label}. {ch.text}
                        </div>
                      ))}
                    </div>
                    <p className="text-[11px] text-[#3D3B37]">
                      <strong className="text-foreground">Explication :</strong> {q.explanation}
                    </p>
                    <label className="flex items-center gap-2 pt-1 text-xs font-bold text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(q.verified)}
                        onChange={(e) => {
                          if (aiGenDraftId) {
                            onVerifyDraftQuestion(aiGenDraftId, q.id, e.target.checked);
                          }
                        }}
                        className="w-4 h-4 accent-[#1D9A56]"
                      />
                      <span>
                        {q.verified
                          ? 'Vérifiée et approuvée'
                          : 'Vérifiée (obligatoire avant ajout)'}
                      </span>
                    </label>
                  </div>
                ))}
              </div>
            )}

            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAiGenOpen(false)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Fermer
              </Button>
              <Button
                type="button"
                disabled={
                  aiGenDraft.length === 0 ||
                  aiGenSaving ||
                  aiGenDraft.every((q) => !q.verified)
                }
                onClick={onSaveGeneratedQuestions}
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                {aiGenSaving
                  ? 'Publication en cours…'
                  : `Publier ${aiGenDraft.filter((q) => q.verified).length}/${aiGenDraft.length} question(s) vérifiée(s)`}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
