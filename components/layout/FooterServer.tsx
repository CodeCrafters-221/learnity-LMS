import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { ConvexHttpClient } from 'convex/browser';
import { api } from '@/convex/_generated/api';
import { getConvexUrl } from '@/lib/convex/config';
import { Footer } from './Footer';

const FALLBACK_DOMAINS = ['Développement web', 'Développement mobile', 'IA'];

const getCachedFooterDomains = unstable_cache(
  async (): Promise<string[]> => {
    const convexUrl = getConvexUrl();
    if (!convexUrl) return FALLBACK_DOMAINS;
    try {
      const client = new ConvexHttpClient(convexUrl);
      const categories = await client.query(api.categories.list, {});
      const domains = (categories ?? [])
        .filter((cat) => cat.isActive)
        .map((cat) => cat.domain)
        .slice(0, 5);
      return domains.length > 0 ? domains : FALLBACK_DOMAINS;
    } catch {
      return FALLBACK_DOMAINS;
    }
  },
  ['footer-domains'],
  { revalidate: 60 }
);

const getFooterDomains = cache(async (): Promise<string[]> => {
  return getCachedFooterDomains();
});

export async function FooterServer() {
  const domains = await getFooterDomains();
  return <Footer domains={domains} />;
}
