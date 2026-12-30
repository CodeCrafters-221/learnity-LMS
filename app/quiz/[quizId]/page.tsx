'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowRight, BookOpen, Check, Clock, Crown, Lightbulb, Loader2, Lock, Sparkles, Swords, X } from 'lucide-react';
import { useMutation } from 'convex/react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { AiRichResponse } from '@/components/ai/AiRichResponse';
import { GamificationVisual } from '@/components/gamification/GamificationVisual';
import { CodeBlock } from '@/components/shared/CodeBlock';
import {
  type AppState,
  type ClientQuiz,
  type SanitizedCourse,
  useAppState,
} from '@/components/providers/AppProvider';
import { isStaffRole } from '@/lib/core/rbac';
import type { QuestionEvaluation, QuizSubmissionResult } from '@/lib/core/quiz';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';

interface RecommendedLesson {
  chapterTitle: string;
  lessonTitle: string;
  href: string;
}

export default function QuizRunnerPage() {
  const params = useParams<{ quizId: string }>();
  const { state, loading, setStateDirect } = useAppState();

  if (loading && !state) {
    return (
      <div
        className="min-h-screen bg-background p-6 sm:p-10 space-y-6 animate-pulse max-w-[760px] mx-auto"
        role="status"
        aria-label="Chargement du quiz"
      >
        <div className="h-6 w-40 rounded-lg bg-secondary" />
        <div className="h-2 w-full rounded-full bg-secondary" />
        <div className="h-64 rounded-2xl bg-white border border-border" />
      </div>
    );
  }

  const quiz = state?.quizzes.find((q) => q.id === params.quizId);

  if (!quiz) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <Card className="max-w-md w-full rounded-3xl border border-border ring-0 py-0 shadow-none">
          <CardContent className="p-8 text-center space-y-4">
            <h1 className="text-xl font-extrabold text-foreground">Quiz introuvable</h1>
            <p className="text-xs text-muted-foreground">
              Ce quiz n&apos;existe pas ou n&apos;est plus rattaché au catalogue.
            </p>
            <Button
              nativeButton={false}
              render={
                <Link
                  href="/formations"
                  className="px-5 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                />
              }
            >
              Retour aux formations
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const allCourses = [...(state?.courses ?? []), ...(state?.renforcementCourses ?? [])];
  const course = allCourses.find((c) => c.id === quiz.courseId);

  const hasPreviewLessonUnlock =
    course?.chapters.some((ch) =>
      ch.lessons.some((l) => {
        if (l.type !== 'Quiz' || l.quizId !== quiz.id) return false;
        const unlocked =
          (l as unknown as { unlocked?: boolean }).unlocked ?? l.previewRank === 1;
        return unlocked;
      })
    ) ?? false;

  const canAccess =
    isStaffRole(state?.user?.role) ||
    Boolean(course?.accessInfo.canAccessQuiz) ||
    hasPreviewLessonUnlock;

  if (!canAccess) {
    const courseHref =
      course?.kind === 'reinforcement' && course.ueCode
        ? `/renforcement/ue/${course.ueCode}`
        : course
          ? `/cours/${course.slug}`
          : '/formations';
    const pricingHref =
      course?.kind === 'reinforcement'
        ? '/renforcement#tarifs'
        : '/paiement?plan=premium_monthly';

    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <Card className="max-w-lg w-full rounded-3xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
          <CardContent className="p-8 sm:p-10 text-center space-y-4">
            <Lock className="w-10 h-10 text-[#FF5218] mx-auto" />
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
              {quiz.courseLabel}
            </p>
            <h1 className="text-2xl font-extrabold">{quiz.title}</h1>
            <p className="text-sm text-[#A6A199]">
              {course?.kind === 'reinforcement'
                ? 'Ce quiz fait partie du Renforcement UNCHK. Active un Pass Renforcement pour y accéder.'
                : state?.user
                  ? 'Ce quiz est réservé aux membres Premium ou aux acheteurs de cette formation.'
                  : 'Connecte-toi ou passe Premium pour évaluer tes acquis sur ce cours.'}
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Button
                nativeButton={false}
                render={
                  <Link
                    href={pricingHref}
                    className="px-6 h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-sm font-bold"
                  />
                }
              >
                {course?.kind === 'reinforcement' ? 'Voir les offres Renforcement' : 'Passer Premium'}
              </Button>
              {!state?.user && (
                <Button
                  nativeButton={false}
                  variant="outline"
                  render={
                    <Link
                      href="/connexion"
                      className="px-6 h-11 rounded-xl border-[#35332F] bg-transparent text-white hover:bg-[#262522] hover:text-white text-sm font-bold"
                    />
                  }
                >
                  Se connecter
                </Button>
              )}
              <Button
                nativeButton={false}
                variant="outline"
                render={
                  <Link
                    href={courseHref}
                    className="px-5 h-11 rounded-xl border-[#35332F] bg-transparent text-[#D8D4CC] hover:bg-[#262522] hover:text-white text-sm font-bold"
                  />
                }
              >
                Voir le cours
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <QuizRunnerInner
      key={quiz.id}
      quiz={quiz}
      course={course}
      setStateDirect={setStateDirect}
    />
  );
}

function QuizRunnerInner({
  quiz,
  course,
  setStateDirect,
}: {
  quiz: ClientQuiz;
  course?: SanitizedCourse;
  setStateDirect: (next: AppState) => void;
}) {
  const router = useRouter();
  const markLessonMutation = useMutation(api.learning.markLessonComplete);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [evaluation, setEvaluation] = useState<QuestionEvaluation | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [scorePoints, setScorePoints] = useState(0);
  const [finalResult, setFinalResult] = useState<{
    result: QuizSubmissionResult;
    xpEarned: number;
    recommendedLessons: RecommendedLesson[];
  } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(quiz.durationSeconds);
  const timeUpNotifiedRef = useRef(false);

  // Locate this quiz inside the course curriculum so passing unlocks direct "Next lesson" flow
  const { quizLesson, nextLesson, nextLessonHref } = useMemo(() => {
    if (!course) {
      return { quizLesson: null, nextLesson: null, nextLessonHref: null };
    }
    const flatLessons = course.chapters.flatMap((ch) =>
      ch.lessons.map((l) => ({ ...l, chapterId: ch.id }))
    );
    let idx = flatLessons.findIndex((l) => l.type === 'Quiz' && l.quizId === quiz.id);
    if (idx < 0 && quiz.chapterId) {
      for (let i = flatLessons.length - 1; i >= 0; i--) {
        if (flatLessons[i].chapterId === quiz.chapterId) {
          idx = i;
          break;
        }
      }
    }
    const matchedQuizLesson =
      idx >= 0 && flatLessons[idx].type === 'Quiz' ? flatLessons[idx] : null;
    const next = idx >= 0 ? (flatLessons[idx + 1] ?? null) : null;
    const href = next
      ? next.type === 'Quiz' && next.quizId
        ? `/quiz/${next.quizId}`
        : `/cours/${course.slug}/lecons/${next.id}`
      : null;
    return { quizLesson: matchedQuizLesson, nextLesson: next, nextLessonHref: href };
  }, [course, quiz.chapterId, quiz.id]);

  // Course-grounded AI hint & personalized explanation per question
  const [aiHint, setAiHint] = useState<string | null>(null);
  const [aiHintLoading, setAiHintLoading] = useState(false);
  const [aiExplain, setAiExplain] = useState<{
    message: string;
    lessonToReview?: { title: string; href: string };
  } | null>(null);
  const [aiExplainLoading, setAiExplainLoading] = useState(false);

  useEffect(() => {
    if (finalResult) return;
    const timer = setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [finalResult]);

  useEffect(() => {
    if (secondsLeft === 0 && !finalResult && !timeUpNotifiedRef.current) {
      timeUpNotifiedRef.current = true;
      toast.warning('Temps écoulé ! Tu peux quand même terminer et soumettre tes réponses.');
    }
  }, [secondsLeft, finalResult]);

  const currentQuestion = quiz?.questions[currentIdx];

  const handleRequestHint = async () => {
    if (!currentQuestion || aiHintLoading) return;
    setAiHintLoading(true);
    try {
      const res = await fetch('/api/ai/quiz-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scope: 'quiz',
          action: 'hint',
          quizId: quiz.id,
          questionId: currentQuestion.id,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error ?? "Impossible d'obtenir un indice IA.");
        return;
      }
      setAiHint(data.message);
    } finally {
      setAiHintLoading(false);
    }
  };

  const handleRequestAiExplain = async () => {
    if (!currentQuestion || !selectedChoiceId || aiExplainLoading) return;
    setAiExplainLoading(true);
    try {
      const res = await fetch('/api/ai/quiz-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scope: 'quiz',
          action: 'explain',
          quizId: quiz.id,
          questionId: currentQuestion.id,
          selectedChoiceIds: [selectedChoiceId],
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error ?? "Impossible d'obtenir l'explication personnalisée.");
        return;
      }
      setAiExplain({
        message: data.message,
        lessonToReview: data.lessonToReview,
      });
    } finally {
      setAiExplainLoading(false);
    }
  };

  const handleValidate = useCallback(async () => {
    if (!quiz || !currentQuestion || !selectedChoiceId || evaluation || isValidating) return;

    const updatedAnswers = {
      ...answers,
      [currentQuestion.id]: [selectedChoiceId],
    };
    setAnswers(updatedAnswers);
    setIsValidating(true);

    try {
      const res = await fetch('/api/quiz/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'check_question',
          quizId: quiz.id,
          questionId: currentQuestion.id,
          selectedChoiceIds: [selectedChoiceId],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setEvaluation(data.evaluation);
        if (data.evaluation.isCorrect) {
          setScorePoints((s) => s + 1);
        }
      } else {
        const err = await res.json().catch(() => null);
        toast.error(err?.error ?? 'Impossible de vérifier cette réponse.');
      }
    } catch {
      toast.error('Erreur réseau lors de la vérification. Réessaie.');
    } finally {
      setIsValidating(false);
    }
  }, [answers, currentQuestion, evaluation, isValidating, quiz, selectedChoiceId]);

  const handleNext = useCallback(async () => {
    if (!quiz || isSubmitting) return;
    if (currentIdx + 1 < quiz.questions.length) {
      setCurrentIdx((i) => i + 1);
      setSelectedChoiceId(null);
      setEvaluation(null);
      setAiHint(null);
      setAiExplain(null);
    } else {
      setIsSubmitting(true);
      try {
        const res = await fetch('/api/quiz/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'submit_quiz',
            quizId: quiz.id,
            answers,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          setFinalResult({
            result: data.result,
            xpEarned: data.xpEarned,
            recommendedLessons: Array.isArray(data.recommendedLessons)
              ? data.recommendedLessons
              : [],
          });
          setStateDirect(data.state);
          if (data.result?.passed && quizLesson && course) {
            void markLessonMutation({
              lessonKey: quizLesson.id,
              courseSlug: course.slug,
            }).catch(() => {});
          }
        } else {
          const err = await res.json().catch(() => null);
          toast.error(err?.error ?? 'Impossible de soumettre ce quiz.');
        }
      } catch {
        toast.error('Erreur réseau lors de la soumission du quiz.');
      } finally {
        setIsSubmitting(false);
      }
    }
  }, [answers, course, currentIdx, isSubmitting, markLessonMutation, quiz, quizLesson, setStateDirect]);

  // Keyboard navigation (A-D, Enter)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!currentQuestion || finalResult || isValidating || isSubmitting) return;
      const key = e.key.toUpperCase();
      const idx = ['A', 'B', 'C', 'D'].indexOf(key);
      if (idx >= 0 && currentQuestion.choices[idx] && !evaluation) {
        setSelectedChoiceId(currentQuestion.choices[idx].id);
      } else if (e.key === 'Enter') {
        if (!evaluation && selectedChoiceId) {
          void handleValidate();
        } else if (evaluation) {
          void handleNext();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentQuestion,
    evaluation,
    finalResult,
    handleNext,
    handleValidate,
    isSubmitting,
    isValidating,
    selectedChoiceId,
  ]);

  if (!quiz) {
    return <div className="p-8 text-sm text-muted-foreground">Chargement du quiz…</div>;
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const progressPct = Math.round(
    ((currentIdx + (evaluation ? 1 : 0)) / Math.max(1, quiz.questions.length)) * 100
  );

  const courseBackHref =
    course?.kind === 'reinforcement' && course.ueCode
      ? `/renforcement/ue/${course.ueCode}`
      : course
        ? `/cours/${course.slug}`
        : '/tableau-de-bord';

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Calm, Spacious Top Bar */}
      <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur px-5 sm:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-4">
        <Button
          type="button"
          variant="outline"
          onClick={() => router.back()}
          className="px-4 h-10 rounded-xl border-input bg-white hover:border-[#141413] hover:bg-white text-xs font-bold text-foreground whitespace-nowrap shrink-0 cursor-pointer"
        >
          ← Quitter
        </Button>

        <div className="min-w-0 text-center hidden sm:block">
          <h1 className="text-sm font-extrabold text-foreground truncate">{quiz.title}</h1>
          <p className="text-xs text-muted-foreground truncate mt-0.5">
            {quiz.courseLabel} ·{' '}
            {quiz.isFinalTest ? 'Test final du cours' : quiz.chapterTitle ?? 'Section du cours'}
          </p>
        </div>

        <Badge
          variant="outline"
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border-border text-xs font-mono font-semibold text-[#5C5953] tabular-nums shrink-0 h-auto"
        >
          <Clock className="w-3.5 h-3.5 text-[#FF5218]" />
          <span>
            {mm}:{ss}
          </span>
        </Badge>
      </header>

      <main className="flex-1 max-w-[820px] w-full mx-auto px-5 sm:px-8 py-8 sm:py-12">
        {quiz.questions.length === 0 ? (
          <Card className="rounded-3xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-10 sm:p-14 text-center space-y-5">
              <h2 className="text-xl font-extrabold text-foreground">
                Aucune question disponible pour l&apos;instant
              </h2>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Ce quiz vient d&apos;être créé dans la formation « {quiz.courseLabel} ».
              </p>
              <Button
                nativeButton={false}
                render={
                  <Link
                    href={courseBackHref}
                    className="px-6 h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold"
                  />
                }
              >
                Retour au cours
              </Button>
            </CardContent>
          </Card>
        ) : finalResult ? (
          <Card className="rounded-3xl border border-border ring-0 py-0 shadow-none bg-card">
            <CardContent className="p-10 sm:p-14 space-y-8 text-center">
              {quiz.isFinalTest && finalResult.result.passed && (
                <div className="flex flex-col items-center gap-3">
                  <GamificationVisual slot="boss-victory" size="lg" />
                  <Badge
                    variant="secondary"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-extrabold uppercase tracking-wider h-auto"
                  >
                    <Crown className="w-3.5 h-3.5" />
                    Boss de fin de module vaincu
                  </Badge>
                </div>
              )}

              <Badge
                variant="secondary"
                className={`px-4 py-1.5 rounded-full text-xs font-bold h-auto ${
                  finalResult.result.passed
                    ? 'bg-[#EAF7EF] text-[#1D9A56]'
                    : 'bg-[#FEECEE] text-[#D9383A]'
                }`}
              >
                {finalResult.result.passed
                  ? quiz.isFinalTest
                    ? 'Mission finale accomplie !'
                    : 'Quiz réussi !'
                  : 'Score insuffisant — essaie encore'}
              </Badge>

              <div className="space-y-2">
                <h2 className="text-5xl sm:text-6xl font-extrabold text-foreground tabular-nums tracking-tight">
                  {finalResult.result.scorePercent}%
                </h2>
                <p className="text-sm sm:text-base text-muted-foreground">
                  {finalResult.result.correctCount} bonnes réponses sur{' '}
                  {finalResult.result.totalQuestions} questions (seuil : {quiz.passScorePercent}%).
                </p>
                {finalResult.xpEarned > 0 && (
                  <p className="text-base font-extrabold text-[#FF5218] pt-1">
                    +{finalResult.xpEarned} XP gagnés !
                  </p>
                )}
              </div>

              {finalResult.recommendedLessons.length > 0 && (
                <div className="rounded-2xl bg-background border border-border p-6 text-left space-y-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
                    NOTIONS À REVOIR DANS CE COURS
                  </p>
                  <div className="space-y-2.5">
                    {finalResult.recommendedLessons.map((rec) => (
                      <Link
                        key={rec.href + rec.chapterTitle}
                        href={rec.href}
                        className="flex items-center justify-between gap-3 p-4 rounded-xl bg-white border border-border hover:border-[#141413] text-sm transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-foreground truncate">{rec.lessonTitle}</p>
                          <p className="text-xs text-muted-foreground truncate mt-0.5">
                            Chapitre : {rec.chapterTitle}
                          </p>
                        </div>
                        <span className="font-bold text-[#FF5218] shrink-0 text-xs">Revoir →</span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap justify-center gap-3 pt-2">
                {finalResult.result.passed && nextLesson && nextLessonHref && (
                  <Button
                    nativeButton={false}
                    render={
                      <Link
                        href={nextLessonHref}
                        className="px-6 h-12 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-sm font-bold inline-flex items-center gap-2"
                      />
                    }
                  >
                    <span>Leçon suivante</span>
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    timeUpNotifiedRef.current = false;
                    setCurrentIdx(0);
                    setSelectedChoiceId(null);
                    setAnswers({});
                    setEvaluation(null);
                    setScorePoints(0);
                    setFinalResult(null);
                    setAiHint(null);
                    setAiExplain(null);
                    setSecondsLeft(quiz.durationSeconds);
                  }}
                  className="px-6 h-12 rounded-xl border-input hover:border-[#141413] text-sm font-bold text-foreground cursor-pointer"
                >
                  Recommencer le quiz
                </Button>
                <Button
                  nativeButton={false}
                  variant={
                    finalResult.result.passed && nextLesson && nextLessonHref
                      ? 'outline'
                      : 'default'
                  }
                  render={
                    <Link
                      href={courseBackHref}
                      className={
                        finalResult.result.passed && nextLesson && nextLessonHref
                          ? 'px-6 h-12 rounded-xl border-input hover:border-[#141413] text-sm font-bold text-foreground'
                          : 'px-6 h-12 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold'
                      }
                    />
                  }
                >
                  Retour à la formation
                </Button>
              </div>
              {finalResult.result.passed && nextLesson && (
                <p className="text-xs text-muted-foreground">
                  Prochaine étape : <strong className="text-foreground">{nextLesson.title}</strong>
                </p>
              )}
            </CardContent>
          </Card>
        ) : (
          currentQuestion && (
            <div className="space-y-8">
              {/* Boss Challenge Banner when quiz is a module final test */}
              {quiz.isFinalTest && (
                <div className="rounded-2xl bg-[#141413] text-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-white/10">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-[#FF5218]/20 text-[#FF5218] flex items-center justify-center shrink-0">
                      <Swords className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5218]">
                        DÉFI BOSS · FIN DE MODULE
                      </p>
                      <p className="text-sm font-extrabold truncate">
                        Atteins {quiz.passScorePercent}% pour vaincre le Boss (+50 XP bonus)
                      </p>
                    </div>
                  </div>
                  <div className="sm:w-48 space-y-1.5 shrink-0">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-[#A6A199]">Énergie du Boss</span>
                      <span className="font-bold text-[#FF5218] tabular-nums">
                        {Math.max(
                          0,
                          Math.round(
                            ((quiz.questions.length - scorePoints) /
                              Math.max(1, quiz.questions.length)) *
                              100
                          )
                        )}
                        %
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#FF5218] to-amber-400 transition-all duration-500"
                        style={{
                          width: `${Math.max(
                            0,
                            Math.round(
                              ((quiz.questions.length - scorePoints) /
                                Math.max(1, quiz.questions.length)) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Progress Bar & Question Counter */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs sm:text-sm font-medium text-muted-foreground">
                  <span className="font-mono">
                    Question <strong className="text-foreground">{currentIdx + 1}</strong> / {quiz.questions.length}
                  </span>
                  <span className="font-mono tabular-nums px-3 py-1 rounded-full bg-white border border-border text-xs font-bold text-foreground">
                    Score : {scorePoints}
                  </span>
                </div>
                <Progress
                  value={Math.max(8, progressPct)}
                  trackClassName="h-2 bg-secondary"
                  indicatorClassName="bg-[#FF5218]"
                />
              </div>

              {/* Spacious Question Card */}
              <Card className="rounded-3xl border border-border bg-white ring-0 py-0 shadow-none">
                <CardContent className="p-7 sm:p-10 space-y-6">
                  {currentQuestion.chapterTitle && (
                    <Badge
                      variant="secondary"
                      className="px-3 py-1 rounded-full bg-[#FFEFE8] text-[#D94312] text-[11px] font-bold h-auto"
                    >
                      {currentQuestion.chapterTitle}
                    </Badge>
                  )}

                  <h2 className="text-xl sm:text-[26px] font-extrabold text-foreground leading-snug tracking-tight">
                    {currentQuestion.prompt}
                  </h2>

                  {currentQuestion.code && (
                    <div className="pt-1">
                      <CodeBlock
                        language={course?.technology ?? 'Code'}
                        code={currentQuestion.code}
                      />
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Spacious Answer Choices */}
              <div className="space-y-3.5">
                {currentQuestion.choices.map((choice) => {
                  const isSelected = selectedChoiceId === choice.id;
                  const isCorrect = evaluation?.correctChoiceIds.includes(choice.id);
                  const isWrongSelected = evaluation && isSelected && !evaluation.isCorrect;

                  let cardClass =
                    'bg-white border-border text-foreground hover:border-[#141413]/50 hover:bg-[#FFFCFA]';
                  let badgeClass = 'bg-background border-input text-foreground';
                  if (!evaluation && isSelected) {
                    cardClass =
                      'bg-[#FFF3EC] border-[#FF5218] text-foreground ring-2 ring-[#FF5218]/15';
                    badgeClass = 'bg-[#FF5218] border-[#FF5218] text-white';
                  } else if (evaluation && isCorrect) {
                    cardClass = 'bg-[#EAF7EF] border-[#28A766] text-[#14532D]';
                    badgeClass = 'bg-[#28A766] border-[#28A766] text-white';
                  } else if (isWrongSelected) {
                    cardClass = 'bg-[#FEECEE] border-[#D9383A] text-[#7F1D1D]';
                    badgeClass = 'bg-[#D9383A] border-[#D9383A] text-white';
                  }

                  return (
                    <button
                      key={choice.id}
                      type="button"
                      disabled={Boolean(evaluation) || isValidating}
                      onClick={() => setSelectedChoiceId(choice.id)}
                      className={`w-full px-5 sm:px-6 py-4 sm:py-5 rounded-2xl border flex items-center justify-between gap-4 text-left transition-all cursor-pointer disabled:cursor-default ${cardClass}`}
                    >
                      <span className="flex items-center gap-4 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-xl border flex items-center justify-center font-mono text-xs font-extrabold shrink-0 transition-colors ${badgeClass}`}
                        >
                          {choice.label}
                        </span>
                        <span className="text-sm sm:text-base font-medium leading-relaxed">
                          {choice.text}
                        </span>
                      </span>

                      {evaluation && isCorrect && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1D9A56] shrink-0">
                          <Check className="w-4 h-4" />
                          Juste
                        </span>
                      )}
                      {isWrongSelected && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D9383A] shrink-0">
                          <X className="w-4 h-4" />
                          Ta réponse
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {!evaluation && aiHint && (
                <Card className="rounded-2xl bg-[#FFF9F0] border border-[#F3D7B6] ring-0 py-0 shadow-none">
                  <CardContent className="p-5 sm:p-6 flex items-start gap-3">
                    <Lightbulb className="w-5 h-5 text-[#FF5218] shrink-0 mt-0.5" />
                    <div className="flex-1 space-y-2 text-sm">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-[#D94312]">
                        Indice du tuteur IA
                      </p>
                      <AiRichResponse content={aiHint} />
                    </div>
                  </CardContent>
                </Card>
              )}

              {evaluation && (
                <Card className="rounded-2xl bg-muted border border-border ring-0 py-0 shadow-none">
                  <CardContent className="p-6 space-y-4 text-sm text-[#3D3B37] leading-relaxed">
                    <div>
                      <span className="font-extrabold text-foreground">Explication. </span>
                      {evaluation.explanation}
                    </div>

                    {aiExplain ? (
                      <div className="rounded-2xl bg-white border border-border p-5 space-y-3">
                        <p className="text-xs font-extrabold text-foreground flex items-center gap-1.5 pb-2 border-b border-border">
                          <Sparkles className="w-4 h-4 text-[#FF5218]" />
                          <span>Correction personnalisée (IA)</span>
                        </p>
                        <AiRichResponse content={aiExplain.message} />
                        {aiExplain.lessonToReview && (
                          <Link
                            href={aiExplain.lessonToReview.href}
                            className="inline-flex items-center gap-1.5 font-bold text-[#FF5218] hover:underline pt-1"
                          >
                            <BookOpen className="w-4 h-4" />
                            <span>Revoir la leçon : {aiExplain.lessonToReview.title} →</span>
                          </Link>
                        )}
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="link"
                        disabled={aiExplainLoading}
                        onClick={handleRequestAiExplain}
                        className="h-auto p-0 text-xs sm:text-sm font-bold text-[#D94312] gap-1.5 cursor-pointer"
                      >
                        {aiExplainLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Sparkles className="w-4 h-4" />
                        )}
                        <span>
                          {aiExplainLoading
                            ? 'Analyse en cours…'
                            : evaluation.isCorrect
                              ? 'Approfondir avec le tuteur IA'
                              : 'Comprendre mon erreur avec le tuteur IA'}
                        </span>
                      </Button>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Bottom Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-border">
                {!evaluation ? (
                  <>
                    <div className="flex items-center gap-3">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={aiHintLoading || Boolean(aiHint)}
                        onClick={handleRequestHint}
                        className="px-4 h-12 rounded-xl border-input bg-white hover:border-[#141413] text-xs sm:text-sm font-bold text-foreground gap-2 cursor-pointer"
                      >
                        {aiHintLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Lightbulb className="w-4 h-4 text-[#FF5218]" />
                        )}
                        <span>
                          {aiHint
                            ? 'Indice affiché'
                            : aiHintLoading
                              ? 'Réflexion…'
                              : 'Demander un indice IA'}
                        </span>
                      </Button>
                      <span className="hidden md:inline text-xs text-[#8D8982] font-mono">
                        A–D pour choisir · Entrée
                      </span>
                    </div>

                    <Button
                      type="button"
                      disabled={!selectedChoiceId || isValidating}
                      onClick={handleValidate}
                      className={`px-8 h-12 rounded-xl text-sm font-bold text-white cursor-pointer inline-flex items-center gap-2 ${
                        selectedChoiceId && !isValidating
                          ? 'bg-[#FF5218] hover:bg-[#E0430F]'
                          : 'bg-[#F89D7D] opacity-80'
                      }`}
                    >
                      {isValidating && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>{isValidating ? 'Validation en cours…' : 'Valider la réponse'}</span>
                    </Button>
                  </>
                ) : (
                  <div className="w-full flex justify-end">
                    <Button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleNext}
                      className="px-8 h-12 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer inline-flex items-center gap-2 disabled:opacity-80"
                    >
                      {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>
                        {isSubmitting
                          ? 'Calcul du résultat…'
                          : currentIdx + 1 < quiz.questions.length
                            ? 'Question suivante →'
                            : 'Voir mon résultat →'}
                      </span>
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )
        )}
      </main>
    </div>
  );
}
