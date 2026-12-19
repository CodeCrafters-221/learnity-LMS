import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import {
  buildBreadcrumbJsonLd,
  buildCourseJsonLd,
} from '@/lib/seo/jsonld';
import { buildMetadata } from '@/lib/seo/metadata';
import { getCourseSeoData } from '@/lib/seo/server';
import CourseDetailClient from './CourseDetailClient';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const course = await getCourseSeoData(slug);

  if (!course) {
    return buildMetadata({
      title: 'Formation introuvable',
      description: 'Cette formation n’est pas disponible sur Learnity.',
      path: `/cours/${slug}`,
      noIndex: true,
    });
  }

  const isIndexable = course.status === 'Publié' && !course.seo?.noIndex;
  const title =
    course.seo?.metaTitle ||
    `${course.title} — Formation ${course.technology} (${course.level})`;
  const description =
    course.seo?.metaDescription ||
    `${course.subtitle} ${course.lessonCount} leçons (${course.totalDuration}), ${course.quizCount} quiz corrigés. 3 leçons gratuites sur Learnity.`;

  return buildMetadata({
    title,
    description,
    path: `/cours/${course.slug}`,
    canonicalOverride: course.seo?.canonicalUrl ?? null,
    ogImage: course.seo?.ogImageUrl ?? null,
    useSegmentOgImage: !course.seo?.ogImageUrl,
    keywords: course.seo?.keywords ?? [
      course.title,
      course.technology,
      course.domain,
      `formation ${course.technology}`,
      `cours ${course.technology} français`,
      ...course.tags,
    ],
    noIndex: !isIndexable,
  });
}

export default async function CourseDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const course = await getCourseSeoData(slug);

  return (
    <>
      {course && (
        <JsonLd
          data={[
            buildCourseJsonLd({
              slug: course.slug,
              title: course.title,
              description: course.seo?.metaDescription || course.subtitle,
              level: course.level,
              technology: course.technology,
              domain: course.domain,
              totalDuration: course.totalDuration,
              lifetimePriceFcfa: course.lifetimePriceFcfa,
              lessonCount: course.lessonCount,
              ratingValue: course.ratingValue,
              reviewCount: course.reviewCount,
              ueCode: course.ueCode,
            }),
            buildBreadcrumbJsonLd([
              { name: 'Accueil', path: '/' },
              { name: 'Formations', path: '/formations' },
              { name: course.title, path: `/cours/${course.slug}` },
            ]),
          ]}
        />
      )}
      <CourseDetailClient />
    </>
  );
}
