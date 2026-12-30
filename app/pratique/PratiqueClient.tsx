'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Code2,
  Flame,
  FolderGit2,
  Sparkles,
  TerminalSquare,
} from 'lucide-react';
import { LearnerShell } from '@/components/layout/LearnerShell';
import { useAppState } from '@/components/providers/AppProvider';
import type { CodeLanguage, LabDifficulty } from '@/lib/core/lab-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

export default function PratiquePage() {
  const router = useRouter();
  const { state, loading } = useAppState();
  const [sectionTab, setSectionTab] = useState<'exercices' | 'defis'>('exercices');

  useEffect(() => {
    if (!loading && !state?.user) {
      router.replace('/connexion?redirect=%2Fpratique');
    }
  }, [loading, state?.user, router]);
  const [langFilter, setLangFilter] = useState<
    'tous' | CodeLanguage | 'react' | 'nextjs'
  >('tous');
  const [diffFilter, setDiffFilter] = useState<'tous' | LabDifficulty>('tous');

  const exercises = useMemo(
    () => (state?.codingExercises ?? []).filter((e) => e.isPublished),
    [state?.codingExercises]
  );
  const challenges = useMemo(
    () => (state?.codingChallenges ?? []).filter((c) => c.isPublished),
    [state?.codingChallenges]
  );
  const submissions = useMemo(() => state?.exerciseSubmissions ?? [], [state?.exerciseSubmissions]);
  const courseBySlug = useMemo(() => {
    const all = [...(state?.courses ?? []), ...(state?.renforcementCourses ?? [])];
    return new Map(all.map((c) => [c.slug, c]));
  }, [state?.courses, state?.renforcementCourses]);

  const passedKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const s of submissions) {
      if (!s.passed) continue;
      if (s.targetSlug) keys.add(s.targetSlug);
      if (s.targetId) keys.add(s.targetId);
    }
    return keys;
  }, [submissions]);

  const isItemPassed = (item: { id: string; slug: string }) =>
    passedKeys.has(item.slug) || passedKeys.has(item.id);

  const passedExercisesCount = exercises.filter(isItemPassed).length;
  const passedChallengesCount = challenges.filter(isItemPassed).length;

  const filteredExercises = useMemo(() => {
    return exercises.filter((ex) => {
      if (langFilter === 'react' && ex.category !== 'React') return false;
      if (langFilter === 'nextjs' && ex.category !== 'Next.js') return false;
      if (
        langFilter !== 'tous' &&
        langFilter !== 'react' &&
        langFilter !== 'nextjs' &&
        ex.primaryLanguage !== langFilter
      ) {
        return false;
      }
      if (diffFilter !== 'tous' && ex.difficulty !== diffFilter) return false;
      return true;
    });
  }, [exercises, langFilter, diffFilter]);

  const filteredChallenges = useMemo(() => {
    return challenges.filter((ch) => {
      const hay = `${ch.slug} ${ch.title} ${(ch.tags ?? []).join(' ')}`.toLowerCase();
      if (langFilter === 'react' && !/\breact\b/.test(hay)) return false;
      if (langFilter === 'nextjs' && !/\bnext\.?js|nextjs\b/.test(hay)) return false;
      if (
        langFilter !== 'tous' &&
        langFilter !== 'react' &&
        langFilter !== 'nextjs' &&
        ch.primaryLanguage !== langFilter
      ) {
        return false;
      }
      if (diffFilter !== 'tous' && ch.difficulty !== diffFilter) return false;
      return true;
    });
  }, [challenges, langFilter, diffFilter]);

  if (!loading && !state?.user) {
    return null;
  }

  return (
    <LearnerShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
              Laboratoire interactif · Monaco IDE
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground mt-0.5">
              Exercices & Défis de code
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              Écris du HTML, CSS, JavaScript, TypeScript, React et Next.js, exécute dans une sandbox isolée, ouvre dans CodeSandbox et valide avec nos tests automatisés.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Button
              nativeButton={false}
              variant="outline"
              render={
                <Link
                  href="/projets"
                  className="h-10 px-4 rounded-xl border-border bg-white text-xs font-bold text-foreground whitespace-nowrap"
                />
              }
            >
              <FolderGit2 className="w-4 h-4 mr-1.5 text-[#FF5218]" />
              Projets guidés
            </Button>
            <Button
              nativeButton={false}
              render={
                <Link
                  href="/portfolio"
                  className="h-10 px-4 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold whitespace-nowrap"
                />
              }
            >
              Mon portfolio
            </Button>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-4 sm:p-5 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                EXERCICES VALIDÉS
              </p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums">
                {passedExercisesCount} / {exercises.length}
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-4 sm:p-5 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                DÉFIS RÉSOLUS
              </p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums">
                {passedChallengesCount} / {challenges.length}
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-4 sm:p-5 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                SOUMISSIONS ENREGISTRÉES
              </p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums">
                {submissions.length}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Section Switch + Filters */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <Tabs
            value={sectionTab}
            onValueChange={(v) => {
              if (v === 'exercices' || v === 'defis') setSectionTab(v);
            }}
          >
            <TabsList className="inline-flex !h-10 items-center gap-1 p-1 rounded-xl bg-muted">
              <TabsTrigger
                value="exercices"
                className="px-4 py-1.5 rounded-lg text-xs font-bold text-muted-foreground data-active:bg-white data-active:text-[#141413] cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5 mr-1.5" />
                Exercices guidés ({exercises.length})
              </TabsTrigger>
              <TabsTrigger
                value="defis"
                className="px-4 py-1.5 rounded-lg text-xs font-bold text-muted-foreground data-active:bg-white data-active:text-[#141413] cursor-pointer"
              >
                <Flame className="w-3.5 h-3.5 mr-1.5" />
                Défis de code ({challenges.length})
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={langFilter}
              onValueChange={(value) => {
                if (value !== null) {
                  setLangFilter(
                    value as 'tous' | CodeLanguage | 'react' | 'nextjs'
                  );
                }
              }}
            >
              <SelectTrigger
                aria-label="Filtrer par langage"
                className="w-40 !h-9 px-3 rounded-xl border-border bg-white text-xs font-semibold text-foreground"
              >
                <SelectValue>
                  {langFilter === 'tous'
                    ? 'Tous les langages'
                    : langFilter === 'react'
                      ? 'React'
                      : langFilter === 'nextjs'
                        ? 'Next.js'
                        : langFilter === 'html'
                          ? 'HTML5'
                          : langFilter === 'css'
                            ? 'CSS3'
                            : langFilter === 'javascript'
                              ? 'JavaScript'
                              : 'TypeScript'}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="rounded-xl border-border bg-white">
                <SelectItem value="tous" className="text-xs">Tous les langages</SelectItem>
                <SelectItem value="react" className="text-xs">React</SelectItem>
                <SelectItem value="nextjs" className="text-xs">Next.js</SelectItem>
                <SelectItem value="html" className="text-xs">HTML5</SelectItem>
                <SelectItem value="css" className="text-xs">CSS3</SelectItem>
                <SelectItem value="javascript" className="text-xs">JavaScript</SelectItem>
                <SelectItem value="typescript" className="text-xs">TypeScript</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={diffFilter}
              onValueChange={(value) => {
                if (value !== null) setDiffFilter(value as 'tous' | LabDifficulty);
              }}
            >
              <SelectTrigger
                aria-label="Filtrer par difficulté"
                className="w-36 !h-9 px-3 rounded-xl border-border bg-white text-xs font-semibold text-foreground"
              >
                <SelectValue>
                  {diffFilter === 'tous' ? 'Tous niveaux' : diffFilter}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="rounded-xl border-border bg-white">
                <SelectItem value="tous" className="text-xs">Tous niveaux</SelectItem>
                <SelectItem value="Débutant" className="text-xs">Débutant</SelectItem>
                <SelectItem value="Intermédiaire" className="text-xs">Intermédiaire</SelectItem>
                <SelectItem value="Avancé" className="text-xs">Avancé</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Grid */}
        {sectionTab === 'exercices' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredExercises.map((ex) => {
              const done = isItemPassed(ex);
              const linkedCourse = ex.courseSlug ? courseBySlug.get(ex.courseSlug) : undefined;
              return (
                <Card
                  key={ex.id}
                  className="rounded-2xl border border-border bg-card ring-0 py-0 shadow-none hover:border-input transition-colors"
                >
                  <CardContent className="p-5 flex flex-col justify-between h-full gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
                          {ex.category} · {ex.difficulty}
                        </span>
                        {done ? (
                          <Badge className="bg-success-subtle text-success-foreground border border-success-border text-[11px] font-bold h-auto py-0.5 px-2">
                            <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                            Réussi
                          </Badge>
                        ) : (
                          <span className="text-xs font-mono font-bold text-[#FF5218] tabular-nums">
                            +{ex.xpReward} XP
                          </span>
                        )}
                      </div>

                      <h2 className="text-base font-extrabold text-foreground">
                        {ex.title}
                      </h2>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {ex.description}
                      </p>
                      {linkedCourse && (
                        <Link
                          href={`/cours/${linkedCourse.slug}`}
                          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#3D3B37] hover:text-[#FF5218] bg-background border border-border hover:border-[#FF5218]/40 rounded-lg px-2.5 py-1 transition-colors"
                        >
                          <BookOpen className="w-3 h-3 text-[#FF5218]" />
                          <span className="truncate max-w-[260px]">
                            Cours : {linkedCourse.title}
                          </span>
                        </Link>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-border">
                      <span className="text-xs font-mono text-muted-foreground tabular-nums">
                        {ex.tests.length} tests · ~{ex.durationMinutes} min
                      </span>
                      <Button
                        nativeButton={false}
                        render={
                          <Link
                            href={`/pratique/${ex.slug}`}
                            className="h-9 px-4 rounded-xl bg-[#141413] hover:bg-[#FF5218] text-white text-xs font-bold whitespace-nowrap transition-colors"
                          />
                        }
                      >
                        {done ? 'Revoir' : 'Ouvrir l’IDE'}
                        <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredChallenges.map((ch) => {
              const done = isItemPassed(ch);
              return (
                <Card
                  key={ch.id}
                  className="rounded-2xl border border-border bg-card ring-0 py-0 shadow-none hover:border-input transition-colors"
                >
                  <CardContent className="p-5 flex flex-col justify-between h-full gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5">
                          <TerminalSquare className="w-3.5 h-3.5 text-[#FF5218]" />
                          {ch.primaryLanguage.toUpperCase()} · {ch.difficulty}
                        </span>
                        {done ? (
                          <Badge className="bg-success-subtle text-success-foreground border border-success-border text-[11px] font-bold h-auto py-0.5 px-2">
                            <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                            Résolu
                          </Badge>
                        ) : (
                          <span className="text-xs font-mono font-bold text-[#FF5218] tabular-nums">
                            +{ch.xpReward} XP
                          </span>
                        )}
                      </div>

                      <h2 className="text-base font-extrabold text-foreground">
                        {ch.title}
                      </h2>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {ch.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-border">
                      <span className="text-xs font-mono text-muted-foreground tabular-nums">
                        {ch.tests.length} tests · ~{ch.estimatedMinutes} min
                      </span>
                      <Button
                        nativeButton={false}
                        render={
                          <Link
                            href={`/pratique/${ch.slug}`}
                            className="h-9 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold whitespace-nowrap"
                          />
                        }
                      >
                        <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                        {done ? 'Améliorer' : 'Relever le défi'}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </LearnerShell>
  );
}
