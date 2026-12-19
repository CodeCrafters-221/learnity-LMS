import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildBreadcrumbJsonLd } from '@/lib/seo/jsonld';
import { buildMetadata } from '@/lib/seo/metadata';
import { getExerciseSeoData } from '@/lib/seo/server';
import PracticeExerciseClient from './PracticeExerciseClient';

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
  const ex = await getExerciseSeoData(slug);

  return (
    <>
      {ex && (
        <JsonLd
          data={buildBreadcrumbJsonLd([
            { name: 'Accueil', path: '/' },
            { name: 'Lab de pratique', path: '/pratique' },
            { name: ex.title, path: `/pratique/${ex.slug}` },
          ])}
        />
      )}
      <PracticeExerciseClient />
    </>
  );
}
