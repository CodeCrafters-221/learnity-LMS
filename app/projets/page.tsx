import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildBreadcrumbJsonLd } from '@/lib/seo/jsonld';
import { buildStaticRouteMetadata } from '@/lib/seo/server';
import ProjetsClient from './ProjetsClient';

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticRouteMetadata('/projets');
}

export default function ProjetsPage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: 'Accueil', path: '/' },
          { name: 'Projets guidés', path: '/projets' },
        ])}
      />
      <ProjetsClient />
    </>
  );
}
