'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { BookOpen, Check, Clock, Lightbulb, Loader2, Lock, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { AiRichResponse } from '@/components/ai/AiRichResponse';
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
    return <div className="p-8 text-sm text-[#6E6B65]">Chargement du quiz…</div>;
  }

  const quiz = state?.quizzes.find((q) => q.id === params.quizId);

  if (!quiz) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
        <Card className="max-w-md w-full rounded-3xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
          <CardContent className="p-8 text-center space-y-4">
            <h1 className="text-xl font-extrabold text-[#141413]">Quiz introuvable</h1>
            <p className="text-xs text-[#6E6B65]">
              Ce quiz n&apos;existe pas ou n&apos;est plus rattaché au catalogue.
            </p>
            <Button
              nativeButton={false}
              render={
                <Link
                  href="/catalogue"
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
          : '/catalogue';
    const pricingHref =
      course?.kind === 'reinforcement'
        ? '/renforcement#tarifs'
        : '/paiement?plan=premium_monthly';

    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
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

  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedChoiceId, setSelectedChoiceId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [evaluation, setEvaluation] = useState<QuestionEvaluation | null>(null);
  const [scorePoints, setScorePoints] = useState(0);
  const [finalResult, setFinalResult] = useState<{
    result: QuizSubmissionResult;
    xpEarned: number;
    recommendedLessons: RecommendedLesson[];
  } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(quiz.durationSeconds);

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
    if (!quiz || !currentQuestion || !selectedChoiceId || evaluation) return;

    const updatedAnswers = {
      ...answers,
      [currentQuestion.id]: [selectedChoiceId],
    };
    setAnswers(updatedAnswers);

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
  }, [answers, currentQuestion, evaluation, quiz, selectedChoiceId]);

  const handleNext = useCallback(async () => {
    if (!quiz) return;
    if (currentIdx + 1 < quiz.questions.length) {
      setCurrentIdx((i) => i + 1);
      setSelectedChoiceId(null);
      setEvaluation(null);
      setAiHint(null);
      setAiExplain(null);
    } else {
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
          recommendedLessons: Array.isArray(data.recommendedLessons) ? data.recommendedLessons : [],
        });
        setStateDirect(data.state);
      } else {
        const err = await res.json().catch(() => null);
        toast.error(err?.error ?? 'Impossible de soumettre ce quiz.');
      }
    }
  }, [answers, currentIdx, quiz, setStateDirect]);

  // Keyboard navigation (A-D, Enter)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!currentQuestion || finalResult) return;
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
  }, [currentQuestion, evaluation, finalResult, handleNext, handleValidate, selectedChoiceId]);

  if (!quiz) {
    return <div className="p-8 text-sm text-[#6E6B65]">Chargement du quiz…</div>;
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
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-[#E8E5DE] bg-[#FAF8F5] px-4 sm:px-8 h-20 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => router.back()}
            className="px-3.5 h-9 rounded-xl border-[#D8D4CC] bg-white hover:border-[#141413] hover:bg-white text-xs font-bold text-[#141413] whitespace-nowrap shrink-0 cursor-pointer"
          >
            ← Quitter
          </Button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-sm font-extrabold text-[#141413] truncate">{quiz.title}</h1>
              <Badge
                variant="secondary"
                className="px-2 py-0.5 rounded bg-[#FFEFE8] text-[#D94312] text-[10px] font-bold h-auto shrink-0"
              >
                {quiz.isFinalTest
                  ? 'Test final du cours'
                  : quiz.chapterTitle ?? 'Section du cours'}
              </Badge>
            </div>
            <p className="text-xs text-[#6E6B65] truncate">{quiz.courseLabel}</p>
          </div>
        </div>

        <Badge
          variant="outline"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border-[#E8E5DE] text-xs font-mono font-semibold text-[#5C5953] tabular-nums shrink-0 h-auto"
        >
          <Clock className="w-3.5 h-3.5" />
          <span>
            {mm}:{ss}
          </span>
        </Badge>
      </header>

      <main className="flex-1 max-w-[680px] w-full mx-auto px-4 sm:px-6 py-10">
        {quiz.questions.length === 0 ? (
          <Card className="rounded-3xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
            <CardContent className="p-8 text-center space-y-4">
              <h2 className="text-lg font-extrabold text-[#141413]">
                Aucune question disponible pour l&apos;instant
              </h2>
              <p className="text-xs text-[#6E6B65]">
                Ce quiz vient d&apos;être créé dans la formation « {quiz.courseLabel} ».
              </p>
              <Button
                nativeButton={false}
                render={
                  <Link
                    href={courseBackHref}
                    className="px-5 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                  />
                }
              >
                Retour au cours
              </Button>
            </CardContent>
          </Card>
        ) : finalResult ? (
          <Card className="rounded-3xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
            <CardContent className="p-8 sm:p-10 space-y-6 text-center">
              <Badge
                variant="secondary"
                className={`px-3 py-1 rounded-full text-xs font-bold h-auto ${
                  finalResult.result.passed
                    ? 'bg-[#EAF7EF] text-[#1D9A56]'
                    : 'bg-[#FEECEE] text-[#D9383A]'
                }`}
              >
                {finalResult.result.passed ? 'Quiz réussi !' : 'Score insuffisant — essaie encore'}
              </Badge>
              <h2 className="text-3xl font-extrabold text-[#141413] tabular-nums">
                {finalResult.result.scorePercent} %
              </h2>
              <p className="text-sm text-[#6E6B65]">
                {finalResult.result.correctCount} bonnes réponses sur{' '}
                {finalResult.result.totalQuestions} questions (seuil : {quiz.passScorePercent} %).
              </p>
              {finalResult.xpEarned > 0 && (
                <p className="text-sm font-extrabold text-[#FF5218]">
                  +{finalResult.xpEarned} XP gagnés !
                </p>
              )}

              {finalResult.recommendedLessons.length > 0 && (
                <div className="rounded-2xl bg-[#FAF8F5] border border-[#E8E5DE] p-4 text-left space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
                    NOTIONS À REVOIR DANS CE COURS
                  </p>
                  <div className="space-y-2">
                    {finalResult.recommendedLessons.map((rec) => (
                      <Link
                        key={rec.href + rec.chapterTitle}
                        href={rec.href}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-[#E8E5DE] hover:border-[#141413] text-xs transition-colors"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-[#141413] truncate">{rec.lessonTitle}</p>
                          <p className="text-[11px] text-[#6E6B65] truncate">
                            Chapitre : {rec.chapterTitle}
                          </p>
                        </div>
                        <span className="font-bold text-[#FF5218] shrink-0">Revoir →</span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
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
                  className="px-5 h-11 rounded-xl border-[#D8D4CC] hover:border-[#141413] text-sm font-bold text-[#141413] cursor-pointer"
                >
                  Recommencer le quiz
                </Button>
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href={courseBackHref}
                      className="px-5 h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold"
                    />
                  }
                >
                  Retour à la formation
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          currentQuestion && (
            <div className="space-y-6">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-mono text-[#6E6B65]">
                  <span>
                    Question {currentIdx + 1} / {quiz.questions.length}
                    {currentQuestion.chapterTitle ? ` · ${currentQuestion.chapterTitle}` : ''}
                  </span>
                  <span className="tabular-nums">Score {scorePoints}</span>
                </div>
                <Progress
                  value={Math.max(8, progressPct)}
                  trackClassName="h-1.5 bg-[#EFECE6]"
                  indicatorClassName="bg-[#FF5218]"
                />
              </div>

              <h2 className="text-xl sm:text-2xl font-extrabold text-[#141413] tracking-tight pt-2">
                {currentQuestion.prompt}
              </h2>

              {currentQuestion.code && (
                <CodeBlock
                  language={course?.technology ?? 'Code'}
                  code={currentQuestion.code}
                />
              )}

              <div className="space-y-3">
                {currentQuestion.choices.map((choice) => {
                  const isSelected = selectedChoiceId === choice.id;
                  const isCorrect = evaluation?.correctChoiceIds.includes(choice.id);
                  const isWrongSelected = evaluation && isSelected && !evaluation.isCorrect;

                  let cardClass = 'bg-white border-[#D8D4CC] text-[#141413] hover:border-[#141413]';
                  if (!evaluation && isSelected) {
                    cardClass = 'bg-[#FFEFE8] border-[#FF5218] text-[#141413]';
                  } else if (evaluation && isCorrect) {
                    cardClass = 'bg-[#EAF7EF] border-[#28A766] text-[#14532D]';
                  } else if (isWrongSelected) {
                    cardClass = 'bg-[#FEECEE] border-[#D9383A] text-[#7F1D1D]';
                  }

                  return (
                    <button
                      key={choice.id}
                      type="button"
                      disabled={Boolean(evaluation)}
                      onClick={() => setSelectedChoiceId(choice.id)}
                      className={`w-full px-4 py-3.5 rounded-2xl border flex items-center justify-between gap-3 text-left transition-colors cursor-pointer disabled:cursor-default ${cardClass}`}
                    >
                      <span className="flex items-center gap-3.5">
                        <span className="w-7 h-7 rounded-lg bg-[#FAF8F5] border border-[#D8D4CC] flex items-center justify-center font-mono text-xs font-bold text-[#141413] shrink-0">
                          {choice.label}
                        </span>
                        <span className="text-sm font-medium">{choice.text}</span>
                      </span>

                      {evaluation && isCorrect && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#1D9A56]">
                          <Check className="w-4 h-4" />
                          Juste
                        </span>
                      )}
                      {isWrongSelected && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#D9383A]">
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
                  <CardContent className="p-4 flex items-start gap-2.5">
                    <Lightbulb className="w-4 h-4 text-[#FF5218] shrink-0 mt-0.5" />
                    <div className="flex-1 space-y-1.5">
                      <p className="text-xs font-extrabold text-[#141413]">Indice du tuteur IA</p>
                      <AiRichResponse content={aiHint} />
                    </div>
                  </CardContent>
                </Card>
              )}

              {evaluation && (
                <Card className="rounded-2xl bg-[#F1EFEA] border border-[#E8E5DE] ring-0 py-0 shadow-none">
                  <CardContent className="p-4 space-y-3 text-xs sm:text-sm text-[#3D3B37] leading-relaxed">
                    <div>
                      <span className="font-bold text-[#141413]">Explication. </span>
                      {evaluation.explanation}
                    </div>

                    {aiExplain ? (
                      <div className="rounded-2xl bg-white border border-[#E8E5DE] p-4 space-y-2.5">
                        <p className="text-xs font-extrabold text-[#141413] flex items-center gap-1.5 pb-1.5 border-b border-[#E8E5DE]">
                          <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
                          <span>Correction personnalisée (IA)</span>
                        </p>
                        <AiRichResponse content={aiExplain.message} />
                        {aiExplain.lessonToReview && (
                          <Link
                            href={aiExplain.lessonToReview.href}
                            className="inline-flex items-center gap-1.5 font-bold text-[#FF5218] hover:underline pt-0.5"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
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
                        className="h-auto p-0 text-xs font-bold text-[#D94312] gap-1.5 cursor-pointer"
                      >
                        {aiExplainLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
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

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                {!evaluation ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={aiHintLoading || Boolean(aiHint)}
                      onClick={handleRequestHint}
                      className="px-4 h-11 rounded-xl border-[#D8D4CC] bg-white hover:border-[#141413] text-xs font-bold text-[#141413] gap-1.5 cursor-pointer"
                    >
                      {aiHintLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Lightbulb className="w-3.5 h-3.5 text-[#FF5218]" />
                      )}
                      <span>
                        {aiHint
                          ? 'Indice affiché'
                          : aiHintLoading
                            ? 'Réflexion…'
                            : 'Demander un indice IA'}
                      </span>
                    </Button>
                    <Button
                      type="button"
                      disabled={!selectedChoiceId}
                      onClick={handleValidate}
                      className={`px-7 h-11 rounded-xl text-sm font-bold text-white cursor-pointer ${
                        selectedChoiceId
                          ? 'bg-[#FF5218] hover:bg-[#E0430F]'
                          : 'bg-[#F89D7D] opacity-80'
                      }`}
                    >
                      Valider
                    </Button>
                  </>
                ) : (
                  <div className="w-full flex justify-end">
                    <Button
                      type="button"
                      onClick={handleNext}
                      className="px-7 h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer"
                    >
                      {currentIdx + 1 < quiz.questions.length
                        ? 'Question suivante →'
                        : 'Voir mon résultat →'}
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
