'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import {
  ArrowUpRight,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  FolderGit2,
  Github,
  Globe,
  GraduationCap,
  Linkedin,
  Lock,
  MapPin,
  Plus,
  ShieldCheck,
  Sparkles,
  Terminal,
  UploadCloud,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from 'cn';
import { api } from '@/convex/_generated/api';
import { LearnerShell } from '@/components/layout/LearnerShell';
import {
  EditPortfolioModal,
  normalizeSlugPreview,
  type PortfolioFormInitialValues,
  type PortfolioFormSubmitPayload,
} from '@/components/portfolio/EditPortfolioModal';
import { ProjectPreviewDialog } from '@/components/portfolio/ProjectPreviewDialog';
import { useAppState } from '@/components/providers/AppProvider';
import type { ProjectSubmission } from '@/lib/core/lab-types';
import { calculateCourseProgress } from '@/lib/core/xp';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

function formatFrenchDate(value: number | string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

function getProjectLanguages(proj: ProjectSubmission): string[] {
  const langs: string[] = [];
  if (proj.files.html?.trim()) langs.push('HTML');
  if (proj.files.css?.trim()) langs.push('CSS');
  if (proj.files.ts?.trim()) langs.push('TS');
  else if (proj.files.js?.trim()) langs.push('JS');
  return langs;
}

interface VerifiedCertificateItem {
  id: string;
  courseTitle: string;
  verificationCode: string;
  issuedAt: number | string;
  score?: number;
  level?: string;
}

export default function PortfolioPage() {
  const { state, setStateDirect, updateState } = useAppState();
  const { isAuthenticated: isConvexAuthenticated } = useConvexAuth();
  const myPortfolio = useQuery(
    api.studentPortfolios.getMyPortfolio,
    isConvexAuthenticated ? {} : 'skip'
  );
  const updateMyPortfolioConvex = useMutation(api.studentPortfolios.updateMyPortfolio);
  const saveProjectProgressConvex = useMutation(api.projects.saveProjectProgress);
  const setProjectPortfolioVisibilityConvex = useMutation(
    api.projects.setProjectPortfolioVisibility
  );

  const user = state?.user;
  const fallbackProfile = state?.portfolioProfile;
  const liveProfile = myPortfolio?.profile ?? null;

  const profile = useMemo(() => {
    if (liveProfile) {
      return {
        headline: liveProfile.headline,
        bio: liveProfile.bio,
        location: liveProfile.location,
        githubUrl: liveProfile.githubUrl,
        linkedinUrl: liveProfile.linkedinUrl,
        websiteUrl: liveProfile.websiteUrl,
        availableForWork: liveProfile.availableForWork,
        customSkills: liveProfile.customSkills,
        publicSlug: liveProfile.publicSlug ?? fallbackProfile?.publicSlug,
        isPublic: Boolean(liveProfile.isPublic),
        viewCount: liveProfile.viewCount ?? 0,
      };
    }
    if (fallbackProfile) {
      return {
        ...fallbackProfile,
        publicSlug: fallbackProfile.publicSlug,
        isPublic: Boolean(fallbackProfile.isPublic),
        viewCount: fallbackProfile.viewCount ?? 0,
      };
    }
    return null;
  }, [liveProfile, fallbackProfile]);

  const publicSlug = profile?.publicSlug ?? '';
  const isPublic = Boolean(profile?.isPublic);
  const viewCount = profile?.viewCount ?? 0;

  const liveCertificates = myPortfolio?.certificates;
  const fallbackCertificates = state?.certificates;

  const verifiedCertificates = useMemo<VerifiedCertificateItem[]>(() => {
    if (liveCertificates) {
      return liveCertificates.map((cert) => ({
        id: cert.id,
        courseTitle: cert.courseTitle,
        verificationCode: cert.verificationCode,
        issuedAt: cert.issuedAt,
        score: cert.score,
        level: cert.level,
      }));
    }
    return (fallbackCertificates ?? []).map((cert) => ({
      id: cert.id,
      courseTitle: cert.courseTitle,
      verificationCode: cert.certificateNumber,
      issuedAt: cert.issuedAt,
      score: cert.finalScorePercent,
      level: cert.level,
    }));
  }, [liveCertificates, fallbackCertificates]);

  const projectSubs = useMemo(
    () => state?.projectSubmissions ?? [],
    [state?.projectSubmissions]
  );
  const publishedProjects = useMemo(
    () => projectSubs.filter((p) => p.publishedToPortfolio),
    [projectSubs]
  );
  const completedUnpublishedProjects = useMemo(
    () =>
      projectSubs.filter(
        (p) =>
          !p.publishedToPortfolio &&
          ((p.totalTests > 0 && p.testsPassed >= p.totalTests) || p.xpAwarded > 0)
      ),
    [projectSubs]
  );
  const exerciseSubs = useMemo(
    () => state?.exerciseSubmissions ?? [],
    [state?.exerciseSubmissions]
  );
  const achievements = state?.portfolioAchievements ?? [];
  const completedLessonIds = useMemo(
    () => state?.completedLessonIds ?? [],
    [state?.completedLessonIds]
  );

  const completedCourses = useMemo(() => {
    const courses = (state?.courses ?? []).filter((c) => c.status === 'Publié');
    return courses.filter((c) => {
      const ids = c.chapters.flatMap((ch) => ch.lessons.map((l) => l.id));
      return ids.length > 0 && calculateCourseProgress(completedLessonIds, ids) === 100;
    });
  }, [state?.courses, completedLessonIds]);

  const passedExercisesCount = useMemo(
    () =>
      new Set(
        exerciseSubs
          .filter((s) => s.targetType === 'exercise' && s.passed)
          .map((s) => s.targetSlug || s.targetId)
      ).size,
    [exerciseSubs]
  );

  const passedChallengesCount = useMemo(
    () =>
      new Set(
        exerciseSubs
          .filter((s) => s.targetType === 'challenge' && s.passed)
          .map((s) => s.targetSlug || s.targetId)
      ).size,
    [exerciseSubs]
  );

  const allSkills = useMemo(() => {
    const set = new Set<string>(profile?.customSkills ?? user?.technologies ?? []);
    for (const proj of publishedProjects) {
      for (const s of proj.skills) set.add(s);
    }
    return Array.from(set);
  }, [profile?.customSkills, user?.technologies, publishedProjects]);

  const profileInitialValues = useMemo<PortfolioFormInitialValues>(
    () => ({
      headline: profile?.headline ?? '',
      bio: profile?.bio ?? '',
      location: profile?.location ?? '',
      githubUrl: profile?.githubUrl ?? '',
      linkedinUrl: profile?.linkedinUrl ?? '',
      websiteUrl: profile?.websiteUrl ?? '',
      customSkills: profile?.customSkills ?? user?.technologies ?? [],
      availableForWork: Boolean(profile?.availableForWork),
      isPublic: Boolean(profile?.isPublic),
      publicSlug: profile?.publicSlug ?? '',
    }),
    [profile, user?.technologies]
  );

  const [previewProject, setPreviewProject] = useState<ProjectSubmission | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishingSlug, setPublishingSlug] = useState<string | null>(null);
  const [unpublishingSlug, setUnpublishingSlug] = useState<string | null>(null);
  const [copiedPublicLink, setCopiedPublicLink] = useState(false);

  const handleCopyPublicLink = async () => {
    if (!publicSlug) return;
    const url = `${window.location.origin}/u/${encodeURIComponent(publicSlug)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedPublicLink(true);
      toast.success('Lien public copié dans le presse-papiers !');
      window.setTimeout(() => setCopiedPublicLink(false), 2000);
    } catch {
      toast.error('Impossible de copier le lien public.');
    }
  };

  const handlePublishSubmission = async (proj: ProjectSubmission) => {
    setPublishingSlug(proj.projectSlug);
    try {
      let convexSaved = false;
      if (isConvexAuthenticated) {
        try {
          await setProjectPortfolioVisibilityConvex({
            projectSlug: proj.projectSlug,
            publishedToPortfolio: true,
          });
          convexSaved = true;
        } catch {
          try {
            await saveProjectProgressConvex({
              projectSlug: proj.projectSlug,
              title: proj.title,
              summary: proj.summary,
              skills: proj.skills,
              files: proj.files,
              testsPassed: proj.testsPassed,
              totalTests: proj.totalTests,
              publishToPortfolio: true,
            });
            convexSaved = true;
          } catch {
            // Fall back to /api/lab sync below
          }
        }
      }

      const res = await fetch('/api/lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_project',
          projectSlug: proj.projectSlug,
          title: proj.title,
          summary: proj.summary,
          skills: proj.skills,
          files: proj.files,
          publishToPortfolio: true,
        }),
      }).catch(() => null);
      const data = res ? await res.json().catch(() => null) : null;
      if ((!res || !res.ok) && !convexSaved) {
        toast.error(data?.error ?? 'Impossible de publier ce projet sur le portfolio.');
        return;
      }
      if (data?.state) {
        setStateDirect(data.state);
      } else {
        updateState((prev) =>
          prev
            ? {
                ...prev,
                projectSubmissions: (prev.projectSubmissions ?? []).map((item) =>
                  item.projectSlug === proj.projectSlug
                    ? {
                        ...item,
                        publishedToPortfolio: true,
                        publishedAt: new Date().toISOString(),
                      }
                    : item
                ),
              }
            : prev
        );
      }
      setPreviewProject((prev) =>
        prev && prev.projectSlug === proj.projectSlug
          ? {
              ...prev,
              publishedToPortfolio: true,
              publishedAt: new Date().toISOString(),
            }
          : prev
      );
      toast.success(`« ${proj.title} » est maintenant publié sur ton portfolio !`);
    } catch {
      toast.error('Erreur réseau lors de la publication du projet.');
    } finally {
      setPublishingSlug(null);
    }
  };

  const handleUnpublishSubmission = async (proj: ProjectSubmission) => {
    setUnpublishingSlug(proj.projectSlug);
    try {
      let convexSaved = false;
      if (isConvexAuthenticated) {
        try {
          await setProjectPortfolioVisibilityConvex({
            projectSlug: proj.projectSlug,
            publishedToPortfolio: false,
          });
          convexSaved = true;
        } catch {
          // Fall back to /api/lab sync below
        }
      }

      const res = await fetch('/api/lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_project',
          projectSlug: proj.projectSlug,
          title: proj.title,
          summary: proj.summary,
          skills: proj.skills,
          files: proj.files,
          publishToPortfolio: false,
        }),
      }).catch(() => null);
      const data = res ? await res.json().catch(() => null) : null;
      if ((!res || !res.ok) && !convexSaved) {
        toast.error(data?.error ?? 'Impossible de retirer ce projet du portfolio.');
        return;
      }

      if (data?.state) {
        setStateDirect(data.state);
      } else {
        updateState((prev) =>
          prev
            ? {
                ...prev,
                projectSubmissions: (prev.projectSubmissions ?? []).map((item) =>
                  item.projectSlug === proj.projectSlug
                    ? {
                        ...item,
                        publishedToPortfolio: false,
                      }
                    : item
                ),
              }
            : prev
        );
      }
      setPreviewProject((prev) =>
        prev && prev.projectSlug === proj.projectSlug
          ? {
              ...prev,
              publishedToPortfolio: false,
            }
          : prev
      );
      toast.success(`« ${proj.title} » a été retiré de ton portfolio.`);
    } catch {
      toast.error('Erreur réseau lors du retrait du projet.');
    } finally {
      setUnpublishingSlug(null);
    }
  };

  const handleSaveProfile = async (cleanPayload: PortfolioFormSubmitPayload) => {
    setSaving(true);
    try {
      let convexSaved = false;
      let resolvedPublicSlug: string | undefined = cleanPayload.publicSlug
        ? normalizeSlugPreview(cleanPayload.publicSlug)
        : profile?.publicSlug;
      let resolvedIsPublic = cleanPayload.isPublic;

      if (isConvexAuthenticated) {
        const convexRes = await updateMyPortfolioConvex(cleanPayload);
        convexSaved = true;
        if (convexRes && typeof convexRes === 'object') {
          resolvedPublicSlug = convexRes.publicSlug ?? resolvedPublicSlug;
          resolvedIsPublic = Boolean(convexRes.isPublic);
        }
      }

      const res = await fetch('/api/lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_portfolio',
          ...cleanPayload,
          ...(resolvedPublicSlug ? { publicSlug: resolvedPublicSlug } : {}),
          isPublic: resolvedIsPublic,
        }),
      }).catch(() => null);

      const data = res ? await res.json().catch(() => null) : null;
      if ((!res || !res.ok) && !convexSaved) {
        toast.error(data?.error ?? 'Impossible de mettre à jour le portfolio.');
        return;
      }

      if (data?.state) {
        setStateDirect(data.state);
      } else if (user) {
        updateState((prev) =>
          prev
            ? {
                ...prev,
                portfolioProfile: {
                  userId: user.id,
                  headline: cleanPayload.headline,
                  bio: cleanPayload.bio,
                  location: cleanPayload.location,
                  githubUrl: cleanPayload.githubUrl,
                  linkedinUrl: cleanPayload.linkedinUrl,
                  websiteUrl: cleanPayload.websiteUrl,
                  availableForWork: cleanPayload.availableForWork,
                  customSkills: cleanPayload.customSkills,
                  publicSlug: resolvedPublicSlug,
                  isPublic: resolvedIsPublic,
                  viewCount,
                  updatedAt: new Date().toISOString(),
                },
              }
            : prev
        );
      }
      toast.success('Portfolio mis à jour et synchronisé.');
      setEditOpen(false);
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Impossible de synchroniser le portfolio.';
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const kpiItems = [
    {
      label: 'Projets publiés',
      value: publishedProjects.length,
      caption: publishedProjects.length > 0 ? 'Visibles en sandbox' : 'À publier depuis le lab',
      icon: FolderGit2,
      accent: 'text-[#FF5218] bg-[#FF5218]/10 border-[#FF5218]/20',
    },
    {
      label: 'Exercices validés',
      value: passedExercisesCount,
      caption: 'Pratique guidée',
      icon: Terminal,
      accent: 'text-emerald-600 dark:text-emerald-400 bg-success-subtle border-success-border',
    },
    {
      label: 'Défis résolus',
      value: passedChallengesCount,
      caption: 'Logique & algorithmes',
      icon: Flame,
      accent: 'text-amber-600 dark:text-amber-400 bg-warning-subtle border-warning-border',
    },
    {
      label: 'Formations terminées',
      value: completedCourses.length,
      caption: 'Parcours à 100 %',
      icon: GraduationCap,
      accent: 'text-foreground bg-muted border-border',
    },
  ];

  const hasSocialLinks = Boolean(
    profile?.location || profile?.githubUrl || profile?.linkedinUrl || profile?.websiteUrl
  );

  return (
    <LearnerShell>
      <div className="space-y-8">
        {/* Editorial Portfolio Hero Card */}
        <Card className="rounded-3xl border border-border bg-card ring-0 py-0 shadow-none overflow-hidden">
          {/* Subtle top brand accent ribbon */}
          <div className="h-1.5 w-full bg-gradient-to-r from-[#FF5218] via-[#FF8A5C] to-[#FCE068]" />

          <CardContent className="p-6 sm:p-8 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
              {/* Identity Block */}
              <div className="flex flex-col sm:flex-row items-start gap-5 min-w-0">
                <div className="relative shrink-0">
                  <Avatar className="size-18 sm:size-22 ring-2 ring-border ring-offset-2 ring-offset-card">
                    {user?.avatarUrl && (
                      <AvatarImage
                        src={user.avatarUrl}
                        alt={user.name}
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <AvatarFallback
                      style={{ backgroundColor: user?.avatarColor || '#141413' }}
                      className="text-white text-xl sm:text-2xl font-extrabold"
                    >
                      {user?.initials ?? 'AD'}
                    </AvatarFallback>
                  </Avatar>
                  {profile?.availableForWork && (
                    <span
                      title="Disponible pour stage ou opportunité"
                      className="absolute -bottom-0.5 -right-0.5 size-4 rounded-full bg-[#1D9A56] ring-3 ring-card"
                    />
                  )}
                </div>

                <div className="space-y-2.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                      {user?.name ?? 'Étudiant'}
                    </h1>
                    {profile?.availableForWork && (
                      <Badge className="bg-success-subtle text-success-foreground border border-success-border text-[11px] font-bold h-auto py-0.5 px-2.5 gap-1.5">
                        <span className="size-1.5 rounded-full bg-[#1D9A56]" />
                        Disponible · Stage / Junior
                      </Badge>
                    )}
                  </div>

                  <p className="text-sm sm:text-[15px] font-bold text-[#FF5218] leading-snug">
                    {profile?.headline || 'Apprenant · Learnity'}
                  </p>

                  {profile?.bio ? (
                    <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl leading-relaxed">
                      {profile.bio}
                    </p>
                  ) : (
                    <p className="text-xs sm:text-sm text-muted-foreground/80 italic">
                      Ajoute une courte présentation pour mettre en valeur ton parcours et tes objectifs.
                    </p>
                  )}

                  {/* Location & Social Pills */}
                  {hasSocialLinks && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {profile?.location && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-muted/60 border border-border text-xs font-medium text-muted-foreground">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          {profile.location}
                        </span>
                      )}
                      {profile?.githubUrl && (
                        <a
                          href={profile.githubUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-muted/60 border border-border text-xs font-semibold text-foreground hover:border-foreground/40 hover:text-[#FF5218] transition-colors"
                        >
                          <Github className="w-3.5 h-3.5 shrink-0" />
                          GitHub
                          <ArrowUpRight className="w-3 h-3 opacity-60" />
                        </a>
                      )}
                      {profile?.linkedinUrl && (
                        <a
                          href={profile.linkedinUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-muted/60 border border-border text-xs font-semibold text-foreground hover:border-foreground/40 hover:text-[#FF5218] transition-colors"
                        >
                          <Linkedin className="w-3.5 h-3.5 shrink-0" />
                          LinkedIn
                          <ArrowUpRight className="w-3 h-3 opacity-60" />
                        </a>
                      )}
                      {profile?.websiteUrl && (
                        <a
                          href={profile.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-muted/60 border border-border text-xs font-semibold text-foreground hover:border-foreground/40 hover:text-[#FF5218] transition-colors"
                        >
                          <Globe className="w-3.5 h-3.5 shrink-0" />
                          Site web
                          <ArrowUpRight className="w-3 h-3 opacity-60" />
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Primary Action Cluster */}
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditOpen(true)}
                  className="h-10 px-4 rounded-xl border-border bg-card text-xs font-bold text-foreground hover:bg-muted active:scale-[0.98] transition-transform cursor-pointer whitespace-nowrap"
                >
                  <Edit3 className="w-3.5 h-3.5 mr-1.5" />
                  Modifier mon profil
                </Button>
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href="/projets"
                      className="h-10 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold active:scale-[0.98] transition-transform whitespace-nowrap inline-flex items-center gap-1.5"
                    />
                  }
                >
                  <Plus className="w-3.5 h-3.5" />
                  Ajouter un projet
                </Button>
              </div>
            </div>
          </CardContent>

          {/* Integrated Public Sharing Bar */}
          <div className="px-6 sm:px-8 py-3.5 border-t border-border bg-muted/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              {isPublic && publicSlug ? (
                <>
                  <Badge className="bg-success-subtle text-success-foreground border border-success-border text-[11px] font-bold h-auto py-0.5 px-2.5 gap-1.5 shrink-0">
                    <Globe className="w-3 h-3" />
                    Public
                  </Badge>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-card border border-border text-xs font-mono font-medium text-foreground truncate max-w-[240px] sm:max-w-xs">
                    /u/{publicSlug}
                  </span>
                  <span className="text-xs text-muted-foreground inline-flex items-center gap-1 tabular-nums">
                    <Eye className="w-3.5 h-3.5" />
                    {viewCount} vue{viewCount > 1 ? 's' : ''}
                  </span>
                </>
              ) : (
                <>
                  <Badge
                    variant="outline"
                    className="border-border bg-card text-muted-foreground text-[11px] font-bold h-auto py-0.5 px-2.5 gap-1.5 shrink-0"
                  >
                    <Lock className="w-3 h-3" />
                    Privé
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    Active le lien public pour partager tes projets vérifiés aux recruteurs.
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {isPublic && publicSlug ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleCopyPublicLink()}
                    className="h-8 px-3 rounded-lg border-border bg-card text-xs font-bold text-foreground hover:bg-muted active:scale-[0.98] transition-transform cursor-pointer"
                  >
                    {copiedPublicLink ? (
                      <>
                        <Check className="w-3.5 h-3.5 mr-1.5 text-emerald-600 dark:text-emerald-400" />
                        Copié
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 mr-1.5" />
                        Copier le lien
                      </>
                    )}
                  </Button>
                  <Button
                    nativeButton={false}
                    variant="outline"
                    render={
                      <Link
                        href={`/u/${encodeURIComponent(publicSlug)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-8 px-3 rounded-lg border-border bg-card text-xs font-bold text-foreground hover:text-[#FF5218] inline-flex items-center gap-1.5"
                      />
                    }
                  >
                    Voir en public
                    <ExternalLink className="w-3 h-3" />
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditOpen(true)}
                  className="h-8 px-3 rounded-lg border-border bg-card text-xs font-bold text-foreground hover:bg-muted active:scale-[0.98] transition-transform cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5 mr-1.5 text-[#FF5218]" />
                  Activer le partage
                </Button>
              )}
            </div>
          </div>
        </Card>

        {/* Key Indicators Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {kpiItems.map((item) => {
            const Icon = item.icon;
            return (
              <Card
                key={item.label}
                className="rounded-2xl border border-border bg-card ring-0 py-0 shadow-none hover:border-foreground/25 transition-colors"
              >
                <CardContent className="p-4 sm:p-5 flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      {item.label}
                    </p>
                    <p className="text-2xl sm:text-3xl font-extrabold text-foreground tabular-nums leading-tight">
                      {item.value}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {item.caption}
                    </p>
                  </div>
                  <div
                    className={cn(
                      'size-9 rounded-xl border flex items-center justify-center shrink-0',
                      item.accent
                    )}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Published Projects Section */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-foreground flex items-center gap-2">
                <FolderGit2 className="w-5 h-5 text-[#FF5218]" />
                Projets publiés
              </h2>
              {publishedProjects.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-muted border border-border text-[11px] font-bold text-muted-foreground tabular-nums">
                  {publishedProjects.length}
                </span>
              )}
            </div>
            <Link
              href="/projets"
              className="inline-flex items-center gap-1 text-xs font-bold text-[#FF5218] hover:underline"
            >
              Gérer mes projets
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Ready-to-Publish Callout */}
          {completedUnpublishedProjects.length > 0 && (
            <Card className="rounded-2xl border border-success-border bg-success-subtle/40 ring-0 py-0 shadow-none">
              <CardContent className="p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-extrabold text-foreground flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      {completedUnpublishedProjects.length === 1
                        ? '1 projet réussi prêt à être publié'
                        : `${completedUnpublishedProjects.length} projets réussis prêts à être publiés`}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Tu as validé les tests de ce projet : publie-le en un clic pour l’afficher sur ton portfolio.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {completedUnpublishedProjects.map((proj) => (
                    <div
                      key={proj.id}
                      className="rounded-xl border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-extrabold text-foreground truncate">
                            {proj.title}
                          </p>
                          <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-bold shrink-0 tabular-nums">
                            {proj.testsPassed}/{proj.totalTests} tests
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground line-clamp-1">
                          {proj.summary}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setPreviewProject(proj)}
                          className="h-8 px-2.5 rounded-lg border-border bg-card text-xs font-bold text-foreground hover:bg-muted cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 mr-1" />
                          Aperçu
                        </Button>
                        <Button
                          type="button"
                          disabled={publishingSlug === proj.projectSlug}
                          onClick={() => void handlePublishSubmission(proj)}
                          className="h-8 px-3 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
                        >
                          <UploadCloud className="w-3.5 h-3.5 mr-1.5" />
                          {publishingSlug === proj.projectSlug
                            ? 'Publication...'
                            : 'Publier'}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {publishedProjects.length === 0 ? (
            <Card className="rounded-2xl border border-dashed border-input bg-card ring-0 py-0 shadow-none">
              <CardContent className="p-8 sm:p-10 text-center space-y-3.5">
                <div className="size-12 rounded-2xl bg-muted border border-border flex items-center justify-center mx-auto text-muted-foreground">
                  <FolderGit2 className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-extrabold text-foreground">
                    Aucun projet publié pour le moment
                  </p>
                  <p className="text-xs text-muted-foreground max-w-md mx-auto leading-relaxed">
                    Ouvre un projet guidé (Portfolio, Landing page, Calculatrice JS, Application météo...) puis clique sur « Publier sur mon portfolio ».
                  </p>
                </div>
                <div className="pt-1">
                  <Button
                    nativeButton={false}
                    render={
                      <Link
                        href="/projets"
                        className="h-9 px-4 rounded-xl bg-foreground text-background hover:bg-foreground/90 text-xs font-bold inline-flex items-center gap-1.5"
                      />
                    }
                  >
                    Explorer les projets guidés
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {publishedProjects.map((proj) => {
                const langs = getProjectLanguages(proj);
                const allPassed =
                  proj.totalTests > 0 && proj.testsPassed >= proj.totalTests;
                return (
                  <Card
                    key={proj.id}
                    className="group rounded-2xl border border-border bg-card ring-0 py-0 shadow-none flex flex-col justify-between overflow-hidden hover:border-foreground/30 transition-colors"
                  >
                    <div>
                      {/* Mini Sandbox Strip */}
                      <div className="px-4 py-2.5 border-b border-border bg-muted/40 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="size-2 rounded-full bg-[#FF5218]/80 shrink-0" />
                          <div className="flex items-center gap-1">
                            {langs.map((lang) => (
                              <span
                                key={lang}
                                className="px-1.5 py-0.5 rounded bg-card border border-border text-[10px] font-mono font-bold text-muted-foreground"
                              >
                                {lang}
                              </span>
                            ))}
                          </div>
                        </div>
                        {proj.totalTests > 0 && (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold tabular-nums border shrink-0',
                              allPassed
                                ? 'bg-success-subtle text-success-foreground border-success-border'
                                : 'bg-card text-muted-foreground border-border'
                            )}
                          >
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            {proj.testsPassed}/{proj.totalTests}
                          </span>
                        )}
                      </div>

                      <CardContent className="p-5 space-y-3">
                        <h3 className="text-base font-extrabold text-foreground leading-snug group-hover:text-[#FF5218] transition-colors">
                          {proj.title}
                        </h3>
                        <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3">
                          {proj.summary}
                        </p>
                        {proj.skills.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {proj.skills.slice(0, 5).map((skill) => (
                              <span
                                key={skill}
                                className="px-2 py-0.5 rounded-md bg-muted/70 border border-border text-[11px] font-semibold text-foreground"
                              >
                                {skill}
                              </span>
                            ))}
                            {proj.skills.length > 5 && (
                              <span className="px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                                +{proj.skills.length - 5}
                              </span>
                            )}
                          </div>
                        )}
                      </CardContent>
                    </div>

                    <div className="px-5 py-3 border-t border-border bg-muted/20 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setPreviewProject(proj)}
                          className="h-8 px-2.5 rounded-lg border-border bg-card text-xs font-bold text-foreground hover:bg-muted active:scale-[0.98] transition-transform cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 mr-1" />
                          Aperçu
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={unpublishingSlug === proj.projectSlug}
                          onClick={() => void handleUnpublishSubmission(proj)}
                          title="Retirer du portfolio"
                          className="h-8 px-2.5 rounded-lg text-xs font-bold text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                        >
                          <EyeOff className="w-3.5 h-3.5 mr-1" />
                          {unpublishingSlug === proj.projectSlug
                            ? 'Retrait...'
                            : 'Retirer'}
                        </Button>
                      </div>
                      <Link
                        href={`/projets/${proj.projectSlug}`}
                        className="inline-flex items-center gap-1 text-xs font-bold text-foreground hover:text-[#FF5218] transition-colors"
                      >
                        IDE
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        {/* Verified Certificates Section */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-foreground flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#FF5218]" />
                Certificats vérifiés
              </h2>
              {verifiedCertificates.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-muted border border-border text-[11px] font-bold text-muted-foreground tabular-nums">
                  {verifiedCertificates.length}
                </span>
              )}
            </div>
            <Link
              href="/certificats"
              className="inline-flex items-center gap-1 text-xs font-bold text-[#FF5218] hover:underline"
            >
              Voir mes certificats
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {verifiedCertificates.length === 0 ? (
            <Card className="rounded-2xl border border-dashed border-input bg-card ring-0 py-0 shadow-none">
              <CardContent className="p-7 text-center space-y-2.5">
                <div className="size-11 rounded-2xl bg-muted border border-border flex items-center justify-center mx-auto text-muted-foreground">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <p className="text-sm font-extrabold text-foreground">
                  Aucun certificat vérifié pour le moment
                </p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto leading-relaxed">
                  Termine une formation et valide l’évaluation finale pour obtenir un certificat officiel signé cryptographiquement.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {verifiedCertificates.map((cert) => (
                <Card
                  key={cert.id}
                  className="rounded-2xl border border-border bg-card ring-0 py-0 shadow-none hover:border-foreground/30 transition-colors overflow-hidden"
                >
                  <CardContent className="p-5 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="size-10 rounded-xl bg-success-subtle border border-success-border flex items-center justify-center text-success-foreground shrink-0">
                          <Award className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <h3 className="text-sm font-extrabold text-foreground leading-snug">
                            {cert.courseTitle}
                          </h3>
                          <p className="text-[11px] text-muted-foreground">
                            Obtenu le {formatFrenchDate(cert.issuedAt)}
                            {cert.level ? ` · ${cert.level}` : ''}
                          </p>
                        </div>
                      </div>
                      <Badge className="bg-success-subtle text-success-foreground border border-success-border text-[10px] font-bold h-auto py-0.5 px-2 shrink-0 gap-1">
                        <ShieldCheck className="w-3 h-3" />
                        Vérifié HMAC
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border">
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
          )}
        </section>

        {/* Skills + Completed Courses & Achievements Bento */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Skills Card */}
          <Card className="lg:col-span-5 rounded-2xl border border-border bg-card ring-0 py-0 shadow-none">
            <CardContent className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-foreground flex items-center gap-2">
                  <Code2 className="w-4 h-4 text-[#FF5218]" />
                  Compétences vérifiées
                </h2>
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                  Gérer
                </button>
              </div>

              {allSkills.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {allSkills.map((skill) => (
                    <span
                      key={skill}
                      className="px-3 py-1.5 rounded-lg bg-muted/65 border border-border text-xs font-bold text-foreground"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-input bg-muted/20 p-4 text-center space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Ajoute tes technologies clés pour aider les recruteurs à cerner ton profil.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEditOpen(true)}
                    className="h-8 px-3 rounded-lg border-border bg-card text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Ajouter des compétences
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Achievements & Completed Courses Card */}
          <Card className="lg:col-span-7 rounded-2xl border border-border bg-card ring-0 py-0 shadow-none">
            <CardContent className="p-5 sm:p-6 space-y-4">
              <h2 className="text-base font-extrabold text-foreground flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#FF5218]" />
                Réalisations &amp; Formations terminées
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {achievements.map((ach) => (
                  <div
                    key={ach.id}
                    className="rounded-xl border border-border bg-muted/35 p-3.5 space-y-1"
                  >
                    <p className="text-xs font-extrabold text-foreground flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="truncate">{ach.title}</span>
                    </p>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      {ach.description}
                    </p>
                  </div>
                ))}

                {completedCourses.map((c) => (
                  <Link
                    key={c.id}
                    href={`/cours/${c.slug}`}
                    className="group rounded-xl border border-border bg-card p-3.5 space-y-1 hover:border-foreground/40 transition-colors"
                  >
                    <p className="text-xs font-extrabold text-foreground flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <BookOpen className="w-3.5 h-3.5 text-[#FF5218] shrink-0" />
                        <span className="truncate group-hover:text-[#FF5218] transition-colors">
                          {c.title}
                        </span>
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    </p>
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                      Formation terminée à 100 %
                    </p>
                  </Link>
                ))}

                {achievements.length === 0 && completedCourses.length === 0 && (
                  <div className="col-span-full rounded-xl border border-dashed border-input bg-muted/20 p-5 text-center">
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      Valide un exercice pratique ou publie un projet pour débloquer tes premières réalisations.
                    </p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Sandboxed Project Live Preview Studio Dialog */}
      <ProjectPreviewDialog
        project={previewProject}
        open={Boolean(previewProject)}
        onOpenChange={(open) => !open && setPreviewProject(null)}
        onPublish={(proj) => void handlePublishSubmission(proj)}
        publishing={
          Boolean(previewProject) &&
          publishingSlug === previewProject?.projectSlug
        }
      />

      {/* Redesigned Edit Portfolio Modal */}
      <EditPortfolioModal
        open={editOpen}
        onOpenChange={setEditOpen}
        initialValues={profileInitialValues}
        saving={saving}
        onSubmit={handleSaveProfile}
      />
    </LearnerShell>
  );
}
