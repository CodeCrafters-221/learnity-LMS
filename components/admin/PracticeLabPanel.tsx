'use client';

import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useMutation } from 'convex/react';
import {
  BookOpen,
  Code2,
  ExternalLink,
  Flame,
  FolderGit2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { useAppState } from '@/components/providers/AppProvider';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { slugifyCourseTitle } from '@/lib/core/admin';
import type {
  AutomatedTestCase,
  CodingChallenge,
  CodingExercise,
  ExecutionResult,
  GuidedProject,
  WorkspaceFiles,
} from '@/lib/core/lab-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

import {
  EMPTY_FILES,
  createEmptyForm,
  splitComma,
  splitLines,
  type CodeTabKey,
  type ConvexLabHandlers,
  type LabFormState,
  type LabKind,
} from './practice-lab-helpers';

const PracticeLabEditorDialog = dynamic(
  () =>
    import('./practice-lab/PracticeLabEditorDialog').then(
      (m) => m.PracticeLabEditorDialog
    ),
  { ssr: false }
);

export function PracticeLabPanel() {
  if (isConvexAuthConfigured()) {
    return <PracticeLabPanelConvex />;
  }
  return <PracticeLabPanelInner handlers={{}} />;
}

function PracticeLabPanelConvex() {
  const upsertExercise = useMutation(api.codingExercises.upsertExercise);
  const deleteExercise = useMutation(api.codingExercises.deleteExercise);
  const upsertChallenge = useMutation(api.codingChallenges.upsertChallenge);
  const deleteChallenge = useMutation(api.codingChallenges.deleteChallenge);
  const upsertProject = useMutation(api.projects.upsertGuidedProject);
  const deleteProject = useMutation(api.projects.deleteProject);

  return (
    <PracticeLabPanelInner
      handlers={{
        upsertExercise: (args) => upsertExercise(args),
        deleteExercise: (args) => deleteExercise(args),
        upsertChallenge: (args) => upsertChallenge(args),
        deleteChallenge: (args) => deleteChallenge(args),
        upsertProject: (args) => upsertProject(args),
        deleteProject: (args) => deleteProject(args),
      }}
    />
  );
}

function PracticeLabPanelInner({ handlers }: { handlers: ConvexLabHandlers }) {
  const { state, setStateDirect } = useAppState();
  const [section, setSection] = useState<LabKind>('exercise');
  const [search, setSearch] = useState('');

  // Editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorKind, setEditorKind] = useState<LabKind>('exercise');
  const [editorTab, setEditorTab] = useState<'infos' | 'code' | 'tests'>('infos');
  const [codeTarget, setCodeTarget] = useState<'starter' | 'solution'>('starter');
  const [codeLangTab, setCodeLangTab] = useState<CodeTabKey>('js');
  const [form, setForm] = useState<LabFormState>(() => createEmptyForm('exercise'));
  const [saving, setSaving] = useState(false);

  // Sandbox verification state
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<ExecutionResult | null>(null);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: LabKind;
    slug: string;
    title: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const exercises = useMemo(() => state?.codingExercises ?? [], [state?.codingExercises]);
  const challenges = useMemo(() => state?.codingChallenges ?? [], [state?.codingChallenges]);
  const projects = useMemo(() => state?.guidedProjects ?? [], [state?.guidedProjects]);

  const allCourses = useMemo(
    () => [...(state?.courses ?? []), ...(state?.renforcementCourses ?? [])],
    [state?.courses, state?.renforcementCourses]
  );
  const courseBySlug = useMemo(
    () => new Map(allCourses.map((c) => [c.slug, c])),
    [allCourses]
  );

  const q = search.trim().toLowerCase();

  const filteredExercises = useMemo(
    () =>
      exercises.filter(
        (e) =>
          !q ||
          e.title.toLowerCase().includes(q) ||
          e.slug.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q)
      ),
    [exercises, q]
  );

  const filteredChallenges = useMemo(
    () =>
      challenges.filter(
        (c) =>
          !q ||
          c.title.toLowerCase().includes(q) ||
          c.slug.toLowerCase().includes(q) ||
          c.tags.some((t) => t.toLowerCase().includes(q))
      ),
    [challenges, q]
  );

  const filteredProjects = useMemo(
    () =>
      projects.filter(
        (p) =>
          !q ||
          p.title.toLowerCase().includes(q) ||
          p.slug.toLowerCase().includes(q) ||
          p.skills.some((s) => s.toLowerCase().includes(q))
      ),
    [projects, q]
  );

  const openCreate = (kind: LabKind) => {
    setEditorKind(kind);
    setForm(createEmptyForm(kind));
    setEditorTab('infos');
    setCodeTarget('starter');
    setCodeLangTab(kind === 'project' ? 'html' : 'js');
    setVerifyResult(null);
    setEditorOpen(true);
  };

  const openEditExercise = (ex: CodingExercise) => {
    setEditorKind('exercise');
    setForm({
      originalSlug: ex.slug,
      slug: ex.slug,
      title: ex.title,
      tagline: '',
      description: ex.description,
      category: ex.category,
      primaryLanguage: ex.primaryLanguage,
      difficulty: ex.difficulty,
      durationMinutes: ex.durationMinutes,
      estimatedHours: '2h',
      xpReward: ex.xpReward,
      courseSlug: ex.courseSlug ?? '',
      tagsText: '',
      skillsText: '',
      accentVariant: 'dark',
      objectivesText: ex.objectives.join('\n'),
      instructionsText: ex.instructions.join('\n'),
      validationCriteriaText: ex.validationCriteria.join('\n'),
      starterFiles: { ...ex.starterFiles },
      solutionFiles: { ...ex.solutionFiles },
      solutionExplanation: ex.solutionExplanation,
      tests: ex.tests.map((t) => ({ ...t })),
      isPublished: ex.isPublished,
    });
    setEditorTab('infos');
    setCodeTarget('starter');
    setCodeLangTab(
      ex.primaryLanguage === 'html'
        ? 'html'
        : ex.primaryLanguage === 'css'
          ? 'css'
          : ex.primaryLanguage === 'typescript'
            ? 'ts'
            : 'js'
    );
    setVerifyResult(null);
    setEditorOpen(true);
  };

  const openEditChallenge = (ch: CodingChallenge) => {
    setEditorKind('challenge');
    setForm({
      originalSlug: ch.slug,
      slug: ch.slug,
      title: ch.title,
      tagline: '',
      description: ch.description,
      category: ch.primaryLanguage === 'typescript' ? 'TypeScript' : 'JavaScript',
      primaryLanguage: ch.primaryLanguage,
      difficulty: ch.difficulty,
      durationMinutes: ch.estimatedMinutes,
      estimatedHours: '2h',
      xpReward: ch.xpReward,
      courseSlug: '',
      tagsText: ch.tags.join(', '),
      skillsText: '',
      accentVariant: 'dark',
      objectivesText: ch.objectives.join('\n'),
      instructionsText: ch.instructions.join('\n'),
      validationCriteriaText: ch.validationCriteria.join('\n'),
      starterFiles: { ...ch.starterFiles },
      solutionFiles: { ...ch.solutionFiles },
      solutionExplanation: ch.solutionExplanation,
      tests: ch.tests.map((t) => ({ ...t })),
      isPublished: ch.isPublished,
    });
    setEditorTab('infos');
    setCodeTarget('starter');
    setCodeLangTab(ch.primaryLanguage === 'typescript' ? 'ts' : 'js');
    setVerifyResult(null);
    setEditorOpen(true);
  };

  const openEditProject = (proj: GuidedProject) => {
    setEditorKind('project');
    setForm({
      originalSlug: proj.slug,
      slug: proj.slug,
      title: proj.title,
      tagline: proj.tagline,
      description: proj.description,
      category: 'HTML/CSS',
      primaryLanguage: proj.starterFiles.ts.trim()
        ? 'typescript'
        : proj.starterFiles.js.trim()
          ? 'javascript'
          : 'html',
      difficulty: proj.difficulty,
      durationMinutes: 120,
      estimatedHours: proj.estimatedHours,
      xpReward: proj.xpReward,
      courseSlug: proj.courseSlug ?? '',
      tagsText: '',
      skillsText: proj.skills.join(', '),
      accentVariant: proj.accentVariant,
      objectivesText: proj.objectives.join('\n'),
      instructionsText: proj.instructions.join('\n'),
      validationCriteriaText: proj.validationCriteria.join('\n'),
      starterFiles: { ...proj.starterFiles },
      solutionFiles: { ...proj.solutionFiles },
      solutionExplanation: proj.solutionExplanation,
      tests: proj.tests.map((t) => ({ ...t })),
      isPublished: proj.isPublished,
    });
    setEditorTab('infos');
    setCodeTarget('starter');
    setCodeLangTab('html');
    setVerifyResult(null);
    setEditorOpen(true);
  };

  const handleTitleChange = (nextTitle: string) => {
    setForm((prev) => ({
      ...prev,
      title: nextTitle,
      slug: prev.originalSlug ? prev.slug : slugifyCourseTitle(nextTitle),
    }));
  };

  const updateCodeContent = (value: string) => {
    setForm((prev) => {
      if (codeTarget === 'starter') {
        return {
          ...prev,
          starterFiles: { ...prev.starterFiles, [codeLangTab]: value },
        };
      }
      return {
        ...prev,
        solutionFiles: { ...prev.solutionFiles, [codeLangTab]: value },
      };
    });
  };

  const addTest = () => {
    setForm((prev) => ({
      ...prev,
      tests: [
        ...prev.tests,
        {
          id: `t${prev.tests.length + 1}_${Date.now().toString(36).slice(-3)}`,
          label: `Test ${prev.tests.length + 1}`,
          kind: prev.primaryLanguage === 'html' ? 'html_contains' : prev.primaryLanguage === 'css' ? 'css_contains' : 'js_eval',
          assertionCode: prev.primaryLanguage === 'javascript' || prev.primaryLanguage === 'typescript' ? 'true' : undefined,
          expectedPattern: prev.primaryLanguage === 'html' ? '<main' : prev.primaryLanguage === 'css' ? 'display' : undefined,
          hint: '',
        },
      ],
    }));
  };

  const updateTest = (index: number, patch: Partial<AutomatedTestCase>) => {
    setForm((prev) => ({
      ...prev,
      tests: prev.tests.map((t, i) => (i === index ? { ...t, ...patch } : t)),
    }));
  };

  const removeTest = (index: number) => {
    setForm((prev) => ({
      ...prev,
      tests: prev.tests.filter((_, i) => i !== index),
    }));
  };

  const handleVerifySolution = async () => {
    if (form.tests.length === 0) {
      toast.error('Ajoute au moins un test avant de vérifier la solution.');
      return;
    }
    setVerifying(true);
    setVerifyResult(null);
    try {
      const res = await fetch('/api/sandbox/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: form.primaryLanguage,
          files: form.solutionFiles,
          tests: form.tests,
        }),
      });
      const data = (await res.json()) as { result?: ExecutionResult; error?: string };
      if (!res.ok || !data.result) {
        toast.error(data.error ?? 'Impossible d’exécuter la vérification.');
        return;
      }
      setVerifyResult(data.result);
      if (data.result.allPassed) {
        toast.success(`Solution valide : ${data.result.passedCount}/${data.result.totalTests} tests réussis.`);
      } else {
        toast.warning(`${data.result.passedCount}/${data.result.totalTests} tests réussis sur la solution.`);
      }
    } catch {
      toast.error('Erreur réseau lors de la vérification sandbox.');
    } finally {
      setVerifying(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = form.title.trim();
    const slug = slugifyCourseTitle(form.slug.trim() || title);
    if (!title || !slug) {
      toast.error('Le titre et le slug sont requis.');
      return;
    }

    setSaving(true);
    try {
      const objectives = splitLines(form.objectivesText);
      const instructions = splitLines(form.instructionsText);
      const validationCriteria = splitLines(form.validationCriteriaText);
      const cleanTests: AutomatedTestCase[] = form.tests.map((t, i) => ({
        id: t.id.trim() || `t${i + 1}`,
        label: t.label.trim() || `Test ${i + 1}`,
        kind: t.kind,
        assertionCode: t.kind === 'js_eval' ? (t.assertionCode?.trim() || undefined) : undefined,
        expectedPattern: t.kind !== 'js_eval' ? (t.expectedPattern?.trim() || undefined) : undefined,
        regexPattern: t.regexPattern?.trim() || undefined,
        hint: t.hint?.trim() || undefined,
      }));

      let apiPayload: Record<string, unknown>;

      if (editorKind === 'exercise') {
        const exPayload: Omit<CodingExercise, 'id'> = {
          slug,
          title,
          description: form.description.trim() || title,
          category: form.category,
          primaryLanguage: form.primaryLanguage,
          difficulty: form.difficulty,
          durationMinutes: Math.max(5, Number(form.durationMinutes) || 15),
          xpReward: Math.max(10, Number(form.xpReward) || 40),
          courseSlug: form.courseSlug.trim() || undefined,
          objectives,
          instructions,
          validationCriteria,
          starterFiles: form.starterFiles,
          tests: cleanTests,
          solutionFiles: form.solutionFiles,
          solutionExplanation: form.solutionExplanation.trim(),
          isPublished: form.isPublished,
        };
        apiPayload = {
          action: 'upsert_coding_exercise',
          originalSlug: form.originalSlug,
          ...exPayload,
        };
        if (handlers.upsertExercise) {
          await handlers.upsertExercise(exPayload);
        }
      } else if (editorKind === 'challenge') {
        const chPayload: Omit<CodingChallenge, 'id'> = {
          slug,
          title,
          description: form.description.trim() || title,
          primaryLanguage: form.primaryLanguage === 'typescript' ? 'typescript' : 'javascript',
          difficulty: form.difficulty,
          estimatedMinutes: Math.max(5, Number(form.durationMinutes) || 20),
          xpReward: Math.max(10, Number(form.xpReward) || 60),
          tags: splitComma(form.tagsText),
          objectives,
          instructions,
          validationCriteria,
          starterFiles: form.starterFiles,
          tests: cleanTests,
          solutionFiles: form.solutionFiles,
          solutionExplanation: form.solutionExplanation.trim(),
          isPublished: form.isPublished,
        };
        apiPayload = {
          action: 'upsert_coding_challenge',
          originalSlug: form.originalSlug,
          ...chPayload,
        };
        if (handlers.upsertChallenge) {
          await handlers.upsertChallenge(chPayload);
        }
      } else {
        const projPayload: Omit<GuidedProject, 'id'> = {
          slug,
          title,
          tagline: form.tagline.trim() || title,
          description: form.description.trim() || title,
          difficulty: form.difficulty,
          estimatedHours: form.estimatedHours.trim() || '2h',
          xpReward: Math.max(20, Number(form.xpReward) || 150),
          courseSlug: form.courseSlug.trim() || undefined,
          skills: splitComma(form.skillsText),
          accentVariant: form.accentVariant,
          objectives,
          instructions,
          validationCriteria,
          starterFiles: form.starterFiles,
          tests: cleanTests,
          solutionFiles: form.solutionFiles,
          solutionExplanation: form.solutionExplanation.trim(),
          isPublished: form.isPublished,
        };
        apiPayload = {
          action: 'upsert_guided_project',
          originalSlug: form.originalSlug,
          ...projPayload,
        };
        if (handlers.upsertProject) {
          await handlers.upsertProject(projPayload);
        }
      }

      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? 'Impossible d’enregistrer.');
        return;
      }
      if (data.state) {
        setStateDirect(data.state);
      }

      toast.success(
        form.originalSlug ? 'Élément mis à jour avec succès.' : 'Nouvel élément créé avec succès.'
      );
      setEditorOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const actionMap: Record<LabKind, string> = {
        exercise: 'delete_coding_exercise',
        challenge: 'delete_coding_challenge',
        project: 'delete_guided_project',
      };

      if (deleteTarget.kind === 'exercise' && handlers.deleteExercise) {
        await handlers.deleteExercise({ slug: deleteTarget.slug });
      } else if (deleteTarget.kind === 'challenge' && handlers.deleteChallenge) {
        await handlers.deleteChallenge({ slug: deleteTarget.slug });
      } else if (deleteTarget.kind === 'project' && handlers.deleteProject) {
        await handlers.deleteProject({ slug: deleteTarget.slug });
      }

      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: actionMap[deleteTarget.kind],
          slug: deleteTarget.slug,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? 'Suppression impossible.');
        return;
      }
      if (data.state) {
        setStateDirect(data.state);
      }
      toast.success(`« ${deleteTarget.title} » supprimé.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur lors de la suppression.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-extrabold text-foreground">
            Pratique, Défis & Projets guidés
          </h2>
          <p className="text-xs text-muted-foreground">
            Crée, modifie et publie les exercices de <span className="font-mono">/pratique</span> et les projets de <span className="font-mono">/projets</span> avec leurs tests automatisés.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            onClick={() => openCreate(section)}
            className="h-9 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 mr-1.5" />
            {section === 'exercise'
              ? 'Nouvel exercice'
              : section === 'challenge'
                ? 'Nouveau défi'
                : 'Nouveau projet'}
          </Button>
        </div>
      </div>

      {/* Sub-tabs + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <Tabs
          value={section}
          onValueChange={(v) => {
            if (v === 'exercise' || v === 'challenge' || v === 'project') {
              setSection(v);
            }
          }}
        >
          <TabsList className="inline-flex !h-10 items-center gap-1 p-1 rounded-xl bg-muted">
            <TabsTrigger
              value="exercise"
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-muted-foreground data-active:bg-white data-active:text-[#141413] cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5 mr-1.5" />
              Exercices ({exercises.length})
            </TabsTrigger>
            <TabsTrigger
              value="challenge"
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-muted-foreground data-active:bg-white data-active:text-[#141413] cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5 mr-1.5" />
              Défis ({challenges.length})
            </TabsTrigger>
            <TabsTrigger
              value="project"
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-muted-foreground data-active:bg-white data-active:text-[#141413] cursor-pointer"
            >
              <FolderGit2 className="w-3.5 h-3.5 mr-1.5" />
              Projets ({projects.length})
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="relative w-full md:w-72">
          <Search className="w-3.5 h-3.5 text-[#8A867E] absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par titre, slug..."
            className="h-9 pl-8 rounded-xl bg-white border-border text-xs"
          />
        </div>
      </div>

      {/* Exercises list */}
      {section === 'exercise' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredExercises.map((ex) => {
            const linkedCourse = ex.courseSlug ? courseBySlug.get(ex.courseSlug) : undefined;
            return (
              <Card
                key={ex.slug}
                className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none"
              >
                <CardContent className="p-4 flex flex-col justify-between h-full gap-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono font-bold uppercase text-muted-foreground">
                        {ex.category} · {ex.primaryLanguage} · {ex.difficulty}
                      </span>
                      <Badge
                        className={`text-[10px] font-bold border-0 h-auto py-0.5 px-2 ${
                          ex.isPublished
                            ? 'bg-[#EAF7EF] text-[#1D9A56]'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {ex.isPublished ? 'Publié' : 'Brouillon'}
                      </Badge>
                    </div>
                    <h3 className="text-sm font-extrabold text-foreground">{ex.title}</h3>
                    <p className="text-xs text-muted-foreground line-clamp-2">{ex.description}</p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="font-mono">
                        {ex.tests.length} tests · +{ex.xpReward} XP · {ex.durationMinutes} min
                      </span>
                      {linkedCourse && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-background border border-border text-[#3D3B37] font-semibold">
                          <BookOpen className="w-3 h-3 text-[#FF5218]" />
                          {linkedCourse.title}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2.5 border-t border-border">
                    <Link
                      href={`/pratique/${ex.slug}`}
                      target="_blank"
                      className="text-[11px] font-semibold text-muted-foreground hover:text-[#FF5218] inline-flex items-center gap-1"
                    >
                      Ouvrir dans l’IDE
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openEditExercise(ex)}
                        className="h-8 px-2.5 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        <Pencil className="w-3 h-3 mr-1" />
                        Modifier
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setDeleteTarget({ kind: 'exercise', slug: ex.slug, title: ex.title })
                        }
                        className="h-8 px-2 rounded-lg text-xs text-red-600 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                        aria-label="Supprimer l’exercice"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
          {filteredExercises.length === 0 && (
            <p className="text-xs text-muted-foreground col-span-full py-8 text-center">
              Aucun exercice trouvé. Clique sur « Nouvel exercice » pour en créer un.
            </p>
          )}
        </div>
      )}

      {/* Challenges list */}
      {section === 'challenge' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredChallenges.map((ch) => (
            <Card
              key={ch.slug}
              className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none"
            >
              <CardContent className="p-4 flex flex-col justify-between h-full gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono font-bold uppercase text-muted-foreground">
                      {ch.primaryLanguage} · {ch.difficulty}
                    </span>
                    <Badge
                      className={`text-[10px] font-bold border-0 h-auto py-0.5 px-2 ${
                        ch.isPublished
                          ? 'bg-[#EAF7EF] text-[#1D9A56]'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {ch.isPublished ? 'Publié' : 'Brouillon'}
                    </Badge>
                  </div>
                  <h3 className="text-sm font-extrabold text-foreground">{ch.title}</h3>
                  <p className="text-xs text-muted-foreground line-clamp-2">{ch.description}</p>
                  <span className="text-[11px] font-mono text-muted-foreground">
                    {ch.tests.length} tests · +{ch.xpReward} XP · {ch.estimatedMinutes} min
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2.5 border-t border-border">
                  <Link
                    href={`/pratique/${ch.slug}`}
                    target="_blank"
                    className="text-[11px] font-semibold text-muted-foreground hover:text-[#FF5218] inline-flex items-center gap-1"
                  >
                    Ouvrir dans l’IDE
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openEditChallenge(ch)}
                      className="h-8 px-2.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      <Pencil className="w-3 h-3 mr-1" />
                      Modifier
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setDeleteTarget({ kind: 'challenge', slug: ch.slug, title: ch.title })
                      }
                      className="h-8 px-2 rounded-lg text-xs text-red-600 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                      aria-label="Supprimer le défi"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
          {filteredChallenges.length === 0 && (
            <p className="text-xs text-muted-foreground col-span-full py-8 text-center">
              Aucun défi trouvé.
            </p>
          )}
        </div>
      )}

      {/* Projects list */}
      {section === 'project' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {filteredProjects.map((proj) => {
            const linkedCourse = proj.courseSlug ? courseBySlug.get(proj.courseSlug) : undefined;
            return (
              <Card
                key={proj.slug}
                className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none"
              >
                <CardContent className="p-4 flex flex-col justify-between h-full gap-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono font-bold uppercase text-muted-foreground">
                        {proj.difficulty} · {proj.estimatedHours}
                      </span>
                      <Badge
                        className={`text-[10px] font-bold border-0 h-auto py-0.5 px-2 ${
                          proj.isPublished
                            ? 'bg-[#EAF7EF] text-[#1D9A56]'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {proj.isPublished ? 'Publié' : 'Brouillon'}
                      </Badge>
                    </div>
                    <h3 className="text-sm font-extrabold text-foreground">{proj.title}</h3>
                    <p className="text-xs text-muted-foreground line-clamp-2">{proj.tagline}</p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="font-mono">
                        {proj.tests.length} tests · +{proj.xpReward} XP
                      </span>
                      {linkedCourse && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-background border border-border text-[#3D3B37] font-semibold">
                          <BookOpen className="w-3 h-3 text-[#FF5218]" />
                          {linkedCourse.title}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2.5 border-t border-border">
                    <Link
                      href={`/projets/${proj.slug}`}
                      target="_blank"
                      className="text-[11px] font-semibold text-muted-foreground hover:text-[#FF5218] inline-flex items-center gap-1"
                    >
                      Ouvrir le projet
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openEditProject(proj)}
                        className="h-8 px-2.5 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        <Pencil className="w-3 h-3 mr-1" />
                        Modifier
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setDeleteTarget({ kind: 'project', slug: proj.slug, title: proj.title })
                        }
                        className="h-8 px-2 rounded-lg text-xs text-red-600 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                        aria-label="Supprimer le projet"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
          {filteredProjects.length === 0 && (
            <p className="text-xs text-muted-foreground col-span-full py-8 text-center">
              Aucun projet guidé trouvé.
            </p>
          )}
        </div>
      )}

      {(editorOpen || Boolean(deleteTarget)) && (
        <PracticeLabEditorDialog
          editorOpen={editorOpen}
          setEditorOpen={setEditorOpen}
          editorKind={editorKind}
          editorTab={editorTab}
          setEditorTab={setEditorTab}
          form={form}
          setForm={setForm}
          allCourses={allCourses}
          codeTarget={codeTarget}
          setCodeTarget={setCodeTarget}
          codeLangTab={codeLangTab}
          setCodeLangTab={setCodeLangTab}
          saving={saving}
          verifying={verifying}
          verifyResult={verifyResult}
          onTitleChange={handleTitleChange}
          onUpdateCodeContent={updateCodeContent}
          onAddTest={addTest}
          onUpdateTest={updateTest}
          onRemoveTest={removeTest}
          onVerifySolution={() => void handleVerifySolution()}
          onSave={handleSave}
          deleteTarget={deleteTarget}
          setDeleteTarget={setDeleteTarget}
          deleting={deleting}
          onConfirmDelete={() => void handleConfirmDelete()}
        />
      )}
    </div>
  );
}
