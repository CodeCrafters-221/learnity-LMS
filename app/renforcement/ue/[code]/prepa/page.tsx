'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { toast } from 'sonner';
import { Clock, RotateCw } from 'lucide-react';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { useAppState } from '@/components/providers/AppProvider';
import type { QuizSubmissionResult } from '@/lib/core/quiz';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export default function PrepaExamenPage() {
  const params = useParams<{ code: string }>();
  const { state, setStateDirect } = useAppState();

  const [tab, setTab] = useState<'examen' | 'questions' | 'flashcards' | 'checklist'>('examen');
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [examResult, setExamResult] = useState<QuizSubmissionResult | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(2652);
  const [revealedIds, setRevealedIds] = useState<string[]>([]);
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);

  useEffect(() => {
    if (examResult) return;
    const id = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [examResult]);

  const ueItem = state?.ueDirectory.find((u) => u.code === params.code) ?? state?.ueDirectory[0];
  const renfoCourse = state?.renforcementCourses.find((c) => c.ueCode === ueItem?.code);
  const mockExam =
    state?.quizzes.find((q) => q.courseId === renfoCourse?.id && q.isFinalTest) ??
    state?.quizzes.find((q) => q.courseId === renfoCourse?.id) ??
    state?.quizzes.find((q) => q.id === 'mock_inf351') ??
    state?.quizzes[0];
  const allPqs = state?.probableQuestions ?? [];
  const ueFilteredPqs = ueItem ? allPqs.filter((pq) => pq.ueCode === ueItem.code) : allPqs;
  const probableQuestions = ueFilteredPqs.length > 0 ? ueFilteredPqs : allPqs;

  const allFlashcards = state?.flashcards ?? [];
  const ueFilteredFc = ueItem ? allFlashcards.filter((fc) => fc.ueCode === ueItem.code) : allFlashcards;
  const flashcards = ueFilteredFc.length > 0 ? ueFilteredFc : allFlashcards;

  if (!ueItem || !mockExam || !state) {
    return (
      <div className="min-h-screen flex flex-col bg-[#FAF8F5]">
        <Navbar />
        <main className="flex-1 max-w-[1140px] mx-auto px-6 py-12 text-sm text-[#6E6B65]">
          Chargement…
        </main>
        <Footer />
      </div>
    );
  }

  const persistedChecks = new Set(state.prepaChecklistIds ?? []);
  const checklist = [
    {
      id: 'c1',
      label: renfoCourse?.chapters[0]
        ? `Chapitre 01 · ${renfoCourse.chapters[0].title} terminé`
        : "Chapitre 01 · Fondamentaux de l'UE terminé",
    },
    {
      id: 'c2',
      label: renfoCourse?.chapters[1]
        ? `Chapitre 02 · ${renfoCourse.chapters[1].title} terminé`
        : 'Chapitre 02 · Exercices pratiques terminés',
    },
    { id: 'c3', label: 'Quiz des chapitres validés (≥ 60 %)' },
    { id: 'c4', label: 'Examen blanc sujet 1 réussi (≥ 60 %)' },
  ].map((item) => ({
    ...item,
    done: persistedChecks.has(`${ueItem.code}:${item.id}`),
  }));

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  const handleSelectChoice = (questionId: string, choiceId: string) => {
    if (examResult) return;
    setAnswers((prev) => ({ ...prev, [questionId]: [choiceId] }));
  };

  const handleSubmitCopy = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/quiz/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'submit_quiz',
        quizId: mockExam.id,
        answers,
        autoSession: true,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setExamResult(data.result);
      setStateDirect(data.state);
      toast.success(`Copie corrigée : ${data.result.scorePercent} %`);
    } else {
      toast.error('Impossible de soumettre la copie.');
    }
  };

  const handleMarkProbable = async (qId: string, status: 'known' | 'review') => {
    const res = await fetch('/api/learning', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'mark_probable_question',
        questionId: qId,
        status,
        autoSession: true,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success(status === 'known' ? 'Marquée comme maîtrisée.' : 'Ajoutée à revoir.');
    } else {
      toast.error('Impossible de mettre à jour cette question.');
    }
  };

  const handleToggleChecklist = async (itemId: string) => {
    const res = await fetch('/api/learning', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'toggle_prepa_check',
        ueCode: ueItem.code,
        itemId,
        autoSession: true,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
    } else {
      toast.error('Impossible de sauvegarder la check-list.');
    }
  };

  const safeCardIndex = flashcards.length > 0 ? cardIndex % flashcards.length : 0;
  const activeCard = flashcards[safeCardIndex];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5]">
      <Navbar />

      <main className="flex-1 max-w-[1040px] w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        <div className="text-xs text-[#6E6B65] flex items-center gap-1.5 flex-wrap">
          <Link href="/renforcement" className="hover:text-[#141413]">
            Renforcement
          </Link>
          <span>›</span>
          <Link
            href={`/renforcement/mon-semestre?level=${ueItem.level}&semester=${ueItem.semester}`}
            className="hover:text-[#141413]"
          >
            {ueItem.level} · {ueItem.semester}
          </Link>
          <span>›</span>
          <Link href={`/renforcement/ue/${ueItem.code}`} className="hover:text-[#141413]">
            {ueItem.title}
          </Link>
          <span>›</span>
          <span className="text-[#141413] font-medium">Prépa examen</span>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
            PRÉPA EXAMEN · {ueItem.code}
          </p>
          <h1 className="text-2xl sm:text-[34px] font-extrabold tracking-tight text-[#141413]">
            Prêt pour l&apos;examen de {ueItem.title} ?
          </h1>
        </div>

        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (
              value === 'examen' ||
              value === 'questions' ||
              value === 'flashcards' ||
              value === 'checklist'
            ) {
              setTab(value);
            }
          }}
          className="flex flex-col w-full gap-6"
        >
          <TabsList className="inline-flex flex-wrap w-fit !h-auto items-center gap-1 p-1 rounded-xl bg-[#EFECE6]">
            <TabsTrigger
              value="examen"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
            >
              Examen blanc
            </TabsTrigger>
            <TabsTrigger
              value="questions"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
            >
              Questions à préparer
            </TabsTrigger>
            <TabsTrigger
              value="flashcards"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
            >
              Flashcards
            </TabsTrigger>
            <TabsTrigger
              value="checklist"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
            >
              Check-list
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Examen blanc */}
          <TabsContent value="examen" className="mt-0">
            <Card className="rounded-3xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
              <CardContent className="p-6 sm:p-8">
                <form onSubmit={handleSubmitCopy} className="space-y-6">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="text-lg font-extrabold text-[#141413]">{mockExam.title}</h2>
                    <Badge
                      variant="outline"
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border-[#E8E5DE] text-xs font-mono font-bold text-[#141413] tabular-nums h-auto"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      {mm}:{ss}
                    </Badge>
                  </div>

                  <p className="text-xs text-[#6E6B65]">
                    Réponds à toutes les questions puis envoie ta copie : la correction
                    s&apos;affiche seulement après l&apos;envoi.
                  </p>

                  {examResult && (
                    <div
                      className={`rounded-2xl p-5 border space-y-2 ${
                        examResult.passed
                          ? 'bg-[#EAF7EF] border-[#28A766]'
                          : 'bg-[#FEECEE] border-[#D9383A]'
                      }`}
                    >
                      <p className="text-base font-extrabold text-[#141413] tabular-nums">
                        Score obtenu : {examResult.scorePercent} % ({examResult.correctCount} /{' '}
                        {examResult.totalQuestions})
                      </p>
                      {examResult.weakChapters.length > 0 && (
                        <p className="text-xs text-[#3D3B37]">
                          Chapitres à revoir :{' '}
                          <span className="font-bold">{examResult.weakChapters.join(', ')}</span>
                        </p>
                      )}
                    </div>
                  )}

                  <div className="space-y-6">
                    {mockExam.questions.map((q) => {
                      const selectedId = answers[q.id]?.[0];
                      const ev = examResult?.evaluations.find((e) => e.questionId === q.id);

                      return (
                        <div key={q.id} className="space-y-3">
                          <p className="text-sm font-bold text-[#141413]">{q.prompt}</p>
                          <div className="space-y-2">
                            {q.choices.map((c) => {
                              const isSelected = selectedId === c.id;
                              const isCorrect = ev?.correctChoiceIds.includes(c.id);
                              const isWrong = ev && isSelected && !ev.isCorrect;

                              let style = 'border-[#E8E5DE] bg-white hover:border-[#141413]';
                              if (!ev && isSelected) {
                                style = 'border-[#FF5218] bg-[#FFEFE8]';
                              } else if (ev && isCorrect) {
                                style = 'border-[#28A766] bg-[#EAF7EF]';
                              } else if (isWrong) {
                                style = 'border-[#D9383A] bg-[#FEECEE]';
                              }

                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={() => handleSelectChoice(q.id, c.id)}
                                  className={`w-full px-4 py-3 rounded-xl border text-left text-xs sm:text-sm flex items-center gap-3 transition-colors cursor-pointer ${style}`}
                                >
                                  <span className="font-mono font-bold text-[#6E6B65] w-4">
                                    {c.label}
                                  </span>
                                  <span className="font-medium text-[#141413]">{c.text}</span>
                                </button>
                              );
                            })}
                          </div>
                          {ev && (
                            <p className="text-xs text-[#3D3B37] bg-[#FAF8F5] p-3 rounded-xl border border-[#E8E5DE]">
                              <span className="font-bold">Correction : </span>
                              {ev.explanation}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {!examResult ? (
                    <Button
                      type="submit"
                      className="px-6 h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-sm font-bold cursor-pointer"
                    >
                      Envoyer ma copie
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={() => {
                        setExamResult(null);
                        setAnswers({});
                        setSecondsLeft(2652);
                      }}
                      className="px-6 h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer"
                    >
                      Refaire l&apos;examen blanc
                    </Button>
                  )}
                </form>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: Questions à préparer */}
          <TabsContent value="questions" className="space-y-4 mt-0">
            {probableQuestions.map((pq) => {
              const revealed = revealedIds.includes(pq.id);
              const isKnown = state.knownQuestionIds.includes(pq.id);
              const isReview = state.reviewQuestionIds.includes(pq.id);

              return (
                <Card
                  key={pq.id}
                  className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none"
                >
                  <CardContent className="p-6 space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <h2 className="text-base font-extrabold text-[#141413]">{pq.question}</h2>
                      {(isKnown || isReview) && (
                        <Badge
                          variant="secondary"
                          className={`px-2.5 py-0.5 rounded text-[11px] font-bold shrink-0 h-auto ${
                            isKnown
                              ? 'bg-[#EAF7EF] text-[#1D9A56]'
                              : 'bg-[#FEF3C7] text-[#B45309]'
                          }`}
                        >
                          {isKnown ? 'Je sais' : 'À revoir'}
                        </Badge>
                      )}
                    </div>

                    {revealed && (
                      <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E5DE] p-4 text-sm text-[#3D3B37] leading-relaxed">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218] mb-1">
                          Réponse modèle
                        </p>
                        {pq.modelAnswer}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setRevealedIds((prev) =>
                            prev.includes(pq.id)
                              ? prev.filter((id) => id !== pq.id)
                              : [...prev, pq.id]
                          )
                        }
                        className="px-4 h-9 rounded-xl border-[#D8D4CC] hover:border-[#141413] text-xs font-bold text-[#141413] cursor-pointer"
                      >
                        {revealed ? 'Masquer la réponse' : 'Voir la réponse modèle'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => handleMarkProbable(pq.id, 'known')}
                        className="px-3.5 h-9 rounded-xl bg-[#EAF7EF] hover:bg-[#D9F2E2] text-[#1D9A56] text-xs font-bold cursor-pointer"
                      >
                        ✓ Je sais
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => handleMarkProbable(pq.id, 'review')}
                        className="px-3.5 h-9 rounded-xl bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#B45309] text-xs font-bold cursor-pointer"
                      >
                        À revoir
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </TabsContent>

          {/* TAB 3: Flashcards */}
          <TabsContent value="flashcards" className="mt-0">
            {activeCard && (
              <div className="max-w-lg mx-auto space-y-5">
                <p className="text-xs font-mono text-[#6E6B65] text-center">
                  Carte {safeCardIndex + 1} / {flashcards.length}
                </p>
                <button
                  type="button"
                  onClick={() => setCardFlipped((f) => !f)}
                  className="w-full min-h-[220px] rounded-3xl bg-[#141413] text-white p-8 flex flex-col items-center justify-center text-center space-y-3 cursor-pointer"
                >
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#FF5218]">
                    {cardFlipped ? 'RÉPONSE' : 'NOTION CLÉ'}
                  </span>
                  <p className="text-xl font-extrabold leading-snug">
                    {cardFlipped ? activeCard.back : activeCard.front}
                  </p>
                  <span className="inline-flex items-center gap-1.5 text-xs text-[#9C978F] pt-2">
                    <RotateCw className="w-3.5 h-3.5" />
                    Cliquer pour retourner
                  </span>
                </button>
                <div className="flex justify-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setCardFlipped(false);
                      setCardIndex((i) => (i - 1 + flashcards.length) % flashcards.length);
                    }}
                    className="px-4 h-9 rounded-xl border-[#D8D4CC] bg-white text-xs font-bold text-[#141413] cursor-pointer"
                  >
                    ← Précédente
                  </Button>
                  <Button
                    type="button"
                    onClick={() => {
                      setCardFlipped(false);
                      setCardIndex((i) => (i + 1) % flashcards.length);
                    }}
                    className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                  >
                    Suivante →
                  </Button>
                </div>
              </div>
            )}
          </TabsContent>

          {/* TAB 4: Check-list */}
          <TabsContent value="checklist" className="mt-0">
            <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
              <CardContent className="p-6 space-y-4">
                <h2 className="text-base font-extrabold text-[#141413]">
                  Check-list « prêt pour l&apos;examen » · {ueItem.code}
                </h2>
                <div className="space-y-2.5">
                  {checklist.map((item) => {
                    const checkId = `prepa-check-${item.id}`;
                    return (
                      <div
                        key={item.id}
                        className="w-full p-3.5 rounded-xl border border-[#E8E5DE] flex items-center gap-3 text-sm"
                      >
                        <Checkbox
                          id={checkId}
                          checked={item.done}
                          onCheckedChange={() => void handleToggleChecklist(item.id)}
                          className="data-checked:bg-[#1D9A56] data-checked:border-[#1D9A56] cursor-pointer"
                        />
                        <Label
                          htmlFor={checkId}
                          className={`flex-1 cursor-pointer text-sm ${
                            item.done ? 'font-semibold text-[#141413]' : 'font-normal text-[#6E6B65]'
                          }`}
                        >
                          {item.label}
                        </Label>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        <p className="text-xs text-[#6E6B65]">
          Learnity est indépendant de l&apos;UNCHK. Cours conçus par l&apos;équipe Learnity en
          suivant le programme.
        </p>
      </main>

      <Footer />
    </div>
  );
}
