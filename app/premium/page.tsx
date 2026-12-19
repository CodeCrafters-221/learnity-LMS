import type { Metadata } from 'next';
import { buildStaticRouteMetadata } from '@/lib/seo/server';
import PremiumClient from './PremiumClient';

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticRouteMetadata('/abonnement', {
    canonicalPath: '/abonnement',
  });
}

export default function PremiumPage() {
  return <PremiumClient />;
}
