import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PracticeStudio } from '@/components/lab/PracticeStudio';
import { JsonLd } from '@/components/seo/JsonLd';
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
    title: `${proj.title} — Projet guidé (${proj.difficulty})`,
    description: `${proj.tagline} ${proj.description}`,
    path: `/projets/${proj.slug}`,
    keywords: [proj.title, ...proj.skills, 'projet guidé'],
    noIndex: !proj.isPublished,
    seoOverride: proj.seo,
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
    notFound();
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
