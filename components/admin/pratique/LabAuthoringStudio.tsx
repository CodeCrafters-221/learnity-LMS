'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation } from 'convex/react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  FlaskConical,
  Loader2,
  PenLine,
  Play,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import dynamic from 'next/dynamic';
import { api } from '@/convex/_generated/api';
import { LabCodeEditor } from '@/components/lab/LabCodeEditor';
import {
  LabPreviewConsole,
  buildSandboxedSrcDoc,
  type LabOutputTab,
} from '@/components/lab/LabPreviewConsole';
import type { CertificationReport } from '@/components/lab/TestBuilderPanel';

const PracticeStudio = dynamic(
  () => import('@/components/lab/PracticeStudio').then((m) => m.PracticeStudio),
  { ssr: false }
);
const ScrimTimelineEditor = dynamic(
  () => import('@/components/lab/ScrimTimelineEditor').then((m) => m.ScrimTimelineEditor),
  { ssr: false }
);
const TestBuilderPanel = dynamic(
  () => import('@/components/lab/TestBuilderPanel').then((m) => m.TestBuilderPanel),
  { ssr: false }
);
const LabPedagogyPanel = dynamic(
  () => import('./LabPedagogyPanel').then((m) => m.LabPedagogyPanel),
  { ssr: false }
);
import {
  ALL_FILE_TABS,
  computeChangedLines,
  getVisibleFileTabs,
  languageToTab,
  tabToLanguage,
} from '@/components/lab/studio-checkpoints';
import { useAppState } from '@/components/providers/AppProvider';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { slugifyCourseTitle } from '@/lib/core/admin';
import type { LabItemKind } from '@/lib/core/lab-health';
import type {
  AutomatedTestCase,
  CodingChallenge,
  CodingExercise,
  ExecutionResult,
  GuidedProject,
  ScrimCheckpoint,
  WorkspaceFiles,
  WorkspaceTabKey,
} from '@/lib/core/lab-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  EMPTY_FILES,
  createInitialDraft,
  ensureStartAndSolutionSteps,
  type StudioDraft,
} from './lab-studio-draft';

interface ConvexHandlers {
  upsertExercise?: (args: Omit<CodingExercise, 'id'>) => Promise<unknown>;
  upsertChallenge?: (args: Omit<CodingChallenge, 'id'>) => Promise<unknown>;
  upsertProject?: (args: Omit<GuidedProject, 'id'>) => Promise<unknown>;
}

export function LabAuthoringStudio({
  kind,
  initialItem,
}: {
  kind: LabItemKind;
  initialItem?: CodingExercise | CodingChallenge | GuidedProject;
}) {
  if (isConvexAuthConfigured()) {
    return <LabAuthoringStudioConvex kind={kind} initialItem={initialItem} />;
  }
  return <LabAuthoringStudioInner kind={kind} initialItem={initialItem} handlers={{}} />;
}

function LabAuthoringStudioConvex({
  kind,
  initialItem,
}: {
  kind: LabItemKind;
  initialItem?: CodingExercise | CodingChallenge | GuidedProject;
}) {
  const upsertExercise = useMutation(api.codingExercises.upsertExercise);
  const upsertChallenge = useMutation(api.codingChallenges.upsertChallenge);
  const upsertProject = useMutation(api.projects.upsertGuidedProject);

  return (
    <LabAuthoringStudioInner
      kind={kind}
      initialItem={initialItem}
      handlers={{
        upsertExercise: (args) => upsertExercise(args),
        upsertChallenge: (args) => upsertChallenge(args),
        upsertProject: (args) => upsertProject(args),
      }}
    />
  );
}

function LabAuthoringStudioInner({
  kind,
  initialItem,
  handlers,
}: {
  kind: LabItemKind;
  initialItem?: CodingExercise | CodingChallenge | GuidedProject;
  handlers: ConvexHandlers;
}) {
  const router = useRouter();
  const { state, setStateDirect } = useAppState();

  const [draft, setDraft] = useState<StudioDraft>(() =>
    createInitialDraft(kind, initialItem)
  );
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [activeFileTab, setActiveFileTab] = useState<WorkspaceTabKey>(() =>
    languageToTab(createInitialDraft(kind, initialItem).primaryLanguage)
  );
  const [extraTabs, setExtraTabs] = useState<WorkspaceTabKey[]>([]);
  const [addTabOpen, setAddTabOpen] = useState(false);

  const [rightPaneTab, setRightPaneTab] = useState<'preview' | 'tests' | 'meta'>('preview');
  const [outputTab, setOutputTab] = useState<LabOutputTab>(() =>
    draft.primaryLanguage === 'html' || draft.primaryLanguage === 'css'
      ? 'preview'
      : 'console'
  );
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');

  const [mode, setMode] = useState<'edit' | 'student'>('edit');
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [execution, setExecution] = useState<ExecutionResult | null>(null);
  const [certifying, setCertifying] = useState(false);
  const [certification, setCertification] = useState<CertificationReport | null>(null);
  const [completingWithAi, setCompletingWithAi] = useState(false);

  const allCourses = useMemo(
    () => [...(state?.courses ?? []), ...(state?.renforcementCourses ?? [])],
    [state?.courses, state?.renforcementCourses]
  );

  const activeStep = draft.scrimSteps[activeStepIndex] ?? draft.scrimSteps[0];
  const prevStep = activeStepIndex > 0 ? draft.scrimSteps[activeStepIndex - 1] : null;
  const starterStep = draft.scrimSteps[0];
  const solutionStep = draft.scrimSteps[draft.scrimSteps.length - 1];

  const [previewDoc, setPreviewDoc] = useState(() =>
    buildSandboxedSrcDoc(activeStep?.files ?? EMPTY_FILES)
  );

  const isWebPreview =
    draft.primaryLanguage === 'html' || draft.primaryLanguage === 'css';

  useEffect(() => {
    if (!activeStep) return;
    if (!isWebPreview) return;
    const timer = window.setTimeout(() => {
      setPreviewDoc(buildSandboxedSrcDoc(activeStep.files, execution?.transpiledJs));
    }, 280);
    return () => window.clearTimeout(timer);
  }, [activeStep, isWebPreview, execution?.transpiledJs]);

  // Warn before leaving with unsaved changes
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const patchDraft = useCallback((patch: Partial<StudioDraft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setIsDirty(true);
  }, []);

  const updateActiveStepFile = useCallback(
    (content: string) => {
      setDraft((prev) => {
        const nextSteps = prev.scrimSteps.map((step, idx) =>
          idx === activeStepIndex
            ? { ...step, files: { ...step.files, [activeFileTab]: content } }
            : step
        );
        return { ...prev, scrimSteps: nextSteps };
      });
      setIsDirty(true);
    },
    [activeStepIndex, activeFileTab]
  );

  const handleSelectStep = (idx: number) => {
    const target = draft.scrimSteps[idx];
    if (!target) return;
    setActiveStepIndex(idx);
    if (target.focusFile) {
      setActiveFileTab(target.focusFile);
    }
    setPreviewDoc(buildSandboxedSrcDoc(target.files));
  };

  const handleCaptureStep = () => {
    if (!activeStep) return;
    const insertIdx = Math.max(1, draft.scrimSteps.length - 1);
    const intermediateCount = draft.scrimSteps.filter((s) => s.kind === 'step').length + 1;
    const newStep: ScrimCheckpoint = {
      id: `step_${Date.now().toString(36)}`,
      order: insertIdx,
      label: `Étape ${intermediateCount}`,
      note: '',
      kind: 'step',
      files: { ...activeStep.files },
      focusFile: activeFileTab,
    };
    const nextSteps = [...draft.scrimSteps];
    nextSteps.splice(insertIdx, 0, newStep);
    const normalized = nextSteps.map((s, idx) => ({ ...s, order: idx }));
    setDraft((prev) => ({ ...prev, scrimSteps: normalized }));
    setActiveStepIndex(insertIdx);
    setIsDirty(true);
    toast.success(`Étape « ${newStep.label} » capturée.`);
  };

  const handleUpdateStep = (idx: number, patch: Partial<ScrimCheckpoint>) => {
    setDraft((prev) => ({
      ...prev,
      scrimSteps: prev.scrimSteps.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
    setIsDirty(true);
  };

  const handleMoveStep = (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target <= 0 || target >= draft.scrimSteps.length - 1) return;
    const next = [...draft.scrimSteps];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    const normalized = next.map((s, i) => ({ ...s, order: i }));
    setDraft((prev) => ({ ...prev, scrimSteps: normalized }));
    setActiveStepIndex(target);
    setIsDirty(true);
  };

  const handleDeleteStep = (idx: number) => {
    const target = draft.scrimSteps[idx];
    if (!target || target.kind !== 'step') return;
    const next = draft.scrimSteps
      .filter((_, i) => i !== idx)
      .map((s, i) => ({ ...s, order: i }));
    setDraft((prev) => ({ ...prev, scrimSteps: next }));
    setActiveStepIndex(Math.max(0, idx - 1));
    setIsDirty(true);
    toast.info(`Étape « ${target.label} » supprimée.`);
  };

  const handleRunActiveStep = useCallback(async () => {
    if (!activeStep) return;
    setRunning(true);
    setRightPaneTab('preview');
    try {
      const effectiveLanguage =
        draft.primaryLanguage === 'typescript' || activeStep.files.ts.trim().length > 0
          ? 'typescript'
          : tabToLanguage(activeFileTab);

      const res = await fetch('/api/sandbox/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: effectiveLanguage,
          files: activeStep.files,
          tests: draft.tests,
        }),
      });
      const data = (await res.json()) as { execution?: ExecutionResult; error?: string };
      if (!res.ok || !data.execution) {
        toast.error(data.error ?? 'Échec de l’exécution sandbox.');
        return;
      }
      setExecution(data.execution);
      setPreviewDoc(buildSandboxedSrcDoc(activeStep.files, data.execution.transpiledJs));
      setOutputTab(isWebPreview ? 'preview' : 'console');
    } catch {
      toast.error('Erreur réseau lors de l’exécution.');
    } finally {
      setRunning(false);
    }
  }, [activeStep, draft.primaryLanguage, draft.tests, activeFileTab, isWebPreview]);

  const handleCompleteWithAi = useCallback(async () => {
    if (!draft.title.trim() && !draft.description.trim() && draft.instructions.length === 0) {
      toast.error('Saisis au moins un titre ou une consigne avant de compléter avec l’IA.');
      return;
    }
    setCompletingWithAi(true);
    try {
      const res = await fetch('/api/admin/ai-lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'complete',
          kind,
          title: draft.title,
          description: draft.description,
          instructions: draft.instructions,
          primaryLanguage: draft.primaryLanguage,
          difficulty: draft.difficulty,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? 'Complétion IA impossible.');
        return;
      }
      const cand = data.candidate as {
        data: {
          description: string;
          objectives: string[];
          instructions: string[];
          validationCriteria: string[];
          starterFiles: WorkspaceFiles;
          solutionFiles: WorkspaceFiles;
          solutionExplanation: string;
          tests: AutomatedTestCase[];
          scrimSteps?: ScrimCheckpoint[];
        };
        certification?: CertificationReport | null;
      };
      if (cand?.data) {
        const nextSteps = ensureStartAndSolutionSteps(
          cand.data.starterFiles,
          cand.data.solutionFiles,
          cand.data.instructions,
          cand.data.solutionExplanation,
          cand.data.scrimSteps
        );
        patchDraft({
          description: cand.data.description || draft.description,
          objectives: cand.data.objectives,
          instructions: cand.data.instructions,
          validationCriteria: cand.data.validationCriteria,
          solutionExplanation: cand.data.solutionExplanation,
          tests: cand.data.tests,
          scrimSteps: nextSteps,
        });
        setCertification(cand.certification ?? null);
        if (cand.certification?.certified) {
          toast.success('Code, consignes et tests générés et certifiés Red/Green !');
        } else {
          toast.success('Contenu généré ! Vérifie le rapport Red/Green dans l’onglet Tests.');
        }
      }
    } catch {
      toast.error('Erreur réseau lors de la complétion IA.');
    } finally {
      setCompletingWithAi(false);
    }
  }, [
    draft.description,
    draft.difficulty,
    draft.instructions,
    draft.primaryLanguage,
    draft.title,
    kind,
    patchDraft,
  ]);

  const handleCertify = useCallback(async () => {
    if (draft.tests.length === 0) {
      toast.error('Ajoute au moins un test avant de certifier.');
      setRightPaneTab('tests');
      return;
    }
    setCertifying(true);
    setRightPaneTab('tests');
    try {
      const res = await fetch('/api/admin/lab-certify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: draft.primaryLanguage,
          starterFiles: starterStep?.files ?? EMPTY_FILES,
          solutionFiles: solutionStep?.files ?? EMPTY_FILES,
          tests: draft.tests,
        }),
      });
      const data = (await res.json()) as CertificationReport & { error?: string };
      if (!res.ok) {
        toast.error(data.error ?? 'Certification impossible.');
        return;
      }
      setCertification(data);
      if (data.certified) {
        toast.success('Certification Red/Green réussie !');
      } else {
        toast.warning('Certification incomplète : vérifie le rapport Red/Green.');
      }
    } catch {
      toast.error('Erreur réseau lors de la certification.');
    } finally {
      setCertifying(false);
    }
  }, [draft.primaryLanguage, draft.tests, starterStep, solutionStep]);

  const handleSave = useCallback(async () => {
    const title = draft.title.trim();
    const slug = slugifyCourseTitle(draft.slug.trim() || title);
    if (!title || !slug) {
      toast.error('Le titre et le slug sont requis.');
      return;
    }

    if (draft.isPublished && certification && !certification.certified) {
      toast.warning(
        'Attention : cet élément est publié alors que la certification Red/Green n’est pas verte.'
      );
    }

    setSaving(true);
    try {
      const cleanSteps: ScrimCheckpoint[] = draft.scrimSteps.map((s, idx) => ({
        ...s,
        order: idx,
        label: s.label.trim() || `Étape ${idx + 1}`,
        note: s.note.trim(),
      }));
      const starterFiles = cleanSteps[0]?.files ?? EMPTY_FILES;
      const solutionFiles = cleanSteps[cleanSteps.length - 1]?.files ?? EMPTY_FILES;
      const cleanTests: AutomatedTestCase[] = draft.tests.map((t, i) => ({
        ...t,
        id: t.id.trim() || `t_${i + 1}`,
        label: t.label.trim() || `Test ${i + 1}`,
        assertionCode:
          t.kind === 'js_eval' ? t.assertionCode?.trim() || undefined : undefined,
        expectedPattern:
          t.kind !== 'js_eval' ? t.expectedPattern?.trim() || undefined : undefined,
        hint: t.hint?.trim() || undefined,
      }));

      let apiPayload: Record<string, unknown>;

      if (kind === 'exercise') {
        const exPayload: Omit<CodingExercise, 'id'> = {
          slug,
          title,
          description: draft.description.trim() || title,
          category: draft.category,
          primaryLanguage: draft.primaryLanguage,
          difficulty: draft.difficulty,
          durationMinutes: Math.max(5, Number(draft.durationMinutes) || 15),
          xpReward: Math.max(10, Number(draft.xpReward) || 40),
          courseSlug: draft.courseSlug.trim() || undefined,
          objectives: draft.objectives,
          instructions: draft.instructions,
          validationCriteria: draft.validationCriteria,
          starterFiles,
          tests: cleanTests,
          solutionFiles,
          solutionExplanation: draft.solutionExplanation.trim(),
          sandboxUrl: draft.sandboxUrl.trim() || undefined,
          scrimSteps: cleanSteps,
          isPublished: draft.isPublished,
        };
        apiPayload = {
          action: 'upsert_coding_exercise',
          originalSlug: draft.originalSlug,
          ...exPayload,
        };
        if (handlers.upsertExercise) {
          await handlers.upsertExercise(exPayload);
        }
      } else if (kind === 'challenge') {
        const chPayload: Omit<CodingChallenge, 'id'> = {
          slug,
          title,
          description: draft.description.trim() || title,
          primaryLanguage:
            draft.primaryLanguage === 'typescript' ? 'typescript' : 'javascript',
          difficulty: draft.difficulty,
          estimatedMinutes: Math.max(5, Number(draft.durationMinutes) || 20),
          xpReward: Math.max(10, Number(draft.xpReward) || 60),
          tags: draft.tags,
          objectives: draft.objectives,
          instructions: draft.instructions,
          validationCriteria: draft.validationCriteria,
          starterFiles,
          tests: cleanTests,
          solutionFiles,
          solutionExplanation: draft.solutionExplanation.trim(),
          sandboxUrl: draft.sandboxUrl.trim() || undefined,
          scrimSteps: cleanSteps,
          isPublished: draft.isPublished,
        };
        apiPayload = {
          action: 'upsert_coding_challenge',
          originalSlug: draft.originalSlug,
          ...chPayload,
        };
        if (handlers.upsertChallenge) {
          await handlers.upsertChallenge(chPayload);
        }
      } else {
        const projPayload: Omit<GuidedProject, 'id'> = {
          slug,
          title,
          tagline: draft.tagline.trim() || title,
          description: draft.description.trim() || title,
          difficulty: draft.difficulty,
          estimatedHours: draft.estimatedHours.trim() || '2h',
          xpReward: Math.max(20, Number(draft.xpReward) || 150),
          courseSlug: draft.courseSlug.trim() || undefined,
          skills: draft.skills,
          accentVariant: draft.accentVariant,
          objectives: draft.objectives,
          instructions: draft.instructions,
          validationCriteria: draft.validationCriteria,
          starterFiles,
          tests: cleanTests,
          solutionFiles,
          solutionExplanation: draft.solutionExplanation.trim(),
          scrimSteps: cleanSteps,
          isPublished: draft.isPublished,
        };
        apiPayload = {
          action: 'upsert_guided_project',
          originalSlug: draft.originalSlug,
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
      if (data.state) setStateDirect(data.state);

      setDraft((prev) => ({
        ...prev,
        slug,
        originalSlug: slug,
        scrimSteps: cleanSteps,
      }));
      setIsDirty(false);
      toast.success('Enregistré avec succès.');

      if (!draft.originalSlug || draft.originalSlug !== slug) {
        router.replace(`/admin/pratique/${kind}/${slug}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  }, [draft, kind, certification, handlers, setStateDirect, router]);

  // Keyboard shortcuts: Ctrl+S (save), Ctrl+Enter (run)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (mode !== 'edit') return;
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!saving) void handleSave();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (!running) void handleRunActiveStep();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, saving, running, handleSave, handleRunActiveStep]);

  const visibleTabs = useMemo(
    () =>
      getVisibleFileTabs(
        activeStep?.files ?? EMPTY_FILES,
        draft.primaryLanguage,
        extraTabs
      ),
    [activeStep, draft.primaryLanguage, extraTabs]
  );
  const hiddenTabs = useMemo(
    () => ALL_FILE_TABS.filter((t) => !visibleTabs.some((v) => v.key === t.key)),
    [visibleTabs]
  );
  const activeFileMeta =
    ALL_FILE_TABS.find((t) => t.key === activeFileTab) ?? ALL_FILE_TABS[2];

  const changedLines = useMemo(() => {
    if (!compareEnabled || !prevStep || !activeStep) return [];
    return computeChangedLines(
      prevStep.files[activeFileTab] ?? '',
      activeStep.files[activeFileTab] ?? ''
    );
  }, [compareEnabled, prevStep, activeStep, activeFileTab]);

  // Live Student Preview mode renders the actual learner PracticeStudio
  if (mode === 'student') {
    const previewSlug = slugifyCourseTitle(draft.slug || draft.title) || 'apercu-brouillon';
    return (
      <div className="relative h-screen">
        <div className="fixed top-2.5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#FF5218] text-white text-xs font-bold shadow-xl">
          <Eye className="w-3.5 h-3.5" />
          <span>Mode Aperçu Étudiant</span>
          <button
            type="button"
            onClick={() => setMode('edit')}
            className="ml-1 px-2 py-0.5 rounded-full bg-white text-foreground text-[11px] font-bold cursor-pointer hover:bg-background"
          >
            Revenir à l’édition
          </button>
        </div>
        <PracticeStudio
          mode={kind}
          targetId={`preview_${previewSlug}`}
          targetSlug={previewSlug}
          title={draft.title}
          description={draft.description || draft.title}
          difficulty={draft.difficulty}
          durationLabel={
            kind === 'project' ? draft.estimatedHours : `${draft.durationMinutes} min`
          }
          xpReward={draft.xpReward}
          primaryLanguage={draft.primaryLanguage}
          objectives={draft.objectives}
          instructions={draft.instructions}
          validationCriteria={draft.validationCriteria}
          starterFiles={starterStep?.files ?? EMPTY_FILES}
          tests={draft.tests}
          solutionFiles={solutionStep?.files ?? EMPTY_FILES}
          solutionExplanation={draft.solutionExplanation}
          scrimSteps={draft.scrimSteps}
          backHref="/admin/pratique"
          backLabel="Catalogue Pratique"
          skills={draft.skills}
        />
      </div>
    );
  }

  return (
    <div className="h-screen bg-[#141413] text-[#FAF8F5] flex flex-col overflow-hidden">
      {/* Top Studio Bar */}
      <header className="shrink-0 h-[54px] bg-[#141413] border-b border-[#262522] px-3 sm:px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <Link
            href="/admin/pratique"
            className="w-8 h-8 rounded-lg bg-[#1F1E1B] border border-[#2F2D28] text-[#C7C2B8] hover:text-white inline-flex items-center justify-center shrink-0"
            title="Retour au catalogue Pratique"
            aria-label="Retour au catalogue Pratique"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>

          <Badge className="hidden sm:inline-flex bg-[#242320] text-[#FF9B76] border border-[#35332E] text-[10px] font-bold uppercase">
            {kind === 'exercise' ? 'Exercice' : kind === 'challenge' ? 'Défi' : 'Projet'}
          </Badge>

          <input
            type="text"
            value={draft.title}
            onChange={(e) => {
              const nextTitle = e.target.value;
              patchDraft({
                title: nextTitle,
                slug: draft.originalSlug ? draft.slug : slugifyCourseTitle(nextTitle),
              });
            }}
            placeholder="Titre de l’exercice..."
            aria-label="Titre"
            className="flex-1 min-w-[120px] max-w-[380px] bg-transparent text-sm font-bold text-white border border-transparent hover:border-[#32302B] focus:border-[#FF5218] rounded-lg px-2 py-1 focus:outline-none truncate"
          />

          <span className="hidden xl:inline-flex items-center gap-1.5 text-[11px] text-[#9B968C] shrink-0">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isDirty ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
            />
            {isDirty ? 'Non sauvé' : 'Sauvé'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Edit / Student Preview Switch */}
          <div className="hidden md:inline-flex items-center p-0.5 rounded-lg bg-[#1F1E1B] border border-[#2F2D28]">
            <button
              type="button"
              onClick={() => setMode('edit')}
              className="px-2.5 h-7 rounded-md text-[11px] font-semibold bg-[#2E2C27] text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <PenLine className="w-3 h-3" />
              Édition
            </button>
            <button
              type="button"
              onClick={() => setMode('student')}
              className="px-2.5 h-7 rounded-md text-[11px] font-semibold text-[#A6A199] hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <Eye className="w-3 h-3" />
              Aperçu Étudiant
            </button>
          </div>

          <Button
            type="button"
            size="sm"
            disabled={completingWithAi}
            onClick={() => void handleCompleteWithAi()}
            className="hidden sm:inline-flex h-8 px-2.5 rounded-lg text-xs font-bold border bg-[#1F1E1B] border-[#32302B] text-[#E5E0D7] hover:border-[#FF5218] cursor-pointer"
            title="Générer automatiquement le code de départ, la solution et les tests avec l’IA"
          >
            {completingWithAi ? (
              <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 mr-1 text-[#FF5218]" />
            )}
            <span className="hidden xl:inline">Compléter IA</span>
          </Button>

          <Button
            type="button"
            size="sm"
            disabled={certifying}
            onClick={() => void handleCertify()}
            className={`hidden sm:inline-flex h-8 px-2.5 rounded-lg text-xs font-bold border cursor-pointer ${
              certification?.certified
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25'
                : 'bg-[#1F1E1B] border-[#32302B] text-[#E5E0D7] hover:border-[#FF5218]'
            }`}
            title="Lancer la certification Red/Green (Départ échoue, Solution réussit)"
          >
            {certifying ? (
              <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
            ) : certification?.certified ? (
              <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 mr-1 text-[#FF5218]" />
            )}
            <span className="hidden lg:inline">
              {certification?.certified ? 'Certifié' : 'Certifier'}
            </span>
          </Button>

          <Button
            type="button"
            size="sm"
            disabled={running}
            onClick={() => void handleRunActiveStep()}
            className="h-8 px-3 rounded-lg bg-[#262522] hover:bg-[#35332E] text-white border border-[#3D3B35] text-xs font-semibold cursor-pointer"
            title="Exécuter l’étape active (Ctrl+Entrée)"
          >
            {running ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
            ) : (
              <Play className="w-3.5 h-3.5 mr-1 fill-current" />
            )}
            Lancer
          </Button>

          <div className="hidden lg:flex items-center gap-1.5 px-2 h-8 rounded-lg bg-[#1F1E1B] border border-[#2F2D28]">
            <span className="text-[11px] font-semibold text-[#C7C2B8]">
              {draft.isPublished ? 'Publié' : 'Brouillon'}
            </span>
            <Switch
              checked={draft.isPublished}
              onCheckedChange={(checked) => patchDraft({ isPublished: checked })}
            />
          </div>

          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={() => void handleSave()}
            className="h-8 px-3.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
            title="Enregistrer (Ctrl+S)"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5 mr-1.5" />
            )}
            Enregistrer
          </Button>
        </div>
      </header>

      {/* Main Split-Screen Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[#262522] overflow-hidden">
        {/* Left Pane: File Tabs + Shared Monaco Editor */}
        <section className="flex flex-col min-h-0 bg-[#141413]">
          <div className="shrink-0 h-10 bg-[#1B1A17] border-b border-[#262522] px-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 min-w-0">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                {visibleTabs.map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveFileTab(tab.key)}
                    className={`px-2.5 h-7 rounded-md text-[11px] font-mono font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${
                      activeFileTab === tab.key
                        ? 'bg-[#2C2A25] text-white'
                        : 'text-[#9B968C] hover:text-white'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: tab.accent }}
                    />
                    {tab.fileName}
                  </button>
                ))}
              </div>

              {hiddenTabs.length > 0 && (
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setAddTabOpen((o) => !o)}
                    className="h-7 px-2 rounded-md text-[#C7C2B8] hover:text-white hover:bg-[#2C2A25] inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                    title="Ajouter un fichier"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Fichier</span>
                  </button>
                  {addTabOpen && (
                    <div className="absolute left-0 top-9 z-40 min-w-[150px] rounded-lg bg-[#1F1E1B] border border-[#35332E] shadow-2xl p-1 space-y-0.5">
                      {hiddenTabs.map((t) => (
                        <button
                          key={t.key}
                          type="button"
                          onClick={() => {
                            setExtraTabs((prev) => [...prev, t.key]);
                            setActiveFileTab(t.key);
                            setAddTabOpen(false);
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded text-xs font-mono text-[#E5E0D7] hover:bg-[#2E2C27] flex items-center gap-2 cursor-pointer"
                        >
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: t.accent }}
                          />
                          {t.fileName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <span className="text-[10px] font-mono text-[#8C877E] pr-2 truncate">
              Étape : <strong className="text-[#FF9B76]">{activeStep?.label}</strong>
            </span>
          </div>

          <div className="flex-1 min-h-0 relative">
            <LabCodeEditor
              path={`studio/${activeStep?.id ?? 'start'}/${activeFileMeta.fileName}`}
              language={activeFileMeta.monacoLang}
              value={activeStep?.files[activeFileTab] ?? ''}
              changedLines={changedLines}
              onChange={updateActiveStepFile}
            />
          </div>
        </section>

        {/* Right Pane: Tabbed Preview/Console, Tests Builder, Pedagogy */}
        <section className="flex flex-col min-h-0 bg-[#141413]">
          <div className="shrink-0 h-10 bg-[#1B1A17] border-b border-[#262522] px-2 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setRightPaneTab('preview')}
              className={`px-3 h-7 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                rightPaneTab === 'preview'
                  ? 'bg-[#FF5218] text-white'
                  : 'text-[#A6A199] hover:text-white'
              }`}
            >
              <Play className="w-3 h-3" />
              Aperçu / Console
            </button>
            <button
              type="button"
              onClick={() => setRightPaneTab('tests')}
              className={`px-3 h-7 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                rightPaneTab === 'tests'
                  ? 'bg-[#FF5218] text-white'
                  : 'text-[#A6A199] hover:text-white'
              }`}
            >
              <FlaskConical className="w-3 h-3" />
              Tests ({draft.tests.length})
            </button>
            <button
              type="button"
              onClick={() => setRightPaneTab('meta')}
              className={`px-3 h-7 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                rightPaneTab === 'meta'
                  ? 'bg-[#FF5218] text-white'
                  : 'text-[#A6A199] hover:text-white'
              }`}
            >
              <PenLine className="w-3 h-3" />
              Pédagogie
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-hidden">
            {rightPaneTab === 'preview' && (
              <LabPreviewConsole
                outputTab={outputTab}
                onChangeTab={setOutputTab}
                previewDoc={previewDoc}
                previewViewport={previewViewport}
                onChangeViewport={setPreviewViewport}
                execution={execution}
                totalTestsCount={draft.tests.length}
              />
            )}

            {rightPaneTab === 'tests' && (
              <TestBuilderPanel
                primaryLanguage={draft.primaryLanguage}
                tests={draft.tests}
                certification={certification}
                certifying={certifying}
                onChangeTests={(nextTests) => {
                  patchDraft({ tests: nextTests });
                  setCertification(null);
                }}
                onCertify={() => void handleCertify()}
              />
            )}

            {rightPaneTab === 'meta' && (
              <LabPedagogyPanel
                kind={kind}
                draft={draft}
                allCourses={allCourses}
                patchDraft={patchDraft}
              />
            )}
          </div>
        </section>
      </div>

      {/* Bottom Scrimba Timeline Authoring Bar */}
      <ScrimTimelineEditor
        steps={draft.scrimSteps}
        activeIndex={activeStepIndex}
        compareEnabled={compareEnabled}
        changedLinesCount={changedLines.length}
        onSelectStep={handleSelectStep}
        onCaptureStep={handleCaptureStep}
        onUpdateStep={handleUpdateStep}
        onMoveStep={handleMoveStep}
        onDeleteStep={handleDeleteStep}
        onToggleCompare={() => setCompareEnabled((prev) => !prev)}
      />
    </div>
  );
}
