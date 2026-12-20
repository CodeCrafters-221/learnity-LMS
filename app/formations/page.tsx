import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildBreadcrumbJsonLd } from '@/lib/seo/jsonld';
import { buildStaticRouteMetadata } from '@/lib/seo/server';
import { getFormationsPageData } from '@/lib/server/formations-page';
import FormationsClient from './FormationsClient';

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticRouteMetadata('/formations');
}

export default async function FormationsPage() {
  const { courses, categories } = await getFormationsPageData();

  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: 'Accueil', path: '/' },
          { name: 'Formations', path: '/formations' },
        ])}
      />
      <FormationsClient
        initialCourses={courses}
        initialCategories={categories}
      />
    </>
  );
}
