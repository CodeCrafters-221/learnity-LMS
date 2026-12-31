import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildBreadcrumbJsonLd } from '@/lib/seo/jsonld';
import { buildStaticRouteMetadata } from '@/lib/seo/server';
import RenforcementClient from './RenforcementClient';

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticRouteMetadata('/renforcement');
}

export default function RenforcementPage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: 'Accueil', path: '/' },
          { name: 'Renforcement UNCHK', path: '/renforcement' },
        ])}
      />
      <RenforcementClient />
    </>
  );
}
