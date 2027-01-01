'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { Clock, Lock } from 'lucide-react';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { FlashcardDeck } from '@/components/renforcement/FlashcardDeck';
import { UnchkAccessGate } from '@/components/renforcement/UnchkAccessGate';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useAppState } from '@/components/providers/AppProvider';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import type { QuizSubmissionResult } from '@/lib/core/quiz';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export default function PrepaExamenPage() {
  const params = useParams<{ code: string }>();
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const initialTab: 'examen' | 'questions' | 'flashcards' | 'checklist' =
    requestedTab === 'questions' ||
    requestedTab === 'flashcards' ||
    requestedTab === 'checklist'
      ? requestedTab
      : 'examen';
  const { state, setStateDirect } = useAppState();
  const hasUnchkAccess = canAccessUnchk(state?.user);
  const learningState = useQuery(
    api.learning.getMyLearningState,
    hasUnchkAccess ? {} : 'skip'
  );
  const markProbableMutation = useMutation(api.learning.markProbableQuestion).withOptimisticUpdate(
    (store, args) => {
      const current = store.getQuery(api.learning.getMyLearningState, {});
      if (!current) return;
      const known = new Set(current.knownQuestionKeys);
      const review = new Set(current.reviewQuestionKeys);
      if (args.status === 'known') {
        known.add(args.questionKey);
        review.delete(args.questionKey);
      } else {
        review.add(args.questionKey);
        known.delete(args.questionKey);
      }
      store.setQuery(api.learning.getMyLearningState, {}, {
        ...current,
        knownQuestionKeys: Array.from(known),
        reviewQuestionKeys: Array.from(review),
      });
    }
  );
  const markFlashcardMutation = useMutation(api.learning.markFlashcard).withOptimisticUpdate(
    (store, args) => {
      const current = store.getQuery(api.learning.getMyLearningState, {});
      if (!current) return;
      const known = new Set(current.knownFlashcardKeys);
      const review = new Set(current.reviewFlashcardKeys);
      if (args.status === 'known') {
        known.add(args.flashcardId);
        review.delete(args.flashcardId);
      } else if (args.status === 'review') {
        review.add(args.flashcardId);
        known.delete(args.flashcardId);
      } else {
        known.delete(args.flashcardId);
        review.delete(args.flashcardId);
      }
      store.setQuery(api.learning.getMyLearningState, {}, {
        ...current,
        knownFlashcardKeys: Array.from(known),
        reviewFlashcardKeys: Array.from(review),
      });
    }
  );
  const resetFlashcardsMutation = useMutation(api.learning.resetFlashcards).withOptimisticUpdate(
    (store, args) => {
      const current = store.getQuery(api.learning.getMyLearningState, {});
      if (!current) return;
      const targetIds = new Set(args.flashcardIds);
      store.setQuery(api.learning.getMyLearningState, {}, {
        ...current,
        knownFlashcardKeys: current.knownFlashcardKeys.filter((id) => !targetIds.has(id)),
        reviewFlashcardKeys: current.reviewFlashcardKeys.filter((id) => !targetIds.has(id)),
      });
    }
  );
  const toggleChecklistMutation = useMutation(api.learning.togglePrepaChecklist).withOptimisticUpdate(
    (store, args) => {
      const current = store.getQuery(api.learning.getMyLearningState, {});
      if (!current) return;
      const key = `${args.ueCode.trim().toUpperCase()}:${args.itemId.trim()}`;
      store.setQuery(api.learning.getMyLearningState, {}, {
        ...current,
        prepaChecklistKeys: current.prepaChecklistKeys.includes(key)
          ? current.prepaChecklistKeys.filter((k) => k !== key)
          : [...current.prepaChecklistKeys, key],
      });
    }
  );

  const [tab, setTab] = useState<'examen' | 'questions' | 'flashcards' | 'checklist'>(initialTab);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [examResult, setExamResult] = useState<QuizSubmissionResult | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [revealedIds, setRevealedIds] = useState<string[]>([]);

  const ueCodeParam = decodeURIComponent(params.code ?? '').trim().toUpperCase();
  const ueItem = state?.ueDirectory.find((u) => u.code.toUpperCase() === ueCodeParam);
  const renfoCourse = state?.renforcementCourses.find(
    (c) => c.ueCode?.toUpperCase() === ueItem?.code.toUpperCase()
  );
  const mockExam = ueItem
    ? (state?.quizzes.find((q) => q.courseId === renfoCourse?.id && q.isFinalTest) ??
      state?.quizzes.find((q) => q.courseId === renfoCourse?.id) ??
      state?.quizzes.find((q) => q.id.toLowerCase().includes(ueItem.code.toLowerCase())))
    : undefined;
  const effectiveDuration = mockExam?.durationSeconds ?? 2700;
  const activeSecondsLeft = secondsLeft ?? effectiveDuration;

  useEffect(() => {
    if (!hasUnchkAccess || examResult || tab !== 'examen' || !mockExam) return;
    const id = setInterval(() => {
      setSecondsLeft((s) => {
        const base = s ?? effectiveDuration;
        return base > 0 ? base - 1 : 0;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [hasUnchkAccess, examResult, tab, mockExam, effectiveDuration]);

  const allPqs = state?.probableQuestions ?? [];
  const probableQuestions = ueItem
    ? allPqs.filter((pq) => pq.ueCode.toUpperCase() === ueItem.code.toUpperCase())
    : [];

  const allFlashcards = state?.flashcards;
  const flashcards = useMemo(() => {
    const list = allFlashcards ?? [];
    return ueCodeParam
      ? list.filter((fc) => fc.ueCode.toUpperCase() === ueCodeParam)
      : [];
  }, [allFlashcards, ueCodeParam]);

  if (!state) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <Navbar />
        <main className="flex-1 max-w-[1140px] mx-auto px-6 py-12 text-sm text-muted-foreground">
          Chargement…
        </main>
        <Footer />
      </div>
    );
  }

  if (!hasUnchkAccess) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <Navbar />
        <main className="flex-1">
          <UnchkAccessGate
            user={state.user}
            callbackURL={`/renforcement/ue/${encodeURIComponent(ueCodeParam)}/prepa`}
          />
        </main>
        <Footer />
      </div>
    );
  }

  if (!ueItem) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <Navbar />
        <main className="flex-1 max-w-[1140px] mx-auto px-6 py-16 space-y-4">
          <h1 className="text-2xl font-extrabold text-foreground">UE introuvable</h1>
          <p className="text-sm text-muted-foreground">
            Le code UE <span className="font-mono font-bold">{ueCodeParam}</span> ne correspond à
            aucune unité d&apos;enseignement du référentiel.
          </p>
          <Button
            nativeButton={false}
            render={
              <Link
                href="/renforcement"
                className="px-5 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
              />
            }
          >
            Retour au renforcement
          </Button>
        </main>
        <Footer />
      </div>
    );
  }

  const hasAccess = renfoCourse ? renfoCourse.accessInfo.hasPaidEntitlement : false;
  const completedLessonsSet = new Set([
    ...(state.completedLessonIds ?? []),
    ...(learningState?.completedLessonKeys ?? []),
  ]);
  const ch1Lessons = renfoCourse?.chapters[0]?.lessons ?? [];
  const ch2Lessons = renfoCourse?.chapters[1]?.lessons ?? [];
  const ch1Done = ch1Lessons.length > 0 && ch1Lessons.every((l) => completedLessonsSet.has(l.id));
  const ch2Done = ch2Lessons.length > 0 && ch2Lessons.every((l) => completedLessonsSet.has(l.id));
  const ueQuizzes = renfoCourse
    ? state.quizzes.filter((q) => q.courseId === renfoCourse.id && !q.isFinalTest)
    : [];
  const chapterQuizzesPassed =
    ueQuizzes.length > 0 &&
    ueQuizzes.every((q) =>
      state.quizAttempts.some((a) => a.quizId === q.id && a.passed)
    );
  const mockExamPassed = Boolean(
    mockExam && state.quizAttempts.some((a) => a.quizId === mockExam.id && a.passed)
  );

  const knownQuestionKeys = new Set(
    learningState ? learningState.knownQuestionKeys : (state.knownQuestionIds ?? [])
  );
  const reviewQuestionKeys = new Set(
    learningState ? learningState.reviewQuestionKeys : (state.reviewQuestionIds ?? [])
  );

  const persistedChecks = new Set(
    learningState ? learningState.prepaChecklistKeys : (state.prepaChecklistIds ?? [])
  );
  const checklist = [
    {
      id: 'c1',
      label: renfoCourse?.chapters[0]
        ? `Chapitre 01 · ${renfoCourse.chapters[0].title} terminé`
        : "Chapitre 01 · Fondamentaux de l'UE terminé",
      autoDone: ch1Done,
    },
    {
      id: 'c2',
      label: renfoCourse?.chapters[1]
        ? `Chapitre 02 · ${renfoCourse.chapters[1].title} terminé`
        : 'Chapitre 02 · Exercices pratiques terminés',
      autoDone: ch2Done,
    },
    {
      id: 'c3',
      label: 'Quiz des chapitres validés (≥ 60 %)',
      autoDone: chapterQuizzesPassed,
    },
    {
      id: 'c4',
      label: 'Examen blanc sujet 1 réussi (≥ 60 %)',
      autoDone: mockExamPassed,
    },
  ].map((item) => ({
    ...item,
    done: persistedChecks.has(`${ueItem.code}:${item.id}`) || item.autoDone,
  }));

  const mm = String(Math.floor(activeSecondsLeft / 60)).padStart(2, '0');
  const ss = String(activeSecondsLeft % 60).padStart(2, '0');

  const handleSelectChoice = (questionId: string, choiceId: string) => {
    if (examResult) return;
    setAnswers((prev) => ({ ...prev, [questionId]: [choiceId] }));
  };

  const handleSubmitCopy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mockExam) return;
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
    try {
      await markProbableMutation({ questionKey: qId, status });
      toast.success(status === 'known' ? 'Marquée comme maîtrisée.' : 'Ajoutée à revoir.');
    } catch {
      toast.error('Connecte-toi pour mettre à jour cette question.');
    }
  };

  const handleToggleChecklist = async (itemId: string) => {
    try {
      await toggleChecklistMutation({ ueCode: ueItem.code, itemId });
    } catch {
      toast.error('Connecte-toi pour sauvegarder la check-list.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />

      <main className="flex-1 max-w-[1040px] w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        <div className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap">
          <Link href="/renforcement" className="hover:text-foreground">
            Renforcement
          </Link>
          <span>›</span>
          <Link
            href={`/renforcement/mon-semestre?level=${ueItem.level}&semester=${ueItem.semester}`}
            className="hover:text-foreground"
          >
            {ueItem.level} · {ueItem.semester}
          </Link>
          <span>›</span>
          <Link href={`/renforcement/ue/${ueItem.code}`} className="hover:text-foreground">
            {ueItem.title}
          </Link>
          <span>›</span>
          <span className="text-foreground font-medium">Prépa examen</span>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
            PRÉPA EXAMEN · {ueItem.code}
          </p>
          <h1 className="text-2xl sm:text-[34px] font-extrabold tracking-tight text-foreground">
            Prêt pour l&apos;examen de {ueItem.title} ?
          </h1>
        </div>

        {!hasAccess && (
          <Card className="rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
            <CardContent className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <Lock className="w-5 h-5 text-[#FF5218] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-sm font-extrabold">
                    Active un Pass Renforcement pour accéder à la prépa examen de {ueItem.code}
                  </p>
                  <p className="text-xs text-[#A6A199]">
                    L&apos;examen blanc, les questions probables et les flashcards sont réservés
                    aux détenteurs d&apos;un Pass actif.
                  </p>
                </div>
              </div>
              <Button
                nativeButton={false}
                render={
                  <Link
                    href="/renforcement#tarifs"
                    className="px-5 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold whitespace-nowrap shrink-0"
                  />
                }
              >
                Voir les offres Renforcement
              </Button>
            </CardContent>
          </Card>
        )}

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
          <TabsList className="inline-flex flex-wrap w-fit !h-auto items-center gap-1 p-1 rounded-xl bg-muted">
            <TabsTrigger
              value="examen"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
            >
              Examen blanc
            </TabsTrigger>
            <TabsTrigger
              value="questions"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
            >
              Questions à préparer
            </TabsTrigger>
            <TabsTrigger
              value="flashcards"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
            >
              Flashcards
            </TabsTrigger>
            <TabsTrigger
              value="checklist"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
            >
              Check-list
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: Examen blanc */}
          <TabsContent value="examen" className="mt-0">
            {!mockExam ? (
              <Card className="rounded-3xl border border-border ring-0 py-0 shadow-none">
                <CardContent className="p-8 text-center space-y-2">
                  <h2 className="text-base font-extrabold text-foreground">
                    Aucun examen blanc disponible pour {ueItem.code}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    L&apos;équipe Learnity prépare le sujet blanc pour cette UE. En attendant,
                    tu peux réviser avec les flashcards et les questions à préparer.
                  </p>
                </CardContent>
              </Card>
            ) : (
            <Card className="rounded-3xl border border-border ring-0 py-0 shadow-none">
              <CardContent className="p-6 sm:p-8">
                <form onSubmit={handleSubmitCopy} className="space-y-6">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="text-lg font-extrabold text-foreground">{mockExam.title}</h2>
                    <Badge
                      variant="outline"
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border-border text-xs font-mono font-bold text-foreground tabular-nums h-auto"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      {mm}:{ss}
                    </Badge>
                  </div>

                  <p className="text-xs text-muted-foreground">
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
                      <p className="text-base font-extrabold text-foreground tabular-nums">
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
                          <p className="text-sm font-bold text-foreground">{q.prompt}</p>
                          <div className="space-y-2">
                            {q.choices.map((c) => {
                              const isSelected = selectedId === c.id;
                              const isCorrect = ev?.correctChoiceIds.includes(c.id);
                              const isWrong = ev && isSelected && !ev.isCorrect;

                              let style = 'border-border bg-white hover:border-[#141413]';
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
                                  <span className="font-mono font-bold text-muted-foreground w-4">
                                    {c.label}
                                  </span>
                                  <span className="font-medium text-foreground">{c.text}</span>
                                </button>
                              );
                            })}
                          </div>
                          {ev && (
                            <p className="text-xs text-[#3D3B37] bg-background p-3 rounded-xl border border-border">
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
                        setSecondsLeft(effectiveDuration);
                      }}
                      className="px-6 h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer"
                    >
                      Refaire l&apos;examen blanc
                    </Button>
                  )}
                </form>
              </CardContent>
            </Card>
            )}
          </TabsContent>

          {/* TAB 2: Questions à préparer */}
          <TabsContent value="questions" className="space-y-4 mt-0">
            {probableQuestions.length === 0 ? (
              <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
                <CardContent className="p-8 text-center space-y-2">
                  <h2 className="text-base font-extrabold text-foreground">
                    Aucune question probable pour {ueItem.code}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    L&apos;équipe pédagogique n&apos;a pas encore ajouté de questions pour cette
                    UE.
                  </p>
                </CardContent>
              </Card>
            ) : probableQuestions.map((pq) => {
              const revealed = revealedIds.includes(pq.id);
              const isKnown = knownQuestionKeys.has(pq.id);
              const isReview = reviewQuestionKeys.has(pq.id);

              return (
                <Card
                  key={pq.id}
                  className="rounded-2xl border border-border ring-0 py-0 shadow-none"
                >
                  <CardContent className="p-6 space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <h2 className="text-base font-extrabold text-foreground">{pq.question}</h2>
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
                      <div className="rounded-xl bg-background border border-border p-4 text-sm text-[#3D3B37] leading-relaxed">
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
                        className="px-4 h-9 rounded-xl border-input hover:border-[#141413] text-xs font-bold text-foreground cursor-pointer"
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
            <FlashcardDeck
              ueCode={ueItem.code}
              ueTitle={ueItem.title}
              cards={flashcards}
              knownIds={learningState?.knownFlashcardKeys ?? []}
              reviewIds={learningState?.reviewFlashcardKeys ?? []}
              isSignedIn={Boolean(learningState)}
              onMarkCard={async (flashcardId, status) => {
                await markFlashcardMutation({ flashcardId, status });
              }}
              onResetMastery={async (flashcardIds) => {
                await resetFlashcardsMutation({ flashcardIds });
              }}
            />
          </TabsContent>

          {/* TAB 4: Check-list */}
          <TabsContent value="checklist" className="mt-0">
            <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
              <CardContent className="p-6 space-y-4">
                <h2 className="text-base font-extrabold text-foreground">
                  Check-list « prêt pour l&apos;examen » · {ueItem.code}
                </h2>
                <div className="space-y-2.5">
                  {checklist.map((item) => {
                    const checkId = `prepa-check-${item.id}`;
                    return (
                      <div
                        key={item.id}
                        className="w-full p-3.5 rounded-xl border border-border flex items-center gap-3 text-sm"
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
                            item.done ? 'font-semibold text-foreground' : 'font-normal text-muted-foreground'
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

        <p className="text-xs text-muted-foreground">
          Learnity est indépendant de l&apos;UNCHK. Cours conçus par l&apos;équipe Learnity en
          suivant le programme.
        </p>
      </main>

      <Footer />
    </div>
  );
}
