'use client';

import { useParams } from 'next/navigation';
import Link from 'next/link';
import { PracticeStudio } from '@/components/lab/PracticeStudio';
import { useAppState } from '@/components/providers/AppProvider';
import { Button } from '@/components/ui/button';

export default function PratiqueWorkspacePage() {
  const params = useParams<{ slug: string }>();
  const { state, loading } = useAppState();
  const slug = params?.slug ?? '';

  const exercise = (state?.codingExercises ?? []).find((e) => e.slug === slug);
  const challenge = (state?.codingChallenges ?? []).find((c) => c.slug === slug);

  if (loading && !state) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center text-sm text-[#6E6B65]">
        Chargement de l’environnement de code...
      </div>
    );
  }

  if (exercise) {
    const allCourses = [...(state?.courses ?? []), ...(state?.renforcementCourses ?? [])];
    const linkedCourse = exercise.courseSlug
      ? allCourses.find((c) => c.slug === exercise.courseSlug)
      : undefined;
    return (
      <PracticeStudio
        mode="exercise"
        targetId={exercise.id}
        targetSlug={exercise.slug}
        title={exercise.title}
        description={exercise.description}
        difficulty={exercise.difficulty}
        durationLabel={`${exercise.durationMinutes} min`}
        xpReward={exercise.xpReward}
        primaryLanguage={exercise.primaryLanguage}
        objectives={exercise.objectives}
        instructions={exercise.instructions}
        validationCriteria={exercise.validationCriteria}
        starterFiles={exercise.starterFiles}
        tests={exercise.tests}
        solutionFiles={exercise.solutionFiles}
        solutionExplanation={exercise.solutionExplanation}
        scrimSteps={exercise.scrimSteps}
        backHref="/pratique"
        backLabel="Exercices & Défis"
        courseHref={linkedCourse ? `/cours/${linkedCourse.slug}` : undefined}
        courseTitle={linkedCourse?.title}
      />
    );
  }

  if (challenge) {
    return (
      <PracticeStudio
        mode="challenge"
        targetId={challenge.id}
        targetSlug={challenge.slug}
        title={challenge.title}
        description={challenge.description}
        difficulty={challenge.difficulty}
        durationLabel={`${challenge.estimatedMinutes} min`}
        xpReward={challenge.xpReward}
        primaryLanguage={challenge.primaryLanguage}
        objectives={challenge.objectives}
        instructions={challenge.instructions}
        validationCriteria={challenge.validationCriteria}
        starterFiles={challenge.starterFiles}
        tests={challenge.tests}
        solutionFiles={challenge.solutionFiles}
        solutionExplanation={challenge.solutionExplanation}
        scrimSteps={challenge.scrimSteps}
        backHref="/pratique"
        backLabel="Exercices & Défis"
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center p-6 text-center space-y-4">
      <h1 className="text-xl font-extrabold text-[#141413]">
        Exercice ou défi introuvable
      </h1>
      <p className="text-sm text-[#6E6B65]">
        Ce module pratique n’existe pas ou n’est pas encore publié.
      </p>
      <Button
        nativeButton={false}
        render={<Link href="/pratique" className="px-4 h-10 rounded-xl bg-[#141413] text-white text-xs font-bold" />}
      >
        Retour au laboratoire
      </Button>
    </div>
  );
}
