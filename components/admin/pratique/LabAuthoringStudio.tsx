'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation } from 'convex/react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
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
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { LabCodeEditor } from '@/components/lab/LabCodeEditor';
import {
  LabPreviewConsole,
  buildSandboxedSrcDoc,
  type LabOutputTab,
} from '@/components/lab/LabPreviewConsole';
import { PracticeStudio } from '@/components/lab/PracticeStudio';
import { ScrimTimelineEditor } from '@/components/lab/ScrimTimelineEditor';
import {
  TestBuilderPanel,
  type CertificationReport,
} from '@/components/lab/TestBuilderPanel';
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
import { normalizeExternalSandboxUrl } from '@/lib/core/codesandbox-embed';
import type { LabItemKind } from '@/lib/core/lab-health';
import type {
  AutomatedTestCase,
  CodeLanguage,
  CodingChallenge,
  CodingExercise,
  ExecutionResult,
  GuidedProject,
  LabDifficulty,
  ScrimCheckpoint,
  WorkspaceFiles,
  WorkspaceTabKey,
} from '@/lib/core/lab-types';
import { buildFunctionCallAssertion } from '@/lib/core/test-builder';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

interface ConvexHandlers {
  upsertExercise?: (args: Omit<CodingExercise, 'id'>) => Promise<unknown>;
  upsertChallenge?: (args: Omit<CodingChallenge, 'id'>) => Promise<unknown>;
  upsertProject?: (args: Omit<GuidedProject, 'id'>) => Promise<unknown>;
}

interface StudioDraft {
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
  sandboxUrl: string;
  tags: string[];
  skills: string[];
  accentVariant: GuidedProject['accentVariant'];
  objectives: string[];
  instructions: string[];
  validationCriteria: string[];
  solutionExplanation: string;
  tests: AutomatedTestCase[];
  scrimSteps: ScrimCheckpoint[];
  isPublished: boolean;
}

const EMPTY_FILES: WorkspaceFiles = {
  html: '',
  css: '',
  js: '',
  ts: '',
};

function ensureStartAndSolutionSteps(
  starterFiles: WorkspaceFiles,
  solutionFiles: WorkspaceFiles,
  instructions: string[],
  solutionExplanation: string,
  existing?: ScrimCheckpoint[]
): ScrimCheckpoint[] {
  if (existing && existing.length >= 2) {
    return [...existing]
      .sort((a, b) => a.order - b.order)
      .map((s, idx) => ({ ...s, order: idx, files: { ...s.files } }));
  }

  return [
    {
      id: 'start',
      order: 0,
      label: 'Départ',
      note:
        instructions[0] ??
        'Point de départ : explore le code existant et modifie-le directement.',
      kind: 'start',
      files: { ...starterFiles },
    },
    {
      id: 'solution',
      order: 1,
      label: 'Solution',
      note:
        solutionExplanation.trim().split('\n')[0]?.slice(0, 180) ||
        'Solution finale vérifiée.',
      kind: 'solution',
      files: { ...solutionFiles },
    },
  ];
}

function createInitialDraft(
  kind: LabItemKind,
  initial?: CodingExercise | CodingChallenge | GuidedProject
): StudioDraft {
  if (!initial) {
    const defaultJsStarter =
      kind === 'project'
        ? ''
        : `// Complète la fonction ci-dessous\nfunction solution(x) {\n  return 0;\n}\n`;
    const defaultJsSolution =
      kind === 'project'
        ? ''
        : `// Solution complète\nfunction solution(x) {\n  return x * 2;\n}\n`;
    const starterFiles: WorkspaceFiles =
      kind === 'project'
        ? {
            ...EMPTY_FILES,
            html: `<main class="card">\n  <h1>Mon projet</h1>\n</main>`,
            css: `.card {\n  padding: 24px;\n  font-family: system-ui, sans-serif;\n}`,
          }
        : { ...EMPTY_FILES, js: defaultJsStarter };
    const solutionFiles: WorkspaceFiles =
      kind === 'project'
        ? {
            ...EMPTY_FILES,
            html: `<main class="card">\n  <h1>Mon projet terminé</h1>\n  <p>Bravo !</p>\n</main>`,
            css: `.card {\n  padding: 24px;\n  border-radius: 12px;\n  background: #FAF8F5;\n  font-family: system-ui, sans-serif;\n}`,
          }
        : { ...EMPTY_FILES, js: defaultJsSolution };

    const defaultTests: AutomatedTestCase[] =
      kind === 'project'
        ? [
            {
              id: 't_html_1',
              kind: 'html_contains',
              label: 'Le HTML contient <main',
              expectedPattern: '<main',
              hint: 'Utilise une balise sémantique <main>.',
            },
          ]
        : [
            {
              id: 't_js_1',
              kind: 'js_eval',
              ...buildFunctionCallAssertion({
                fnName: 'solution',
                argsJson: '4',
                expectedJson: '8',
              }),
              hint: 'Multiplie la valeur reçue par 2.',
            },
          ];

    return {
      slug: '',
      title:
        kind === 'exercise'
          ? 'Nouvel exercice'
          : kind === 'challenge'
            ? 'Nouveau défi'
            : 'Nouveau projet guidé',
      tagline: '',
      description: '',
      category: 'JavaScript',
      primaryLanguage: kind === 'project' ? 'html' : 'javascript',
      difficulty: 'Débutant',
      durationMinutes: kind === 'challenge' ? 20 : 15,
      estimatedHours: '2h',
      xpReward: kind === 'project' ? 150 : kind === 'challenge' ? 60 : 40,
      courseSlug: '',
      sandboxUrl: '',
      tags: kind === 'challenge' ? ['Algorithme'] : [],
      skills: kind === 'project' ? ['HTML5', 'CSS3'] : [],
      accentVariant: 'dark',
      objectives: [],
      instructions: [
        kind === 'project'
          ? 'Construis la structure HTML et le style CSS demandés.'
          : 'Complète la fonction solution pour retourner la valeur attendue.',
      ],
      validationCriteria: [],
      solutionExplanation: '',
      tests: defaultTests,
      scrimSteps: ensureStartAndSolutionSteps(
        starterFiles,
        solutionFiles,
        [
          kind === 'project'
            ? 'Construis la structure HTML et le style CSS demandés.'
            : 'Complète la fonction solution pour retourner la valeur attendue.',
        ],
        ''
      ),
      isPublished: false,
    };
  }

  if (kind === 'exercise') {
    const ex = initial as CodingExercise;
    return {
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
      sandboxUrl: ex.sandboxUrl ?? '',
      tags: [],
      skills: [],
      accentVariant: 'dark',
      objectives: [...ex.objectives],
      instructions: [...ex.instructions],
      validationCriteria: [...ex.validationCriteria],
      solutionExplanation: ex.solutionExplanation,
      tests: ex.tests.map((t) => ({ ...t })),
      scrimSteps: ensureStartAndSolutionSteps(
        ex.starterFiles,
        ex.solutionFiles,
        ex.instructions,
        ex.solutionExplanation,
        ex.scrimSteps
      ),
      isPublished: ex.isPublished,
    };
  }

  if (kind === 'challenge') {
    const ch = initial as CodingChallenge;
    return {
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
      sandboxUrl: ch.sandboxUrl ?? '',
      tags: [...ch.tags],
      skills: [],
      accentVariant: 'dark',
      objectives: [...ch.objectives],
      instructions: [...ch.instructions],
      validationCriteria: [...ch.validationCriteria],
      solutionExplanation: ch.solutionExplanation,
      tests: ch.tests.map((t) => ({ ...t })),
      scrimSteps: ensureStartAndSolutionSteps(
        ch.starterFiles,
        ch.solutionFiles,
        ch.instructions,
        ch.solutionExplanation,
        ch.scrimSteps
      ),
      isPublished: ch.isPublished,
    };
  }

  const proj = initial as GuidedProject;
  const primaryLang: CodeLanguage = proj.starterFiles.ts.trim()
    ? 'typescript'
    : proj.starterFiles.js.trim()
      ? 'javascript'
      : 'html';

  return {
    originalSlug: proj.slug,
    slug: proj.slug,
    title: proj.title,
    tagline: proj.tagline,
    description: proj.description,
    category: 'HTML/CSS',
    primaryLanguage: primaryLang,
    difficulty: proj.difficulty,
    durationMinutes: 120,
    estimatedHours: proj.estimatedHours,
    xpReward: proj.xpReward,
    courseSlug: proj.courseSlug ?? '',
    sandboxUrl: '',
    tags: [],
    skills: [...proj.skills],
    accentVariant: proj.accentVariant,
    objectives: [...proj.objectives],
    instructions: [...proj.instructions],
    validationCriteria: [...proj.validationCriteria],
    solutionExplanation: proj.solutionExplanation,
    tests: proj.tests.map((t) => ({ ...t })),
    scrimSteps: ensureStartAndSolutionSteps(
      proj.starterFiles,
      proj.solutionFiles,
      proj.instructions,
      proj.solutionExplanation,
      proj.scrimSteps
    ),
    isPublished: proj.isPublished,
  };
}

function DynamicListEditor({
  label,
  placeholder,
  items,
  onChange,
}: {
  label: string;
  placeholder: string;
  items: string[];
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState('');

  const addItem = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onChange([...items, trimmed]);
    setDraft('');
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    const copy = [...items];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    onChange(copy);
  };

  return (
    <div className="space-y-2">
      <Label className="text-[11px] font-bold text-[#E5E0D7]">{label}</Label>
      <div className="space-y-1.5">
        {items.map((item, idx) => (
          <div
            key={`${label}-${idx}`}
            className="flex items-center gap-1.5 bg-[#1B1A17] border border-[#2C2A25] rounded-lg px-2 py-1"
          >
            <span className="text-[10px] font-mono text-[#8C877E] w-5 shrink-0">
              {idx + 1}.
            </span>
            <input
              type="text"
              value={item}
              onChange={(e) => {
                const next = [...items];
                next[idx] = e.target.value;
                onChange(next);
              }}
              className="flex-1 bg-transparent text-xs text-[#FAF8F5] focus:outline-none min-w-0"
            />
            <button
              type="button"
              onClick={() => moveItem(idx, -1)}
              disabled={idx === 0}
              className="text-[#8C877E] hover:text-white disabled:opacity-25 cursor-pointer"
              aria-label="Monter"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => moveItem(idx, 1)}
              disabled={idx === items.length - 1}
              className="text-[#8C877E] hover:text-white disabled:opacity-25 cursor-pointer"
              aria-label="Descendre"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onChange(items.filter((_, i) => i !== idx))}
              className="text-red-400 hover:text-red-300 cursor-pointer"
              aria-label="Supprimer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-1.5">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addItem();
            }
          }}
          placeholder={placeholder}
          className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white placeholder:text-[#6E6B65]"
        />
        <Button
          type="button"
          size="sm"
          onClick={addItem}
          className="h-8 px-2.5 rounded-lg bg-[#262522] hover:bg-[#35332E] text-white border border-[#3B3932] cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  );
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
              <div className="h-full overflow-y-auto p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[#E5E0D7]">
                      Slug (URL)
                    </Label>
                    <Input
                      value={draft.slug}
                      onChange={(e) => patchDraft({ slug: e.target.value })}
                      placeholder="calculateur-remise"
                      className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs font-mono text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[#E5E0D7]">
                      Langage principal
                    </Label>
                    <select
                      value={draft.primaryLanguage}
                      onChange={(e) =>
                        patchDraft({ primaryLanguage: e.target.value as CodeLanguage })
                      }
                      className="w-full h-8 px-2.5 rounded-lg bg-[#1B1A17] border border-[#32302B] text-xs text-white"
                    >
                      {kind !== 'challenge' && <option value="html">HTML5</option>}
                      {kind !== 'challenge' && <option value="css">CSS3</option>}
                      <option value="javascript">JavaScript</option>
                      <option value="typescript">TypeScript</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {kind === 'exercise' && (
                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold text-[#E5E0D7]">
                        Catégorie
                      </Label>
                      <select
                        value={draft.category}
                        onChange={(e) =>
                          patchDraft({
                            category: e.target.value as CodingExercise['category'],
                          })
                        }
                        className="w-full h-8 px-2 rounded-lg bg-[#1B1A17] border border-[#32302B] text-xs text-white"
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

                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[#E5E0D7]">
                      Difficulté
                    </Label>
                    <select
                      value={draft.difficulty}
                      onChange={(e) =>
                        patchDraft({ difficulty: e.target.value as LabDifficulty })
                      }
                      className="w-full h-8 px-2 rounded-lg bg-[#1B1A17] border border-[#32302B] text-xs text-white"
                    >
                      <option value="Débutant">Débutant</option>
                      <option value="Intermédiaire">Intermédiaire</option>
                      <option value="Avancé">Avancé</option>
                    </select>
                  </div>

                  {kind === 'project' ? (
                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold text-[#E5E0D7]">
                        Durée
                      </Label>
                      <Input
                        value={draft.estimatedHours}
                        onChange={(e) => patchDraft({ estimatedHours: e.target.value })}
                        placeholder="2h 30"
                        className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold text-[#E5E0D7]">
                        Durée (min)
                      </Label>
                      <Input
                        type="number"
                        min={5}
                        max={240}
                        value={draft.durationMinutes}
                        onChange={(e) =>
                          patchDraft({ durationMinutes: Number(e.target.value) || 15 })
                        }
                        className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white"
                      />
                    </div>
                  )}

                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[#E5E0D7]">XP</Label>
                    <Input
                      type="number"
                      min={10}
                      max={1000}
                      value={draft.xpReward}
                      onChange={(e) =>
                        patchDraft({ xpReward: Number(e.target.value) || 40 })
                      }
                      className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white"
                    />
                  </div>
                </div>

                {kind !== 'project' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-[11px] font-bold text-[#E5E0D7]">
                        URL CodeSandbox / GitHub (optionnel — surcharge l’export auto)
                      </Label>
                      {draft.sandboxUrl.trim() && (
                        <Badge
                          className={`text-[10px] font-bold px-2 py-0.5 ${
                            normalizeExternalSandboxUrl(draft.sandboxUrl)
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                              : 'bg-red-500/20 text-red-300 border border-red-500/35'
                          }`}
                        >
                          {normalizeExternalSandboxUrl(draft.sandboxUrl)
                            ? `✓ ${normalizeExternalSandboxUrl(draft.sandboxUrl)?.label}`
                            : 'URL non reconnue'}
                        </Badge>
                      )}
                    </div>
                    <Input
                      type="url"
                      value={draft.sandboxUrl}
                      onChange={(e) => patchDraft({ sandboxUrl: e.target.value })}
                      placeholder="https://codesandbox.io/p/devbox/... ou https://github.com/org/starter-nextjs"
                      className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs font-mono text-white"
                    />
                  </div>
                )}

                {kind === 'project' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold text-[#E5E0D7]">
                        Accroche (Tagline)
                      </Label>
                      <Input
                        value={draft.tagline}
                        onChange={(e) => patchDraft({ tagline: e.target.value })}
                        className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold text-[#E5E0D7]">
                        Couleur de bannière
                      </Label>
                      <select
                        value={draft.accentVariant}
                        onChange={(e) =>
                          patchDraft({
                            accentVariant: e.target.value as GuidedProject['accentVariant'],
                          })
                        }
                        className="w-full h-8 px-2 rounded-lg bg-[#1B1A17] border border-[#32302B] text-xs text-white"
                      >
                        <option value="dark">Sombre</option>
                        <option value="orange">Orange Learnity</option>
                        <option value="yellow">Jaune</option>
                        <option value="cream">Crème</option>
                        <option value="peach">Pêche</option>
                      </select>
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-[#E5E0D7]">
                    Description
                  </Label>
                  <Textarea
                    rows={3}
                    value={draft.description}
                    onChange={(e) => patchDraft({ description: e.target.value })}
                    placeholder="Contexte et objectif général de cet exercice..."
                    className="rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white"
                  />
                </div>

                {kind !== 'challenge' ? (
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[#E5E0D7]">
                      Cours associé
                    </Label>
                    <select
                      value={draft.courseSlug}
                      onChange={(e) => patchDraft({ courseSlug: e.target.value })}
                      className="w-full h-8 px-2.5 rounded-lg bg-[#1B1A17] border border-[#32302B] text-xs text-white"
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
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[#E5E0D7]">
                      Tags (séparés par des virgules)
                    </Label>
                    <Input
                      value={draft.tags.join(', ')}
                      onChange={(e) =>
                        patchDraft({
                          tags: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white"
                    />
                  </div>
                )}

                {kind === 'project' && (
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[#E5E0D7]">
                      Compétences (séparées par des virgules)
                    </Label>
                    <Input
                      value={draft.skills.join(', ')}
                      onChange={(e) =>
                        patchDraft({
                          skills: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        })
                      }
                      className="h-8 rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white"
                    />
                  </div>
                )}

                <DynamicListEditor
                  label="Objectifs pédagogiques"
                  placeholder="Ajouter un objectif puis Entrée..."
                  items={draft.objectives}
                  onChange={(objectives) => patchDraft({ objectives })}
                />

                <DynamicListEditor
                  label="Consignes"
                  placeholder="Ajouter une consigne puis Entrée..."
                  items={draft.instructions}
                  onChange={(instructions) => patchDraft({ instructions })}
                />

                <DynamicListEditor
                  label="Critères de validation"
                  placeholder="Ajouter un critère puis Entrée..."
                  items={draft.validationCriteria}
                  onChange={(validationCriteria) => patchDraft({ validationCriteria })}
                />

                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-[#E5E0D7]">
                    Explication pédagogique de la solution
                  </Label>
                  <Textarea
                    rows={3}
                    value={draft.solutionExplanation}
                    onChange={(e) => patchDraft({ solutionExplanation: e.target.value })}
                    placeholder="Explique pourquoi cette solution fonctionne et les pièges à éviter..."
                    className="rounded-lg bg-[#1B1A17] border-[#32302B] text-xs text-white"
                  />
                </div>
              </div>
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
