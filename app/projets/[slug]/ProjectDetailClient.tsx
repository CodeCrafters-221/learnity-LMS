'use client';

import { useParams } from 'next/navigation';
import Link from 'next/link';
import { PracticeStudio } from '@/components/lab/PracticeStudio';
import { useAppState } from '@/components/providers/AppProvider';
import { Button } from '@/components/ui/button';

export default function ProjetWorkspacePage() {
  const params = useParams<{ slug: string }>();
  const { state, loading } = useAppState();
  const slug = params?.slug ?? '';

  const project = (state?.guidedProjects ?? []).find((p) => p.slug === slug);
  const sub = (state?.projectSubmissions ?? []).find((s) => s.projectSlug === slug);

  if (loading && !state) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center text-sm text-[#6E6B65]">
        Chargement de l’espace projet...
      </div>
    );
  }

  if (!project) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <h1 className="text-xl font-extrabold text-[#141413]">Projet introuvable</h1>
        <Button
          nativeButton={false}
          render={<Link href="/projets" className="px-4 h-10 rounded-xl bg-[#141413] text-white text-xs font-bold" />}
        >
          Retour aux projets
        </Button>
      </div>
    );
  }

  const primaryLang = project.starterFiles.ts.trim()
    ? 'typescript'
    : project.starterFiles.js.trim()
      ? 'javascript'
      : 'html';

  const allCourses = [...(state?.courses ?? []), ...(state?.renforcementCourses ?? [])];
  const linkedCourse = project.courseSlug
    ? allCourses.find((c) => c.slug === project.courseSlug)
    : undefined;

  return (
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
      courseHref={linkedCourse ? `/cours/${linkedCourse.slug}` : undefined}
      courseTitle={linkedCourse?.title}
      initialPublishedToPortfolio={Boolean(sub?.publishedToPortfolio)}
      skills={project.skills}
    />
  );
}
