import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildBreadcrumbJsonLd } from '@/lib/seo/jsonld';
import { buildMetadata } from '@/lib/seo/metadata';
import { getProjectSeoData } from '@/lib/seo/server';
import ProjectDetailClient from './ProjectDetailClient';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const proj = await getProjectSeoData(slug);

  if (!proj) {
    return buildMetadata({
      title: 'Projet guidé introuvable',
      description: 'Ce projet guidé n’est pas disponible sur Learnity.',
      path: `/projets/${slug}`,
      noIndex: true,
    });
  }

  return buildMetadata({
    title: proj.seo?.metaTitle || `${proj.title} — Projet guidé (${proj.difficulty})`,
    description: proj.seo?.metaDescription || `${proj.tagline} ${proj.description}`,
    path: `/projets/${proj.slug}`,
    canonicalOverride: proj.seo?.canonicalUrl ?? null,
    ogImage: proj.seo?.ogImageUrl ?? null,
    keywords: proj.seo?.keywords ?? [proj.title, ...proj.skills, 'projet guidé'],
    noIndex: !proj.isPublished || Boolean(proj.seo?.noIndex),
  });
}

export default async function ProjectDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const proj = await getProjectSeoData(slug);

  return (
    <>
      {proj && (
        <JsonLd
          data={buildBreadcrumbJsonLd([
            { name: 'Accueil', path: '/' },
            { name: 'Projets guidés', path: '/projets' },
            { name: proj.title, path: `/projets/${proj.slug}` },
          ])}
        />
      )}
      <ProjectDetailClient />
    </>
  );
}
