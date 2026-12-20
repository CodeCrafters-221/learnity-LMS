import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import {
  buildBreadcrumbJsonLd,
  buildCourseJsonLd,
} from '@/lib/seo/jsonld';
import { buildMetadata } from '@/lib/seo/metadata';
import { getUeSeoData } from '@/lib/seo/server';
import { getUeDetailPageData } from '@/lib/server/ue-page';
import UeDetailClient from './UeDetailClient';

interface PageProps {
  params: Promise<{ code: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params;
  const decodedCode = decodeURIComponent(code);
  const ue = await getUeSeoData(decodedCode);

  if (!ue) {
    return buildMetadata({
      title: `UE ${decodedCode.toUpperCase()} — Renforcement UNCHK`,
      description:
        'Unité d’enseignement de renforcement universitaire UNCHK sur Learnity.',
      path: `/renforcement/ue/${encodeURIComponent(decodedCode)}`,
      noIndex: true,
    });
  }

  const isIndexable = ue.status === 'Publié' && !ue.seo?.noIndex;
  const title =
    ue.seo?.metaTitle ||
    `${ue.ueCode} : ${ue.title} — Renforcement UNCHK${ue.semester ? ` (${ue.semester})` : ''}`;
  const description =
    ue.seo?.metaDescription ||
    `${ue.subtitle} Fiches de révision, TD corrigés et préparation aux examens UNCHK sur Learnity.`;

  return buildMetadata({
    title,
    description,
    path: `/renforcement/ue/${encodeURIComponent(ue.ueCode)}`,
    canonicalOverride: ue.seo?.canonicalUrl ?? null,
    ogImage: ue.seo?.ogImageUrl ?? null,
    keywords: ue.seo?.keywords ?? [
      ue.ueCode,
      ue.title,
      'UNCHK',
      'renforcement UNCHK',
      ue.semester ?? 'Licence',
      ...ue.tags,
    ],
    noIndex: !isIndexable,
  });
}

export default async function UeDetailPage({ params }: PageProps) {
  const { code } = await params;
  const decodedCode = decodeURIComponent(code);
  const [ue, initialData] = await Promise.all([
    getUeSeoData(decodedCode),
    getUeDetailPageData(decodedCode),
  ]);

  return (
    <>
      {ue && (
        <JsonLd
          data={[
            buildCourseJsonLd({
              slug: ue.slug,
              path: `/renforcement/ue/${encodeURIComponent(ue.ueCode)}`,
              title: `${ue.ueCode} — ${ue.title}`,
              description: ue.seo?.metaDescription || ue.subtitle,
              level: ue.level,
              totalDuration: ue.totalDuration,
              lessonCount: ue.lessonCount,
              ueCode: ue.ueCode,
            }),
            buildBreadcrumbJsonLd([
              { name: 'Accueil', path: '/' },
              { name: 'Renforcement UNCHK', path: '/renforcement' },
              {
                name: `${ue.ueCode} — ${ue.title}`,
                path: `/renforcement/ue/${encodeURIComponent(ue.ueCode)}`,
              },
            ]),
          ]}
        />
      )}
      <UeDetailClient initialData={initialData} />
    </>
  );
}
