import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import {
  buildBreadcrumbJsonLd,
  buildItemListJsonLd,
} from '@/lib/seo/jsonld';
import { buildStaticRouteMetadata } from '@/lib/seo/server';
import { getFormationsPageData } from '@/lib/server/formations-page';
import FormationsClient from './FormationsClient';

export const dynamic = 'force-static';
export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticRouteMetadata('/formations');
}

export default async function FormationsPage() {
  const { courses, categories } = await getFormationsPageData();
  const publishedCourses = courses.filter((c) => c.status === 'Publié');

  return (
    <>
      <JsonLd
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Accueil', path: '/' },
            { name: 'Formations', path: '/formations' },
          ]),
          ...(publishedCourses.length > 0
            ? [
                buildItemListJsonLd(
                  'Catalogue des formations Learnity',
                  publishedCourses.map((c) => ({
                    name: c.title,
                    path: `/cours/${c.slug}`,
                  }))
                ),
              ]
            : []),
        ]}
      />
      <FormationsClient
        initialCourses={courses}
        initialCategories={categories}
      />
    </>
  );
}
