'use client';

import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FolderGit2,
  Globe,
  Layers,
} from 'lucide-react';
import { LearnerShell } from '@/components/layout/LearnerShell';
import { useAppState } from '@/components/providers/AppProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export default function ProjetsPage() {
  const { state } = useAppState();
  const projects = (state?.guidedProjects ?? []).filter((p) => p.isPublished);
  const projectSubs = state?.projectSubmissions ?? [];

  const subBySlug = new Map(projectSubs.map((s) => [s.projectSlug, s]));
  const allCourses = [...(state?.courses ?? []), ...(state?.renforcementCourses ?? [])];
  const courseBySlug = new Map(allCourses.map((c) => [c.slug, c]));

  return (
    <LearnerShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
              Projets concrets · Mise en pratique
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground mt-0.5">
              Construis des projets réels
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              Réalise 5 applications complètes dans l’éditeur Monaco puis publie-les en un clic sur ton portfolio étudiant.
            </p>
          </div>

          <Button
            nativeButton={false}
            render={
              <Link
                href="/portfolio"
                className="h-10 px-4 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold whitespace-nowrap shrink-0"
              />
            }
          >
            <Globe className="w-4 h-4 mr-1.5" />
            Voir mon portfolio
          </Button>
        </div>

        {projects.length === 0 ? (
          <Card className="rounded-2xl border border-dashed border-input bg-white ring-0 py-0 shadow-none">
            <CardContent className="p-8 text-center space-y-2">
              <p className="text-sm font-bold text-foreground">
                Aucun projet guidé publié pour le moment
              </p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                Les projets apparaîtront ici dès qu’un projet sera publié dans le catalogue.
              </p>
            </CardContent>
          </Card>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {projects.map((proj) => {
            const sub = subBySlug.get(proj.slug);
            const published = Boolean(sub?.publishedToPortfolio);
            const isCompleted = Boolean(
              sub &&
                ((sub.totalTests > 0 && sub.testsPassed >= sub.totalTests) ||
                  sub.xpAwarded > 0)
            );
            const hasStarted = Boolean(sub);

            const accentHeaderClass =
              proj.accentVariant === 'dark'
                ? 'bg-[#141413] text-white'
                : proj.accentVariant === 'orange'
                  ? 'bg-[#FF5218] text-white'
                  : proj.accentVariant === 'yellow'
                    ? 'bg-[#FCE068] text-[#141413]'
                    : proj.accentVariant === 'peach'
                      ? 'bg-[#FFE4D6] text-foreground'
                      : 'bg-muted text-foreground';

            return (
              <Card
                key={proj.id}
                className="rounded-2xl border border-border bg-white ring-0 py-0 overflow-hidden shadow-none flex flex-col justify-between"
              >
                <div>
                  <div className={`px-5 py-4 flex items-center justify-between gap-2 ${accentHeaderClass}`}>
                    <span className="inline-flex items-center gap-2 text-xs font-mono font-bold uppercase tracking-wider">
                      <FolderGit2 className="w-4 h-4" />
                      {proj.difficulty} · {proj.estimatedHours}
                    </span>
                    <span className="text-xs font-mono font-bold tabular-nums">
                      {isCompleted ? 'XP gagné' : `+${proj.xpReward} XP`}
                    </span>
                  </div>

                  <CardContent className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-lg font-extrabold text-foreground">
                        {proj.title}
                      </h2>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isCompleted && (
                          <Badge className="bg-success-subtle text-success-foreground border border-success-border text-[11px] font-bold h-auto py-0.5 px-2 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                            Validé
                          </Badge>
                        )}
                        {published && (
                          <Badge className="bg-info-subtle text-info-foreground border border-info-border text-[11px] font-bold h-auto py-0.5 px-2 shrink-0">
                            <Globe className="w-3 h-3 mr-1" />
                            Publié
                          </Badge>
                        )}
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-[#4D4A44] leading-relaxed">
                      {proj.description}
                    </p>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {proj.skills.map((skill) => (
                        <span
                          key={skill}
                          className="px-2.5 py-0.5 rounded-lg bg-background border border-border text-[11px] font-semibold text-[#3D3B37]"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>

                    {proj.courseSlug && courseBySlug.get(proj.courseSlug) && (
                      <div className="pt-1">
                        <Link
                          href={`/cours/${proj.courseSlug}`}
                          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#3D3B37] hover:text-[#FF5218] bg-background border border-border hover:border-[#FF5218]/40 rounded-lg px-2.5 py-1 transition-colors"
                        >
                          <BookOpen className="w-3 h-3 text-[#FF5218]" />
                          <span className="truncate max-w-[280px]">
                            Cours associé : {courseBySlug.get(proj.courseSlug)?.title}
                          </span>
                        </Link>
                      </div>
                    )}
                  </CardContent>
                </div>

                <div className="px-5 py-3.5 border-t border-border flex items-center justify-between gap-3">
                  <span className="text-xs text-muted-foreground inline-flex items-center gap-1.5 tabular-nums">
                    <Layers className="w-3.5 h-3.5" />
                    {sub
                      ? `${sub.testsPassed}/${sub.totalTests} tests validés`
                      : `${proj.tests.length} critères auto-testés`}
                  </span>
                  <Button
                    nativeButton={false}
                    render={
                      <Link
                        href={`/projets/${proj.slug}`}
                        className="h-9 px-4 rounded-xl bg-[#141413] hover:bg-[#FF5218] text-white text-xs font-bold whitespace-nowrap transition-colors"
                      />
                    }
                  >
                    {isCompleted
                      ? 'Revoir le projet'
                      : hasStarted
                        ? 'Continuer le projet'
                        : 'Démarrer le projet'}
                    <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
        )}
      </div>
    </LearnerShell>
  );
}
