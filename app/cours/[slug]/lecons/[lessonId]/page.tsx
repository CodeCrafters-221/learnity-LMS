import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildBreadcrumbJsonLd } from '@/lib/seo/jsonld';
import { buildMetadata } from '@/lib/seo/metadata';
import { getLessonSeoData } from '@/lib/seo/server';
import LessonPlayerClient from './LessonPlayerClient';

interface PageProps {
  params: Promise<{ slug: string; lessonId: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug, lessonId } = await params;
  const rawData = await getLessonSeoData(slug, lessonId);
  const data = rawData && rawData.kind !== 'reinforcement' ? rawData : null;

  if (!data) {
    return buildMetadata({
      title: 'Leçon introuvable',
      description: 'Cette leçon n’est pas disponible sur Learnity.',
      path: `/cours/${slug}/lecons/${lessonId}`,
      noIndex: true,
    });
  }

  const isIndexable = data.courseStatus === 'Publié' && data.isFreePreview;

  return buildMetadata({
    title: `${data.lessonTitle} — ${data.courseTitle}`,
    description:
      data.lessonSummary ||
      `Découvre la leçon « ${data.lessonTitle} » (${data.lessonDuration}) du cours ${data.courseTitle} sur Learnity.`,
    path: `/cours/${data.courseSlug}/lecons/${data.lessonId}`,
    keywords: [
      data.lessonTitle,
      data.courseTitle,
      data.courseTechnology,
      data.courseDomain,
    ],
    noIndex: !isIndexable,
  });
}

export default async function LessonPlayerPage({ params }: PageProps) {
  const { slug, lessonId } = await params;
  const rawData = await getLessonSeoData(slug, lessonId);
  const data = rawData && rawData.kind !== 'reinforcement' ? rawData : null;

  return (
    <>
      {data && (
        <JsonLd
          data={buildBreadcrumbJsonLd([
            { name: 'Accueil', path: '/' },
            { name: 'Formations', path: '/formations' },
            { name: data.courseTitle, path: `/cours/${data.courseSlug}` },
            {
              name: data.lessonTitle,
              path: `/cours/${data.courseSlug}/lecons/${data.lessonId}`,
            },
          ])}
        />
      )}
      <LessonPlayerClient />
    </>
  );
}
