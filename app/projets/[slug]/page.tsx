import type { Metadata } from 'next';
import Link from 'next/link';
import { PracticeStudio } from '@/components/lab/PracticeStudio';
import { JsonLd } from '@/components/seo/JsonLd';
import { Button } from '@/components/ui/button';
import { buildBreadcrumbJsonLd } from '@/lib/seo/jsonld';
import { buildMetadata } from '@/lib/seo/metadata';
import { getProjectSeoData } from '@/lib/seo/server';
import { getProjectDetailPageData } from '@/lib/server/lab-pages';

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
  const [proj, pageData] = await Promise.all([
    getProjectSeoData(slug),
    getProjectDetailPageData(slug),
  ]);

  const jsonLd = proj ? (
    <JsonLd
      data={buildBreadcrumbJsonLd([
        { name: 'Accueil', path: '/' },
        { name: 'Projets guidés', path: '/projets' },
        { name: proj.title, path: `/projets/${proj.slug}` },
      ])}
    />
  ) : null;

  if (!pageData) {
    return (
      <>
        {jsonLd}
        <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center p-6 text-center space-y-4">
          <h1 className="text-xl font-extrabold text-[#141413]">Projet introuvable</h1>
          <Button
            nativeButton={false}
            render={
              <Link
                href="/projets"
                className="px-4 h-10 rounded-xl bg-[#141413] text-white text-xs font-bold"
              />
            }
          >
            Retour aux projets
          </Button>
        </div>
      </>
    );
  }

  const { project, courseHref, courseTitle, initialPublishedToPortfolio } = pageData;
  const primaryLang = project.starterFiles.ts.trim()
    ? 'typescript'
    : project.starterFiles.js.trim()
      ? 'javascript'
      : 'html';

  return (
    <>
      {jsonLd}
      <PracticeStudio
        mode="project"
        targetId={project.id}
        targetSlug={project.slug}
        title={project.title}
        description={project.description}
        difficulty={project.difficulty}
        durationLabel={project.estimatedHours}
        xpReward={project.xpReward}
        primaryLanguage={primaryLang}
        objectives={project.objectives}
        instructions={project.instructions}
        validationCriteria={project.validationCriteria}
        starterFiles={project.starterFiles}
        tests={project.tests}
        solutionFiles={project.solutionFiles}
        solutionExplanation={project.solutionExplanation}
        scrimSteps={project.scrimSteps}
        backHref="/projets"
        backLabel="Projets guidés"
        courseHref={courseHref}
        courseTitle={courseTitle}
        initialPublishedToPortfolio={initialPublishedToPortfolio}
        skills={project.skills}
      />
    </>
  );
}
