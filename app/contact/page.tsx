import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildBreadcrumbJsonLd } from '@/lib/seo/jsonld';
import { buildStaticRouteMetadata } from '@/lib/seo/server';
import ContactClient from './ContactClient';

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticRouteMetadata('/contact');
}

export default function ContactPage() {
  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: 'Accueil', path: '/' },
          { name: 'Contact', path: '/contact' },
        ])}
      />
      <ContactClient />
    </>
  );
}
