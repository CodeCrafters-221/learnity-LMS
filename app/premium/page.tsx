import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import { PRICING_FAQS } from '@/lib/data/pricing-faqs';
import { buildBreadcrumbJsonLd, buildFaqJsonLd } from '@/lib/seo/jsonld';
import { buildStaticRouteMetadata } from '@/lib/seo/server';
import PremiumClient from './PremiumClient';

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticRouteMetadata('/premium');
}

export default function PremiumPage() {
  return (
    <>
      <JsonLd
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Accueil', path: '/' },
            { name: 'Tarifs & Abonnement Premium', path: '/premium' },
          ]),
          buildFaqJsonLd(PRICING_FAQS),
        ]}
      />
      <PremiumClient />
    </>
  );
}
