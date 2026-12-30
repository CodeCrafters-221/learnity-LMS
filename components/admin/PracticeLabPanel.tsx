'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation } from 'convex/react';
import {
  BookOpen,
  CheckCircle2,
  Code2,
  ExternalLink,
  Flame,
  FolderGit2,
  Loader2,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { useAppState } from '@/components/providers/AppProvider';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { slugifyCourseTitle } from '@/lib/core/admin';
import type {
  AutomatedTestCase,
  AutomatedTestKind,
  CodeLanguage,
  CodingChallenge,
  CodingExercise,
  ExecutionResult,
  GuidedProject,
  LabDifficulty,
  WorkspaceFiles,
} from '@/lib/core/lab-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';

type LabKind = 'exercise' | 'challenge' | 'project';
type CodeTabKey = 'html' | 'css' | 'js' | 'ts';

interface LabFormState {
  originalSlug?: string;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  category: CodingExercise['category'];
  primaryLanguage: CodeLanguage;
  difficulty: LabDifficulty;
  durationMinutes: number;
  estimatedHours: string;
  xpReward: number;
  courseSlug: string;
  tagsText: string;
  skillsText: string;
  accentVariant: GuidedProject['accentVariant'];
  objectivesText: string;
  instructionsText: string;
  validationCriteriaText: string;
  starterFiles: WorkspaceFiles;
  solutionFiles: WorkspaceFiles;
  solutionExplanation: string;
  tests: AutomatedTestCase[];
  isPublished: boolean;
}

interface ConvexLabHandlers {
  upsertExercise?: (args: Omit<CodingExercise, 'id'>) => Promise<unknown>;
  deleteExercise?: (args: { slug: string }) => Promise<unknown>;
  upsertChallenge?: (args: Omit<CodingChallenge, 'id'>) => Promise<unknown>;
  deleteChallenge?: (args: { slug: string }) => Promise<unknown>;
  upsertProject?: (args: Omit<GuidedProject, 'id'>) => Promise<unknown>;
  deleteProject?: (args: { slug: string }) => Promise<unknown>;
}

const EMPTY_FILES: WorkspaceFiles = {
  html: '',
  css: '',
  js: '',
  ts: '',
};

function createEmptyForm(kind: LabKind): LabFormState {
  const defaultJsStarter =
    kind === 'exercise' || kind === 'challenge'
      ? `// Écris ta solution ici\nfunction solution(x) {\n  return x;\n}\n`
      : '';
  return {
    slug: '',
    title: '',
    tagline: '',
    description: '',
    category: 'JavaScript',
    primaryLanguage: 'javascript',
    difficulty: 'Débutant',
    durationMinutes: kind === 'challenge' ? 20 : 15,
    estimatedHours: '2h',
    xpReward: kind === 'project' ? 150 : kind === 'challenge' ? 60 : 40,
    courseSlug: '',
    tagsText: kind === 'challenge' ? 'Algorithme, JavaScript' : '',
    skillsText: kind === 'project' ? 'HTML5, CSS3, JavaScript' : '',
    accentVariant: 'dark',
    objectivesText: '',
    instructionsText: '',
    validationCriteriaText: '',
    starterFiles: { ...EMPTY_FILES, js: defaultJsStarter },
    solutionFiles: { ...EMPTY_FILES, js: defaultJsStarter },
    solutionExplanation: '',
    tests: [
      {
        id: 't1',
        label: 'La fonction solution retourne la valeur attendue',
        kind: 'js_eval',
        assertionCode: "typeof solution === 'function'",
        hint: 'Déclare bien la fonction demandée.',
      },
    ],
    isPublished: true,
  };
}

function splitLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function splitComma(text: string): string[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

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

      {/* Create / Edit Dialog */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl">
          <form onSubmit={handleSave} className="space-y-4">
            <DialogHeader>
              <DialogTitle className="text-lg font-extrabold text-foreground">
                {form.originalSlug ? 'Modifier' : 'Créer'}{' '}
                {editorKind === 'exercise'
                  ? 'un exercice guidé'
                  : editorKind === 'challenge'
                    ? 'un défi de code'
                    : 'un projet guidé'}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Configure les métadonnées, les fichiers starter/solution et les tests automatisés exécutés dans le sandbox.
              </DialogDescription>
            </DialogHeader>

            <Tabs
              value={editorTab}
              onValueChange={(v) => {
                if (v === 'infos' || v === 'code' || v === 'tests') setEditorTab(v);
              }}
            >
              <TabsList className="grid grid-cols-3 w-full h-10 bg-muted p-1 rounded-xl">
                <TabsTrigger value="infos" className="text-xs font-bold rounded-lg cursor-pointer">
                  1. Infos & Pédagogie
                </TabsTrigger>
                <TabsTrigger value="code" className="text-xs font-bold rounded-lg cursor-pointer">
                  2. Starter & Solution
                </TabsTrigger>
                <TabsTrigger value="tests" className="text-xs font-bold rounded-lg cursor-pointer">
                  3. Tests ({form.tests.length})
                </TabsTrigger>
              </TabsList>

              {/* Tab 1: Infos */}
              <TabsContent value="infos" className="space-y-4 pt-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Titre *</Label>
                    <Input
                      required
                      value={form.title}
                      onChange={(e) => handleTitleChange(e.target.value)}
                      placeholder="Ex: Calculateur de remise en FCFA"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Slug (URL) *</Label>
                    <Input
                      required
                      value={form.slug}
                      onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
                      placeholder="calculateur-remise-fcfa"
                      className="h-9 rounded-xl text-xs font-mono"
                    />
                  </div>
                </div>

                {editorKind === 'project' && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Accroche courte (Tagline)</Label>
                    <Input
                      value={form.tagline}
                      onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
                      placeholder="Ex: Construis une application complète publiable sur ton portfolio."
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">Description</Label>
                  <Textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Décris le contexte et ce que l’étudiant va réaliser..."
                    className="rounded-xl text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {editorKind === 'exercise' && (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Catégorie</Label>
                      <select
                        value={form.category}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            category: e.target.value as CodingExercise['category'],
                          }))
                        }
                        className="w-full h-9 px-2.5 rounded-xl border border-border bg-white text-xs font-semibold"
                      >
                        <option value="HTML/CSS">HTML/CSS</option>
                        <option value="JavaScript">JavaScript</option>
                        <option value="TypeScript">TypeScript</option>
                        <option value="DOM">DOM</option>
                        <option value="React">React</option>
                        <option value="Next.js">Next.js</option>
                      </select>
                    </div>
                  )}

                  {editorKind !== 'project' && (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Langage principal</Label>
                      <select
                        value={form.primaryLanguage}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            primaryLanguage: e.target.value as CodeLanguage,
                          }))
                        }
                        className="w-full h-9 px-2.5 rounded-xl border border-border bg-white text-xs font-semibold"
                      >
                        {editorKind === 'exercise' && <option value="html">HTML5</option>}
                        {editorKind === 'exercise' && <option value="css">CSS3</option>}
                        <option value="javascript">JavaScript</option>
                        <option value="typescript">TypeScript</option>
                      </select>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Difficulté</Label>
                    <select
                      value={form.difficulty}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          difficulty: e.target.value as LabDifficulty,
                        }))
                      }
                      className="w-full h-9 px-2.5 rounded-xl border border-border bg-white text-xs font-semibold"
                    >
                      <option value="Débutant">Débutant</option>
                      <option value="Intermédiaire">Intermédiaire</option>
                      <option value="Avancé">Avancé</option>
                    </select>
                  </div>

                  {editorKind === 'project' ? (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Durée estimée</Label>
                      <Input
                        value={form.estimatedHours}
                        onChange={(e) => setForm((p) => ({ ...p, estimatedHours: e.target.value }))}
                        placeholder="2h 30"
                        className="h-9 rounded-xl text-xs"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Durée (min)</Label>
                      <Input
                        type="number"
                        min={5}
                        max={240}
                        value={form.durationMinutes}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, durationMinutes: Number(e.target.value) || 15 }))
                        }
                        className="h-9 rounded-xl text-xs"
                      />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Récompense XP</Label>
                    <Input
                      type="number"
                      min={10}
                      max={1000}
                      value={form.xpReward}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, xpReward: Number(e.target.value) || 40 }))
                      }
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                </div>

                {/* Course link + Publish toggle */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                  {editorKind !== 'challenge' ? (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Cours associé (lien bidirectionnel)</Label>
                      <select
                        value={form.courseSlug}
                        onChange={(e) => setForm((p) => ({ ...p, courseSlug: e.target.value }))}
                        className="w-full h-9 px-2.5 rounded-xl border border-border bg-white text-xs font-semibold"
                      >
                        <option value="">— Aucun cours associé —</option>
                        {allCourses.map((c) => (
                          <option key={c.slug} value={c.slug}>
                            {c.title} ({c.technology})
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Tags (séparés par des virgules)</Label>
                      <Input
                        value={form.tagsText}
                        onChange={(e) => setForm((p) => ({ ...p, tagsText: e.target.value }))}
                        placeholder="Algorithme, Tableaux, Regex"
                        className="h-9 rounded-xl text-xs"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between px-3.5 h-9 rounded-xl border border-border bg-background">
                    <span className="text-xs font-bold text-foreground">
                      Publier sur la plateforme
                    </span>
                    <Switch
                      checked={form.isPublished}
                      onCheckedChange={(checked) =>
                        setForm((p) => ({ ...p, isPublished: checked }))
                      }
                    />
                  </div>
                </div>

                {editorKind === 'project' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Compétences (séparées par des virgules)</Label>
                      <Input
                        value={form.skillsText}
                        onChange={(e) => setForm((p) => ({ ...p, skillsText: e.target.value }))}
                        placeholder="HTML5, CSS Grid, JavaScript, DOM"
                        className="h-9 rounded-xl text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Style de bannière</Label>
                      <select
                        value={form.accentVariant}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            accentVariant: e.target.value as GuidedProject['accentVariant'],
                          }))
                        }
                        className="w-full h-9 px-2.5 rounded-xl border border-border bg-white text-xs font-semibold"
                      >
                        <option value="dark">Sombre (#141413)</option>
                        <option value="orange">Orange Learnity</option>
                        <option value="yellow">Jaune</option>
                        <option value="cream">Crème</option>
                        <option value="peach">Pêche</option>
                      </select>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Objectifs (1 par ligne)</Label>
                    <Textarea
                      rows={4}
                      value={form.objectivesText}
                      onChange={(e) => setForm((p) => ({ ...p, objectivesText: e.target.value }))}
                      placeholder="Manipuler filter() et map()&#10;Gérer les cas limites"
                      className="rounded-xl text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Consignes (1 par ligne)</Label>
                    <Textarea
                      rows={4}
                      value={form.instructionsText}
                      onChange={(e) => setForm((p) => ({ ...p, instructionsText: e.target.value }))}
                      placeholder="1. Complète la fonction...&#10;2. Retourne le résultat..."
                      className="rounded-xl text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Critères de validation (1 par ligne)</Label>
                    <Textarea
                      rows={4}
                      value={form.validationCriteriaText}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, validationCriteriaText: e.target.value }))
                      }
                      placeholder="Retourne 0 pour une liste vide&#10;Pas de mutation du tableau"
                      className="rounded-xl text-xs"
                    />
                  </div>
                </div>
              </TabsContent>

              {/* Tab 2: Code (Starter & Solution) */}
              <TabsContent value="code" className="space-y-3.5 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-xl bg-muted p-1 gap-1">
                    <button
                      type="button"
                      onClick={() => setCodeTarget('starter')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                        codeTarget === 'starter'
                          ? 'bg-[#141413] text-white'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Code de départ (Starter)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCodeTarget('solution')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                        codeTarget === 'solution'
                          ? 'bg-[#FF5218] text-white'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Solution complète
                    </button>
                  </div>

                  <div className="inline-flex rounded-xl bg-[#141413] p-1 gap-1">
                    {(
                      [
                        { key: 'html', label: 'index.html' },
                        { key: 'css', label: 'style.css' },
                        { key: 'js', label: 'script.js' },
                        { key: 'ts', label: 'main.ts' },
                      ] as { key: CodeTabKey; label: string }[]
                    ).map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setCodeLangTab(f.key)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold cursor-pointer ${
                          codeLangTab === f.key
                            ? 'bg-[#2E2D29] text-white'
                            : 'text-[#8C877E] hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <Textarea
                  rows={12}
                  value={
                    codeTarget === 'starter'
                      ? form.starterFiles[codeLangTab]
                      : form.solutionFiles[codeLangTab]
                  }
                  onChange={(e) => updateCodeContent(e.target.value)}
                  placeholder={`Contenu de ${codeTarget === 'starter' ? 'départ' : 'solution'} pour ${codeLangTab.toUpperCase()}...`}
                  className="rounded-xl font-mono text-xs bg-[#141413] text-[#FAF8F5] border-[#2B2925] p-3.5"
                />

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">Explication pédagogique de la solution</Label>
                  <Textarea
                    rows={3}
                    value={form.solutionExplanation}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, solutionExplanation: e.target.value }))
                    }
                    placeholder="Explique pourquoi cette approche est propre et quelles notions sont mobilisées..."
                    className="rounded-xl text-xs"
                  />
                </div>
              </TabsContent>

              {/* Tab 3: Automated Tests */}
              <TabsContent value="tests" className="space-y-4 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">
                    Chaque test est exécuté automatiquement quand l’étudiant clique sur « Valider ».
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={verifying}
                      onClick={() => void handleVerifySolution()}
                      className="h-8 px-3 rounded-lg text-xs font-bold border-[#141413] cursor-pointer"
                    >
                      {verifying ? (
                        <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5 mr-1.5 text-[#FF5218]" />
                      )}
                      Vérifier la solution
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={addTest}
                      className="h-8 px-3 rounded-lg bg-[#141413] text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" />
                      Ajouter un test
                    </Button>
                  </div>
                </div>

                {verifyResult && (
                  <div
                    className={`rounded-xl border p-3 space-y-1.5 text-xs ${
                      verifyResult.allPassed
                        ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                        : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                    }`}
                  >
                    <p className="font-bold">
                      Résultat sandbox : {verifyResult.passedCount}/{verifyResult.totalTests} tests réussis ({verifyResult.durationMs} ms)
                    </p>
                    {verifyResult.errorMessage && (
                      <p className="font-mono text-[11px]">{verifyResult.errorMessage}</p>
                    )}
                    <div className="space-y-1">
                      {verifyResult.testResults.map((tr) => (
                        <div key={tr.id} className="flex items-center gap-1.5 text-[11px]">
                          {tr.passed ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                          )}
                          <span className="font-semibold">{tr.label}</span>
                          {!tr.passed && tr.message && (
                            <span className="opacity-80">— {tr.message}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  {form.tests.map((t, idx) => (
                    <div
                      key={t.id + idx}
                      className="rounded-xl border border-border bg-background p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono font-bold text-muted-foreground">
                          Test #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeTest(idx)}
                          className="text-xs text-red-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          Retirer
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="sm:col-span-2 space-y-1">
                          <Label className="text-[11px] font-bold">Intitulé affiché à l’étudiant</Label>
                          <Input
                            value={t.label}
                            onChange={(e) => updateTest(idx, { label: e.target.value })}
                            placeholder="Ex: calculerTotal([{prix: 1000, qte: 2}]) retourne 2000"
                            className="h-8 rounded-lg bg-white text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px] font-bold">Type de test</Label>
                          <select
                            value={t.kind}
                            onChange={(e) =>
                              updateTest(idx, { kind: e.target.value as AutomatedTestKind })
                            }
                            className="w-full h-8 px-2 rounded-lg border border-border bg-white text-xs font-semibold"
                          >
                            <option value="js_eval">Expression JS (js_eval)</option>
                            <option value="html_contains">HTML contient</option>
                            <option value="css_contains">CSS contient</option>
                            <option value="console_includes">Console contient</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {t.kind === 'js_eval' ? (
                          <div className="space-y-1">
                            <Label className="text-[11px] font-bold">Assertion JS (doit retourner true)</Label>
                            <Input
                              value={t.assertionCode ?? ''}
                              onChange={(e) => updateTest(idx, { assertionCode: e.target.value })}
                              placeholder="typeof maFonction === 'function' && maFonction(2) === 4"
                              className="h-8 rounded-lg bg-white text-xs font-mono"
                            />
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <Label className="text-[11px] font-bold">Motif attendu</Label>
                            <Input
                              value={t.expectedPattern ?? ''}
                              onChange={(e) => updateTest(idx, { expectedPattern: e.target.value })}
                              placeholder="Ex: display: grid ou <header"
                              className="h-8 rounded-lg bg-white text-xs font-mono"
                            />
                          </div>
                        )}
                        <div className="space-y-1">
                          <Label className="text-[11px] font-bold">Indice en cas d’échec (optionnel)</Label>
                          <Input
                            value={t.hint ?? ''}
                            onChange={(e) => updateTest(idx, { hint: e.target.value })}
                            placeholder="Vérifie le nom exact de la fonction..."
                            className="h-8 rounded-lg bg-white text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                  {form.tests.length === 0 && (
                    <p className="text-xs text-muted-foreground text-center py-6">
                      Aucun test configuré. Clique sur « Ajouter un test » pour activer la validation automatique.
                    </p>
                  )}
                </div>
              </TabsContent>
            </Tabs>

            <DialogFooter className="pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditorOpen(false)}
                className="h-9 rounded-xl text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="h-9 px-5 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                {form.originalSlug ? 'Enregistrer les modifications' : 'Créer et publier'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold text-foreground">
              Confirmer la suppression
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Veux-tu vraiment supprimer « {deleteTarget?.title} » ? Cette action est irréversible.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              className="h-9 rounded-xl text-xs font-bold cursor-pointer"
            >
              Annuler
            </Button>
            <Button
              type="button"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
              className="h-9 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
            >
              {deleting && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
              Supprimer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
