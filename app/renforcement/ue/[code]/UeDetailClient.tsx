'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { CalendarPlus, FileText, Lock, Play, Video } from 'lucide-react';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { UnchkAccessGate } from '@/components/renforcement/UnchkAccessGate';
import { CodeBlock } from '@/components/shared/CodeBlock';
import { VideoPlayer } from '@/components/shared/VideoPlayer';
import { useAppState } from '@/components/providers/AppProvider';
import { isStaffRole } from '@/lib/core/rbac';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import { formatFcfa, getRenforcementMonthlyPlan } from '@/lib/core/plans';
import {
  buildGoogleCalendarAddUrl,
  computeSessionPhase,
} from '@/lib/core/live-sessions';
import type { UeDetailPageData } from '@/lib/server/ue-page';
import { calculateCourseProgress } from '@/lib/core/xp';
import type { LiveSession } from '@/lib/core/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

function UeDetailContent({
  initialData,
}: {
  initialData: UeDetailPageData | null;
}) {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { state } = useAppState();
  const user = state?.user;
  const hasUnchkAccess = canAccessUnchk(user);

  useEffect(() => {
    if (user && !isStaffRole(user.role) && user.onboardingCompleted === false) {
      router.replace('/onboarding');
    }
  }, [user, router]);
  const learningState = useQuery(
    api.learning.getMyLearningState,
    hasUnchkAccess ? {} : 'skip'
  );

  const initialTab =
    (searchParams.get('tab') as 'cours' | 'ressources' | 'quiz' | 'prepa' | 'live') || 'cours';

  const [tab, setTab] = useState<'cours' | 'ressources' | 'quiz' | 'prepa' | 'live'>(initialTab);
  const [previewPassMode, setPreviewPassMode] = useState<'with_pass' | 'no_pass'>('with_pass');
  const [activeReplay, setActiveReplay] = useState<LiveSession | null>(null);

  const codeParam = decodeURIComponent(params.code ?? '').trim().toUpperCase();

  if (!state) {
    return (
      <div className="max-w-[1140px] mx-auto px-6 py-12 text-sm text-muted-foreground">
        Chargement…
      </div>
    );
  }

  if (!hasUnchkAccess) {
    return (
      <UnchkAccessGate
        user={state.user}
        callbackURL={`/renforcement/ue/${encodeURIComponent(codeParam)}`}
      />
    );
  }

  const ueItem =
    state?.ueDirectory.find((u) => u.code.toUpperCase() === codeParam) ??
    (initialData?.ueItem.code.toUpperCase() === codeParam ? initialData.ueItem : undefined);
  const course =
    state?.renforcementCourses.find((c) => c.ueCode?.toUpperCase() === codeParam) ??
    (initialData?.course.ueCode?.toUpperCase() === codeParam ? initialData.course : undefined);

  if (!course || !ueItem) {
    return (
      <div className="max-w-[1140px] mx-auto px-6 py-16 space-y-4">
        <h1 className="text-2xl font-extrabold text-foreground">UE introuvable</h1>
        <p className="text-sm text-muted-foreground">
          Cette unité d&apos;enseignement n&apos;existe pas ou n&apos;a pas encore de cours
          associé.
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
      </div>
    );
  }

  const renfoMonthlyPlan = getRenforcementMonthlyPlan(state?.plans);
  const canSimulatePass = isStaffRole(state?.user?.role);
  const hasAccess =
    (!canSimulatePass || previewPassMode === 'with_pass') &&
    course.accessInfo.hasPaidEntitlement;

  const ueLessonIds = course.chapters.flatMap((ch) => ch.lessons.map((l) => l.id));
  const mergedCompletedIds = Array.from(
    new Set([
      ...(state?.completedLessonIds ?? []),
      ...(learningState?.completedLessonKeys ?? []),
    ])
  );
  const ueProgress =
    state || learningState
      ? calculateCourseProgress(mergedCompletedIds, ueLessonIds)
      : (initialData?.ueProgress ?? 0);
  const ueQuiz =
    state?.quizzes.find((q) => q.courseId === course.id) ??
    state?.quizzes.find((q) => q.id.toLowerCase().includes(ueItem.code.toLowerCase())) ??
    initialData?.ueQuiz ??
    null;

  const ueResources = course.chapters.flatMap((ch) =>
    ch.lessons.flatMap((l) =>
      (l.resources ?? []).map((r) => ({
        ...r,
        lessonId: l.id,
        lessonTitle: l.title,
      }))
    )
  );

  const liveForUe = state
    ? state.liveSessions.filter((s) => s.ueCode === ueItem.code)
    : (initialData?.liveForUe ?? []);

  return (
    <div className="max-w-[1140px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Top Breadcrumb + Pass Simulation Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-1.5 min-w-0">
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
          <span className="text-foreground font-medium">{ueItem.title}</span>
        </div>

        {canSimulatePass && (
          <Tabs
            value={previewPassMode}
            onValueChange={(value) => {
              if (value === 'with_pass' || value === 'no_pass') {
                setPreviewPassMode(value);
              }
            }}
          >
            <TabsList className="inline-flex !h-9 items-center gap-1 p-1 rounded-xl bg-muted">
              <TabsTrigger
                value="with_pass"
                className="px-3 py-1 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                Avec un Pass
              </TabsTrigger>
              <TabsTrigger
                value="no_pass"
                className="px-3 py-1 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                Sans droit
              </TabsTrigger>
            </TabsList>
          </Tabs>
        )}
      </div>

      {/* Dark UE Hero Banner */}
      <Card className="relative overflow-hidden rounded-3xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
        <div
          className="hidden sm:block absolute -top-10 -right-10 w-36 h-36 rounded-full bg-[#FF5218] pointer-events-none"
          aria-hidden="true"
        />
        <CardContent className="relative z-10 p-7 sm:p-9 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-8 space-y-2.5">
            <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#FF5218]">
              {ueItem.code} · UE · {ueItem.level} {ueItem.semester} · {ueItem.credits} CRÉDITS
            </p>
            <h1 className="text-2xl sm:text-[34px] font-extrabold tracking-tight">
              {ueItem.title}
            </h1>
            <p className="text-xs text-[#A6A199]">
              {course.chapters.length} chapitres · {course.lessonCount} leçons · {course.quizCount}{' '}
              quiz · 1 examen blanc
            </p>
          </div>

          <div className="lg:col-span-4 space-y-2">
            <p className="text-xs text-[#A6A199]">Ta progression</p>
            <Progress
              value={ueProgress}
              trackClassName="h-2 bg-[#2E2C28]"
              indicatorClassName="bg-[#FF5218]"
            />
            <p className="text-2xl font-extrabold font-mono tabular-nums">{ueProgress} %</p>
          </div>
        </CardContent>
      </Card>

      {/* Paywall when Sans droit */}
      {!hasAccess && (
        <Card className="rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
          <CardContent className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <Lock className="w-5 h-5 text-[#FF5218] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-extrabold">
                  Active un Pass Renforcement pour accéder aux contenus de {ueItem.code}
                </p>
                <p className="text-xs text-[#A6A199]">
                  Le renforcement n&apos;a pas d&apos;aperçu gratuit :{' '}
                  {renfoMonthlyPlan
                    ? `dès ${formatFcfa(renfoMonthlyPlan.priceFcfa)} / mois pour tout ton semestre.`
                    : 'choisis un Pass Renforcement pour tout ton semestre.'}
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

      {/* 5 Tabs */}
      <Tabs
        value={tab}
        onValueChange={(value) => {
          if (
            value === 'cours' ||
            value === 'ressources' ||
            value === 'quiz' ||
            value === 'prepa' ||
            value === 'live'
          ) {
            setTab(value);
          }
        }}
        className="flex flex-col w-full gap-6"
      >
        <TabsList className="inline-flex flex-wrap w-fit !h-auto items-center gap-1 p-1 rounded-xl bg-muted">
          <TabsTrigger
            value="cours"
            className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
          >
            Cours
          </TabsTrigger>
          <TabsTrigger
            value="ressources"
            className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
          >
            Ressources
          </TabsTrigger>
          <TabsTrigger
            value="quiz"
            className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
          >
            Quiz
          </TabsTrigger>
          <TabsTrigger
            value="prepa"
            className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
          >
            Prépa examen
          </TabsTrigger>
          <TabsTrigger
            value="live"
            className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
          >
            Séances live
          </TabsTrigger>
        </TabsList>

        <TabsContent value="cours" className="space-y-4 mt-0">
          {course.chapters.map((ch) => {
            const firstLesson = ch.lessons[0];
            const showCode = Boolean(firstLesson?.codeSnippet);
            const chapterQuizCount = ch.lessons.filter((l) => l.type === 'Quiz').length;
            return (
              <Card
                key={ch.id}
                className="rounded-2xl border border-border ring-0 py-0 shadow-none"
              >
                <CardContent className="p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-xs font-mono font-bold text-[#FF5218] shrink-0">
                        {String(ch.order).padStart(2, '0')}
                      </span>
                      <h2 className="text-base font-extrabold text-foreground break-words">
                        {ch.title}
                      </h2>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {ch.lessons.length} leçon{ch.lessons.length > 1 ? 's' : ''}
                      {chapterQuizCount > 0 ? ` · ${chapterQuizCount} quiz` : ''}
                    </span>
                  </div>

                  {ch.description && <p className="text-sm text-[#5C5953]">{ch.description}</p>}

                  {showCode && hasAccess && (
                    <CodeBlock
                      language={firstLesson.codeLanguage ?? 'NODE.JS'}
                      code={firstLesson.codeSnippet!}
                    />
                  )}

                  {firstLesson && (
                    <Button
                      nativeButton={false}
                      render={
                        <Link
                          href={
                            hasAccess
                              ? `/cours/${course.slug}/lecons/${firstLesson.id}`
                              : '/renforcement#tarifs'
                          }
                          className="px-5 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                        />
                      }
                    >
                      Ouvrir le chapitre
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </TabsContent>

        <TabsContent value="ressources" className="mt-0">
          <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-6 space-y-4">
              <h2 className="text-base font-extrabold text-foreground">
                Guides PDF et fiches de synthèse Learnity
              </h2>
              {hasAccess ? (
                <div className="space-y-3">
                  {ueResources.length > 0 ? (
                    ueResources.map((res) => (
                      <div
                        key={`${res.lessonId}-${res.id}`}
                        className="p-4 rounded-xl border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4"
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <FileText className="w-5 h-5 text-[#FF5218] shrink-0 mt-0.5" />
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-sm font-bold text-foreground break-words">
                              {res.title}
                            </p>
                            <p className="text-xs text-muted-foreground break-words">
                              {res.fileName} · {res.size} · {res.lessonTitle}
                            </p>
                          </div>
                        </div>
                        <Button
                          nativeButton={false}
                          render={
                            <a
                              href={`/api/resources?courseId=${encodeURIComponent(course.id)}&lessonId=${encodeURIComponent(res.lessonId)}&resourceId=${encodeURIComponent(res.id)}`}
                              className="w-full sm:w-auto shrink-0 px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                            />
                          }
                        >
                          Télécharger
                        </Button>
                      </div>
                    ))
                  ) : null}
                  <div className="p-4 rounded-xl border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <FileText className="w-5 h-5 text-[#FF5218] shrink-0 mt-0.5" />
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-bold text-foreground break-words">
                          Guide de révision {ueItem.code} · {ueItem.title}
                        </p>
                        <p className="text-xs text-muted-foreground break-words">
                          Synthèse générée dynamiquement (PDF / fiche)
                        </p>
                      </div>
                    </div>
                    <Button
                      nativeButton={false}
                      render={
                        <a
                          href={`/api/resources?ueCode=${encodeURIComponent(ueItem.code)}`}
                          className="w-full sm:w-auto shrink-0 px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                        />
                      }
                    >
                      Télécharger la fiche
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Réservé aux détenteurs d&apos;un Pass Renforcement.
                </p>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="quiz" className="mt-0">
          <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-base font-extrabold text-foreground break-words">
                  {ueQuiz ? ueQuiz.title : `Quiz de révision · ${ueItem.title}`}
                </h2>
                <p className="text-xs text-muted-foreground mt-1">
                  {ueQuiz
                    ? 'Questions corrigées avec explications chapitre par chapitre.'
                    : 'Aucun quiz n’est encore associé à cette UE.'}
                </p>
              </div>
              {ueQuiz ? (
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href={hasAccess ? `/quiz/${ueQuiz.id}` : '/renforcement#tarifs'}
                      className="w-full sm:w-auto shrink-0 px-5 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
                    />
                  }
                >
                  Lancer le quiz
                </Button>
              ) : (
                <Button
                  nativeButton={false}
                  variant="outline"
                  render={
                    <Link
                      href={hasAccess ? `/renforcement/ue/${ueItem.code}/prepa` : '/renforcement#tarifs'}
                      className="w-full sm:w-auto shrink-0 px-5 h-10 rounded-xl border-input text-xs font-bold text-foreground"
                    />
                  }
                >
                  Ouvrir la prépa examen
                </Button>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="prepa" className="mt-0">
          {(() => {
            const ueFlashcardCount = (state?.flashcards ?? []).filter(
              (fc) => fc.ueCode === ueItem.code
            ).length;
            return (
              <Card className="rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
                <CardContent className="p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <h2 className="text-lg font-extrabold">
                      Examen blanc, questions probables, flashcards et check-list
                    </h2>
                    <p className="text-xs text-[#A6A199]">
                      Tout ce qu&apos;il faut pour valider {ueItem.code} dès la première session.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <Button
                      nativeButton={false}
                      variant="outline"
                      render={
                        <Link
                          href={
                            hasAccess
                              ? `/renforcement/ue/${ueItem.code}/prepa?tab=flashcards`
                              : '/renforcement#tarifs'
                          }
                          className="px-4 h-10 rounded-xl border-white/20 bg-white/10 hover:bg-white/20 text-white hover:text-white text-xs font-bold whitespace-nowrap"
                        />
                      }
                    >
                      Flashcards ({ueFlashcardCount})
                    </Button>
                    <Button
                      nativeButton={false}
                      render={
                        <Link
                          href={
                            hasAccess
                              ? `/renforcement/ue/${ueItem.code}/prepa`
                              : '/renforcement#tarifs'
                          }
                          className="px-5 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold whitespace-nowrap"
                        />
                      }
                    >
                      Ouvrir la prépa examen →
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })()}
        </TabsContent>

        <TabsContent value="live" className="mt-0">
          <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-6 space-y-4">
              <h2 className="text-base font-extrabold text-foreground">
                Séances Google Meet et replays · {ueItem.code}
              </h2>
              {liveForUe.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune séance planifiée pour cette UE.</p>
              ) : (
                <div className="space-y-3">
                  {liveForUe.map((s) => {
                    const phase = computeSessionPhase(s);
                    const calendarAddUrl = buildGoogleCalendarAddUrl(s);
                    return (
                    <div
                      key={s.id}
                      className="p-4 rounded-xl border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <Video className="w-5 h-5 text-[#FF5218] shrink-0 mt-0.5" />
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-bold text-foreground break-words">{s.title}</p>
                            {phase === 'live' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEECEE] text-[#D9383A] text-[10px] font-bold">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#D9383A] animate-pulse" />
                                En direct
                              </span>
                            )}
                            {phase === 'awaiting_replay' && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-muted text-muted-foreground text-[10px] font-bold">
                                Replay en attente
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground break-words">
                            {s.dateLabel} · {s.replayDuration ?? s.timeLabel} · {s.platform}
                          </p>
                        </div>
                      </div>
                      {hasAccess ? (
                        phase === 'replay' && s.replayUrl ? (
                          <Button
                            type="button"
                            onClick={() => setActiveReplay(s)}
                            className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Voir le replay</span>
                          </Button>
                        ) : phase === 'awaiting_replay' ? (
                          <span className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center px-3.5 h-9 rounded-xl border border-border bg-background text-xs font-semibold text-muted-foreground">
                            Replay bientôt disponible
                          </span>
                        ) : (
                          <div className="flex items-center gap-2 flex-wrap shrink-0">
                            {calendarAddUrl && phase === 'upcoming' && (
                              <Button
                                nativeButton={false}
                                variant="outline"
                                render={
                                  <a
                                    href={calendarAddUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl border-input text-xs font-bold text-foreground"
                                  />
                                }
                              >
                                <CalendarPlus className="w-3.5 h-3.5" />
                                <span>Agenda</span>
                              </Button>
                            )}
                            <Button
                              nativeButton={false}
                              render={
                                <a
                                  href={s.replayUrl ?? s.meetUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                                />
                              }
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>
                                {phase === 'replay' ? 'Voir le replay' : 'Rejoindre Google Meet'}
                              </span>
                            </Button>
                          </div>
                        )
                      ) : (
                        <Button
                          nativeButton={false}
                          render={
                            <Link
                              href="/renforcement#tarifs"
                              className="w-full sm:w-auto shrink-0 px-4 h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
                            />
                          }
                        >
                          Pass requis
                        </Button>
                      )}
                    </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <p className="text-xs text-muted-foreground">
        Learnity est indépendant de l&apos;UNCHK. Cours conçus par l&apos;équipe Learnity en
        suivant le programme.
      </p>

      <Dialog open={Boolean(activeReplay)} onOpenChange={(o) => !o && setActiveReplay(null)}>
        <DialogContent className="sm:max-w-2xl rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              {activeReplay?.title}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {activeReplay?.ueCode} · {activeReplay?.dateLabel} ({activeReplay?.timeLabel})
            </DialogDescription>
          </DialogHeader>
          {activeReplay && (
            <VideoPlayer
              videoUrl={activeReplay.replayUrl}
              title={activeReplay.title}
              duration={activeReplay.replayDuration ?? activeReplay.timeLabel}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function UeDetailPage({
  initialData,
}: {
  initialData: UeDetailPageData | null;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1">
        <Suspense fallback={<div className="p-8 text-sm">Chargement…</div>}>
          <UeDetailContent initialData={initialData} />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
