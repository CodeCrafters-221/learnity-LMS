import type { Metadata } from 'next';
import Link from 'next/link';
import { PracticeStudio } from '@/components/lab/PracticeStudio';
import { JsonLd } from '@/components/seo/JsonLd';
import { Button } from '@/components/ui/button';
import { buildBreadcrumbJsonLd } from '@/lib/seo/jsonld';
import { buildMetadata } from '@/lib/seo/metadata';
import { getExerciseSeoData } from '@/lib/seo/server';
import { getPracticeExercisePageData } from '@/lib/server/lab-pages';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const ex = await getExerciseSeoData(slug);

  if (!ex) {
    return buildMetadata({
      title: 'Exercice introuvable',
      description: 'Cet exercice de code n’est pas disponible sur Learnity.',
      path: `/pratique/${slug}`,
      noIndex: true,
    });
  }

  return buildMetadata({
    title: ex.seo?.metaTitle || `${ex.title} — Exercice ${ex.category} (${ex.difficulty})`,
    description: ex.seo?.metaDescription || ex.description,
    path: `/pratique/${ex.slug}`,
    canonicalOverride: ex.seo?.canonicalUrl ?? null,
    ogImage: ex.seo?.ogImageUrl ?? null,
    keywords: ex.seo?.keywords ?? [
      ex.title,
      ex.category,
      `exercice ${ex.category}`,
      ex.difficulty,
    ],
    noIndex: !ex.isPublished || Boolean(ex.seo?.noIndex),
  });
}

export default async function PracticeExercisePage({ params }: PageProps) {
  const { slug } = await params;
  const [ex, pageData] = await Promise.all([
    getExerciseSeoData(slug),
    getPracticeExercisePageData(slug),
  ]);

  const jsonLd = ex ? (
    <JsonLd
      data={buildBreadcrumbJsonLd([
        { name: 'Accueil', path: '/' },
        { name: 'Lab de pratique', path: '/pratique' },
        { name: ex.title, path: `/pratique/${ex.slug}` },
      ])}
    />
  ) : null;

  if (!pageData) {
    return (
      <>
        {jsonLd}
        <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center p-6 text-center space-y-4">
          <h1 className="text-xl font-extrabold text-[#141413]">
            Exercice ou défi introuvable
          </h1>
          <p className="text-sm text-[#6E6B65]">
            Ce module pratique n’existe pas ou n’est pas encore publié.
          </p>
          <Button
            nativeButton={false}
            render={
              <Link
                href="/pratique"
                className="px-4 h-10 rounded-xl bg-[#141413] text-white text-xs font-bold"
              />
            }
          >
            Retour au laboratoire
          </Button>
        </div>
      </>
    );
  }

  if (pageData.kind === 'exercise') {
    const { exercise, courseHref, courseTitle } = pageData;
    return (
      <>
        {jsonLd}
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
          courseHref={courseHref}
          courseTitle={courseTitle}
        />
      </>
    );
  }

  const { challenge } = pageData;
  return (
    <>
      {jsonLd}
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
    </>
  );
}
