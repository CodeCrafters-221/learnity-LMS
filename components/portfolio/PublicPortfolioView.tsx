'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation } from 'convex/react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Code2,
  ExternalLink,
  Eye,
  FolderGit2,
  Lock,
  MapPin,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { getConvexUrl } from '@/lib/convex/config';
import type { ProjectSubmission, WorkspaceFiles } from '@/lib/core/lab-types';
import { ProjectPreviewDialog } from '@/components/portfolio/ProjectPreviewDialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export interface PublicPortfolioProject {
  id: string;
  projectSlug: string;
  title: string;
  summary: string;
  skills: string[];
  files: WorkspaceFiles;
  testsPassed: number;
  totalTests: number;
  publishedToPortfolio: true;
  xpAwarded: number;
  updatedAt: number;
  publishedAt?: number;
}

export interface PublicPortfolioCertificate {
  id: string;
  courseTitle: string;
  verificationCode: string;
  issuedAt: number;
  score: number;
  level: string;
  instructorName: string;
}

export interface PublicPortfolioData {
  user: {
    name: string;
    initials: string;
    avatarColor: string;
    avatarUrl?: string;
    level: string;
    technologies: string[];
  };
  profile: {
    headline: string;
    bio: string;
    location: string;
    githubUrl: string;
    linkedinUrl: string;
    websiteUrl: string;
    availableForWork: boolean;
    customSkills: string[];
    publicSlug: string;
    viewCount: number;
    updatedAt: number;
  };
  publishedProjects: PublicPortfolioProject[];
  certificates: PublicPortfolioCertificate[];
  completedCourses: Array<{ title: string; slug: string }>;
  achievements: Array<{
    id: string;
    badgeSlug: string;
    title: string;
    description: string;
    category: string;
    earnedAt: number;
  }>;
  stats: {
    publishedProjectsCount: number;
    passedExercisesCount: number;
    passedChallengesCount: number;
    completedCoursesCount: number;
  };
}

function formatFrenchDate(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

function toPreviewSubmission(proj: PublicPortfolioProject): ProjectSubmission {
  return {
    id: proj.id,
    userId: '',
    projectId: proj.id,
    projectSlug: proj.projectSlug,
    title: proj.title,
    summary: proj.summary,
    skills: proj.skills,
    files: proj.files,
    testsPassed: proj.testsPassed,
    totalTests: proj.totalTests,
    publishedToPortfolio: true,
    xpAwarded: proj.xpAwarded,
    updatedAt: new Date(proj.updatedAt).toISOString(),
    publishedAt: proj.publishedAt ? new Date(proj.publishedAt).toISOString() : undefined,
  };
}

function PublicViewTracker({
  slug,
  onViewCount,
}: {
  slug: string;
  onViewCount: (count: number) => void;
}) {
  const incrementPublicView = useMutation(api.studentPortfolios.incrementPublicView);
  const trackedRef = useRef(false);

  useEffect(() => {
    if (trackedRef.current || !slug) return;
    trackedRef.current = true;

    const storageKey = `learnity_portfolio_viewed_${slug}`;
    try {
      if (typeof window !== 'undefined' && window.sessionStorage.getItem(storageKey)) {
        return;
      }
      if (typeof window !== 'undefined') {
        window.sessionStorage.setItem(storageKey, '1');
      }
    } catch {
      // Ignore sessionStorage restrictions in private browsing
    }

    void incrementPublicView({ slug })
      .then((res) => {
        if (res && typeof res.viewCount === 'number') {
          onViewCount(res.viewCount);
        }
      })
      .catch(() => {
        // Non-blocking view tracking
      });
  }, [slug, incrementPublicView, onViewCount]);

  return null;
}

export function PublicPortfolioView({
  portfolio,
  slug,
}: {
  portfolio: PublicPortfolioData | null;
  slug: string;
}) {
  const [previewProject, setPreviewProject] = useState<ProjectSubmission | null>(null);
  const [copied, setCopied] = useState(false);
  const [viewCount, setViewCount] = useState<number>(portfolio?.profile.viewCount ?? 0);
  const hasConvex = Boolean(getConvexUrl());

  useEffect(() => {
    setViewCount(portfolio?.profile.viewCount ?? 0);
  }, [portfolio?.profile.viewCount]);

  const allSkills = useMemo(() => {
    if (!portfolio) return [];
    const set = new Set<string>([
      ...(portfolio.profile.customSkills ?? []),
      ...(portfolio.user.technologies ?? []),
    ]);
    for (const proj of portfolio.publishedProjects) {
      for (const s of proj.skills) set.add(s);
    }
    return Array.from(set);
  }, [portfolio]);

  const handleShare = async () => {
    const url =
      typeof window !== 'undefined'
        ? window.location.href
        : `/u/${encodeURIComponent(portfolio?.profile.publicSlug ?? slug)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success('Lien du portfolio copié dans le presse-papiers !');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Impossible de copier le lien.');
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {portfolio && hasConvex && (
        <PublicViewTracker
          slug={portfolio.profile.publicSlug || slug}
          onViewCount={setViewCount}
        />
      )}

      {/* Standalone Public Top Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/85 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 text-sm font-extrabold text-foreground hover:opacity-90 transition-opacity"
          >
            <span className="size-8 rounded-xl bg-foreground text-background flex items-center justify-center font-extrabold text-sm">
              L
            </span>
            <span>Learnity</span>
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full bg-muted border border-border text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Portfolio public
            </span>
          </Link>

          <div className="flex items-center gap-2">
            {portfolio && (
              <Button
                type="button"
                variant="outline"
                onClick={() => void handleShare()}
                className="h-9 px-3.5 rounded-xl border-border bg-card text-xs font-bold text-foreground hover:bg-muted cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-600 dark:text-emerald-400" />
                    Lien copié
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5 mr-1.5" />
                    Partager
                  </>
                )}
              </Button>
            )}
            <Button
              nativeButton={false}
              render={
                <Link
                  href="/"
                  className="h-9 px-3.5 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold whitespace-nowrap"
                />
              }
            >
              Découvrir Learnity
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {!portfolio ? (
          <div className="py-12 sm:py-20 flex items-center justify-center">
            <Card className="max-w-md w-full rounded-3xl border border-border bg-card ring-0 py-0 shadow-none">
              <CardContent className="p-8 text-center space-y-4">
                <div className="size-12 rounded-2xl bg-muted border border-border flex items-center justify-center mx-auto text-muted-foreground">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="space-y-1.5">
                  <h1 className="text-xl font-extrabold tracking-tight text-foreground">
                    Portfolio privé ou introuvable
                  </h1>
                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                    Ce portfolio n’existe pas encore ou son propriétaire a choisi de le garder privé.
                  </p>
                </div>
                <div className="pt-2">
                  <Button
                    nativeButton={false}
                    render={
                      <Link
                        href="/"
                        className="h-10 px-5 rounded-xl bg-foreground text-background hover:bg-foreground/90 text-xs font-bold inline-flex items-center gap-1.5"
                      />
                    }
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Retour à l’accueil Learnity
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Student Header */}
            <Card className="rounded-3xl border border-border bg-card ring-0 py-0 shadow-none">
              <CardContent className="p-6 sm:p-8 flex flex-col md:flex-row md:items-start justify-between gap-6">
                <div className="flex items-start gap-4 sm:gap-5">
                  <Avatar className="size-16 sm:size-20 shrink-0">
                    {portfolio.user.avatarUrl && (
                      <AvatarImage
                        src={portfolio.user.avatarUrl}
                        alt={portfolio.user.name}
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <AvatarFallback
                      style={{ backgroundColor: portfolio.user.avatarColor || '#141413' }}
                      className="text-white text-xl font-extrabold"
                    >
                      {portfolio.user.initials}
                    </AvatarFallback>
                  </Avatar>

                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                        {portfolio.user.name}
                      </h1>
                      {portfolio.profile.availableForWork && (
                        <Badge className="bg-success-subtle text-success-foreground border border-success-border text-[11px] font-bold h-auto py-0.5 px-2.5">
                          Disponible · Stage / Junior
                        </Badge>
                      )}
                      {portfolio.user.level && (
                        <Badge
                          variant="outline"
                          className="border-border bg-muted/60 text-muted-foreground text-[11px] font-semibold h-auto py-0.5 px-2.5"
                        >
                          {portfolio.user.level}
                        </Badge>
                      )}
                    </div>

                    <p className="text-sm font-semibold text-[#FF5218]">
                      {portfolio.profile.headline || 'Apprenant · Learnity'}
                    </p>

                    {portfolio.profile.bio && (
                      <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl leading-relaxed">
                        {portfolio.profile.bio}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-muted-foreground">
                      {portfolio.profile.location && (
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5" />
                          {portfolio.profile.location}
                        </span>
                      )}
                      {portfolio.profile.githubUrl && (
                        <a
                          href={portfolio.profile.githubUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-[#FF5218]"
                        >
                          GitHub <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {portfolio.profile.linkedinUrl && (
                        <a
                          href={portfolio.profile.linkedinUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-[#FF5218]"
                        >
                          LinkedIn <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {portfolio.profile.websiteUrl && (
                        <a
                          href={portfolio.profile.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-[#FF5218]"
                        >
                          Site web <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      <span className="inline-flex items-center gap-1 text-muted-foreground/80 tabular-nums">
                        <Eye className="w-3.5 h-3.5" />
                        {viewCount} vue{viewCount > 1 ? 's' : ''}
                      </span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* 4 KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <Card className="rounded-2xl border border-border bg-card ring-0 py-0 shadow-none">
                <CardContent className="p-4 sm:p-5 space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    PROJETS PUBLIÉS
                  </p>
                  <p className="text-2xl font-extrabold text-foreground tabular-nums">
                    {portfolio.stats.publishedProjectsCount}
                  </p>
                </CardContent>
              </Card>
              <Card className="rounded-2xl border border-border bg-card ring-0 py-0 shadow-none">
                <CardContent className="p-4 sm:p-5 space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    EXERCICES VALIDÉS
                  </p>
                  <p className="text-2xl font-extrabold text-foreground tabular-nums">
                    {portfolio.stats.passedExercisesCount}
                  </p>
                </CardContent>
              </Card>
              <Card className="rounded-2xl border border-border bg-card ring-0 py-0 shadow-none">
                <CardContent className="p-4 sm:p-5 space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    DÉFIS RÉSOLUS
                  </p>
                  <p className="text-2xl font-extrabold text-foreground tabular-nums">
                    {portfolio.stats.passedChallengesCount}
                  </p>
                </CardContent>
              </Card>
              <Card className="rounded-2xl border border-border bg-card ring-0 py-0 shadow-none">
                <CardContent className="p-4 sm:p-5 space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    FORMATIONS TERMINÉES
                  </p>
                  <p className="text-2xl font-extrabold text-foreground tabular-nums">
                    {portfolio.stats.completedCoursesCount}
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Published Projects */}
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-extrabold tracking-tight text-foreground flex items-center gap-2">
                  <FolderGit2 className="w-5 h-5 text-[#FF5218]" />
                  Projets publiés
                </h2>
                <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                  {portfolio.publishedProjects.length} projet
                  {portfolio.publishedProjects.length > 1 ? 's' : ''}
                </span>
              </div>

              {portfolio.publishedProjects.length === 0 ? (
                <Card className="rounded-2xl border border-dashed border-border bg-card ring-0 py-0 shadow-none">
                  <CardContent className="p-8 text-center">
                    <p className="text-xs text-muted-foreground">
                      Aucun projet publié pour le moment.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {portfolio.publishedProjects.map((proj) => (
                    <Card
                      key={proj.id}
                      className="rounded-2xl border border-border bg-card ring-0 py-0 shadow-none flex flex-col justify-between"
                    >
                      <CardContent className="p-5 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-base font-extrabold text-foreground">
                            {proj.title}
                          </h3>
                          {proj.totalTests > 0 && (
                            <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-bold shrink-0 tabular-nums">
                              {proj.testsPassed}/{proj.totalTests} tests
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          {proj.summary}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {proj.skills.map((skill) => (
                            <span
                              key={skill}
                              className="px-2 py-0.5 rounded-md bg-muted/70 border border-border text-[11px] font-semibold text-foreground"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </CardContent>
                      <div className="px-5 py-3 border-t border-border flex items-center justify-between gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setPreviewProject(toPreviewSubmission(proj))}
                          className="h-8 px-3 rounded-lg border-border bg-card text-xs font-bold text-foreground hover:bg-muted cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 mr-1.5" />
                          Aperçu live
                        </Button>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          Sandbox
                        </span>
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </section>

            {/* Verified Certificates */}
            {portfolio.certificates.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xl font-extrabold tracking-tight text-foreground flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-[#FF5218]" />
                    Certificats vérifiés
                  </h2>
                  <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                    {portfolio.certificates.length} certificat
                    {portfolio.certificates.length > 1 ? 's' : ''}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {portfolio.certificates.map((cert) => (
                    <Card
                      key={cert.id}
                      className="rounded-2xl border border-border bg-card ring-0 py-0 shadow-none"
                    >
                      <CardContent className="p-5 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <h3 className="text-sm font-extrabold text-foreground leading-snug">
                              {cert.courseTitle}
                            </h3>
                            <p className="text-[11px] text-muted-foreground">
                              Délivré le {formatFrenchDate(cert.issuedAt)}
                              {cert.level ? ` · ${cert.level}` : ''}
                            </p>
                          </div>
                          <Badge className="bg-success-subtle text-success-foreground border border-success-border text-[10px] font-bold h-auto py-0.5 px-2 shrink-0 gap-1">
                            <ShieldCheck className="w-3 h-3" />
                            Vérifié HMAC
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span className="font-mono font-bold text-foreground bg-muted px-2 py-0.5 rounded-md border border-border">
                              {cert.verificationCode}
                            </span>
                            {typeof cert.score === 'number' && cert.score > 0 && (
                              <span className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                Score : {cert.score}%
                              </span>
                            )}
                          </div>
                          <Link
                            href={`/verifier/${encodeURIComponent(cert.verificationCode)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#FF5218] hover:underline"
                          >
                            Vérifier
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </section>
            )}

            {/* Skills + Achievements & Completed Courses */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <Card className="lg:col-span-5 rounded-2xl border border-border bg-card ring-0 py-0 shadow-none">
                <CardContent className="p-5 space-y-4">
                  <h2 className="text-base font-extrabold text-foreground flex items-center gap-2">
                    <Code2 className="w-4 h-4 text-[#FF5218]" />
                    Compétences
                  </h2>
                  {allSkills.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {allSkills.map((skill) => (
                        <span
                          key={skill}
                          className="px-3 py-1.5 rounded-xl bg-muted/60 border border-border text-xs font-bold text-foreground"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Aucune compétence renseignée pour le moment.
                    </p>
                  )}
                </CardContent>
              </Card>

              <Card className="lg:col-span-7 rounded-2xl border border-border bg-card ring-0 py-0 shadow-none">
                <CardContent className="p-5 space-y-4">
                  <h2 className="text-base font-extrabold text-foreground flex items-center gap-2">
                    <Award className="w-4 h-4 text-[#FF5218]" />
                    Réalisations &amp; Formations terminées
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {portfolio.achievements.map((ach) => (
                      <div
                        key={ach.id}
                        className="rounded-xl border border-border bg-muted/40 p-3.5 space-y-1"
                      >
                        <p className="text-xs font-extrabold text-foreground flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          {ach.title}
                        </p>
                        {ach.description && (
                          <p className="text-[11px] text-muted-foreground">
                            {ach.description}
                          </p>
                        )}
                      </div>
                    ))}

                    {portfolio.completedCourses.map((c) => (
                      <Link
                        key={c.slug}
                        href={`/cours/${c.slug}`}
                        className="rounded-xl border border-border bg-card p-3.5 space-y-1 hover:border-foreground/50 transition-colors"
                      >
                        <p className="text-xs font-extrabold text-foreground flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-[#FF5218] shrink-0" />
                          {c.title}
                        </p>
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                          Formation terminée à 100 %
                        </p>
                      </Link>
                    ))}

                    {portfolio.achievements.length === 0 &&
                      portfolio.completedCourses.length === 0 && (
                        <p className="text-xs text-muted-foreground col-span-2">
                          Aucune réalisation ou formation terminée affichée pour le moment.
                        </p>
                      )}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}
      </main>

      {/* Public Footer */}
      <footer className="border-t border-border bg-card/60 py-5 mt-8">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted-foreground">
          <p>
            Portfolio hébergé et vérifié sur{' '}
            <Link href="/" className="font-bold text-foreground hover:text-[#FF5218]">
              Learnity
            </Link>
          </p>
          <p>Projets exécutés en sandbox isolée · Certificats signés HMAC</p>
        </div>
      </footer>

      {/* Sandboxed Live Project Preview (public mode: no private IDE link) */}
      <ProjectPreviewDialog
        project={previewProject}
        open={Boolean(previewProject)}
        onOpenChange={(open) => !open && setPreviewProject(null)}
        hideIdeLink={true}
      />
    </div>
  );
}
