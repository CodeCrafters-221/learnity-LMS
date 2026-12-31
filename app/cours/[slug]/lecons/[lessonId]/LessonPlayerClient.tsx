'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  Code2,
  ExternalLink,
  FileText,
  Headphones,
  Lock,
  Sparkles,
} from 'lucide-react';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { LessonBlocksRenderer } from '@/components/course/LessonBlocksRenderer';
import { LessonRelatedPractice } from '@/components/course/LessonRelatedPractice';
import {
  LessonMobileProgrammeList,
  LessonSidebar,
} from '@/components/course/LessonSidebar';
import {
  LiveCoachMiniBar,
  LiveLessonFocusBar,
  LiveWhiteboardDrawer,
  type LiveSessionControls,
  type LiveSessionStatusSnapshot,
} from '@/components/live-coach';
import { useAppState } from '@/components/providers/AppProvider';
import { useLiveLessonSync } from '@/hooks/use-live-lesson-sync';
import { useIsMobile } from '@/hooks/use-mobile';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { CodeBlock } from '@/components/shared/CodeBlock';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { isLessonEligibleForBrowserIde } from '@/lib/core/lesson-workspace';
import { getPremiumAnnualPlan, getPremiumMonthlyPlan } from '@/lib/core/plans';
import { isStaffRole } from '@/lib/core/rbac';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const AiRichResponse = dynamic(
  () => import('@/components/ai/AiRichResponse').then((m) => m.AiRichResponse),
  { ssr: false }
);
const LiveCoachButton = dynamic(
  () => import('@/components/live-coach').then((m) => m.LiveCoachButton),
  { ssr: false }
);
const VideoPlayer = dynamic(
  () => import('@/components/shared/VideoPlayer').then((m) => m.VideoPlayer),
  {
    ssr: false,
    loading: () => <div className="aspect-video w-full rounded-2xl bg-muted animate-pulse" />,
  }
);
const LessonInlineExerciseCard = dynamic(
  () =>
    import('@/components/course/LessonInlineExerciseCard').then(
      (m) => m.LessonInlineExerciseCard
    ),
  { ssr: false }
);
const LessonResourcesTab = dynamic(
  () =>
    import('@/components/course/LessonResourcesTab').then(
      (m) => m.LessonResourcesTab
    ),
  { ssr: false }
);
const LessonQuestionsTab = dynamic(
  () =>
    import('@/components/course/LessonQuestionsTab').then(
      (m) => m.LessonQuestionsTab
    ),
  { ssr: false }
);

export default function LessonPlayerPage() {
  const params = useParams<{ slug: string; lessonId: string }>();
  const router = useRouter();
  const { state, refreshState } = useAppState();
  const learningState = useQuery(
    api.learning.getMyLearningState,
    state?.user ? {} : 'skip'
  );
  const markLessonMutation = useMutation(
    api.learning.markLessonComplete
  ).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.learning.getMyLearningState, {});
    if (current) {
      store.setQuery(api.learning.getMyLearningState, {}, {
        ...current,
        completedLessonKeys: current.completedLessonKeys.includes(args.lessonKey)
          ? current.completedLessonKeys
          : [...current.completedLessonKeys, args.lessonKey],
      });
    }
  });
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
  const markExerciseMutation = useMutation(
    api.learning.markExerciseComplete
  ).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.learning.getMyLearningState, {});
    if (current) {
      store.setQuery(api.learning.getMyLearningState, {}, {
        ...current,
        completedExerciseKeys: current.completedExerciseKeys.includes(args.lessonKey)
          ? current.completedExerciseKeys
          : [...current.completedExerciseKeys, args.lessonKey],
      });
    }
  });

  const [tab, setTab] = useState<'resume' | 'ressources' | 'questions' | 'programme'>('resume');
  const [showLiveCoach, setShowLiveCoach] = useState(false);
  const [liveCoachMounted, setLiveCoachMounted] = useState(false);
  const [liveCoachActive, setLiveCoachActive] = useState(false);
  const [liveStatus, setLiveStatus] = useState<LiveSessionStatusSnapshot | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const liveControlsRef = useRef<LiveSessionControls | null>(null);
  const isMobile = useIsMobile();

  const liveSync = useLiveLessonSync({
    active: liveCoachActive,
    onEnsureLessonTabVisible: () => setTab('resume'),
  });

  const handleLiveSessionStateChange = (active: boolean) => {
    setLiveCoachActive((prev) => {
      if (active && !prev && isMobile) {
        setShowLiveCoach(false);
      }
      return active;
    });
  };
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

  useEffect(() => {
    lessonEnteredAtRef.current = Date.now();
    lastSavedScrollPctRef.current = 0;
    setTab('resume');
    setFeedbackMsg('');
  }, [routeKey]);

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
      }).catch(() => {});
    }
  }, [effectCourseSlug, effectLessonId, effectIsUnlocked, state?.user, recordLessonVisitMutation]);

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
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (maxScroll > 200) {
        window.scrollTo({ top: Math.round((targetPct / 100) * maxScroll), behavior: 'smooth' });
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [effectCourseSlug, effectLessonId, effectIsUnlocked, savedCourseVisit]);

  useEffect(() => {
    if (!state?.user || !effectCourseSlug || !effectLessonId || !effectIsUnlocked) return;
    let throttleTimer: number | null = null;
    const saveScroll = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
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

  const isCourseUnavailable = course.status === 'Bientôt' || course.isAvailable === false;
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

  const completedInCourse = flatLessons.filter((l) => completedLessonIds.includes(l.id)).length;
  const courseProgressPercent =
    flatLessons.length > 0 ? Math.round((completedInCourse / flatLessons.length) * 100) : 0;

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

  const lessonQuestions = state.lessonQuestions.filter((q) => q.lessonId === currentLesson.id);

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
      void markLessonMutation({
        lessonKey: currentLesson.id,
        courseSlug: course.slug,
      }).catch(() => {});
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

  const lockedCount = flatLessons.filter(
    (l) => !((l as unknown as { unlocked?: boolean }).unlocked ?? l.previewRank === 1)
  ).length;

  return (
    <div className="min-h-screen bg-background flex flex-col">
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
                value={Math.max(12, courseProgressPercent)}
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
              <Link
                href="/tableau-de-bord"
                aria-label="Tableau de bord"
                className="hidden sm:block"
              >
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
        <LessonSidebar
          course={course}
          currentLessonId={currentLesson.id}
          completedLessonIds={completedLessonIds}
          lockedCount={lockedCount}
        />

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

                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setShowLiveCoach((prev) => {
                        const next = !prev;
                        if (next) setLiveCoachMounted(true);
                        return next;
                      });
                    }}
                    className={`px-4 h-10 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      showLiveCoach || liveCoachActive
                        ? 'border-[#FF5218] bg-[#FF5218]/10 text-[#FF5218] hover:bg-[#FF5218]/15'
                        : 'border-input bg-white hover:border-[#FF5218] text-foreground'
                    }`}
                  >
                    <Headphones className="w-3.5 h-3.5 text-[#FF5218]" />
                    {liveCoachActive && (
                      <span
                        className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"
                        aria-label="Session vocale active"
                      />
                    )}
                    <span>{liveCoachActive && !showLiveCoach ? 'Coach Vocal (actif)' : 'Coach Vocal Live'}</span>
                  </Button>
                </div>

                {liveCoachMounted && (
                  <div
                    aria-hidden={!showLiveCoach}
                    className={
                      showLiveCoach
                        ? 'rounded-2xl border border-[#FF5218]/30 bg-card p-4 space-y-3'
                        : 'hidden'
                    }
                  >
                    <div className="space-y-0.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
                        Accompagnement en direct · Exclusivité Learnity
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Ne reste plus seul face à une vidéo : pose tes questions à voix haute ou partage ton écran, ton Coach Vocal voit cette leçon et t’aide en temps réel.
                      </p>
                    </div>

                    {state.user ? (
                      <LiveCoachButton
                        context={{
                          surface: 'tutor',
                          courseId: course.id,
                          lessonId: currentLesson.id,
                          title: `${course.title} · ${currentLesson.title}`,
                        }}
                        controlsRef={liveControlsRef}
                        onLiveStatusChange={setLiveStatus}
                        onSessionStateChange={handleLiveSessionStateChange}
                        onVisualToolCall={liveSync.handleVisualToolCall}
                        onToolCallCancellation={liveSync.handleToolCallCancellation}
                        onBargeIn={liveSync.handleBargeIn}
                      />
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 text-xs">
                        <span className="text-muted-foreground">
                          Connecte-toi pour activer le Coach Vocal Live sur cette leçon.
                        </span>
                        <Button
                          nativeButton={false}
                          size="sm"
                          render={
                            <Link
                              href={`/connexion?redirect=${encodeURIComponent(
                                `/cours/${course.slug}/lecons/${currentLesson.id}`
                              )}`}
                              className="h-8 px-3 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
                            />
                          }
                        >
                          Se connecter
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {feedbackMsg && (
                  <p className="text-xs font-semibold text-[#1D9A56]">{feedbackMsg}</p>
                )}
              </div>

              <LiveLessonFocusBar
                activeFocus={liveSync.activeFocus}
                isAutoFollow={liveSync.isAutoFollow}
                whiteboardCount={liveSync.whiteboardItems.length}
                whiteboardOpen={liveSync.whiteboardOpen}
                onResumeAutoFollow={liveSync.resumeAutoFollow}
                onClearFocus={liveSync.clearFocus}
                onToggleWhiteboard={() =>
                  liveSync.setWhiteboardOpen(!liveSync.whiteboardOpen)
                }
              />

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
                    <div
                      data-section-id="lesson-summary"
                      data-section-label="Résumé de la leçon"
                      className="scroll-mt-28 rounded-xl p-2 -mx-2 transition-all duration-300"
                    >
                      <p className="text-sm sm:text-base text-[#3D3B37] leading-relaxed">
                        {currentLesson.summary}
                      </p>
                    </div>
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
                      <div
                        data-section-id="lesson-content"
                        data-section-label="Contenu du cours"
                        className="scroll-mt-28 rounded-2xl bg-white border border-border p-5 sm:p-7 transition-all duration-300"
                      >
                        <AiRichResponse
                          content={currentLesson.contentMarkdown}
                          sectionIdPrefix="lesson-md"
                        />
                      </div>
                    )
                  )}

                  {currentLesson.codeSnippet && (
                    <div
                      data-section-id="lesson-code-snippet"
                      data-section-label={`Exemple de code (${currentLesson.codeLanguage ?? 'Code'})`}
                      className="scroll-mt-28 space-y-2 rounded-2xl transition-all duration-300"
                    >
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
                    <Card
                      data-section-id="lesson-key-takeaway"
                      data-section-label="À retenir"
                      className="scroll-mt-28 rounded-2xl bg-muted border border-border ring-0 py-0 shadow-none transition-all duration-300"
                    >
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
                    <div
                      data-section-id="lesson-exercise"
                      data-section-label="Exercice pratique"
                      className="scroll-mt-28 rounded-2xl transition-all duration-300"
                    >
                      <LessonInlineExerciseCard
                        key={currentLesson.id}
                        course={course}
                        lesson={currentLesson}
                        showCodingLab={showCodingLab}
                        isExerciseDone={isExerciseDone}
                        onCompleteExercise={handleCompleteExercise}
                      />
                    </div>
                  )}

                  <LessonRelatedPractice
                    courseSlug={course.slug}
                    contextualExercises={contextualExercises}
                    unlockedProjects={unlockedProjects}
                    linkedExercisesCount={linkedExercises.length}
                    linkedProjectsCount={linkedProjects.length}
                  />

                  <div ref={bottomSentinelRef} className="h-1 w-full" aria-hidden="true" />
                </TabsContent>

                <TabsContent value="ressources" className="space-y-4 mt-0">
                  {tab === 'ressources' && (
                    <LessonResourcesTab
                      courseId={course.id}
                      canDownloadResources={course.accessInfo.canDownloadResources}
                      lesson={currentLesson}
                      premiumMonthlyPlan={premiumMonthlyPlan}
                      premiumRefPlan={premiumRefPlan}
                    />
                  )}
                </TabsContent>

                <TabsContent value="questions" className="space-y-5 mt-0">
                  {tab === 'questions' && (
                    <LessonQuestionsTab
                      lessonId={currentLesson.id}
                      questions={lessonQuestions}
                    />
                  )}
                </TabsContent>

                <TabsContent value="programme" className="space-y-2.5 mt-0">
                  <LessonMobileProgrammeList
                    courseSlug={course.slug}
                    flatLessons={flatLessons}
                    currentLessonId={currentLesson.id}
                    completedLessonIds={completedLessonIds}
                  />
                </TabsContent>
              </Tabs>
            </>
          )}
        </main>
      </div>

      {isUnlocked && (
        <>
          <LiveWhiteboardDrawer
            open={liveSync.whiteboardOpen}
            items={liveSync.whiteboardItems}
            activeItemId={liveSync.activeWhiteboardId}
            onSelectItem={liveSync.setActiveWhiteboardId}
            onClose={() => liveSync.setWhiteboardOpen(false)}
            onClear={liveSync.clearWhiteboard}
          />

          <LiveCoachMiniBar
            visible={liveCoachActive && !showLiveCoach}
            status={liveStatus}
            whiteboardCount={liveSync.whiteboardItems.length}
            onToggleMic={() => liveControlsRef.current?.toggleMic()}
            onToggleLanguage={() => {
              const currentLang = (liveStatus?.language ?? 'fr').toLowerCase();
              const nextLang = currentLang.startsWith('en') ? 'fr' : 'en';
              liveControlsRef.current?.switchLanguage?.(nextLang);
            }}
            onOpenWhiteboard={() => liveSync.setWhiteboardOpen(true)}
            onExpand={() => setShowLiveCoach(true)}
            onEndSession={() => liveControlsRef.current?.endSession()}
          />
        </>
      )}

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
