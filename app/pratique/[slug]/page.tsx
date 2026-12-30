import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { PracticeStudio } from '@/components/lab/PracticeStudio';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';
import { createNoIndexMetadata } from '@/lib/seo/metadata';
import { getPracticeExercisePageData } from '@/lib/server/lab-pages';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  return createNoIndexMetadata(
    'Atelier pratique',
    'Connecte-toi pour accéder aux exercices interactifs et défis de code Learnity.'
  );
}

export default async function PracticeExercisePage({ params }: PageProps) {
  const { slug } = await params;

  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    const isAuth = convexServer
      ? await convexServer.isAuthenticated().catch(() => false)
      : false;
    if (!isAuth) {
      redirect(`/connexion?redirect=${encodeURIComponent(`/pratique/${slug}`)}`);
    }
  } else {
    const store = await loadStoreAsync();
    const user = await getSessionUser(store);
    if (!user) {
      redirect(`/connexion?redirect=${encodeURIComponent(`/pratique/${slug}`)}`);
    }
  }

  const pageData = await getPracticeExercisePageData(slug);

  if (!pageData) {
    notFound();
  }

  if (pageData.kind === 'exercise') {
    const { exercise, courseHref, courseTitle } = pageData;
    return (
      <PracticeStudio
        mode="exercise"
        targetId={exercise.id}
        targetSlug={exercise.slug}
        title={exercise.title}
        description={exercise.description}
        category={exercise.category}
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
        sandboxUrl={exercise.sandboxUrl}
        scrimSteps={exercise.scrimSteps}
        backHref="/pratique"
        backLabel="Exercices & Défis"
        courseHref={courseHref}
        courseTitle={courseTitle}
      />
    );
  }

  const { challenge } = pageData;
  return (
    <PracticeStudio
      mode="challenge"
      targetId={challenge.id}
      targetSlug={challenge.slug}
      title={challenge.title}
      description={challenge.description}
      tags={challenge.tags}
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
      sandboxUrl={challenge.sandboxUrl}
      scrimSteps={challenge.scrimSteps}
      backHref="/pratique"
      backLabel="Exercices & Défis"
    />
  );
}
