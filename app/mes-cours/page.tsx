'use client';

import { useState } from 'react';
import Link from 'next/link';
import { LearnerShell } from '@/components/layout/LearnerShell';
import { useAppState } from '@/components/providers/AppProvider';
import { calculateCourseProgress } from '@/lib/core/xp';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

export default function MesCoursPage() {
  const { state } = useAppState();
  const [tab, setTab] = useState<'en_cours' | 'termines' | 'a_vie' | 'favoris'>('en_cours');

  const courses = (state?.courses ?? []).filter((c) => c.status === 'Publié');
  const completedIds = state?.completedLessonIds ?? [];
  const completedSet = new Set(completedIds);
  const lastLessonsByCourse = state?.lastLessonsByCourse ?? {};
  const favIds = state?.favoriteCourseIds ?? [];
  const lifetimeIds = (state?.entitlements ?? [])
    .filter((e) => e.scope === 'course' && e.active && e.courseId)
    .map((e) => e.courseId!);

  const getCourseProgress = (course: (typeof courses)[number]) => {
    const lessonIds = course.chapters.flatMap((ch) => ch.lessons.map((l) => l.id));
    return calculateCourseProgress(completedIds, lessonIds);
  };

  const filtered = courses.filter((c) => {
    const pct = getCourseProgress(c);
    if (tab === 'en_cours') {
      return (
        (pct > 0 && pct < 100) ||
        (pct === 0 &&
          (Boolean(lastLessonsByCourse[c.slug]) ||
            favIds.includes(c.id) ||
            lifetimeIds.includes(c.id)))
      );
    }
    if (tab === 'termines') return pct === 100;
    if (tab === 'a_vie') return lifetimeIds.includes(c.id);
    if (tab === 'favoris') return favIds.includes(c.id);
    return true;
  });

  return (
    <LearnerShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#141413]">Mes cours</h1>
          <p className="text-sm text-[#6E6B65] mt-1">
            Retrouve tes cours en cours, terminés, achetés et favoris.
          </p>
        </div>

        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (
              value === 'en_cours' ||
              value === 'termines' ||
              value === 'a_vie' ||
              value === 'favoris'
            ) {
              setTab(value);
            }
          }}
        >
          <TabsList className="inline-flex flex-wrap !h-auto items-center gap-1 p-1 rounded-xl bg-[#EFECE6]">
            <TabsTrigger
              value="en_cours"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
            >
              En cours
            </TabsTrigger>
            <TabsTrigger
              value="termines"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
            >
              Terminés
            </TabsTrigger>
            <TabsTrigger
              value="a_vie"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
            >
              Achetés à vie
            </TabsTrigger>
            <TabsTrigger
              value="favoris"
              className="px-4 py-1.5 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs whitespace-nowrap cursor-pointer"
            >
              Favoris
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {filtered.length === 0 ? (
          <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
            <CardContent className="p-10 text-center space-y-3">
              <p className="text-sm font-bold text-[#141413]">Aucun cours dans cet onglet.</p>
              <Button
                nativeButton={false}
                render={
                  <Link
                    href="/formations"
                    className="px-5 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                  />
                }
              >
                Explorer le catalogue
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((course) => {
              const pct = getCourseProgress(course);
              const allLessons = course.chapters.flatMap((ch) => ch.lessons);
              const savedKey = lastLessonsByCourse[course.slug]?.lessonKey;
              const nextLesson =
                (savedKey ? allLessons.find((l) => l.id === savedKey) : undefined) ??
                allLessons.find((l) => !completedSet.has(l.id)) ??
                allLessons[0];
              const resumeHref = nextLesson
                ? nextLesson.type === 'Quiz' && nextLesson.quizId
                  ? `/quiz/${nextLesson.quizId}`
                  : `/cours/${course.slug}/lecons/${nextLesson.id}`
                : `/cours/${course.slug}`;
              return (
                <Card
                  key={course.id}
                  className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 overflow-hidden flex flex-col shadow-none"
                >
                  <div
                    className={`h-28 p-5 flex items-center justify-end ${
                      course.accentVariant === 'orange'
                        ? 'bg-[#FF5218]'
                        : course.accentVariant === 'yellow'
                          ? 'bg-[#FCE068]'
                          : 'bg-[#EFECE6]'
                    }`}
                  >
                    <span className="font-mono font-extrabold text-3xl text-[#141413]">
                      {course.iconText}
                    </span>
                  </div>
                  <CardContent className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div className="space-y-1.5">
                      <p className="text-xs text-[#6E6B65]">
                        {course.domain} · {course.technology}
                      </p>
                      <h2 className="text-base font-extrabold text-[#141413] leading-snug">
                        {course.title}
                      </h2>
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center gap-2.5">
                        <Progress
                          value={pct}
                          className="flex-1"
                          trackClassName="h-1.5 bg-[#EFECE6]"
                          indicatorClassName="bg-[#FF5218]"
                        />
                        <span className="text-xs font-mono text-[#6E6B65] tabular-nums">
                          {pct} %
                        </span>
                      </div>

                      <Button
                        nativeButton={false}
                        render={
                          <Link
                            href={resumeHref}
                            className="px-5 h-10 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                          />
                        }
                      >
                        {pct === 100 ? 'Revoir' : 'Continuer'}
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
