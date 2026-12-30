'use client';

import { Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { ClientQuiz } from '@/components/providers/AppProvider';
import type { AiQuizDraft } from '@/lib/core/ai-types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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

const QUESTION_TYPES = ['Choix unique', 'Choix multiple', 'Vrai / Faux'];

export interface EditQuizMetaState {
  id: string;
  courseId: string;
  chapterId: string;
  title: string;
  passScorePercent: number;
  xpReward: number;
  durationSeconds: number;
}

export interface EditQuestionTargetState {
  quizId: string;
  questionId: string;
  prompt: string;
  opt1: string;
  opt2: string;
  opt3: string;
  correctIdx: number;
  hint: string;
  explanation: string;
}

interface QuizTabProps {
  quizzes: ClientQuiz[];
  activeQuiz: ClientQuiz | undefined;
  pendingAiDrafts: AiQuizDraft[];
  busyAction: string | null;
  setSelectedQuizId: (id: string) => void;
  onOpenCreateQuiz: () => void;
  onOpenAiGen: () => void;
  onEditQuizMeta: (meta: EditQuizMetaState) => void;
  onDeleteQuiz: (quizId: string, title: string) => void;
  onVerifyDraftQuestion: (draftId: string, questionId: string, verified: boolean) => void;
  onPublishDraftFromQueue: (draftId: string) => void;
  onDiscardDraftFromQueue: (draftId: string) => void;

  addQuestionOpen: boolean;
  setAddQuestionOpen: React.Dispatch<React.SetStateAction<boolean>>;
  prompt: string;
  setPrompt: (value: string) => void;
  qType: string;
  setQType: (value: string) => void;
  opt1: string;
  setOpt1: (value: string) => void;
  opt2: string;
  setOpt2: (value: string) => void;
  opt3: string;
  setOpt3: (value: string) => void;
  correctIdx: number;
  setCorrectIdx: (value: number) => void;
  newHint: string;
  setNewHint: (value: string) => void;
  explanation: string;
  setExplanation: (value: string) => void;
  onAddQuestion: (e: React.FormEvent) => void;

  onEditQuestion: (target: EditQuestionTargetState) => void;
  onDeleteQuestion: (quizId: string, questionId: string) => void;
}

export function QuizTab({
  quizzes,
  activeQuiz,
  pendingAiDrafts,
  busyAction,
  setSelectedQuizId,
  onOpenCreateQuiz,
  onOpenAiGen,
  onEditQuizMeta,
  onDeleteQuiz,
  onVerifyDraftQuestion,
  onPublishDraftFromQueue,
  onDiscardDraftFromQueue,
  addQuestionOpen,
  setAddQuestionOpen,
  prompt,
  setPrompt,
  qType,
  setQType,
  opt1,
  setOpt1,
  opt2,
  setOpt2,
  opt3,
  setOpt3,
  correctIdx,
  setCorrectIdx,
  newHint,
  setNewHint,
  explanation,
  setExplanation,
  onAddQuestion,
  onEditQuestion,
  onDeleteQuestion,
}: QuizTabProps) {
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-2 border-b border-border">
        <div className="space-y-1">
          <h2 className="text-xl font-extrabold text-foreground">Quiz &amp; questions</h2>
          <p className="text-sm text-muted-foreground">
            Choisis un quiz à gauche pour gérer ses paramètres et ses questions avec plus d’espace.
          </p>
        </div>
        <Button
          type="button"
          onClick={onOpenCreateQuiz}
          className="px-5 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs sm:text-sm font-bold gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Nouveau quiz</span>
        </Button>
      </div>

      {pendingAiDrafts.length > 0 && (
        <Card className="rounded-3xl border border-[#F3D7B6] bg-[#FFF9F0] ring-0 py-0 shadow-none">
          <CardContent className="p-6 space-y-4">
            <p className="text-sm font-extrabold text-foreground flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FF5218]" />
              <span>Brouillons IA en attente de validation humaine</span>
            </p>
            <div className="space-y-3">
              {pendingAiDrafts.map((draft) => (
                <div
                  key={draft.id}
                  className="rounded-2xl bg-white border border-border p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <p className="text-sm font-bold text-foreground">
                        {draft.title} · {draft.courseTitle}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {draft.questions.filter((q) => q.verified).length}/{draft.questions.length} question(s) vérifiée(s)
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => onDiscardDraftFromQueue(draft.id)}
                        aria-label="Supprimer le brouillon IA"
                        className="h-9 w-9 rounded-xl text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={draft.questions.every((q) => !q.verified)}
                        onClick={() => onPublishDraftFromQueue(draft.id)}
                        className="h-9 px-4 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                      >
                        Publier les vérifiées
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2 pt-1">
                    {draft.questions.map((dq, idx) => (
                      <label
                        key={dq.id}
                        className="flex items-start gap-2.5 text-xs sm:text-sm text-[#3D3B37] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={dq.verified}
                          onChange={(e) =>
                            onVerifyDraftQuestion(draft.id, dq.id, e.target.checked)
                          }
                          className="mt-1 w-4 h-4 accent-[#1D9A56]"
                        />
                        <span>
                          <strong>Q{idx + 1}.</strong> {dq.prompt}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Spacious Master / Detail Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <aside className="lg:col-span-4 space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground px-1">
            {quizzes.length} quiz au catalogue
          </p>
          {quizzes.length === 0 ? (
            <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
              <CardContent className="p-6 text-center text-sm text-muted-foreground">
                Aucun quiz pour le moment. Clique sur « Nouveau quiz ».
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {quizzes.map((q) => {
                const isSelected = q.id === activeQuiz?.id;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setSelectedQuizId(q.id)}
                    className={`w-full text-left rounded-2xl border p-4 sm:p-5 transition-all cursor-pointer space-y-2.5 ${
                      isSelected
                        ? 'bg-[#FFF5F0] border-[#FF5218] ring-2 ring-[#FF5218]/12'
                        : 'bg-white border-border hover:border-[#141413]/35'
                    }`}
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-extrabold text-foreground leading-snug">
                        {q.title}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        {q.courseLabel}
                        {q.isFinalTest
                          ? ' · Test final'
                          : q.chapterTitle
                            ? ` · ${q.chapterTitle}`
                            : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                      <span className="px-2.5 py-0.5 rounded-full bg-background border border-border text-foreground font-semibold">
                        {q.questions.length} Q
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-background border border-border text-muted-foreground">
                        Seuil {q.passScorePercent}%
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#FFEFE8] text-[#D94312] font-bold">
                        +{q.xpReward} XP
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        <div className="lg:col-span-8 space-y-6">
          {activeQuiz ? (
            <>
              <Card className="rounded-3xl border border-border bg-white ring-0 py-0 shadow-none">
                <CardContent className="p-6 sm:p-7 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
                        {activeQuiz.courseLabel} ·{' '}
                        {activeQuiz.isFinalTest
                          ? 'TEST FINAL'
                          : activeQuiz.chapterTitle ?? 'SECTION'}
                      </p>
                      <h3 className="text-xl sm:text-2xl font-extrabold text-foreground leading-snug">
                        {activeQuiz.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-muted-foreground">
                        {activeQuiz.questions.length} question(s) · Seuil de réussite {activeQuiz.passScorePercent}% · +{activeQuiz.xpReward} XP
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        onClick={onOpenAiGen}
                        className="px-3.5 h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer gap-1.5"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Générer IA</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          onEditQuizMeta({
                            id: activeQuiz.id,
                            courseId: activeQuiz.courseId,
                            chapterId: activeQuiz.isFinalTest
                              ? '__all__'
                              : activeQuiz.chapterId ?? '__all__',
                            title: activeQuiz.title,
                            passScorePercent: activeQuiz.passScorePercent,
                            xpReward: activeQuiz.xpReward,
                            durationSeconds: activeQuiz.durationSeconds,
                          })
                        }
                        className="px-3.5 h-9 rounded-xl border-input text-xs font-bold cursor-pointer gap-1.5"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Paramètres</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        loading={busyAction === 'delete_quiz'}
                        onClick={() => onDeleteQuiz(activeQuiz.id, activeQuiz.title)}
                        className="px-3 h-9 rounded-xl border-[#F2C6C7] text-[#D9383A] hover:bg-[#FEECEE] text-xs font-bold cursor-pointer"
                        aria-label="Supprimer le quiz"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-border flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-muted-foreground">
                      Questions du quiz
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setAddQuestionOpen((v) => !v)}
                      className={`px-4 h-9 rounded-xl text-xs font-bold cursor-pointer gap-1.5 ${
                        addQuestionOpen
                          ? 'bg-muted text-foreground hover:bg-secondary'
                          : 'bg-[#141413] hover:bg-[#2A2926] text-white'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{addQuestionOpen ? 'Fermer le formulaire' : 'Ajouter une question'}</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {addQuestionOpen && (
                <Card className="rounded-3xl border border-[#FF5218]/35 bg-[#FFFBF9] ring-0 py-0 shadow-none">
                  <CardContent className="p-6 sm:p-7">
                    <form onSubmit={onAddQuestion} className="space-y-5">
                      <div>
                        <h4 className="text-base font-extrabold text-foreground">
                          Nouvelle question
                        </h4>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Ajout dans : <strong className="text-foreground">{activeQuiz.title}</strong>
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="nq-prompt" className="text-xs font-bold text-foreground">
                          Énoncé de la question
                        </Label>
                        <Textarea
                          id="nq-prompt"
                          rows={3}
                          value={prompt}
                          onChange={(e) => setPrompt(e.target.value)}
                          placeholder="Ex : Quelle balise HTML définit le titre principal d'une page ?"
                          className="p-3.5 rounded-xl border-input bg-white text-sm"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="nq-type" className="text-xs font-bold text-foreground">
                          Type de question
                        </Label>
                        <Select
                          value={qType}
                          onValueChange={(value) => {
                            if (value !== null) setQType(value);
                          }}
                        >
                          <SelectTrigger
                            id="nq-type"
                            className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs sm:text-sm"
                          >
                            <SelectValue>{qType}</SelectValue>
                          </SelectTrigger>
                          <SelectContent className="rounded-xl border-border bg-white">
                            {QUESTION_TYPES.map((qt) => (
                              <SelectItem key={qt} value={qt} className="text-xs sm:text-sm">
                                {qt}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                          RÉPONSES · COCHER LA BONNE
                        </p>
                        {[
                          { val: opt1, set: setOpt1, idx: 0, label: 'A' },
                          { val: opt2, set: setOpt2, idx: 1, label: 'B' },
                          { val: opt3, set: setOpt3, idx: 2, label: 'C' },
                        ].map((opt) => (
                          <div key={opt.idx} className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="correctOpt"
                              checked={correctIdx === opt.idx}
                              onChange={() => setCorrectIdx(opt.idx)}
                              aria-label={`Bonne réponse ${opt.label}`}
                              className="w-4 h-4 accent-[#1D9A56] cursor-pointer shrink-0"
                            />
                            <span className="w-7 h-7 rounded-lg bg-white border border-border text-xs font-mono font-bold text-foreground inline-flex items-center justify-center shrink-0">
                              {opt.label}
                            </span>
                            <Input
                              type="text"
                              value={opt.val}
                              onChange={(e) => opt.set(e.target.value)}
                              placeholder={`Option ${opt.label}`}
                              className="flex-1 h-10 px-3.5 rounded-xl border-input bg-white text-sm"
                            />
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="nq-hint" className="text-xs font-bold text-foreground">
                            Indice pédagogique (optionnel)
                          </Label>
                          <Input
                            id="nq-hint"
                            type="text"
                            value={newHint}
                            onChange={(e) => setNewHint(e.target.value)}
                            placeholder="Piste sans révéler la réponse..."
                            className="h-10 px-3.5 rounded-xl border-input bg-white text-sm"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="nq-exp" className="text-xs font-bold text-foreground">
                            Explication après réponse
                          </Label>
                          <Input
                            id="nq-exp"
                            type="text"
                            value={explanation}
                            onChange={(e) => setExplanation(e.target.value)}
                            placeholder="Pourquoi cette réponse est juste..."
                            className="h-10 px-3.5 rounded-xl border-input bg-white text-sm"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end gap-2 pt-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setAddQuestionOpen(false)}
                          className="px-5 h-10 rounded-xl border-input text-xs font-bold cursor-pointer"
                        >
                          Annuler
                        </Button>
                        <Button
                          type="submit"
                          loading={busyAction === 'add_question'}
                          className="px-6 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs sm:text-sm font-bold cursor-pointer"
                        >
                          Enregistrer la question
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>
              )}

              {activeQuiz.questions.length === 0 ? (
                <Card className="rounded-3xl border border-border bg-white ring-0 py-0 shadow-none">
                  <CardContent className="p-10 text-center space-y-3">
                    <p className="text-sm font-bold text-foreground">
                      Aucune question dans ce quiz pour l’instant.
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Clique sur « Ajouter une question » ou « Générer IA » ci-dessus.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-4">
                  {activeQuiz.questions.map((question, idx) => (
                    <Card
                      key={question.id}
                      className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none"
                    >
                      <CardContent className="p-5 sm:p-6 space-y-4">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-start gap-3 min-w-0">
                            <span className="px-2.5 py-1 rounded-lg bg-background border border-border text-xs font-mono font-extrabold text-foreground shrink-0">
                              Q{idx + 1}
                            </span>
                            <p className="text-sm sm:text-base font-bold text-foreground leading-snug pt-0.5">
                              {question.prompt}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              onClick={() =>
                                onEditQuestion({
                                  quizId: activeQuiz.id,
                                  questionId: question.id,
                                  prompt: question.prompt,
                                  opt1: question.choices[0]?.text ?? '',
                                  opt2: question.choices[1]?.text ?? '',
                                  opt3: question.choices[2]?.text ?? '',
                                  correctIdx: 0,
                                  hint: '',
                                  explanation: '',
                                })
                              }
                              aria-label="Modifier question"
                              className="h-8 w-8 rounded-lg text-foreground hover:bg-background cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              loading={busyAction === `delete_question:${question.id}`}
                              onClick={() => onDeleteQuestion(activeQuiz.id, question.id)}
                              aria-label="Supprimer question"
                              className="h-8 w-8 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {question.choices.map((ch) => (
                            <div
                              key={ch.id}
                              className="px-3.5 py-2.5 rounded-xl bg-background border border-border text-xs sm:text-sm text-[#3D3B37] flex items-center gap-2.5"
                            >
                              <span className="w-6 h-6 rounded-md bg-white border border-border text-[11px] font-mono font-bold text-foreground inline-flex items-center justify-center shrink-0">
                                {ch.label}
                              </span>
                              <span className="truncate">{ch.text}</span>
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </>
          ) : (
            <Card className="rounded-3xl border border-border bg-white ring-0 py-0 shadow-none">
              <CardContent className="p-12 text-center text-sm text-muted-foreground">
                Sélectionne un quiz à gauche pour voir et modifier ses questions.
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

