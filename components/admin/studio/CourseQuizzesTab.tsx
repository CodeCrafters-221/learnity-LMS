'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Loader2, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { AppState, ClientQuiz } from '@/components/providers/AppProvider';
import type { Course, QuizQuestion } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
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

interface CourseQuizzesTabProps {
  course: Course;
  courseQuizzes: ClientQuiz[];
  initialQuizId?: string;
  onStateUpdate: (next: AppState) => void;
}

export function CourseQuizzesTab({
  course,
  courseQuizzes,
  initialQuizId,
  onStateUpdate,
}: CourseQuizzesTabProps) {
  const [selectedQuizId, setSelectedQuizId] = useState(
    initialQuizId && courseQuizzes.some((q) => q.id === initialQuizId)
      ? initialQuizId
      : courseQuizzes[0]?.id ?? ''
  );

  const activeQuiz =
    courseQuizzes.find((q) => q.id === selectedQuizId) ?? courseQuizzes[0] ?? null;

  // Add question form
  const [prompt, setPrompt] = useState('');
  const [opt1, setOpt1] = useState('');
  const [opt2, setOpt2] = useState('');
  const [opt3, setOpt3] = useState('');
  const [correctIdx, setCorrectIdx] = useState(0);
  const [hint, setHint] = useState('');
  const [explanation, setExplanation] = useState('');
  const [addingQuestion, setAddingQuestion] = useState(false);

  // Edit question dialog
  const [editQuestion, setEditQuestion] = useState<{
    questionId: string;
    prompt: string;
    opt1: string;
    opt2: string;
    opt3: string;
    correctIdx: number;
    hint: string;
    explanation: string;
  } | null>(null);

  // Create / AI Generate Quiz dialog
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiTitle, setAiTitle] = useState('');
  const [aiChapterId, setAiChapterId] = useState<string>('__all__');
  const [aiCount, setAiCount] = useState('3');
  const [aiFocus, setAiFocus] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSaving, setAiSaving] = useState(false);
  const [aiDraftId, setAiDraftId] = useState<string | null>(null);
  const [aiDraft, setAiDraft] = useState<(QuizQuestion & { verified?: boolean })[]>([]);

  const openCreateModal = () => {
    const firstCh = course.chapters[0];
    setAiChapterId(firstCh ? firstCh.id : '__all__');
    setAiTitle(firstCh ? `Quiz · ${firstCh.title}` : `Test final · ${course.technology}`);
    setAiFocus('');
    setAiDraftId(null);
    setAiDraft([]);
    setAiModalOpen(true);
  };

  const handleGenerateAiQuiz = async () => {
    setAiLoading(true);
    try {
      const res = await fetch('/api/admin/ai-quiz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: course.id,
          chapterId: aiChapterId,
          count: Number(aiCount) || 3,
          focus: aiFocus,
          createQuizTitle: aiTitle.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error ?? "Impossible de générer ce quiz avec l'IA.");
        return;
      }
      if (data.state) onStateUpdate(data.state);
      setAiDraftId(data?.draft?.id ?? null);
      setAiDraft(
        Array.isArray(data?.questions)
          ? data.questions.map((q: QuizQuestion & { verified?: boolean }) => ({
              ...q,
              verified: Boolean(q.verified),
            }))
          : []
      );
      toast.success('Brouillon IA généré : coche les questions vérifiées avant publication.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleVerifyDraftQuestion = async (questionId: string, verified: boolean) => {
    setAiDraft((prev) => prev.map((q) => (q.id === questionId ? { ...q, verified } : q)));
    if (!aiDraftId) return;
    const res = await fetch('/api/admin/ai-quiz', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'verify_question',
        draftId: aiDraftId,
        questionId,
        verified,
      }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.state) onStateUpdate(data.state);
  };

  const handleSaveAiOrEmptyQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiTitle.trim()) return;
    const verified = aiDraft.filter((q) => q.verified);
    if (aiDraft.length > 0 && verified.length === 0) {
      toast.error('Coche au moins une question vérifiée avant publication.');
      return;
    }

    setAiSaving(true);
    try {
      if (aiDraftId && aiDraft.length > 0) {
        const res = await fetch('/api/admin/ai-quiz', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'publish_draft',
            draftId: aiDraftId,
            title: aiTitle.trim(),
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          toast.error(data?.error ?? 'Publication impossible.');
          return;
        }
        onStateUpdate(data.state);
        if (data.publishedQuizId) setSelectedQuizId(data.publishedQuizId);
        setAiModalOpen(false);
        setAiDraft([]);
        setAiDraftId(null);
        toast.success('Quiz généré et publié.');
        return;
      }

      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_quiz',
          title: aiTitle.trim(),
          courseId: course.id,
          chapterId: aiChapterId,
          isFinalTest: aiChapterId === '__all__',
          xpReward: aiChapterId === '__all__' ? 100 : 50,
          questions: [],
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error ?? 'Impossible de créer ce quiz.');
        return;
      }
      onStateUpdate(data.state);
      if (data.createdQuizId) setSelectedQuizId(data.createdQuizId);
      setAiModalOpen(false);
      toast.success('Quiz créé.');
    } finally {
      setAiSaving(false);
    }
  };

  const handleDeleteQuiz = async (quizId: string) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_quiz', quizId }),
    });
    if (res.ok) {
      const data = await res.json();
      onStateUpdate(data.state);
      if (selectedQuizId === quizId) setSelectedQuizId('');
      toast.success('Quiz supprimé.');
    } else {
      toast.error('Impossible de supprimer ce quiz.');
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeQuiz || !prompt.trim() || !opt1.trim() || !opt2.trim()) {
      toast.error('Indique un énoncé et au moins 2 choix.');
      return;
    }
    setAddingQuestion(true);
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_question',
          quizId: activeQuiz.id,
          prompt: prompt.trim(),
          options: [opt1.trim(), opt2.trim(), opt3.trim()].filter(Boolean),
          correctIndex: correctIdx,
          hint: hint.trim(),
          explanation: explanation.trim(),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        onStateUpdate(data.state);
        setPrompt('');
        setOpt1('');
        setOpt2('');
        setOpt3('');
        setCorrectIdx(0);
        setHint('');
        setExplanation('');
        toast.success('Question ajoutée.');
      } else {
        toast.error('Impossible d’ajouter la question.');
      }
    } finally {
      setAddingQuestion(false);
    }
  };

  const handleUpdateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeQuiz || !editQuestion) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_question',
        quizId: activeQuiz.id,
        questionId: editQuestion.questionId,
        prompt: editQuestion.prompt,
        options: [editQuestion.opt1, editQuestion.opt2, editQuestion.opt3].filter((o) =>
          o.trim()
        ),
        correctIndex: editQuestion.correctIdx,
        hint: editQuestion.hint,
        explanation: editQuestion.explanation,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      onStateUpdate(data.state);
      setEditQuestion(null);
      toast.success('Question mise à jour.');
    } else {
      toast.error('Impossible de modifier la question.');
    }
  };

  const handleDeleteQuestion = async (questionId: string) => {
    if (!activeQuiz) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'delete_question',
        quizId: activeQuiz.id,
        questionId,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      onStateUpdate(data.state);
      toast.info('Question supprimée.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: List of course quizzes */}
      <aside className="lg:col-span-4 space-y-3">
        <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                QUIZ DU COURS ({courseQuizzes.length})
              </p>
              <Button
                type="button"
                size="xs"
                onClick={openCreateModal}
                className="h-7 px-2.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-[11px] font-bold gap-1 cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                <span>Nouveau / IA</span>
              </Button>
            </div>

            {courseQuizzes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-input p-4 text-center space-y-2">
                <p className="text-xs text-muted-foreground">
                  Aucun quiz créé pour cette formation.
                </p>
                <Button
                  type="button"
                  size="xs"
                  onClick={openCreateModal}
                  className="h-8 px-3 rounded-lg bg-[#141413] text-white text-xs font-bold gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Créer un quiz</span>
                </Button>
              </div>
            ) : (
              <div className="space-y-1.5">
                {courseQuizzes.map((q) => {
                  const isSelected = activeQuiz?.id === q.id;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setSelectedQuizId(q.id)}
                      className={`w-full p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#FFEFE8] border-[#FF5218]'
                          : 'bg-white border-border hover:bg-background'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-foreground truncate">
                          {q.title}
                        </span>
                        <Badge
                          variant="secondary"
                          className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-white text-muted-foreground shrink-0"
                        >
                          {q.questions.length} q.
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                        {q.isFinalTest ? 'Test final' : q.chapterTitle ?? 'Chapitre'} · Seuil {q.passScorePercent}%
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </aside>

      {/* Right: Active Quiz Questions & Inline Add */}
      <section className="lg:col-span-8 space-y-5">
        {!activeQuiz ? (
          <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-8 text-center space-y-3">
              <p className="text-sm font-bold text-foreground">
                Sélectionne ou crée un quiz pour gérer ses questions
              </p>
              <p className="text-xs text-muted-foreground">
                Tu peux créer un quiz manuellement ou le générer automatiquement avec l&apos;IA à partir des leçons du cours.
              </p>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
              <CardContent className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border">
                  <div className="min-w-0">
                    <h2 className="text-lg font-extrabold text-foreground truncate">
                      {activeQuiz.title}
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      {activeQuiz.questions.length} question(s) · Seuil {activeQuiz.passScorePercent}% · {activeQuiz.xpReward} XP
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleDeleteQuiz(activeQuiz.id)}
                    className="px-3 h-8 rounded-xl border-border text-[#D9383A] hover:bg-[#FEECEE] text-xs font-bold gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Supprimer le quiz</span>
                  </Button>
                </div>

                {/* Existing questions */}
                {activeQuiz.questions.length === 0 ? (
                  <p className="text-xs text-muted-foreground py-2">
                    Aucune question dans ce quiz. Ajoute-en une ci-dessous.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {activeQuiz.questions.map((q, idx) => (
                      <div
                        key={q.id}
                        className="p-4 rounded-xl border border-border bg-background/60 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-bold text-foreground">
                            {idx + 1}. {q.prompt}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => {
                                setEditQuestion({
                                  questionId: q.id,
                                  prompt: q.prompt,
                                  opt1: q.choices[0]?.text ?? '',
                                  opt2: q.choices[1]?.text ?? '',
                                  opt3: q.choices[2]?.text ?? '',
                                  correctIdx: 0,
                                  hint: '',
                                  explanation: '',
                                });
                              }}
                              aria-label="Modifier la question"
                              className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => void handleDeleteQuestion(q.id)}
                              aria-label="Supprimer la question"
                              className="h-7 w-7 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                          {q.choices.map((ch) => (
                            <div
                              key={ch.id}
                              className="px-2.5 py-1.5 rounded-lg text-[11px] border bg-white border-border text-[#5C5953]"
                            >
                              <span className="truncate block">
                                {ch.label}. {ch.text}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Quick Add Question Form */}
            <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
              <CardContent className="p-6">
                <form onSubmit={handleAddQuestion} className="space-y-4">
                  <h3 className="text-sm font-extrabold text-foreground">
                    Ajouter une question à « {activeQuiz.title} »
                  </h3>
                  <div className="space-y-1">
                    <Label htmlFor="sq-prompt" className="text-xs font-semibold text-muted-foreground">
                      Énoncé
                    </Label>
                    <Input
                      id="sq-prompt"
                      type="text"
                      required
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      placeholder="Ex. Quel hook permet de mémoriser une valeur calculée ?"
                      className="h-9 px-3 rounded-xl border-input text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { id: 'sq-o1', label: 'Choix A', val: opt1, set: setOpt1, idx: 0, req: true },
                      { id: 'sq-o2', label: 'Choix B', val: opt2, set: setOpt2, idx: 1, req: true },
                      { id: 'sq-o3', label: 'Choix C (opt.)', val: opt3, set: setOpt3, idx: 2, req: false },
                    ].map((o) => (
                      <div key={o.id} className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label htmlFor={o.id} className="text-xs font-semibold text-muted-foreground">
                            {o.label}
                          </Label>
                          <label className="flex items-center gap-1 text-[10px] font-bold text-[#1D9A56] cursor-pointer">
                            <input
                              type="radio"
                              name="sq-correct"
                              checked={correctIdx === o.idx}
                              onChange={() => setCorrectIdx(o.idx)}
                              className="accent-[#1D9A56]"
                            />
                            Correcte
                          </label>
                        </div>
                        <Input
                          id={o.id}
                          type="text"
                          required={o.req}
                          value={o.val}
                          onChange={(e) => o.set(e.target.value)}
                          className="h-9 px-3 rounded-xl border-input text-xs"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="sq-hint" className="text-xs font-semibold text-muted-foreground">
                        Indice (optionnel)
                      </Label>
                      <Input
                        id="sq-hint"
                        type="text"
                        value={hint}
                        onChange={(e) => setHint(e.target.value)}
                        className="h-9 px-3 rounded-xl border-input text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="sq-exp" className="text-xs font-semibold text-muted-foreground">
                        Explication après réponse
                      </Label>
                      <Input
                        id="sq-exp"
                        type="text"
                        value={explanation}
                        onChange={(e) => setExplanation(e.target.value)}
                        placeholder="Pourquoi c'est la bonne réponse…"
                        className="h-9 px-3 rounded-xl border-input text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      disabled={addingQuestion}
                      className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{addingQuestion ? 'Ajout…' : 'Ajouter la question'}</span>
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </>
        )}
      </section>

      {/* Edit Question Dialog */}
      <Dialog open={Boolean(editQuestion)} onOpenChange={(o) => !o && setEditQuestion(null)}>
        <DialogContent className="sm:max-w-lg rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Modifier la question
            </DialogTitle>
          </DialogHeader>
          {editQuestion && (
            <form onSubmit={handleUpdateQuestion} className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Énoncé</Label>
                <Input
                  type="text"
                  required
                  value={editQuestion.prompt}
                  onChange={(e) =>
                    setEditQuestion((p) => (p ? { ...p, prompt: e.target.value } : null))
                  }
                  className="h-9 px-3 rounded-xl border-input text-xs"
                />
              </div>
              {(['opt1', 'opt2', 'opt3'] as const).map((field, idx) => (
                <div key={field} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="eq-correct"
                    checked={editQuestion.correctIdx === idx}
                    onChange={() =>
                      setEditQuestion((p) => (p ? { ...p, correctIdx: idx } : null))
                    }
                    className="accent-[#1D9A56]"
                  />
                  <Input
                    type="text"
                    required={idx < 2}
                    value={editQuestion[field]}
                    onChange={(e) =>
                      setEditQuestion((p) => (p ? { ...p, [field]: e.target.value } : null))
                    }
                    placeholder={`Choix ${String.fromCharCode(65 + idx)}`}
                    className="h-9 px-3 rounded-xl border-input text-xs flex-1"
                  />
                </div>
              ))}
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-foreground">Explication</Label>
                <Textarea
                  rows={2}
                  value={editQuestion.explanation}
                  onChange={(e) =>
                    setEditQuestion((p) => (p ? { ...p, explanation: e.target.value } : null))
                  }
                  className="p-2.5 rounded-xl border-input text-xs"
                />
              </div>
              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditQuestion(null)}
                  className="rounded-xl border-input text-xs font-bold cursor-pointer"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  className="rounded-xl bg-[#141413] text-white text-xs font-bold cursor-pointer"
                >
                  Enregistrer
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Create / AI Quiz Dialog */}
      <Dialog open={aiModalOpen} onOpenChange={setAiModalOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FF5218]" />
              <span>Créer ou générer un quiz pour ce cours</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Crée un quiz vide ou laisse l&apos;IA rédiger des QCM à partir des leçons de « {course.title} ».
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveAiOrEmptyQuiz} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="aiq-title" className="text-xs font-semibold text-foreground">
                  Titre du quiz
                </Label>
                <Input
                  id="aiq-title"
                  type="text"
                  required
                  value={aiTitle}
                  onChange={(e) => setAiTitle(e.target.value)}
                  className="h-9 px-3 rounded-xl border-input text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="aiq-ch" className="text-xs font-semibold text-foreground">
                  Chapitre ciblé
                </Label>
                <Select
                  value={aiChapterId}
                  onValueChange={(v) => {
                    if (v !== null) {
                      setAiChapterId(v);
                      const ch = course.chapters.find((c) => c.id === v);
                      setAiTitle(ch ? `Quiz · ${ch.title}` : `Test final · ${course.technology}`);
                    }
                  }}
                >
                  <SelectTrigger id="aiq-ch" className="w-full !h-9 px-3 rounded-xl border-input bg-white text-xs">
                    <SelectValue>
                      {aiChapterId === '__all__'
                        ? 'Tous les chapitres (Test final)'
                        : course.chapters.find((c) => c.id === aiChapterId)?.title ?? 'Chapitre'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    {course.chapters.map((ch) => (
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
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="aiq-count" className="text-xs font-semibold text-foreground">
                  Questions IA
                </Label>
                <Select
                  value={aiCount}
                  onValueChange={(v) => {
                    if (v !== null) setAiCount(v);
                  }}
                >
                  <SelectTrigger id="aiq-count" className="w-full !h-9 px-3 rounded-xl border-input bg-white text-xs">
                    <SelectValue>{aiCount} questions</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    {['2', '3', '4', '5', '6'].map((n) => (
                      <SelectItem key={n} value={n} className="text-xs">
                        {n} questions
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="aiq-focus" className="text-xs font-semibold text-foreground">
                  Focus pédagogique (optionnel)
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="aiq-focus"
                    type="text"
                    value={aiFocus}
                    onChange={(e) => setAiFocus(e.target.value)}
                    placeholder="Ex. Pièges fréquents sur les props ou les hooks..."
                    className="h-9 px-3 rounded-xl border-input text-xs flex-1"
                  />
                  <Button
                    type="button"
                    disabled={aiLoading}
                    onClick={handleGenerateAiQuiz}
                    className="h-9 px-3.5 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-1.5 shrink-0 cursor-pointer"
                  >
                    {aiLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{aiLoading ? 'Génération…' : 'Générer (IA)'}</span>
                  </Button>
                </div>
              </div>
            </div>

            {aiDraft.length > 0 && (
              <div className="space-y-2.5 max-h-[280px] overflow-y-auto pr-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  APERÇU AVANT PUBLICATION ({aiDraft.length})
                </p>
                {aiDraft.map((q, idx) => (
                  <div
                    key={q.id}
                    className="p-3.5 rounded-xl border border-border bg-background space-y-2"
                  >
                    <p className="text-xs font-bold text-foreground">
                      {idx + 1}. {q.prompt}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {q.choices.map((ch) => {
                        const isRight = q.correctChoiceIds.includes(ch.id);
                        return (
                          <div
                            key={ch.id}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] border ${
                              isRight
                                ? 'bg-[#EAF7EF] border-[#28A766] text-[#14532D] font-bold'
                                : 'bg-white border-border text-[#5C5953]'
                            }`}
                          >
                            {ch.label}. {ch.text}
                          </div>
                        );
                      })}
                    </div>
                    <label className="flex items-center gap-2 pt-1 text-xs font-bold text-foreground cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(q.verified)}
                        onChange={(e) =>
                          void handleVerifyDraftQuestion(q.id, e.target.checked)
                        }
                        className="w-4 h-4 accent-[#1D9A56]"
                      />
                      <span>
                        {q.verified
                          ? 'Question vérifiée et approuvée'
                          : 'Vérifiée (obligatoire avant publication)'}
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
                onClick={() => setAiModalOpen(false)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                disabled={aiSaving || (aiDraft.length > 0 && aiDraft.every((q) => !q.verified))}
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                {aiSaving
                  ? 'Publication…'
                  : aiDraft.length > 0
                    ? `Publier (${aiDraft.filter((q) => q.verified).length}/${aiDraft.length})`
                    : 'Créer un quiz vide'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
