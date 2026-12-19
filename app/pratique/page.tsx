import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildBreadcrumbJsonLd } from '@/lib/seo/jsonld';
import { buildStaticRouteMetadata } from '@/lib/seo/server';
import PratiqueClient from './PratiqueClient';

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticRouteMetadata('/pratique');
}

export default function PratiquePage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: 'Accueil', path: '/' },
          { name: 'Lab de pratique', path: '/pratique' },
        ])}
      />
      <PratiqueClient />
    </>
  );
}
