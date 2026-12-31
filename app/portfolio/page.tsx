'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useConvexAuth, useMutation } from 'convex/react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Code2,
  Edit3,
  ExternalLink,
  Eye,
  FolderGit2,
  MapPin,
  UploadCloud,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { LearnerShell } from '@/components/layout/LearnerShell';
import { useAppState } from '@/components/providers/AppProvider';
import type { ProjectSubmission, WorkspaceFiles } from '@/lib/core/lab-types';
import { calculateCourseProgress } from '@/lib/core/xp';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

function buildPreviewSrcDoc(files: WorkspaceFiles): string {
  const safeJs = (files.js ?? '').replace(/<\/script>/gi, '<\\/script>');
  const safeCss = (files.css ?? '').replace(/<\/style>/gi, '<\\/style>');
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;" />
  <style>${safeCss}</style>
</head>
<body>
  ${files.html ?? ''}
  <script>${safeJs}</script>
</body>
</html>`;
}

function normalizePortfolioUrl(raw: string): string {
  const trimmed = raw.trim().slice(0, 200);
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export default function PortfolioPage() {
  const { state, setStateDirect, updateState } = useAppState();
  const { isAuthenticated: isConvexAuthenticated } = useConvexAuth();
  const updateMyPortfolioConvex = useMutation(api.studentPortfolios.updateMyPortfolio);
  const saveProjectProgressConvex = useMutation(api.projects.saveProjectProgress);
  const user = state?.user;
  const profile = state?.portfolioProfile;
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

  const [previewProject, setPreviewProject] = useState<ProjectSubmission | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishingSlug, setPublishingSlug] = useState<string | null>(null);

  const handlePublishSubmission = async (proj: ProjectSubmission) => {
    setPublishingSlug(proj.projectSlug);
    try {
      let convexSaved = false;
      if (isConvexAuthenticated) {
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
      });
      const data = await res.json().catch(() => null);
      if (!res.ok && !convexSaved) {
        toast.error(data?.error ?? 'Impossible de publier ce projet sur le portfolio.');
        return;
      }
      if (data?.state) setStateDirect(data.state);
      toast.success(`« ${proj.title} » est maintenant publié sur ton portfolio !`);
    } catch {
      toast.error('Erreur réseau lors de la publication du projet.');
    } finally {
      setPublishingSlug(null);
    }
  };

  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [availableForWork, setAvailableForWork] = useState(false);

  const openEditModal = () => {
    setHeadline(profile?.headline ?? '');
    setBio(profile?.bio ?? '');
    setLocation(profile?.location ?? '');
    setGithubUrl(profile?.githubUrl ?? '');
    setLinkedinUrl(profile?.linkedinUrl ?? '');
    setWebsiteUrl(profile?.websiteUrl ?? '');
    setSkillsText((profile?.customSkills ?? user?.technologies ?? []).join(', '));
    setAvailableForWork(Boolean(profile?.availableForWork));
    setEditOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const customSkills = skillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 16);
      const cleanPayload = {
        headline: headline.trim().slice(0, 140),
        bio: bio.trim().slice(0, 600),
        location: location.trim().slice(0, 80),
        githubUrl: normalizePortfolioUrl(githubUrl),
        linkedinUrl: normalizePortfolioUrl(linkedinUrl),
        websiteUrl: normalizePortfolioUrl(websiteUrl),
        availableForWork,
        customSkills,
      };

      let convexSaved = false;
      if (isConvexAuthenticated) {
        await updateMyPortfolioConvex(cleanPayload);
        convexSaved = true;
      }

      const res = await fetch('/api/lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_portfolio',
          ...cleanPayload,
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
                  ...cleanPayload,
                  updatedAt: new Date().toISOString(),
                },
              }
            : prev
        );
      }
      toast.success('Portfolio mis à jour et synchronisé.');
      setEditOpen(false);
    } catch {
      toast.error('Impossible de synchroniser le portfolio.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <LearnerShell>
      <div className="space-y-8">
        {/* Editorial Portfolio Header */}
        <Card className="rounded-3xl border border-border bg-white ring-0 py-0 shadow-none">
          <CardContent className="p-6 sm:p-8 flex flex-col md:flex-row md:items-start justify-between gap-6">
            <div className="flex items-start gap-4 sm:gap-5">
              <Avatar className="size-16 sm:size-20 shrink-0">
                {user?.avatarUrl && (
                  <AvatarImage
                    src={user.avatarUrl}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                  />
                )}
                <AvatarFallback
                  style={{ backgroundColor: user?.avatarColor || '#141413' }}
                  className="text-white text-xl font-extrabold"
                >
                  {user?.initials ?? 'AD'}
                </AvatarFallback>
              </Avatar>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                    {user?.name ?? 'Étudiant'}
                  </h1>
                  {profile?.availableForWork && (
                    <Badge className="bg-success-subtle text-success-foreground border border-success-border text-[11px] font-bold h-auto py-0.5 px-2.5">
                      Disponible · Stage / Junior
                    </Badge>
                  )}
                </div>
                <p className="text-sm font-semibold text-[#FF5218]">
                  {profile?.headline ?? 'Développeuse Front-end · Learnity'}
                </p>
                <p className="text-xs sm:text-sm text-[#4D4A44] max-w-2xl leading-relaxed">
                  {profile?.bio}
                </p>
                <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-muted-foreground">
                  {profile?.location && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      {profile.location}
                    </span>
                  )}
                  {profile?.githubUrl && (
                    <a
                      href={profile.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-[#FF5218]"
                    >
                      GitHub <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {profile?.linkedinUrl && (
                    <a
                      href={profile.linkedinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-[#FF5218]"
                    >
                      LinkedIn <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {profile?.websiteUrl && (
                    <a
                      href={profile.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-foreground hover:text-[#FF5218]"
                    >
                      Site web <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={openEditModal}
                className="h-10 px-4 rounded-xl border-border bg-white text-xs font-bold text-foreground cursor-pointer whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5 mr-1.5" />
                Modifier mon profil
              </Button>
              <Button
                nativeButton={false}
                render={
                  <Link
                    href="/projets"
                    className="h-10 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold whitespace-nowrap"
                  />
                }
              >
                Ajouter un projet
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Key Indicators */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-4 sm:p-5 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                PROJETS PUBLIÉS
              </p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums">
                {publishedProjects.length}
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-4 sm:p-5 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                EXERCICES VALIDÉS
              </p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums">
                {passedExercisesCount}
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-4 sm:p-5 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                DÉFIS RÉSOLUS
              </p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums">
                {passedChallengesCount}
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
            <CardContent className="p-4 sm:p-5 space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                FORMATIONS TERMINÉES
              </p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums">
                {completedCourses.length}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Published Projects 3-column Gallery */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-extrabold tracking-tight text-foreground flex items-center gap-2">
              <FolderGit2 className="w-5 h-5 text-[#FF5218]" />
              Projets publiés
            </h2>
            <Link
              href="/projets"
              className="text-xs font-bold text-[#FF5218] hover:underline"
            >
              Gérer mes projets →
            </Link>
          </div>

          {completedUnpublishedProjects.length > 0 && (
            <Card className="rounded-2xl border border-success-border bg-success-subtle/40 ring-0 py-0 shadow-none">
              <CardContent className="p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-extrabold text-foreground flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-[#059669]" />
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
                      className="rounded-xl border border-border bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-extrabold text-foreground truncate">
                            {proj.title}
                          </p>
                          <span className="text-[11px] font-mono text-[#059669] font-bold shrink-0 tabular-nums">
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
                          className="h-8 px-2.5 rounded-lg border-border bg-white text-xs font-bold cursor-pointer"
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
            <Card className="rounded-2xl border border-dashed border-input bg-white ring-0 py-0 shadow-none">
              <CardContent className="p-8 text-center space-y-3">
                <p className="text-sm font-bold text-foreground">
                  Aucun projet publié pour le moment
                </p>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Ouvre un projet guidé (Portfolio, Landing page, Calculatrice JS, Application météo...) puis clique sur « Publier sur mon portfolio ».
                </p>
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href="/projets"
                      className="h-9 px-4 rounded-xl bg-[#141413] text-white text-xs font-bold"
                    />
                  }
                >
                  Explorer les 5 projets guidés
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {publishedProjects.map((proj) => (
                <Card
                  key={proj.id}
                  className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none flex flex-col justify-between"
                >
                  <CardContent className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-extrabold text-foreground">
                        {proj.title}
                      </h3>
                      <span className="text-[11px] font-mono text-[#059669] font-bold shrink-0 tabular-nums">
                        {proj.testsPassed}/{proj.totalTests} tests
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {proj.summary}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {proj.skills.map((skill) => (
                        <span
                          key={skill}
                          className="px-2 py-0.5 rounded-md bg-background border border-border text-[11px] font-semibold text-[#3D3B37]"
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
                      onClick={() => setPreviewProject(proj)}
                      className="h-8 px-3 rounded-lg border-border bg-white text-xs font-bold cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 mr-1.5" />
                      Aperçu live
                    </Button>
                    <Link
                      href={`/projets/${proj.projectSlug}`}
                      className="text-xs font-bold text-foreground hover:text-[#FF5218]"
                    >
                      Ouvrir l’IDE →
                    </Link>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>

        {/* Skills + Completed Courses + Achievements */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card className="lg:col-span-5 rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
            <CardContent className="p-5 space-y-4">
              <h2 className="text-base font-extrabold text-foreground flex items-center gap-2">
                <Code2 className="w-4 h-4 text-[#FF5218]" />
                Compétences vérifiées
              </h2>
              <div className="flex flex-wrap gap-2">
                {allSkills.map((skill) => (
                  <span
                    key={skill}
                    className="px-3 py-1.5 rounded-xl bg-background border border-border text-xs font-bold text-foreground"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-7 rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
            <CardContent className="p-5 space-y-4">
              <h2 className="text-base font-extrabold text-foreground flex items-center gap-2">
                <Award className="w-4 h-4 text-[#FF5218]" />
                Réalisations & Formations terminées
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {achievements.map((ach) => (
                  <div
                    key={ach.id}
                    className="rounded-xl border border-border bg-background p-3.5 space-y-1"
                  >
                    <p className="text-xs font-extrabold text-foreground flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#059669]" />
                      {ach.title}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{ach.description}</p>
                  </div>
                ))}

                {completedCourses.map((c) => (
                  <Link
                    key={c.id}
                    href={`/cours/${c.slug}`}
                    className="rounded-xl border border-border bg-white p-3.5 space-y-1 hover:border-[#141413]"
                  >
                    <p className="text-xs font-extrabold text-foreground flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-[#FF5218]" />
                      {c.title}
                    </p>
                    <p className="text-[11px] text-[#059669] font-semibold">
                      Formation terminée à 100 %
                    </p>
                  </Link>
                ))}

                {achievements.length === 0 && completedCourses.length === 0 && (
                  <p className="text-xs text-muted-foreground col-span-2">
                    Valide un exercice pratique ou publie un projet pour débloquer tes premières réalisations.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Sandboxed Project Live Preview Dialog */}
      <Dialog
        open={Boolean(previewProject)}
        onOpenChange={(open) => !open && setPreviewProject(null)}
      >
        <DialogContent className="max-w-3xl bg-white border-border p-0 overflow-hidden">
          <DialogHeader className="px-5 py-3.5 border-b border-border">
            <DialogTitle className="text-sm font-extrabold text-foreground">
              Aperçu isolé · {previewProject?.title}
            </DialogTitle>
          </DialogHeader>
          {previewProject && (
            <iframe
              title={`Aperçu projet ${previewProject.title}`}
              sandbox="allow-scripts"
              srcDoc={buildPreviewSrcDoc(previewProject.files)}
              className="w-full h-[460px] bg-white border-0"
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Portfolio Modal */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-lg bg-white border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold text-foreground">
              Modifier mon profil portfolio
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Titre / Accroche</Label>
              <Input
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                required
                className="h-9 rounded-xl border-border text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Présentation</Label>
              <Textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                rows={3}
                className="rounded-xl border-border text-xs"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Ville / Pays</Label>
                <Input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="h-9 rounded-xl border-border text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Compétences (virgules)</Label>
                <Input
                  value={skillsText}
                  onChange={(e) => setSkillsText(e.target.value)}
                  className="h-9 rounded-xl border-border text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Lien GitHub (https://)</Label>
                <Input
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder="https://github.com/..."
                  className="h-9 rounded-xl border-border text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Lien LinkedIn (https://)</Label>
                <Input
                  value={linkedinUrl}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                  placeholder="https://linkedin.com/in/..."
                  className="h-9 rounded-xl border-border text-xs"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Site web / Portfolio externe (optionnel)</Label>
              <Input
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                placeholder="https://mon-site.dev"
                className="h-9 rounded-xl border-border text-xs"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={availableForWork}
                onChange={(e) => setAvailableForWork(e.target.checked)}
                className="rounded border-input"
              />
              Afficher le badge « Disponible pour stage ou opportunité »
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditOpen(false)}
                className="h-9 px-4 rounded-xl border-border text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="h-9 px-4 rounded-xl bg-[#141413] text-white text-xs font-bold cursor-pointer"
              >
                {saving ? 'Enregistrement...' : 'Enregistrer'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </LearnerShell>
  );
}
