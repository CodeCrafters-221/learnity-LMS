'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Lock } from 'lucide-react';
import { CoursePracticeStudio } from '@/components/lab/CoursePracticeStudio';
import { useAppState } from '@/components/providers/AppProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { isLessonEligibleForBrowserIde } from '@/lib/core/lesson-workspace';

export default function LessonExerciseStudioPage() {
  const params = useParams<{ slug: string; lessonId: string }>();
  const { state } = useAppState();

  const allCourses = useMemo(
    () => (state ? [...state.courses, ...state.renforcementCourses] : []),
    [state]
  );
  const course = allCourses.find(
    (c) => c.slug === params.slug || c.id === params.slug
  );
  const flatLessons = useMemo(
    () => (course ? course.chapters.flatMap((ch) => ch.lessons) : []),
    [course]
  );
  const currentLesson = flatLessons.find((l) => l.id === params.lessonId);

  if (!state) {
    return (
      <div className="min-h-screen bg-[#0B0D12] flex items-center justify-center p-6 text-xs font-mono text-[#8B92A7]">
        Initialisation de l&apos;environnement Learnity IDE Fil Rouge…
      </div>
    );
  }

  if (!course || !currentLesson) {
    return (
      <div className="min-h-screen bg-[#0B0D12] flex items-center justify-center p-6">
        <Card className="max-w-md w-full rounded-2xl border border-[#232632] bg-[#13151B] text-white ring-0 py-0 shadow-none">
          <CardContent className="p-8 text-center space-y-4">
            <h1 className="text-xl font-extrabold">Atelier introuvable</h1>
            <p className="text-xs text-[#8B92A7]">
              Cette leçon n&apos;existe pas ou n&apos;est pas accessible.
            </p>
            <Button
              nativeButton={false}
              render={
                <Link
                  href="/formations"
                  className="px-5 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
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

  const isUnlocked =
    (currentLesson as unknown as { unlocked?: boolean }).unlocked ??
    currentLesson.previewRank === 1;

  if (!isUnlocked) {
    return (
      <div className="min-h-screen bg-[#0B0D12] flex items-center justify-center p-6">
        <Card className="max-w-md w-full rounded-3xl bg-[#13151B] text-white border border-[#232632] ring-0 py-0 shadow-none">
          <CardContent className="p-8 text-center space-y-4">
            <Lock className="w-10 h-10 text-[#FF5218] mx-auto" />
            <h1 className="text-xl font-extrabold">{currentLesson.title}</h1>
            <p className="text-xs text-[#8B92A7]">
              Cet atelier pratique est réservé aux membres disposant d&apos;un accès actif.
            </p>
            <Button
              nativeButton={false}
              render={
                <Link
                  href={`/cours/${course.slug}/lecons/${currentLesson.id}`}
                  className="px-5 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
                />
              }
            >
              Retour à la leçon
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!isLessonEligibleForBrowserIde(course, currentLesson)) {
    return (
      <div className="min-h-screen bg-[#0B0D12] flex items-center justify-center p-6">
        <Card className="max-w-md w-full rounded-3xl bg-[#13151B] text-white border border-[#232632] ring-0 py-0 shadow-none">
          <CardContent className="p-8 text-center space-y-4">
            <h1 className="text-xl font-extrabold">{currentLesson.title}</h1>
            <p className="text-xs text-[#8B92A7]">
              Cette leçon ne contient pas d&apos;exercice de code interactif dans le navigateur.
            </p>
            <Button
              nativeButton={false}
              render={
                <Link
                  href={`/cours/${course.slug}/lecons/${currentLesson.id}`}
                  className="px-5 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
                />
              }
            >
              Retour à la leçon
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <CoursePracticeStudio
      course={course}
      currentLesson={currentLesson}
    />
  );
}
