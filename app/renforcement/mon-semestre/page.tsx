'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { UnchkAccessGate } from '@/components/renforcement/UnchkAccessGate';
import { useAppState } from '@/components/providers/AppProvider';
import { isStaffRole } from '@/lib/core/rbac';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import { calculateCourseProgress } from '@/lib/core/xp';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';

const SEMESTERS_BY_LEVEL: Record<'L1' | 'L2' | 'L3', ('S1' | 'S2' | 'S3' | 'S4' | 'S5')[]> = {
  L1: ['S1', 'S2'],
  L2: ['S3', 'S4'],
  L3: ['S5'],
};

function MonSemestreContent() {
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

  const rawLevel = searchParams.get('level');
  const initialLevel: 'L1' | 'L2' | 'L3' =
    rawLevel === 'L1' || rawLevel === 'L2' || rawLevel === 'L3' ? rawLevel : 'L3';
  const rawSemester = searchParams.get('semester');
  const initialSemester: 'S1' | 'S2' | 'S3' | 'S4' | 'S5' =
    rawSemester === 'S1' ||
    rawSemester === 'S2' ||
    rawSemester === 'S3' ||
    rawSemester === 'S4' ||
    rawSemester === 'S5'
      ? rawSemester
      : SEMESTERS_BY_LEVEL[initialLevel][0];

  const [level, setLevel] = useState<'L1' | 'L2' | 'L3'>(initialLevel);
  const [semester, setSemester] = useState<'S1' | 'S2' | 'S3' | 'S4' | 'S5'>(initialSemester);
  const [changing, setChanging] = useState(false);

  const semestersByLevel: Record<'L1' | 'L2' | 'L3', ('S1' | 'S2' | 'S3' | 'S4' | 'S5')[]> = {
    L1: Array.from(
      new Set([
        ...SEMESTERS_BY_LEVEL.L1,
        ...(state?.ueDirectory ?? [])
          .filter((u) => u.level === 'L1')
          .map((u) => u.semester),
      ])
    ).sort() as ('S1' | 'S2' | 'S3' | 'S4' | 'S5')[],
    L2: Array.from(
      new Set([
        ...SEMESTERS_BY_LEVEL.L2,
        ...(state?.ueDirectory ?? [])
          .filter((u) => u.level === 'L2')
          .map((u) => u.semester),
      ])
    ).sort() as ('S1' | 'S2' | 'S3' | 'S4' | 'S5')[],
    L3: Array.from(
      new Set([
        ...SEMESTERS_BY_LEVEL.L3,
        ...(state?.ueDirectory ?? [])
          .filter((u) => u.level === 'L3')
          .map((u) => u.semester),
      ])
    ).sort() as ('S1' | 'S2' | 'S3' | 'S4' | 'S5')[],
  };

  const ues = (state?.ueDirectory ?? []).filter(
    (u) => u.level === level && u.semester === semester
  );
  const ueCodesSet = new Set(ues.map((u) => u.code.toUpperCase()));
  const completedIds = Array.from(
    new Set([
      ...(state?.completedLessonIds ?? []),
      ...(learningState?.completedLessonKeys ?? []),
    ])
  );
  const liveSessions = (state?.liveSessions ?? []).filter(
    (s) => s.status === 'upcoming' && (ueCodesSet.size === 0 || ueCodesSet.has(s.ueCode.toUpperCase()))
  );
  const activeFiliere =
    (state?.filieres ?? []).find((f) => f.status === 'Ouverte') ??
    state?.filieres?.[0];
  const filiereLabel = activeFiliere
    ? `UNCHK · ${activeFiliere.name.toUpperCase()} (${activeFiliere.code.toUpperCase()})`
    : "UNCHK · INFORMATIQUE, DÉVELOPPEMENT D'APPLICATIONS (IDA)";

  const getUeProgress = (ueCode: string) => {
    const course = (state?.renforcementCourses ?? []).find(
      (c) => c.ueCode?.toUpperCase() === ueCode.toUpperCase()
    );
    if (!course) return 0;
    const lessonIds = course.chapters.flatMap((ch) => ch.lessons.map((l) => l.id));
    return calculateCourseProgress(completedIds, lessonIds);
  };

  const updateSemesterUrl = (nextLevel: 'L1' | 'L2' | 'L3', nextSem: 'S1' | 'S2' | 'S3' | 'S4' | 'S5') => {
    setLevel(nextLevel);
    setSemester(nextSem);
    router.replace(`/renforcement/mon-semestre?level=${nextLevel}&semester=${nextSem}`, {
      scroll: false,
    });
  };

  if (!state) {
    return (
      <div className="max-w-[1140px] mx-auto px-4 sm:px-6 py-12 text-sm text-muted-foreground">
        Chargement…
      </div>
    );
  }

  if (!hasUnchkAccess) {
    return (
      <UnchkAccessGate
        user={state.user}
        callbackURL={`/renforcement/mon-semestre?level=${level}&semester=${semester}`}
      />
    );
  }

  return (
    <div className="max-w-[1140px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <div className="text-xs text-muted-foreground flex items-center gap-1.5">
        <Link href="/renforcement" className="hover:text-foreground">
          Renforcement
        </Link>
        <span>›</span>
        <span className="text-foreground font-medium">Mon semestre</span>
      </div>

      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
            {filiereLabel}
          </p>
          <h1 className="text-3xl sm:text-[38px] font-extrabold tracking-tight text-foreground">
            {level} · Semestre {semester.replace('S', '')}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Badge
            variant="outline"
            className="px-4 py-2 rounded-xl bg-[#FCE068] border-[#EBD055] text-xs font-extrabold text-[#141413] h-auto"
          >
            {ues.length} UE · {ues.reduce((sum, u) => sum + (u.credits ?? 0), 0)} crédits
          </Badge>
          <Button
            type="button"
            variant="outline"
            onClick={() => setChanging((c) => !c)}
            className="px-4 h-10 rounded-xl bg-white border-input hover:border-[#141413] hover:bg-white text-xs font-bold text-foreground cursor-pointer"
          >
            Changer de semestre
          </Button>
        </div>
      </div>

      {/* Inline Semester Switcher */}
      {changing && (
        <Card className="rounded-2xl border border-[#141413] ring-0 py-0 shadow-none">
          <CardContent className="p-5 flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              {(['L1', 'L2', 'L3'] as const).map((lvl) => (
                <Button
                  key={lvl}
                  type="button"
                  size="sm"
                  onClick={() => updateSemesterUrl(lvl, semestersByLevel[lvl][0] ?? SEMESTERS_BY_LEVEL[lvl][0])}
                  className={`px-3.5 h-8 rounded-full text-xs font-bold cursor-pointer ${
                    level === lvl
                      ? 'bg-[#141413] text-white hover:bg-[#2A2926]'
                      : 'bg-muted text-foreground hover:bg-secondary'
                  }`}
                >
                  {lvl}
                </Button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              {semestersByLevel[level].map((sem) => (
                <Button
                  key={sem}
                  type="button"
                  size="sm"
                  onClick={() => updateSemesterUrl(level, sem)}
                  className={`px-3.5 h-8 rounded-full text-xs font-bold cursor-pointer ${
                    semester === sem
                      ? 'bg-[#FF5218] text-white hover:bg-[#E0430F]'
                      : 'bg-muted text-foreground hover:bg-secondary'
                  }`}
                >
                  {sem}
                </Button>
              ))}
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setChanging(false)}
              className="ml-auto text-xs font-bold text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Fermer
            </Button>
          </CardContent>
        </Card>
      )}

      {/* UE Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {ues.map((ue) => {
          const pct = getUeProgress(ue.code);
          return (
            <Card
              key={ue.code}
              className="rounded-2xl border border-border ring-0 py-0 shadow-none"
            >
              <CardContent className="p-5 h-full flex flex-col justify-between space-y-5">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-mono text-muted-foreground">
                      {ue.code} · {ue.credits} CRÉDITS
                    </span>
                    <Badge
                      variant="secondary"
                      className={`px-2 py-0.5 rounded text-[10px] font-bold whitespace-nowrap h-auto ${
                        ue.examPrepReady
                          ? 'bg-[#EAF7EF] text-[#1D9A56]'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {ue.examPrepReady ? 'Prépa examen prête' : 'Prépa en cours'}
                    </Badge>
                  </div>
                  <h2 className="text-lg font-extrabold text-foreground leading-snug">
                    {ue.title}
                  </h2>
                </div>

                <div className="space-y-3">
                  <Progress
                    value={pct}
                    trackClassName="h-1.5 bg-muted"
                    indicatorClassName="bg-[#FF5218]"
                  />
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-muted-foreground tabular-nums">{pct} % du cours</span>
                    <Link
                      href={`/renforcement/ue/${ue.code}`}
                      className="font-bold text-foreground hover:text-[#FF5218]"
                    >
                      Ouvrir l&apos;UE →
                    </Link>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Bottom Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card className="lg:col-span-8 rounded-2xl border border-border ring-0 py-0 shadow-none">
          <CardContent className="p-6 space-y-4">
            <h2 className="text-lg font-extrabold text-foreground">Séances live à venir</h2>
            <div className="divide-y divide-border">
              {liveSessions.map((session) => (
                <div
                  key={session.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-6">
                    <span className="text-xs font-mono font-bold text-[#D94312] w-32 shrink-0">
                      {session.dateLabel} · {session.timeLabel}
                    </span>
                    <div>
                      <p className="text-sm font-bold text-foreground">{session.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {session.ueTitle} · {session.platform}
                      </p>
                    </div>
                  </div>
                  <Button
                    nativeButton={false}
                    variant="outline"
                    render={
                      <Link
                        href={`/renforcement/ue/${session.ueCode}?tab=live`}
                        className="self-start sm:self-center px-4 h-9 rounded-xl border-input hover:border-[#141413] hover:bg-white text-xs font-bold text-foreground whitespace-nowrap"
                      />
                    }
                  >
                    Voir la séance
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-4 rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
          <CardContent className="p-6 space-y-4">
            <h2 className="text-lg font-extrabold">Prêt pour l&apos;examen ?</h2>
            <p className="text-xs text-[#A6A199] leading-relaxed">
              Passe l&apos;examen blanc de chaque UE : ta check-list se remplit au fur et à mesure.
            </p>
            <Button
              nativeButton={false}
              render={
                <Link
                  href={`/renforcement/ue/${ues[0]?.code ?? 'INF351'}/prepa`}
                  className="px-5 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
                />
              }
            >
              Ouvrir la prépa examen
            </Button>
          </CardContent>
        </Card>
      </div>

      <p className="text-xs text-muted-foreground">
        Learnity est indépendant de l&apos;UNCHK. Cours conçus par l&apos;équipe Learnity en
        suivant le programme.
      </p>
    </div>
  );
}

export default function MonSemestrePage() {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Navbar />
      <main className="flex-1">
        <Suspense fallback={<div className="p-8 text-sm">Chargement du semestre…</div>}>
          <MonSemestreContent />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
