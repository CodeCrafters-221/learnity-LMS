'use client';

import { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Loader2, MailCheck, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { isNextImageOptimizable } from '@/lib/core/image-url';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { LearnerShell } from '@/components/layout/LearnerShell';
import { GamificationDashboardHub } from '@/components/gamification/GamificationDashboardHub';
import { useAppState } from '@/components/providers/AppProvider';
import { authClient } from '@/lib/auth-client';
import { canAccessUnchk, isPendingUnchkVerification } from '@/lib/core/unchk-access';
import { calculateCourseProgress } from '@/lib/core/xp';
import { getContrastTextColor } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { isDarkHexColor, normalizeHexColor } from '@/components/shared/CourseArtwork';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

export default function TableauDeBordPage() {
  const { state } = useAppState();
  const [courseFilter, setCourseFilter] = useState<'en_cours' | 'termines' | 'tous'>('en_cours');
  const [resendingVerification, setResendingVerification] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);

  const user = state?.user;
  const showUnchk = canAccessUnchk(user);
  const pendingUnchk = isPendingUnchkVerification(user);

  const handleResendVerification = async () => {
    if (!user?.email || resendingVerification) return;
    setResendingVerification(true);
    try {
      const res = await authClient.sendVerificationEmail({
        email: user.email,
        callbackURL: '/tableau-de-bord?verified=1',
      });
      if (res && typeof res === 'object' && 'error' in res && res.error) {
        const message =
          typeof res.error === 'object' && res.error !== null && 'message' in res.error
            ? String((res.error as { message?: unknown }).message ?? '')
            : '';
        toast.error(message || "Impossible d'envoyer l'e-mail de confirmation.");
        return;
      }
      setVerificationSent(true);
      toast.success(`E-mail de confirmation renvoyé à ${user.email}.`);
    } catch {
      toast.error("Impossible d'envoyer l'e-mail de confirmation pour le moment.");
    } finally {
      setResendingVerification(false);
    }
  };
  const firstName = user?.name.split(' ')[0] ?? 'Apprenant';
  const avatarColor = user?.avatarColor || '#141413';
  const bannerTextColor = getContrastTextColor(avatarColor);
  const bannerIsLightText = bannerTextColor === '#FFFFFF';
  const initials = user?.initials ?? firstName.slice(0, 2).toUpperCase();
  const totalXp = state?.totalXp ?? 0;
  const subStatus = state?.trainingSubStatus;
  const completedIds = state?.completedLessonIds ?? [];
  const lastLessonsByCourse = state?.lastLessonsByCourse ?? {};
  const favIds = state?.favoriteCourseIds ?? [];
  const lifetimeIds = (state?.entitlements ?? [])
    .filter((e) => e.scope === 'course' && e.active && e.courseId)
    .map((e) => e.courseId!);

  const allPublished = (state?.courses ?? []).filter((c) => c.status === 'Publié');
  const progressByCourseId: Record<string, number> = {};
  for (const c of allPublished) {
    const lessonIds = c.chapters.flatMap((ch) => ch.lessons.map((l) => l.id));
    progressByCourseId[c.id] = calculateCourseProgress(completedIds, lessonIds);
  }

  const myCourses = allPublished.filter(
    (c) =>
      (progressByCourseId[c.id] ?? 0) > 0 ||
      Boolean(lastLessonsByCourse[c.slug]) ||
      favIds.includes(c.id) ||
      lifetimeIds.includes(c.id)
  );

  const filteredMyCourses = myCourses.filter((c) => {
    const pct = progressByCourseId[c.id] ?? 0;
    if (courseFilter === 'en_cours') return pct < 100;
    if (courseFilter === 'termines') return pct === 100;
    return true;
  });

  // Dynamic resume target: most recently visited active course & exact last lesson
  const mostRecentlyVisitedCourse = [...myCourses]
    .filter((c) => Boolean(lastLessonsByCourse[c.slug]) && (progressByCourseId[c.id] ?? 0) < 100)
    .sort(
      (a, b) =>
        (lastLessonsByCourse[b.slug]?.updatedAt ?? 0) -
        (lastLessonsByCourse[a.slug]?.updatedAt ?? 0)
    )[0];

  const resumeCourse =
    mostRecentlyVisitedCourse ??
    myCourses.find((c) => {
      const pct = progressByCourseId[c.id] ?? 0;
      return pct > 0 && pct < 100;
    }) ??
    myCourses[0];
  const resumeLessons = resumeCourse?.chapters.flatMap((ch) => ch.lessons) ?? [];
  const savedResumeKey = resumeCourse ? lastLessonsByCourse[resumeCourse.slug]?.lessonKey : undefined;
  const resumeNextLesson =
    (savedResumeKey ? resumeLessons.find((l) => l.id === savedResumeKey) : undefined) ??
    resumeLessons.find((l) => !completedIds.includes(l.id)) ??
    resumeLessons[0];
  const resumePct = resumeCourse ? (progressByCourseId[resumeCourse.id] ?? 0) : 0;
  const hasResumeActivity = Boolean(savedResumeKey) || resumePct > 0;

  const userSemester = user?.academic.semester ?? 'S5';
  const userLevel = user?.academic.level ?? 'L3';
  const ues = (state?.ueDirectory ?? []).filter(
    (u) => u.level === userLevel && u.semester === userSemester
  );
  const nextLive = state?.liveSessions.find((s) => s.status === 'upcoming');
  const completedLessonsTotal = completedIds.length;
  const passedQuizzesCount = (state?.quizAttempts ?? []).filter((a) => a.passed).length;
  const activeCoursesCount = myCourses.filter(
    (c) => (progressByCourseId[c.id] ?? 0) < 100
  ).length;

  // Dynamic weekly leaderboard (live Convex query, never static demo peers)
  const liveLeaderboard = useQuery(api.gamification.getLeaderboard, { period: 'weekly' });
  const currentUserId = user?.id ?? null;
  const leaderboard =
    liveLeaderboard !== undefined
      ? liveLeaderboard.map((row) => ({
          userId: row.userId,
          userName: row.userName,
          name: row.userName,
          initials: row.initials,
          avatarColor: row.avatarColor,
          xp: row.xp,
          rank: row.rank,
          streakDays: row.streakDays,
          completedCoursesCount: row.completedCoursesCount,
          badgeCount: row.badgeCount,
          isCurrentUser: currentUserId !== null && row.userId === currentUserId,
        }))
      : [];
  const currentUserEntry = leaderboard.find((r) => r.isCurrentUser);
  const nextHigherEntry =
    currentUserEntry && currentUserEntry.rank > 1
      ? leaderboard.find((r) => r.rank === currentUserEntry.rank - 1)
      : null;
  const xpGapToNext = nextHigherEntry && currentUserEntry
    ? Math.max(0, nextHigherEntry.xp - currentUserEntry.xp + 1)
    : 0;

  return (
    <LearnerShell>
      <div className="space-y-6">
        {/* Top Greeting Row */}
        <div
          className="rounded-2xl px-5 py-5 sm:px-6 sm:py-6 flex flex-wrap items-center justify-between gap-4 transition-colors duration-300"
          style={{ backgroundColor: avatarColor, color: bannerTextColor }}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <Avatar
              className={`w-11 h-11 sm:w-12 sm:h-12 border shrink-0 ${
                bannerIsLightText ? 'border-white/25' : 'border-black/15'
              }`}
            >
              {user?.avatarUrl && (
                <AvatarImage
                  src={user.avatarUrl}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                />
              )}
              <AvatarFallback
                className={`font-extrabold text-sm sm:text-base ${
                  bannerIsLightText ? 'bg-white/20 text-white' : 'bg-black/10 text-foreground'
                }`}
              >
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight truncate">
                Bonjour {firstName}
              </h1>
              <p
                className={`text-xs sm:text-sm mt-0.5 truncate ${
                  bannerIsLightText ? 'text-white/85' : 'text-[#141413]/85'
                }`}
              >
                Objectif : {user?.goal?.toLowerCase() ?? 'explorer la tech'}
              </p>
            </div>
          </div>

          <Badge
            variant="secondary"
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-extrabold tabular-nums h-auto shrink-0 ${
              bannerIsLightText
                ? 'bg-white/15 border border-white/25 text-white'
                : 'bg-black/10 border border-black/15 text-foreground'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${bannerIsLightText ? 'bg-white' : 'bg-[#141413]'}`}
              aria-hidden="true"
            />
            {totalXp.toLocaleString('fr-FR')} XP
          </Badge>
        </div>

        {/* Pending UNCHK Email Verification Banner */}
        {pendingUnchk && user && (
          <Card className="rounded-2xl bg-[#FFFBEB] border border-[#FCD34D] ring-0 py-0 shadow-none">
            <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shrink-0 mt-0.5">
                  <MailCheck className="w-4 h-4" />
                </div>
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-extrabold text-foreground">
                    Confirme ton adresse @unchk.edu.sn
                  </p>
                  <p className="text-xs text-[#78350F] leading-relaxed">
                    Clique sur le lien envoyé à{' '}
                    <span className="font-mono font-semibold">{user.email}</span> pour activer ton
                    espace privé Renforcement UNCHK.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                disabled={resendingVerification}
                onClick={() => void handleResendVerification()}
                className="px-4 h-10 rounded-xl bg-[#B45309] hover:bg-[#92400E] text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                {resendingVerification ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    Envoi…
                  </>
                ) : verificationSent ? (
                  'E-mail renvoyé ✓'
                ) : (
                  "Renvoyer l'e-mail"
                )}
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Expiration J-3 / Grace Banner */}
        {(subStatus?.needsReminderJ3 || subStatus?.inGraceBanner) && (
          <Card className="rounded-2xl bg-[#FFF6F2] border border-[#F9B99F] ring-0 py-0 shadow-none">
            <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-sm font-extrabold text-foreground">
                  {subStatus.inGraceBanner
                    ? `Période de grâce : encore ${subStatus.graceDaysRemaining} jours d'accès`
                    : `Ton Premium se termine dans ${subStatus.daysRemaining} jours`}
                </p>
                <p className="text-xs text-muted-foreground">
                  Renouvelle maintenant pour ne perdre aucun jour : la nouvelle période démarre à la
                  fin de l&apos;actuelle.
                </p>
              </div>
              <Button
                nativeButton={false}
                render={
                  <Link
                    href="/paiement?plan=premium_monthly"
                    className="px-4 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold whitespace-nowrap shrink-0"
                  />
                }
              >
                Renouveler · Wave ou OM
              </Button>
            </CardContent>
          </Card>
        )}

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-4 sm:p-5 space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                COURS EN COURS
              </p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums">
                {activeCoursesCount}
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-4 sm:p-5 space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                LEÇONS TERMINÉES
              </p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums">
                {completedLessonsTotal}
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-4 sm:p-5 space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                QUIZ RÉUSSIS
              </p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums">
                {passedQuizzesCount}
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-4 sm:p-5 space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                SÉRIE
              </p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums">
                {user?.streakDays ?? 1} jours
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Smart Gamification Hub: Levels, Benevolent Streaks + Shields & Daily Quests */}
        <GamificationDashboardHub
          fallbackTotalXp={totalXp}
          fallbackStreakDays={user?.streakDays ?? 0}
        />

        {/* Dark REPRENDRE / Onboarding Hero Card */}
        {resumeCourse ? (
          <Card className="relative overflow-hidden rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
            <div
              className="hidden sm:block absolute -top-10 right-16 w-28 h-28 rounded-full bg-[#FF5218] pointer-events-none"
              aria-hidden="true"
            />
            <CardContent className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="flex items-center gap-4 relative z-10 min-w-0">
                <div className="w-16 h-16 rounded-2xl bg-muted text-foreground flex items-center justify-center text-3xl font-mono shrink-0">
                  {resumeCourse.iconText}
                </div>
                <div className="space-y-1.5 min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5218]">
                    {hasResumeActivity ? 'REPRENDRE' : 'COMMENCER'}
                  </p>
                  <h2 className="text-lg font-extrabold truncate">{resumeCourse.title}</h2>
                  <p className="text-xs text-[#A6A199] truncate">
                    {resumeNextLesson
                      ? resumeNextLesson.title
                      : `${resumeCourse.lessonCount} leçons`}
                  </p>
                  <div className="flex items-center gap-3 pt-1">
                    <Progress
                      value={resumePct}
                      className="w-40 sm:w-56"
                      trackClassName="h-1.5 bg-[#2E2C28]"
                      indicatorClassName="bg-[#FF5218]"
                    />
                    <span className="text-xs font-mono text-[#A6A199] tabular-nums">
                      {resumePct} %
                    </span>
                  </div>
                </div>
              </div>

              <Button
                nativeButton={false}
                render={
                  <Link
                    href={
                      resumeNextLesson
                        ? resumeNextLesson.type === 'Quiz' && resumeNextLesson.quizId
                          ? `/quiz/${resumeNextLesson.quizId}`
                          : `/cours/${resumeCourse.slug}/lecons/${resumeNextLesson.id}`
                        : `/cours/${resumeCourse.slug}`
                    }
                    className="relative z-10 px-5 h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs sm:text-sm font-bold whitespace-nowrap shrink-0"
                  />
                }
              >
                {hasResumeActivity ? 'Continuer →' : 'Démarrer →'}
              </Button>
            </CardContent>
          </Card>
        ) : (
          <Card className="relative overflow-hidden rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
            <div
              className="hidden sm:block absolute -top-10 right-16 w-28 h-28 rounded-full bg-[#FF5218] pointer-events-none"
              aria-hidden="true"
            />
            <CardContent className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="space-y-1.5 relative z-10 min-w-0 max-w-xl">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5218]">
                  BIENVENUE SUR LEARNITY
                </p>
                <h2 className="text-lg sm:text-xl font-extrabold">
                  Choisis ton premier cours
                </h2>
                <p className="text-xs text-[#A6A199] leading-relaxed">
                  Tu n&apos;es inscrit à aucun cours pour le moment. Explore le catalogue et
                  commence gratuitement avec les premières leçons de chaque formation.
                </p>
              </div>

              <Button
                nativeButton={false}
                render={
                  <Link
                    href="/formations"
                    className="relative z-10 px-5 h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs sm:text-sm font-bold whitespace-nowrap shrink-0"
                  />
                }
              >
                Explorer le catalogue →
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Interactive Coding Lab Shortcut */}
        <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
          <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5218]">
                ENVIRONNEMENT PRATIQUE · MONACO IDE
              </p>
              <h2 className="text-base font-extrabold text-foreground">
                Code, teste et publie tes projets
              </h2>
              <p className="text-xs text-muted-foreground">
                {(state?.codingExercises ?? []).length} exercices guidés ·{' '}
                {(state?.codingChallenges ?? []).length} défis ·{' '}
                {(state?.guidedProjects ?? []).length} projets concrets pour ton portfolio.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                nativeButton={false}
                variant="outline"
                render={
                  <Link
                    href="/projets"
                    className="h-9 px-3.5 rounded-xl border-border bg-background text-xs font-bold text-foreground whitespace-nowrap"
                  />
                }
              >
                Projets guidés
              </Button>
              <Button
                nativeButton={false}
                variant="outline"
                render={
                  <Link
                    href="/portfolio"
                    className="h-9 px-3.5 rounded-xl border-border bg-background text-xs font-bold text-foreground whitespace-nowrap"
                  />
                }
              >
                Mon portfolio
              </Button>
              <Button
                nativeButton={false}
                render={
                  <Link
                    href="/pratique"
                    className="h-9 px-4 rounded-xl bg-[#141413] hover:bg-[#FF5218] text-white text-xs font-bold whitespace-nowrap transition-colors"
                  />
                }
              >
                Ouvrir le labo →
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Phase 3 AI Pedagogical Companion Summary */}
        <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
          <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5218]">
                ACCOMPAGNEMENT IA · PARCOURS &amp; DIAGNOSTIC
              </p>
              <h2 className="text-base font-extrabold text-foreground">
                {state?.aiRecommendations?.[0]?.title ?? 'Tuteur IA, parcours adaptatif & suivi des acquis'}
              </h2>
              <p className="text-xs text-muted-foreground">
                {state?.aiStudentAnalysis
                  ? `${state.aiStudentAnalysis.masteredSkills.length} compétence(s) maîtrisée(s) · ${
                      state.aiStudentAnalysis.uncomprehendedLessons.length
                    } leçon(s) à consolider · ${
                      state.aiQuota?.remainingRequests ?? 15
                    } requêtes IA restantes aujourd'hui.`
                  : state?.aiStudentAnalysis?.nextRecommendedSteps?.[0]
                    ? `Prochaine étape : ${state.aiStudentAnalysis.nextRecommendedSteps[0]}`
                    : 'Pose tes questions de cours au Tuteur IA.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                nativeButton={false}
                variant="outline"
                render={
                  <Link
                    href="/parcours-ia"
                    className="h-9 px-3.5 rounded-xl border-border bg-background text-xs font-bold text-foreground whitespace-nowrap"
                  />
                }
              >
                Mon parcours &amp; analyse
              </Button>
              <Button
                nativeButton={false}
                render={
                  <Link
                    href="/tuteur-ia"
                    className="h-9 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold whitespace-nowrap transition-colors"
                  />
                }
              >
                Parler au Tuteur IA →
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Conditional Audience Block: UNCHK Semestre OR Learnity Technologies & Parcours IA */}
        {showUnchk ? (
          <Card className="rounded-3xl bg-highlight-surface bg-linear-to-br from-highlight-surface to-highlight-surface-to border border-highlight-border ring-0 py-0 shadow-none">
            <CardContent className="p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-highlight-eyebrow">
                    RENFORCEMENT · UNCHK
                  </p>
                  <h2 className="text-xl font-extrabold text-foreground mt-0.5">
                    Mon semestre · {userLevel} {userSemester}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <Badge
                    variant="outline"
                    className="px-3 py-1.5 rounded-xl bg-[#FDF2C0] border-[#E3C751] text-xs font-bold text-foreground h-auto"
                  >
                    {ues.length} UE suivies
                  </Badge>
                  <Button
                    nativeButton={false}
                    render={
                      <Link
                        href={`/renforcement/mon-semestre?level=${userLevel}&semester=${userSemester}`}
                        className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold whitespace-nowrap"
                      />
                    }
                  >
                    Voir mon semestre
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {ues.slice(0, 4).map((ue) => {
                  const renfoCourse = (state?.renforcementCourses ?? []).find(
                    (c) => c.ueCode === ue.code || c.slug === ue.courseSlug
                  );
                  const ueLessonIds = renfoCourse?.chapters.flatMap((ch) => ch.lessons.map((l) => l.id)) ?? [];
                  const pct = calculateCourseProgress(completedIds, ueLessonIds);
                  return (
                    <Link
                      key={ue.code}
                      href={`/renforcement/ue/${ue.code}`}
                      className="rounded-2xl bg-white p-4 space-y-2 hover:shadow-xs transition-shadow"
                    >
                      <p className="text-[10px] font-mono font-bold text-muted-foreground">
                        {ue.code} · UE
                      </p>
                      <h3 className="text-xs font-extrabold text-foreground leading-snug">
                        {ue.title}
                      </h3>
                      <Progress
                        value={pct}
                        trackClassName="h-1.5 bg-muted"
                        indicatorClassName="bg-[#FF5218]"
                      />
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {pct} % {ue.examPrepReady ? '· Prépa examen prête' : ''}
                      </p>
                    </Link>
                  );
                })}
              </div>

              {nextLive && (
                <p className="text-xs text-highlight-muted">
                  Prochaine séance live :{' '}
                  <span className="font-bold">
                    {nextLive.ueTitle} · {nextLive.title}
                  </span>{' '}
                  · {nextLive.dateLabel} à {nextLive.timeLabel}, sur Google Meet
                </p>
              )}
            </CardContent>
          </Card>
        ) : (
          <Card className="rounded-3xl border border-border bg-white ring-0 py-0 shadow-none">
            <CardContent className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF5218] inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>MES TECHNOLOGIES &amp; PARCOURS IA</span>
                  </p>
                  <h2 className="text-xl font-extrabold text-foreground">
                    Mes technologies &amp; Parcours IA
                  </h2>
                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed max-w-2xl">
                    {state?.aiLearningPath?.summary ??
                      'Ton Parcours IA sélectionne automatiquement les meilleurs cours, quiz, exercices et projets selon tes technologies et ton niveau.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    nativeButton={false}
                    variant="outline"
                    render={
                      <Link
                        href="/profil"
                        className="px-4 h-9 rounded-xl border-input bg-background hover:bg-muted text-foreground text-xs font-bold whitespace-nowrap"
                      />
                    }
                  >
                    Modifier mes technologies
                  </Button>
                  <Button
                    nativeButton={false}
                    render={
                      <Link
                        href="/parcours-ia"
                        className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#FF5218] text-white text-xs font-bold whitespace-nowrap transition-colors"
                      />
                    }
                  >
                    Ouvrir mon Parcours IA →
                  </Button>
                </div>
              </div>

              {(user?.technologies ?? []).length > 0 ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {(user?.technologies ?? []).map((tech) => (
                    <Badge
                      key={tech}
                      variant="secondary"
                      className="px-3 py-1 rounded-full bg-muted text-foreground border border-border text-xs font-semibold h-auto"
                    >
                      {tech}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Aucune technologie sélectionnée pour le moment — ajoute tes technologies depuis{' '}
                  <Link href="/profil" className="font-semibold text-[#D94312] underline underline-offset-4">
                    ton profil
                  </Link>{' '}
                  pour personnaliser ton parcours.
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {/* Bottom Split: Mes cours + Classement de la semaine */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Card className="lg:col-span-7 rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-foreground">Mes cours</h2>
                <Tabs
                  value={courseFilter}
                  onValueChange={(value) => {
                    if (value === 'en_cours' || value === 'termines' || value === 'tous') {
                      setCourseFilter(value);
                    }
                  }}
                >
                  <TabsList className="inline-flex !h-8 items-center gap-1 p-1 rounded-xl bg-muted">
                    <TabsTrigger
                      value="en_cours"
                      className="px-3 py-0.5 rounded-lg text-[11px] font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
                    >
                      En cours
                    </TabsTrigger>
                    <TabsTrigger
                      value="termines"
                      className="px-3 py-0.5 rounded-lg text-[11px] font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
                    >
                      Terminés
                    </TabsTrigger>
                    <TabsTrigger
                      value="tous"
                      className="px-3 py-0.5 rounded-lg text-[11px] font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
                    >
                      Tous
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>

              {myCourses.length === 0 ? (
                <div className="rounded-xl bg-background border border-dashed border-input p-6 text-center space-y-3">
                  <p className="text-sm font-bold text-foreground">
                    Aucun cours commencé pour le moment
                  </p>
                  <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                    Parcours le catalogue pour démarrer ta première formation ou ajoute des cours à
                    tes favoris.
                  </p>
                  <Button
                    nativeButton={false}
                    render={
                      <Link
                        href="/formations"
                        className="px-4 h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                      />
                    }
                  >
                    Découvrir les formations
                  </Button>
                </div>
              ) : filteredMyCourses.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4">
                  Aucun cours dans cet onglet — continue ta progression !
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {filteredMyCourses.map((c) => {
                    const pct = progressByCourseId[c.id] ?? 0;
                    const customHex = normalizeHexColor(c.coverColor);
                    const customDark = customHex ? isDarkHexColor(customHex) : false;
                    return (
                      <Link
                        key={c.id}
                        href={`/cours/${c.slug}`}
                        className="py-3.5 flex items-center justify-between gap-3 group"
                      >
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          {c.coverImageUrl ? (
                            <Image
                              src={c.coverImageUrl}
                              alt={c.title}
                              width={40}
                              height={40}
                              unoptimized={!isNextImageOptimizable(c.coverImageUrl)}
                              className="w-10 h-10 rounded-xl object-cover shrink-0 border border-border"
                            />
                          ) : (
                            <span
                              className={`w-10 h-10 rounded-xl flex items-center justify-center font-mono text-sm font-bold shrink-0 ${
                                customHex
                                  ? customDark
                                    ? 'text-white'
                                    : 'text-foreground'
                                  : c.accentVariant === 'orange'
                                    ? 'bg-[#FF5218] text-[#141413]'
                                    : c.accentVariant === 'dark'
                                      ? 'bg-[#141413] text-[#FF5218]'
                                      : c.accentVariant === 'yellow'
                                        ? 'bg-[#FCE068] text-[#141413]'
                                        : c.accentVariant === 'peach'
                                          ? 'bg-[#FCE4DB] text-[#141413]'
                                          : 'bg-muted text-foreground'
                              }`}
                              style={customHex ? { backgroundColor: customHex } : undefined}
                            >
                              {c.iconText}
                            </span>
                          )}
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <p className="text-xs sm:text-sm font-bold text-foreground truncate group-hover:text-[#FF5218]">
                              {c.title}
                            </p>
                            <div className="flex items-center gap-2.5">
                              <Progress
                                value={pct}
                                className="flex-1 max-w-[180px]"
                                trackClassName="h-1.5 bg-muted"
                                indicatorClassName="bg-[#FF5218]"
                              />
                              <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                                {pct} %
                              </span>
                            </div>
                          </div>
                        </div>
                        <Badge
                          variant="outline"
                          className="px-2.5 py-1 rounded-lg bg-background border-border text-[11px] font-semibold text-muted-foreground shrink-0 h-auto"
                        >
                          {pct === 100 ? 'Terminé' : pct > 0 ? 'En cours' : 'À commencer'}
                        </Badge>
                      </Link>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-5 rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-foreground">
                    Classement de la semaine
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {resumeCourse?.title ?? 'Progresse dans un cours pour grimper'}
                  </p>
                </div>
                <Link
                  href="/classement"
                  className="text-[11px] font-bold text-[#FF5218] hover:underline whitespace-nowrap shrink-0 mt-0.5"
                >
                  Voir tout →
                </Link>
              </div>

              {liveLeaderboard === undefined ? (
                <p className="text-xs text-muted-foreground py-4">
                  Chargement du classement…
                </p>
              ) : leaderboard.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4">
                  Aucun score cette semaine pour le moment. Termine une leçon ou un quiz pour
                  ouvrir le classement !
                </p>
              ) : (
                <div className="space-y-1.5">
                  {leaderboard.slice(0, 5).map((row) => (
                    <div
                      key={row.userId || row.name}
                      className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold ${
                        row.isCurrentUser ? 'bg-[#FCE068] text-[#141413]' : 'text-[#3D3B37]'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span className="font-mono text-muted-foreground w-4 tabular-nums shrink-0">
                          {row.rank}
                        </span>
                        <span className={`truncate ${row.isCurrentUser ? 'font-extrabold' : ''}`}>
                          {row.name}
                        </span>
                      </span>
                      <span className="font-mono font-bold tabular-nums shrink-0">
                        {row.xp.toLocaleString('fr-FR')} XP
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <p className="text-[11px] text-muted-foreground leading-relaxed">
                {leaderboard.length === 0
                  ? 'Le classement se met à jour automatiquement à chaque XP gagné.'
                  : nextHigherEntry
                    ? `Encore ${xpGapToNext} XP pour passer ${nextHigherEntry.rank}e : termine des leçons ou un quiz.`
                    : currentUserEntry
                      ? 'Tu es en tête du classement cette semaine !'
                      : 'Termine des leçons ou un quiz pour grimper dans le classement.'}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </LearnerShell>
  );
}
