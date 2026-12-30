'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  Code2,
  Download,
  ExternalLink,
  FileText,
  FolderGit2,
  Loader2,
  Lock,
  Play,
  Sparkles,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { LessonBlocksRenderer } from '@/components/course/LessonBlocksRenderer';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { CodeBlock } from '@/components/shared/CodeBlock';
import { ThemeToggle } from '@/components/shared/ThemeToggle';

const AiRichResponse = dynamic(
  () => import('@/components/ai/AiRichResponse').then((m) => m.AiRichResponse),
  { ssr: false }
);
const ExerciseIllustration = dynamic(
  () => import('@/components/shared/ExerciseIllustration').then((m) => m.ExerciseIllustration),
  { ssr: false }
);
const VideoPlayer = dynamic(
  () => import('@/components/shared/VideoPlayer').then((m) => m.VideoPlayer),
  {
    ssr: false,
    loading: () => (
      <div className="aspect-video w-full rounded-2xl bg-muted animate-pulse" />
    ),
  }
);
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useAppState } from '@/components/providers/AppProvider';
import { isLessonEligibleForBrowserIde } from '@/lib/core/lesson-workspace';
import {
  formatFcfa,
  getPlanMonthlyPrice,
  getPremiumAnnualPlan,
  getPremiumMonthlyPlan,
} from '@/lib/core/plans';
import { isStaffRole } from '@/lib/core/rbac';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';

export default function LessonPlayerPage() {
  const params = useParams<{ slug: string; lessonId: string }>();
  const router = useRouter();
  const { state, refreshState } = useAppState();
  const learningState = useQuery(
    api.learning.getMyLearningState,
    state?.user ? {} : 'skip'
  );
  const markLessonMutation = useMutation(api.learning.markLessonComplete).withOptimisticUpdate(
    (store, args) => {
      const current = store.getQuery(api.learning.getMyLearningState, {});
      if (current) {
        store.setQuery(api.learning.getMyLearningState, {}, {
          ...current,
          completedLessonKeys: current.completedLessonKeys.includes(args.lessonKey)
            ? current.completedLessonKeys
            : [...current.completedLessonKeys, args.lessonKey],
        });
      }
    }
  );
  const unmarkLessonMutation = useMutation(
    api.learning.unmarkLessonComplete
  ).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.learning.getMyLearningState, {});
    if (current) {
      store.setQuery(api.learning.getMyLearningState, {}, {
        ...current,
        completedLessonKeys: current.completedLessonKeys.filter(
          (k) => k !== args.lessonKey
        ),
      });
    }
  });
  const recordLessonVisitMutation = useMutation(api.learning.recordLessonVisit);
  const markExerciseMutation = useMutation(api.learning.markExerciseComplete).withOptimisticUpdate(
    (store, args) => {
      const current = store.getQuery(api.learning.getMyLearningState, {});
      if (current) {
        store.setQuery(api.learning.getMyLearningState, {}, {
          ...current,
          completedExerciseKeys: current.completedExerciseKeys.includes(args.lessonKey)
            ? current.completedExerciseKeys
            : [...current.completedExerciseKeys, args.lessonKey],
        });
      }
    }
  );
  const askQuestionMutation = useMutation(api.learning.askLessonQuestion);

  const [tab, setTab] = useState<'resume' | 'ressources' | 'questions' | 'programme'>('resume');
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [questionText, setQuestionText] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [aiExerciseFeedback, setAiExerciseFeedback] = useState<string | null>(null);
  const [aiExerciseLoading, setAiExerciseLoading] = useState(false);
  const [resyncDoneKey, setResyncDoneKey] = useState<string | null>(null);
  const resyncStartedKeyRef = useRef<string | null>(null);
  const bottomSentinelRef = useRef<HTMLDivElement | null>(null);
  const manuallyUnmarkedRef = useRef<Set<string>>(new Set());
  const autoCompletedRef = useRef<Set<string>>(new Set());
  const lessonEnteredAtRef = useRef<number>(Date.now());
  const visitedRouteRef = useRef<string | null>(null);
  const restoredScrollRouteRef = useRef<string | null>(null);
  const lastSavedScrollPctRef = useRef<number>(0);

  const routeKey = `${params.slug}:${params.lessonId}`;
  const allCourses = state ? [...state.courses, ...state.renforcementCourses] : [];
  const matchedCourse = allCourses.find((c) => c.slug === params.slug || c.id === params.slug);
  const matchedCourseLessons = matchedCourse
    ? matchedCourse.chapters.flatMap((ch) => ch.lessons)
    : [];
  const resolvedLessonForEffects =
    matchedCourseLessons.find((l) => l.id === params.lessonId) ??
    (params.lessonId === 'start' ? matchedCourseLessons[0] : undefined);
  const effectCourseSlug = matchedCourse?.slug ?? null;
  const effectLessonId = resolvedLessonForEffects?.id ?? null;
  const effectLessonType = resolvedLessonForEffects?.type ?? null;
  const effectIsUnlocked = resolvedLessonForEffects
    ? ((resolvedLessonForEffects as unknown as { unlocked?: boolean }).unlocked ??
        resolvedLessonForEffects.previewRank === 1)
    : false;
  const effectCompletedIds =
    learningState?.completedLessonKeys ?? state?.completedLessonIds ?? [];
  const effectIsCompleted = effectLessonId
    ? effectCompletedIds.includes(effectLessonId)
    : false;
  const savedCourseVisit = effectCourseSlug
    ? (learningState?.lastLessonsByCourse?.[effectCourseSlug] ??
        state?.lastLessonsByCourse?.[effectCourseSlug])
    : undefined;
  const isLessonMissing =
    Boolean(state) &&
    (!matchedCourse ||
      (params.lessonId !== 'start' &&
        !matchedCourseLessons.some((l) => l.id === params.lessonId)));

  useEffect(() => {
    if (!isLessonMissing || resyncStartedKeyRef.current === routeKey) return;
    resyncStartedKeyRef.current = routeKey;
    let active = true;
    void refreshState({ force: true }).finally(() => {
      if (active) setResyncDoneKey(routeKey);
    });
    return () => {
      active = false;
    };
  }, [isLessonMissing, routeKey, refreshState]);

  // Reset per-lesson transient UI state when navigating between lessons
  useEffect(() => {
    lessonEnteredAtRef.current = Date.now();
    lastSavedScrollPctRef.current = 0;
    setTab('resume');
    setShowHint(false);
    setShowSolution(false);
    setFeedbackMsg('');
    setAiExerciseFeedback(null);
  }, [routeKey]);

  // Persist last visited lesson (Convex + localStorage fallback) for "Resume where left off"
  useEffect(() => {
    if (!effectCourseSlug || !effectLessonId || !effectIsUnlocked) return;
    const visitKey = `${effectCourseSlug}:${effectLessonId}`;
    if (visitedRouteRef.current === visitKey) return;
    visitedRouteRef.current = visitKey;

    try {
      window.localStorage.setItem(
        `learnity_last_lesson:${effectCourseSlug}`,
        JSON.stringify({ lessonKey: effectLessonId, updatedAt: Date.now() })
      );
    } catch {
      // ignore storage quota errors
    }

    if (state?.user) {
      void recordLessonVisitMutation({
        courseSlug: effectCourseSlug,
        lessonKey: effectLessonId,
      }).catch(() => {
        // non-blocking resume tracking
      });
    }
  }, [effectCourseSlug, effectLessonId, effectIsUnlocked, state?.user, recordLessonVisitMutation]);

  // Restore saved scroll position when returning to the exact lesson the learner left off on
  useEffect(() => {
    if (!effectCourseSlug || !effectLessonId || !effectIsUnlocked) return;
    const restoreKey = `${effectCourseSlug}:${effectLessonId}`;
    if (restoredScrollRouteRef.current === restoreKey) return;
    if (
      !savedCourseVisit ||
      savedCourseVisit.lessonKey !== effectLessonId ||
      !savedCourseVisit.scrollPercent ||
      savedCourseVisit.scrollPercent < 8 ||
      savedCourseVisit.scrollPercent >= 96
    ) {
      return;
    }
    restoredScrollRouteRef.current = restoreKey;
    const targetPct = savedCourseVisit.scrollPercent;
    const timer = window.setTimeout(() => {
      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      if (maxScroll > 200) {
        window.scrollTo({
          top: Math.round((targetPct / 100) * maxScroll),
          behavior: 'smooth',
        });
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [effectCourseSlug, effectLessonId, effectIsUnlocked, savedCourseVisit]);

  // Throttled scroll progress persistence so learners return to the exact spot
  useEffect(() => {
    if (!state?.user || !effectCourseSlug || !effectLessonId || !effectIsUnlocked) return;
    let throttleTimer: number | null = null;
    const saveScroll = () => {
      const maxScroll = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight
      );
      const pct = Math.min(100, Math.max(0, Math.round((window.scrollY / maxScroll) * 100)));
      if (Math.abs(pct - lastSavedScrollPctRef.current) < 10) return;
      lastSavedScrollPctRef.current = pct;
      void recordLessonVisitMutation({
        courseSlug: effectCourseSlug,
        lessonKey: effectLessonId,
        scrollPercent: pct,
      }).catch(() => {});
    };
    const onScroll = () => {
      if (throttleTimer !== null) return;
      throttleTimer = window.setTimeout(() => {
        throttleTimer = null;
        saveScroll();
      }, 2500);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (throttleTimer !== null) window.clearTimeout(throttleTimer);
    };
  }, [state?.user, effectCourseSlug, effectLessonId, effectIsUnlocked, recordLessonVisitMutation]);

  // Auto-mark lesson as completed when scrolling to the bottom of the content
  useEffect(() => {
    if (
      !state?.user ||
      !effectCourseSlug ||
      !effectLessonId ||
      !effectIsUnlocked ||
      effectIsCompleted ||
      effectLessonType === 'Quiz' ||
      tab !== 'resume'
    ) {
      return;
    }
    const sentinel = bottomSentinelRef.current;
    if (!sentinel) return;

    let dwellTimer: number | null = null;
    const MIN_DWELL_MS = 3500;

    const triggerAutoComplete = () => {
      if (
        manuallyUnmarkedRef.current.has(effectLessonId) ||
        autoCompletedRef.current.has(effectLessonId)
      ) {
        return;
      }
      autoCompletedRef.current.add(effectLessonId);
      void markLessonMutation({
        lessonKey: effectLessonId,
        courseSlug: effectCourseSlug,
      })
        .then((data) => {
          const msg =
            data.xpAdded > 0
              ? `Leçon terminée automatiquement (+${data.xpAdded} XP) !`
              : 'Leçon marquée comme terminée.';
          setFeedbackMsg(msg);
          toast.success(msg, {
            action: {
              label: 'Annuler',
              onClick: () => {
                manuallyUnmarkedRef.current.add(effectLessonId);
                setFeedbackMsg('');
                void unmarkLessonMutation({ lessonKey: effectLessonId }).catch(() => {});
              },
            },
          });
        })
        .catch(() => {
          autoCompletedRef.current.delete(effectLessonId);
        });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting) {
          const elapsed = Date.now() - lessonEnteredAtRef.current;
          const remaining = Math.max(0, MIN_DWELL_MS - elapsed);
          if (remaining === 0) {
            triggerAutoComplete();
          } else if (dwellTimer === null) {
            dwellTimer = window.setTimeout(() => {
              dwellTimer = null;
              triggerAutoComplete();
            }, remaining);
          }
        } else if (dwellTimer !== null) {
          window.clearTimeout(dwellTimer);
          dwellTimer = null;
        }
      },
      { threshold: 0.1 }
    );

    observer.observe(sentinel);
    return () => {
      observer.disconnect();
      if (dwellTimer !== null) window.clearTimeout(dwellTimer);
    };
  }, [
    state?.user,
    effectCourseSlug,
    effectLessonId,
    effectIsUnlocked,
    effectIsCompleted,
    effectLessonType,
    tab,
    markLessonMutation,
    unmarkLessonMutation,
  ]);

  if (!state || (isLessonMissing && resyncDoneKey !== routeKey)) {
    return (
      <div
        className="min-h-screen bg-background p-6 sm:p-10 space-y-6 animate-pulse max-w-[1200px] mx-auto"
        role="status"
        aria-label="Chargement de la leçon"
      >
        <div className="h-8 w-64 rounded-xl bg-secondary" />
        <div className="aspect-video w-full rounded-2xl bg-secondary" />
        <div className="h-32 rounded-2xl bg-white border border-border" />
      </div>
    );
  }

  const course = matchedCourse;
  const premiumMonthlyPlan = getPremiumMonthlyPlan(state.plans);
  const premiumAnnualPlan = getPremiumAnnualPlan(state.plans);
  const premiumRefPlan = premiumAnnualPlan ?? premiumMonthlyPlan;

  if (!course) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <Card className="max-w-md w-full rounded-2xl border border-border ring-0 py-0 shadow-none">
          <CardContent className="p-8 text-center space-y-4">
            <h1 className="text-xl font-extrabold text-foreground">Formation introuvable</h1>
            <p className="text-xs text-muted-foreground">
              Ce cours n&apos;existe pas ou n&apos;est pas encore publié.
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

  const isCourseUnavailable =
    course.status === 'Bientôt' || course.isAvailable === false;
  if (isCourseUnavailable && !isStaffRole(state.user?.role)) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <Card className="max-w-md w-full rounded-3xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
          <CardContent className="p-8 sm:p-10 text-center space-y-4">
            <Lock className="w-10 h-10 text-[#FF5218] mx-auto" />
            <h1 className="text-xl font-extrabold">
              {course.status === 'Bientôt'
                ? 'Cours bientôt disponible'
                : 'Cours temporairement indisponible'}
            </h1>
            <p className="text-sm text-[#A6A199]">
              {course.status === 'Bientôt'
                ? 'Cette formation est en préparation. Les leçons ouvriront dès sa mise en ligne.'
                : 'L’accès à cette formation est actuellement suspendu.'}
            </p>
            <Button
              nativeButton={false}
              render={
                <Link
                  href={`/cours/${course.slug}`}
                  className="px-5 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
                />
              }
            >
              Retour à la fiche du cours
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const flatLessons = course.chapters.flatMap((ch) =>
    ch.lessons.map((l) => ({ ...l, chapterTitle: ch.title, chapterOrder: ch.order }))
  );

  const matchedIndex = flatLessons.findIndex((l) => l.id === params.lessonId);
  const currentLesson =
    matchedIndex >= 0
      ? flatLessons[matchedIndex]
      : params.lessonId === 'start'
        ? flatLessons[0]
        : undefined;
  const currentIndex = matchedIndex >= 0 ? matchedIndex : 0;

  if (flatLessons.length === 0 || !currentLesson) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <Card className="max-w-md w-full rounded-2xl border border-border ring-0 py-0 shadow-none">
          <CardContent className="p-8 text-center space-y-4">
            <h1 className="text-xl font-extrabold text-foreground">
              {flatLessons.length === 0 ? 'Leçons à venir' : 'Leçon introuvable'}
            </h1>
            <p className="text-xs text-muted-foreground">
              {flatLessons.length === 0
                ? 'Le contenu vidéo de ce cours est en cours de publication.'
                : 'Cette leçon n’appartient pas au programme de cette formation.'}
            </p>
            <div className="flex flex-wrap justify-center gap-2.5">
              {flatLessons[0] && (
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href={`/cours/${course.slug}/lecons/${flatLessons[0].id}`}
                      className="px-4 h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
                    />
                  }
                >
                  Commencer le cours
                </Button>
              )}
              <Button
                nativeButton={false}
                variant="outline"
                render={
                  <Link
                    href={`/cours/${course.slug}`}
                    className="px-4 h-9 rounded-xl border-input text-xs font-bold text-foreground"
                  />
                }
              >
                Voir le programme
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const nextLesson = flatLessons[currentIndex + 1] ?? null;

  const completedLessonIds = learningState?.completedLessonKeys ?? state.completedLessonIds;
  const completedExerciseIds = learningState?.completedExerciseKeys ?? state.completedExerciseIds;
  const isCompleted = completedLessonIds.includes(currentLesson.id);
  const isExerciseDone = completedExerciseIds.includes(currentLesson.id);
  const isUnlocked =
    (currentLesson as unknown as { unlocked?: boolean }).unlocked ??
    currentLesson.previewRank === 1;

  const showCodingLab = isLessonEligibleForBrowserIde(course, currentLesson);

  const completedInCourse = flatLessons.filter((l) =>
    completedLessonIds.includes(l.id)
  ).length;
  const courseProgressPercent =
    flatLessons.length > 0
      ? Math.round((completedInCourse / flatLessons.length) * 100)
      : 0;

  const linkedExercises = (state.codingExercises ?? []).filter(
    (e) => e.courseSlug === course.slug
  );
  const linkedProjects = (state.guidedProjects ?? []).filter(
    (p) => p.courseSlug === course.slug
  );

  const contextualExercises = linkedExercises.filter((ex) => {
    if (ex.lessonId) return ex.lessonId === currentLesson.id;
    if (ex.chapterId) return ex.chapterId === currentLesson.chapterId;
    return courseProgressPercent >= (ex.unlockAfterPercent ?? 30);
  });

  const unlockedProjects = linkedProjects.filter((proj) => {
    if (proj.lessonId) return proj.lessonId === currentLesson.id;
    if (proj.chapterId) {
      return (
        proj.chapterId === currentLesson.chapterId &&
        courseProgressPercent >= (proj.unlockAfterPercent ?? 50)
      );
    }
    return courseProgressPercent >= (proj.unlockAfterPercent ?? 70);
  });

  const upcomingExercisesCount = Math.max(
    0,
    linkedExercises.length - contextualExercises.length
  );
  const upcomingProjectsCount = Math.max(
    0,
    linkedProjects.length - unlockedProjects.length
  );

  const upcomingParts: string[] = [];
  if (upcomingExercisesCount > 0) {
    upcomingParts.push(
      `${upcomingExercisesCount} exercice${upcomingExercisesCount > 1 ? 's' : ''}`
    );
  }
  if (upcomingProjectsCount > 0) {
    upcomingParts.push(
      `${upcomingProjectsCount} projet${upcomingProjectsCount > 1 ? 's' : ''}`
    );
  }

  const lessonQuestions = state.lessonQuestions.filter(
    (q) => q.lessonId === currentLesson.id
  );

  const handleToggleComplete = async () => {
    if (isCompleted) {
      try {
        manuallyUnmarkedRef.current.add(currentLesson.id);
        await unmarkLessonMutation({ lessonKey: currentLesson.id });
        setFeedbackMsg('');
        toast.info('Validation de la leçon retirée.');
      } catch {
        toast.error('Connecte-toi pour modifier ta progression.');
      }
      return;
    }

    try {
      manuallyUnmarkedRef.current.delete(currentLesson.id);
      const data = await markLessonMutation({
        lessonKey: currentLesson.id,
        courseSlug: course.slug,
      });
      const msg =
        data.xpAdded > 0
          ? `Leçon terminée (+${data.xpAdded} XP) !`
          : 'Leçon marquée comme terminée.';
      setFeedbackMsg(msg);
      toast.success(msg);
    } catch {
      toast.error('Connecte-toi pour valider cette leçon.');
    }
  };

  const nextLessonHref = nextLesson
    ? nextLesson.type === 'Quiz' && nextLesson.quizId
      ? `/quiz/${nextLesson.quizId}`
      : `/cours/${course.slug}/lecons/${nextLesson.id}`
    : null;

  const handleGoNextLesson = async () => {
    if (!nextLessonHref) return;
    if (isUnlocked && !isCompleted) {
      // Fire-and-forget: l'update optimiste marque la leçon comme terminée
      // immédiatement, la navigation n'attend pas l'ack serveur.
      void markLessonMutation({
        lessonKey: currentLesson.id,
        courseSlug: course.slug,
      }).catch(() => {
        // La complétion sera retentée au prochain passage sur la leçon.
      });
    }
    router.push(nextLessonHref);
  };

  const handleCompleteExercise = async () => {
    try {
      const data = await markExerciseMutation({
        lessonKey: currentLesson.id,
        courseSlug: course.slug,
      });
      toast.success(
        data.xpAdded > 0
          ? `Exercice marqué comme fait (+${data.xpAdded} XP) !`
          : 'Exercice marqué comme fait.'
      );
    } catch {
      toast.error('Connecte-toi pour valider cet exercice.');
    }
  };

  const handleExerciseAi = async (action: 'hint' | 'explain') => {
    setAiExerciseLoading(true);
    try {
      const res = await fetch('/api/ai/quiz-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scope: 'exercise',
          action,
          courseId: course.id,
          lessonId: currentLesson.id,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error ?? "Assistant IA indisponible pour cet exercice.");
        return;
      }
      setAiExerciseFeedback(data.message);
    } finally {
      setAiExerciseLoading(false);
    }
  };

  const handleAskQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionText.trim()) return;
    try {
      await askQuestionMutation({
        lessonKey: currentLesson.id,
        content: questionText.trim(),
      });
      setQuestionText('');
      toast.success('Question envoyée à l’équipe Learnity.');
    } catch {
      toast.error('Connecte-toi pour envoyer une question.');
    }
  };

  const lockedCount = flatLessons.filter(
    (l) => !((l as unknown as { unlocked?: boolean }).unlocked ?? l.previewRank === 1)
  ).length;

  const progressRatio =
    flatLessons.length > 0 ? Math.round((completedInCourse / flatLessons.length) * 100) : 0;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top Player Bar */}
      <header className="sticky top-0 z-30 bg-background/95 backdrop-blur-md border-b border-border min-h-14 sm:min-h-16 px-3 sm:px-6 pt-[env(safe-area-inset-top)] flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2.5 sm:gap-4 min-w-0 flex-1">
          <div className="hidden md:block">
            <BrandLogo href={`/cours/${course.slug}`} />
          </div>
          <Button
            nativeButton={false}
            variant="outline"
            size="icon"
            render={
              <Link
                href={
                  course.kind === 'reinforcement'
                    ? `/renforcement/ue/${course.ueCode}`
                    : `/cours/${course.slug}`
                }
                aria-label="Retour au cours"
                className="md:hidden w-10 h-10 rounded-xl border-border bg-white shrink-0"
              />
            }
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>

          <div className="min-w-0 flex-1 flex items-center gap-3 sm:gap-4">
            <Link
              href={`/cours/${course.slug}`}
              className="text-xs sm:text-sm font-bold text-foreground hover:text-[#FF5218] truncate block max-w-full sm:max-w-xs"
            >
              {course.title}
            </Link>
            <div className="hidden sm:flex items-center gap-2.5 shrink-0">
              <Progress
                value={Math.max(12, progressRatio)}
                className="w-28"
                trackClassName="h-1.5 bg-secondary"
                indicatorClassName="bg-[#FF5218]"
              />
              <span className="text-xs font-mono text-muted-foreground tabular-nums">
                {completedInCourse} / {flatLessons.length}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <ThemeToggle />
          {isUnlocked && showCodingLab && (
            <Button
              nativeButton={false}
              size="sm"
              variant="outline"
              render={
                <Link
                  href={`/cours/${course.slug}/lecons/${currentLesson.id}/exercice`}
                  className="hidden sm:inline-flex h-9 px-3 rounded-xl text-xs font-bold items-center gap-1.5 bg-white border-input text-foreground hover:border-[#FF5218]"
                />
              }
            >
              <Code2 className="w-3.5 h-3.5 text-[#FF5218]" />
              <span>Pratiquer dans le Lab</span>
              <ExternalLink className="w-3 h-3 text-muted-foreground" />
            </Button>
          )}
          {state.user ? (
            <>
              <Badge
                variant="secondary"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-[#FFEFE8] text-[#D94312] text-[11px] sm:text-xs font-bold tabular-nums h-auto"
              >
                <span className="w-2 h-2 rounded-full bg-[#FF5218]" aria-hidden="true" />
                {state.totalXp.toLocaleString('fr-FR')} XP
              </Badge>
              <Link href="/tableau-de-bord" aria-label="Tableau de bord" className="hidden sm:block">
                <Avatar className="w-8 h-8">
                  <AvatarFallback
                    style={{ backgroundColor: state.user.avatarColor ?? '#141413' }}
                    className="text-white text-xs font-bold"
                  >
                    {state.user.initials}
                  </AvatarFallback>
                </Avatar>
              </Link>
            </>
          ) : (
            <>
              <Button
                nativeButton={false}
                variant="ghost"
                size="sm"
                render={
                  <Link
                    href="/connexion"
                    className="text-xs font-semibold text-foreground hover:text-[#FF5218] px-2.5 h-8"
                  />
                }
              >
                Connexion
              </Button>
              <Button
                nativeButton={false}
                size="sm"
                render={
                  <Link
                    href="/inscription"
                    className="px-3.5 h-8 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                  />
                }
              >
                S&apos;inscrire
              </Button>
            </>
          )}
        </div>
      </header>

      <div className="flex-1 flex relative">
        {/* Left Sidebar Curriculum */}
        <aside className="hidden lg:flex w-[275px] shrink-0 flex-col justify-between border-r border-border bg-background p-5 sticky top-16 h-[calc(100dvh-4rem)] overflow-y-auto no-scrollbar">
          <div className="space-y-6">
            {course.chapters.map((ch) => (
              <div key={ch.id} className="space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-2">
                  {String(ch.order).padStart(2, '0')} · {ch.title}
                </p>
                <div className="space-y-1">
                  {ch.lessons.map((lesson) => {
                    const active = lesson.id === currentLesson.id;
                    const done = completedLessonIds.includes(lesson.id);
                    const unlocked =
                      (lesson as unknown as { unlocked?: boolean }).unlocked ??
                      lesson.previewRank === 1;
                    const isQuiz = lesson.type === 'Quiz';

                    const href =
                      isQuiz && lesson.quizId
                        ? `/quiz/${lesson.quizId}`
                        : `/cours/${course.slug}/lecons/${lesson.id}`;

                    return (
                      <Link
                        key={lesson.id}
                        href={href}
                        className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs transition-colors ${
                          active
                            ? 'bg-[#FFEFE8] text-foreground font-bold'
                            : unlocked
                              ? 'text-[#3D3B37] hover:bg-muted'
                              : 'text-[#8D8982] hover:bg-muted'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                              done
                                ? 'bg-[#1D9A56] text-white'
                                : active
                                  ? 'bg-[#FF5218] text-white'
                                  : isQuiz
                                    ? 'border border-input text-muted-foreground'
                                    : unlocked
                                      ? 'border border-[#BDB8AF] text-muted-foreground'
                                      : 'bg-muted text-[#8D8982]'
                            }`}
                          >
                            {done ? (
                              <Check className="w-3 h-3" />
                            ) : active ? (
                              <Play className="w-2.5 h-2.5 fill-current" />
                            ) : isQuiz ? (
                              '?'
                            ) : !unlocked ? (
                              <Lock className="w-2.5 h-2.5" />
                            ) : (
                              ''
                            )}
                          </span>
                          <span className="truncate">{lesson.title}</span>
                        </span>

                        {!unlocked && (
                          <Badge
                            variant="secondary"
                            className="px-1.5 py-0.5 rounded bg-muted text-[9px] font-bold text-muted-foreground shrink-0 h-auto"
                          >
                            Premium
                          </Badge>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {lockedCount > 0 && (
            <Card className="mt-6 rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
              <CardContent className="p-4 space-y-3">
                <p className="text-xs font-bold leading-snug">
                  Débloque les {lockedCount} leçons suivantes
                </p>
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href={
                        course.kind === 'reinforcement'
                          ? '/renforcement#tarifs'
                          : '/paiement?plan=premium_monthly'
                      }
                      className="w-full h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
                    />
                  }
                >
                  Passer Premium
                </Button>
              </CardContent>
            </Card>
          )}
        </aside>

        {/* Main Lesson Column */}
        <main className="flex-1 min-w-0 max-w-[820px] mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 pb-28 lg:pb-12">
          {!isUnlocked ? (
            <Card className="rounded-3xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
              <CardContent className="p-8 sm:p-12 text-center space-y-4">
                <Lock className="w-10 h-10 text-[#FF5218] mx-auto" />
                <h1 className="text-2xl font-extrabold">{currentLesson.title}</h1>
                <p className="text-sm text-[#A6A199] max-w-md mx-auto">
                  {course.kind === 'reinforcement'
                    ? "Cette leçon fait partie du Renforcement UNCHK. Active un Pass Renforcement pour accéder aux cours, PDF et examens blancs."
                    : 'Cette leçon est réservée aux membres Premium ou aux acheteurs de ce cours.'}
                </p>
                <div className="flex flex-wrap justify-center gap-3 pt-2">
                  <Button
                    nativeButton={false}
                    render={
                      <Link
                        href={
                          course.kind === 'reinforcement'
                            ? '/renforcement#tarifs'
                            : '/paiement?plan=premium_monthly'
                        }
                        className="px-6 h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-sm font-bold"
                      />
                    }
                  >
                    {course.kind === 'reinforcement'
                      ? 'Voir les offres Renforcement'
                      : 'Passer Premium'}
                  </Button>
                  {!state.user && (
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
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Video Player or Text Lesson Header */}
              {currentLesson.type === 'Vidéo' && (
                <VideoPlayer
                  videoUrl={currentLesson.videoUrl}
                  title={currentLesson.title}
                  fallbackHeadline={currentLesson.videoHeadline ?? course.technology}
                  duration={currentLesson.duration}
                  isCompleted={isCompleted}
                  initialTimeSec={
                    savedCourseVisit?.lessonKey === currentLesson.id
                      ? savedCourseVisit.videoTimeSec
                      : undefined
                  }
                  onProgressTime={(sec) => {
                    if (!state.user) return;
                    void recordLessonVisitMutation({
                      courseSlug: course.slug,
                      lessonKey: currentLesson.id,
                      videoTimeSec: sec,
                    }).catch(() => {});
                  }}
                  onEnded={() => {
                    if (
                      !state.user ||
                      isCompleted ||
                      manuallyUnmarkedRef.current.has(currentLesson.id)
                    ) {
                      return;
                    }
                    autoCompletedRef.current.add(currentLesson.id);
                    void markLessonMutation({
                      lessonKey: currentLesson.id,
                      courseSlug: course.slug,
                    })
                      .then((data) => {
                        const msg =
                          data.xpAdded > 0
                            ? `Vidéo terminée (+${data.xpAdded} XP) !`
                            : 'Leçon marquée comme terminée.';
                        setFeedbackMsg(msg);
                        toast.success(msg);
                      })
                      .catch(() => {});
                  }}
                />
              )}

              {currentLesson.type === 'Texte' && (
                <div className="rounded-2xl bg-[#141413] text-white p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 border border-[#262522]">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-[#262522] border border-[#35332F] flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5 text-[#FF5218]" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge className="bg-[#FF5218] text-white text-[10px] font-bold px-2 py-0.5 rounded-md border-0">
                          Leçon écrite
                        </Badge>
                        <span className="text-xs text-[#A6A199]">
                          {course.technology} · Lecture ~ {currentLesson.duration}
                        </span>
                      </div>
                      <p className="text-xs text-[#D5D1C8] truncate">
                        {currentLesson.chapterTitle}
                      </p>
                    </div>
                  </div>
                  {isCompleted && (
                    <Badge className="bg-[#1D9A56]/20 text-[#4ADE80] border border-[#1D9A56]/40 text-xs font-bold">
                      ✓ Terminée
                    </Badge>
                  )}
                </div>
              )}

              {/* Lesson Title & Action Buttons */}
              <div className="space-y-4">
                <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
                  LEÇON {currentIndex + 1} · CHAPITRE {currentLesson.chapterOrder}
                </p>
                <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-foreground">
                  {currentLesson.title}
                </h1>

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleToggleComplete}
                    title={
                      isCompleted
                        ? 'Cliquer pour retirer la validation'
                        : 'Marquer cette leçon comme terminée'
                    }
                    className={`group px-4 h-10 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                      isCompleted
                        ? 'bg-[#EAF7EF] border-[#28A766] text-[#1D9A56] hover:bg-[#FEECEE] hover:border-[#D9383A] hover:text-[#D9383A]'
                        : 'bg-white border-input text-foreground hover:border-[#141413] hover:bg-white'
                    }`}
                  >
                    {isCompleted && <Check className="w-4 h-4" />}
                    {isCompleted ? (
                      <>
                        <span className="group-hover:hidden">Terminée</span>
                        <span className="hidden group-hover:inline">Retirer la validation</span>
                      </>
                    ) : (
                      <span>Marquer comme terminée</span>
                    )}
                  </Button>

                  {nextLesson && (
                    <Button
                      type="button"
                      onClick={handleGoNextLesson}
                      className="px-5 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-70"
                    >
                      <span>Leçon suivante →</span>
                    </Button>
                  )}

                  {showCodingLab && (
                    <Button
                      nativeButton={false}
                      variant="outline"
                      render={
                        <Link
                          href={`/cours/${course.slug}/lecons/${currentLesson.id}/exercice`}
                          className="px-4 h-10 rounded-xl border-input bg-white hover:border-[#FF5218] text-xs sm:text-sm font-bold text-foreground inline-flex items-center gap-1.5"
                        />
                      }
                    >
                      <Code2 className="w-4 h-4 text-[#FF5218]" />
                      <span>Pratiquer dans le Lab</span>
                      <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
                    </Button>
                  )}

                  <Button
                    nativeButton={false}
                    variant="outline"
                    render={
                      <Link
                        href={`/tuteur-ia?courseId=${encodeURIComponent(
                          course.id
                        )}&lessonId=${encodeURIComponent(currentLesson.id)}`}
                        className="px-4 h-10 rounded-xl border-input bg-white hover:border-[#FF5218] text-xs sm:text-sm font-bold text-foreground inline-flex items-center gap-1.5"
                      />
                    }
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
                    <span>Tuteur IA</span>
                  </Button>
                </div>
                {feedbackMsg && (
                  <p className="text-xs font-semibold text-[#1D9A56]">{feedbackMsg}</p>
                )}
              </div>

              {/* Tabs */}
              <Tabs
                value={tab}
                onValueChange={(value) => {
                  if (
                    value === 'resume' ||
                    value === 'ressources' ||
                    value === 'questions' ||
                    value === 'programme'
                  ) {
                    setTab(value);
                  }
                }}
                className="flex flex-col w-full gap-6"
              >
                <TabsList
                  variant="line"
                  className="w-full max-w-full justify-start border-b border-border rounded-none bg-transparent p-0 gap-4 sm:gap-6 h-auto overflow-x-auto no-scrollbar"
                >
                  <TabsTrigger
                    value="resume"
                    className="min-h-[44px] py-2.5 px-0 rounded-none text-[13px] sm:text-sm font-bold text-muted-foreground data-active:text-[#141413] after:bg-[#FF5218] flex-none shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    {currentLesson.type === 'Texte' ? 'Contenu du cours' : 'Résumé'}
                  </TabsTrigger>
                  <TabsTrigger
                    value="ressources"
                    className="min-h-[44px] py-2.5 px-0 rounded-none text-[13px] sm:text-sm font-bold text-muted-foreground data-active:text-[#141413] after:bg-[#FF5218] flex-none shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    Ressources
                  </TabsTrigger>
                  <TabsTrigger
                    value="questions"
                    className="min-h-[44px] py-2.5 px-0 rounded-none text-[13px] sm:text-sm font-bold text-muted-foreground data-active:text-[#141413] after:bg-[#FF5218] flex-none shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    Questions
                  </TabsTrigger>
                  <TabsTrigger
                    value="programme"
                    className="lg:hidden min-h-[44px] py-2.5 px-0 rounded-none text-[13px] sm:text-sm font-bold text-muted-foreground data-active:text-[#141413] after:bg-[#FF5218] flex-none shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    Programme
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="resume" className="space-y-6 mt-0">
                  {currentLesson.summary && (
                    <p className="text-sm sm:text-base text-[#3D3B37] leading-relaxed">
                      {currentLesson.summary}
                    </p>
                  )}

                  {currentLesson.contentBlocks && currentLesson.contentBlocks.length > 0 ? (
                    <LessonBlocksRenderer
                      blocks={currentLesson.contentBlocks}
                      lessonId={currentLesson.id}
                      exerciseHref={
                        showCodingLab
                          ? `/cours/${course.slug}/lecons/${currentLesson.id}/exercice`
                          : undefined
                      }
                    />
                  ) : (
                    currentLesson.contentMarkdown && (
                      <div className="rounded-2xl bg-white border border-border p-5 sm:p-7">
                        <AiRichResponse content={currentLesson.contentMarkdown} />
                      </div>
                    )
                  )}

                  {currentLesson.codeSnippet && (
                    <div className="space-y-2">
                      {showCodingLab && (
                        <div className="flex items-center justify-end gap-1.5">
                          <Link
                            href={`/cours/${course.slug}/lecons/${currentLesson.id}/exercice`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-background hover:bg-[#141413] border border-border hover:border-[#141413] text-foreground hover:text-white text-[11px] font-bold transition-colors"
                          >
                            <Code2 className="w-3.5 h-3.5 text-[#FF5218]" />
                            <span>Essayer dans le Lab</span>
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                      )}
                      <CodeBlock
                        language={currentLesson.codeLanguage ?? 'Code'}
                        code={currentLesson.codeSnippet}
                      />
                    </div>
                  )}

                  {currentLesson.keyTakeaway && (
                    <Card className="rounded-2xl bg-muted border border-border ring-0 py-0 shadow-none">
                      <CardContent className="p-5 space-y-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
                          À RETENIR
                        </p>
                        <p className="text-sm text-foreground leading-relaxed">
                          {currentLesson.keyTakeaway}
                        </p>
                      </CardContent>
                    </Card>
                  )}

                  {currentLesson.exercise && (
                    <Card className="rounded-2xl bg-white border border-[#141413] ring-0 py-0 shadow-none">
                      <CardContent className="p-6 space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
                            EXERCICE
                          </p>
                          {isExerciseDone && (
                            <Badge
                              variant="secondary"
                              className="bg-[#EAF7EF] text-[#1D9A56] text-xs font-bold rounded"
                            >
                              ✓ Fait (+20 XP)
                            </Badge>
                          )}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
                          <div className="md:col-span-7 space-y-3">
                            <p className="text-sm text-foreground font-medium leading-relaxed">
                              {currentLesson.exercise.prompt}
                            </p>
                            {showCodingLab && (
                              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                                <Button
                                  nativeButton={false}
                                  render={
                                    <Link
                                      href={`/cours/${course.slug}/lecons/${currentLesson.id}/exercice`}
                                      className="px-4 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2"
                                    />
                                  }
                                >
                                  <Code2 className="w-3.5 h-3.5" />
                                  <span>Pratiquer dans le Lab</span>
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            )}
                          </div>
                          <div className="md:col-span-5">
                            {showCodingLab ? (
                              <Link
                                href={`/cours/${course.slug}/lecons/${currentLesson.id}/exercice`}
                                className="block hover:opacity-95 transition-opacity"
                                aria-label="Ouvrir l'atelier de code de l'exercice"
                              >
                                <ExerciseIllustration technology={course.technology} compact />
                              </Link>
                            ) : (
                              <ExerciseIllustration technology={course.technology} compact />
                            )}
                          </div>
                        </div>

                        <div className="space-y-3 pt-1">
                          <div className="flex flex-wrap items-center gap-4">
                            <Button
                              type="button"
                              variant="link"
                              onClick={() => setShowHint((v) => !v)}
                              className="h-auto p-0 text-xs font-bold text-[#D94312] cursor-pointer"
                            >
                              {showHint ? "Masquer l'indice" : "Voir l'indice"}
                            </Button>
                            <Button
                              type="button"
                              variant="link"
                              disabled={aiExerciseLoading}
                              onClick={() => handleExerciseAi('hint')}
                              className="h-auto p-0 text-xs font-bold text-foreground hover:text-[#FF5218] inline-flex items-center gap-1 cursor-pointer"
                            >
                              {aiExerciseLoading ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Sparkles className="w-3 h-3 text-[#FF5218]" />
                              )}
                              <span>Indice IA</span>
                            </Button>
                          </div>

                          {showHint && (
                            <p className="text-xs text-[#5C5953] bg-background p-3 rounded-xl border border-border">
                              {currentLesson.exercise.hint}
                            </p>
                          )}

                          {aiExerciseFeedback && (
                            <div className="bg-[#FFF9F0] p-4 rounded-2xl border border-[#F3D7B6] space-y-2.5">
                              <p className="text-xs font-extrabold text-foreground flex items-center gap-1.5 pb-1.5 border-b border-[#F3D7B6]/70">
                                <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
                                <span>Tuteur IA sur cette leçon</span>
                              </p>
                              <AiRichResponse content={aiExerciseFeedback} />
                            </div>
                          )}

                          <div>
                            <Button
                              type="button"
                              variant="link"
                              onClick={() => setShowSolution((v) => !v)}
                              className="h-auto p-0 text-xs font-bold text-[#D94312] cursor-pointer"
                            >
                              {showSolution ? 'Masquer la correction' : 'Voir la correction'}
                            </Button>
                            {showSolution && (
                              <div className="mt-2 space-y-3">
                                <CodeBlock
                                  language={currentLesson.codeLanguage ?? 'Code'}
                                  code={currentLesson.exercise.solutionCode}
                                />
                                <div className="flex flex-wrap items-center gap-2.5">
                                  {!isExerciseDone && (
                                    <Button
                                      type="button"
                                      onClick={handleCompleteExercise}
                                      className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                                    >
                                      Marquer l&apos;exercice comme fait
                                    </Button>
                                  )}
                                  <Button
                                    type="button"
                                    variant="outline"
                                    disabled={aiExerciseLoading}
                                    onClick={() => handleExerciseAi('explain')}
                                    className="px-3.5 h-9 rounded-xl border-input text-xs font-bold text-foreground gap-1.5 cursor-pointer"
                                  >
                                    <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
                                    <span>Expliquer la solution (IA)</span>
                                  </Button>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  )}

                  {(contextualExercises.length > 0 || unlockedProjects.length > 0) ? (
                    <Card className="rounded-2xl bg-white border border-border ring-0 py-0 shadow-none">
                      <CardContent className="p-5 sm:p-6 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
                              Mise en pratique
                            </p>
                            <h3 className="text-base font-extrabold text-foreground">
                              {contextualExercises.length > 0 && unlockedProjects.length > 0
                                ? 'Exercices de cette leçon & Projets débloqués'
                                : contextualExercises.length > 0
                                  ? contextualExercises.length > 1
                                    ? 'Exercices liés à cette leçon'
                                    : 'Exercice lié à cette leçon'
                                  : unlockedProjects.length > 1
                                    ? 'Projets débloqués pour ce cours'
                                    : 'Projet débloqué pour ce cours'}
                            </h3>
                          </div>
                          <Link
                            href={`/cours/${course.slug}`}
                            className="text-xs font-semibold text-muted-foreground hover:text-foreground"
                          >
                            Voir la fiche du cours →
                          </Link>
                        </div>

                        <div
                          className={`grid grid-cols-1 gap-2.5 ${
                            contextualExercises.length + unlockedProjects.length > 1
                              ? 'sm:grid-cols-2'
                              : ''
                          }`}
                        >
                          {contextualExercises.map((ex) => (
                            <Link
                              key={ex.id}
                              href={`/pratique/${ex.slug}`}
                              className="group rounded-xl border border-border hover:border-[#FF5218] bg-background px-3.5 py-3 flex items-center justify-between gap-3 transition-colors"
                            >
                              <div className="min-w-0">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5218] inline-flex items-center gap-1">
                                  <Code2 className="w-3 h-3" />
                                  Exercice · +{ex.xpReward} XP
                                </p>
                                <p className="text-xs font-bold text-foreground truncate group-hover:text-[#FF5218]">
                                  {ex.title}
                                </p>
                              </div>
                              <ArrowRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-[#FF5218] shrink-0" />
                            </Link>
                          ))}

                          {unlockedProjects.map((proj) => (
                            <Link
                              key={proj.id}
                              href={`/projets/${proj.slug}`}
                              className="group rounded-xl border border-border hover:border-[#141413] bg-white px-3.5 py-3 flex items-center justify-between gap-3 transition-colors"
                            >
                              <div className="min-w-0">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-foreground inline-flex items-center gap-1">
                                  <FolderGit2 className="w-3 h-3 text-[#FF5218]" />
                                  Projet · +{proj.xpReward} XP
                                </p>
                                <p className="text-xs font-bold text-foreground truncate group-hover:text-[#FF5218]">
                                  {proj.title}
                                </p>
                              </div>
                              <ArrowRight className="w-3.5 h-3.5 text-muted-foreground group-hover:text-[#141413] shrink-0" />
                            </Link>
                          ))}
                        </div>

                        {upcomingParts.length > 0 && (
                          <p className="text-xs text-muted-foreground">
                            La suite ({upcomingParts.join(' et ')}) se débloquera progressivement au fil du cours.
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  ) : (
                    (linkedExercises.length > 0 || linkedProjects.length > 0) && (
                      <div className="rounded-xl border border-border bg-background px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-muted-foreground">
                          <span className="font-semibold text-foreground">
                            Mise en pratique progressive :
                          </span>{' '}
                          {upcomingParts.join(' et ')} se débloqueront au fil de ta progression.
                        </p>
                        <Link
                          href={`/cours/${course.slug}`}
                          className="text-xs font-semibold text-muted-foreground hover:text-foreground shrink-0"
                        >
                          Voir le programme →
                        </Link>
                      </div>
                    )
                  )}

                  {/* Sentinel for automatic completion on scroll-to-bottom */}
                  <div ref={bottomSentinelRef} className="h-1 w-full" aria-hidden="true" />
                </TabsContent>

                <TabsContent value="ressources" className="space-y-4 mt-0">
                  {!course.accessInfo.canDownloadResources ? (
                    <Card className="rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
                      <CardContent className="p-6 space-y-3">
                        <p className="text-sm font-bold">
                          Les supports PDF et le code source sont inclus dans Premium
                        </p>
                        <p className="text-xs text-[#A6A199]">
                          {premiumRefPlan
                            ? `Débloque tous les PDF, fiches mémo et archives .zip dès ${formatFcfa(getPlanMonthlyPrice(premiumRefPlan))} / mois.`
                            : 'Débloque tous les PDF, fiches mémo et archives .zip avec Premium.'}
                        </p>
                        <Button
                          nativeButton={false}
                          render={
                            <Link
                              href={`/paiement?plan=${premiumMonthlyPlan?.id ?? 'premium_monthly'}`}
                              className="px-4 h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
                            />
                          }
                        >
                          Passer Premium
                        </Button>
                      </CardContent>
                    </Card>
                  ) : (currentLesson.resources ?? []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Aucun fichier complémentaire pour cette leçon.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {(currentLesson.resources ?? []).map((res) => (
                        <Card
                          key={res.id}
                          className="rounded-2xl border border-border ring-0 py-0 shadow-none"
                        >
                          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                            <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                              <span className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center text-foreground shrink-0">
                                <FileText className="w-4 h-4" />
                              </span>
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-sm font-bold text-foreground break-words">
                                    {res.title}
                                  </p>
                                  <Badge
                                    variant="secondary"
                                    className="px-1.5 py-0.5 rounded bg-[#FFEFE8] text-[#D94312] text-[10px] font-bold uppercase h-auto shrink-0"
                                  >
                                    {res.type === 'code' ? 'CODE' : res.type}
                                  </Badge>
                                </div>
                                <p className="text-xs text-muted-foreground break-words">
                                  {res.fileName} · {res.size}
                                </p>
                              </div>
                            </div>
                            <Button
                              nativeButton={false}
                              variant="outline"
                              render={
                                <a
                                  href={`/api/resources?courseId=${encodeURIComponent(
                                    course.id
                                  )}&lessonId=${encodeURIComponent(
                                    currentLesson.id
                                  )}&resourceId=${encodeURIComponent(res.id)}`}
                                  className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 h-9 rounded-xl border-input hover:border-[#141413] hover:bg-white text-xs font-bold text-foreground"
                                />
                              }
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Télécharger</span>
                            </Button>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="questions" className="space-y-5 mt-0">
                  <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
                    <CardContent className="p-5">
                      <form onSubmit={handleAskQuestion} className="space-y-3">
                        <Label htmlFor="lesson-q" className="text-sm font-bold text-foreground">
                          Poser une question sur cette leçon
                        </Label>
                        <Textarea
                          id="lesson-q"
                          rows={2}
                          value={questionText}
                          onChange={(e) => setQuestionText(e.target.value)}
                          placeholder="Décris ce qui te bloque..."
                          className="p-3 rounded-xl border-input bg-white text-sm"
                        />
                        <Button
                          type="submit"
                          className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                        >
                          Envoyer ma question
                        </Button>
                      </form>
                    </CardContent>
                  </Card>

                  <div className="space-y-3">
                    {lessonQuestions.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        Aucune question pour le moment sur cette leçon.
                      </p>
                    ) : (
                      lessonQuestions.map((q) => (
                        <Card
                          key={q.id}
                          className="rounded-2xl border border-border ring-0 py-0 shadow-none"
                        >
                          <CardContent className="p-5 space-y-3">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                              <span className="font-bold text-foreground">{q.author}</span>
                              <span>{q.date}</span>
                            </div>
                            <p className="text-sm text-foreground">{q.content}</p>
                            {q.replies.map((rep) => (
                              <div
                                key={rep.id}
                                className="rounded-xl bg-background border border-border p-3.5 space-y-1"
                              >
                                <p className="text-xs font-bold text-[#FF5218]">{rep.author}</p>
                                <p className="text-xs text-[#3D3B37]">{rep.content}</p>
                              </div>
                            ))}
                          </CardContent>
                        </Card>
                      ))
                    )}
                  </div>
                </TabsContent>

                <TabsContent value="programme" className="space-y-2.5 mt-0">
                  {flatLessons.map((l) => {
                    const active = l.id === currentLesson.id;
                    const done = completedLessonIds.includes(l.id);
                    const unlocked =
                      (l as unknown as { unlocked?: boolean }).unlocked ?? l.previewRank === 1;
                    const isQuiz = l.type === 'Quiz';
                    const href =
                      isQuiz && l.quizId
                        ? `/quiz/${l.quizId}`
                        : `/cours/${course.slug}/lecons/${l.id}`;

                    return (
                      <Link
                        key={l.id}
                        href={href}
                        className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border text-xs transition-colors ${
                          active
                            ? 'bg-[#FFEFE8] border-[#FF5218] text-foreground font-bold'
                            : 'bg-white border-border font-semibold hover:border-[#141413]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                              done
                                ? 'bg-[#1D9A56] text-white'
                                : active
                                  ? 'bg-[#FF5218] text-white'
                                  : isQuiz
                                    ? 'border border-input text-muted-foreground'
                                    : !unlocked
                                      ? 'bg-muted text-[#8D8982]'
                                      : 'border border-[#BDB8AF] text-muted-foreground'
                            }`}
                          >
                            {done ? (
                              <Check className="w-3 h-3" />
                            ) : active ? (
                              <Play className="w-2.5 h-2.5 fill-current" />
                            ) : isQuiz ? (
                              '?'
                            ) : !unlocked ? (
                              <Lock className="w-2.5 h-2.5" />
                            ) : (
                              ''
                            )}
                          </span>
                          <span className="truncate">{l.title}</span>
                        </span>
                        <span className="text-muted-foreground shrink-0">{l.duration}</span>
                      </Link>
                    );
                  })}
                </TabsContent>
              </Tabs>
            </>
          )}
        </main>
      </div>

      {/* Mobile Sticky Bottom Action Bar */}
      {isUnlocked && (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-background/95 backdrop-blur-md border-t border-border px-3 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleToggleComplete}
            className={`h-10 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
              isCompleted
                ? 'bg-[#EAF7EF] border-[#28A766] text-[#1D9A56]'
                : 'bg-white border-input text-foreground'
            }`}
          >
            <Check className="w-4 h-4" />
            <span>{isCompleted ? 'Terminée' : 'Terminer'}</span>
          </Button>

          {showCodingLab && (
            <Button
              nativeButton={false}
              variant="outline"
              render={
                <Link
                  href={`/cours/${course.slug}/lecons/${currentLesson.id}/exercice`}
                  className="h-10 px-3 rounded-xl border-input bg-white text-xs font-bold text-foreground inline-flex items-center gap-1.5 shrink-0"
                />
              }
            >
              <Code2 className="w-4 h-4 text-[#FF5218]" />
              <span>Lab</span>
            </Button>
          )}

          {nextLesson && (
            <Button
              type="button"
              onClick={handleGoNextLesson}
              className="flex-1 h-10 px-4 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer min-w-0"
            >
              <span className="truncate">Leçon suivante</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
