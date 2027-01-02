import { cache } from 'react';
import type { Metadata } from 'next';
import { fetchQuery } from 'convex/nextjs';
import { api } from '@/convex/_generated/api';
import { isConvexConfigured } from '@/lib/convex/config';
import { buildMetadata } from '@/lib/seo/metadata';
import {
  PublicPortfolioView,
  type PublicPortfolioData,
} from '@/components/portfolio/PublicPortfolioView';

interface PageProps {
  params: Promise<{ slug: string }>;
}

const getPublicPortfolio = cache(
  async (slug: string): Promise<PublicPortfolioData | null> => {
    if (!isConvexConfigured()) return null;
    try {
      const result = await fetchQuery(
        api.studentPortfolios.getPublicPortfolioBySlug,
        { slug }
      );
      return (result as PublicPortfolioData | null) ?? null;
    } catch {
      return null;
    }
  }
);

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const portfolio = await getPublicPortfolio(slug);

  if (!portfolio) {
    return buildMetadata({
      title: 'Portfolio privé ou introuvable',
      description: 'Ce portfolio Learnity est privé ou n’existe pas.',
      path: `/u/${encodeURIComponent(slug)}`,
      noIndex: true,
    });
  }

  const description = [portfolio.profile.headline, portfolio.profile.bio]
    .filter(Boolean)
    .join(' — ');

  return buildMetadata({
    title: `${portfolio.user.name} — Portfolio Learnity`,
    description:
      description ||
      `Découvrez les projets interactifs, certificats vérifiés et compétences de ${portfolio.user.name} sur Learnity.`,
    path: `/u/${encodeURIComponent(portfolio.profile.publicSlug || slug)}`,
    ogType: 'website',
    keywords: [
      portfolio.user.name,
      'portfolio développeur',
      'Learnity',
      ...portfolio.profile.customSkills,
    ],
  });
}

export default async function PublicPortfolioPage({ params }: PageProps) {
  const { slug } = await params;
  const portfolio = await getPublicPortfolio(slug);

  return <PublicPortfolioView portfolio={portfolio} slug={slug} />;
}
