import type { Metadata } from 'next';
import { FooterServer } from '@/components/layout/FooterServer';
import { Navbar } from '@/components/layout/Navbar';
import { JsonLd } from '@/components/seo/JsonLd';
import { PRICING_FAQS } from '@/lib/data/pricing-faqs';
import { buildBreadcrumbJsonLd, buildFaqJsonLd } from '@/lib/seo/jsonld';
import { buildStaticRouteMetadata } from '@/lib/seo/server';
import PremiumClient from './PremiumClient';

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticRouteMetadata('/premium');
}

export default function PremiumPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <JsonLd
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Accueil', path: '/' },
            { name: 'Tarifs & Abonnement Premium', path: '/premium' },
          ]),
          buildFaqJsonLd(PRICING_FAQS),
        ]}
      />
      <Navbar />
      <PremiumClient />
      <FooterServer />
    </div>
  );
}
