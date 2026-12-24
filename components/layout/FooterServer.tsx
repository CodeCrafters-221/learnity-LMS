import { cache } from 'react';
import { fetchQuery } from 'convex/nextjs';
import { api } from '@/convex/_generated/api';
import { isConvexConfigured } from '@/lib/convex/config';
import { Footer } from './Footer';

const FALLBACK_DOMAINS = ['Développement web', 'Développement mobile', 'IA'];

const getFooterDomains = cache(async (): Promise<string[]> => {
  if (!isConvexConfigured()) return FALLBACK_DOMAINS;
  try {
    const categories = await fetchQuery(api.categories.list, {});
    const domains = (categories ?? [])
      .filter((cat) => cat.isActive)
      .map((cat) => cat.domain)
      .slice(0, 5);
    return domains.length > 0 ? domains : FALLBACK_DOMAINS;
  } catch {
    return FALLBACK_DOMAINS;
  }
});

export async function FooterServer() {
  const domains = await getFooterDomains();
  return <Footer domains={domains} />;
}
