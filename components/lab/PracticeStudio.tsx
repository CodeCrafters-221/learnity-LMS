'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  ChevronRight,
  Code2,
  ExternalLink,
  Eye,
  Lightbulb,
  Loader2,
  Monitor,
  MoreVertical,
  Play,
  Plus,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Terminal,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import dynamic from 'next/dynamic';
import { CheckpointTimeline } from '@/components/lab/CheckpointTimeline';
import { LabCodeEditor } from '@/components/lab/LabCodeEditor';

// Panneau tuteur IA : chunk chargé seulement à la première ouverture (clic).
const LabAiTutorPanel = dynamic(
  () => import('@/components/lab/LabAiTutorPanel').then((mod) => mod.LabAiTutorPanel),
  { ssr: false }
);
import {
  LabLayoutSwitcher,
  readStoredLabLayout,
  writeStoredLabLayout,
  type LabLayoutPreset,
} from '@/components/lab/LabLayoutSwitcher';
import { LabMissionModal } from '@/components/lab/LabMissionModal';
import { LabMissionStrip } from '@/components/lab/LabMissionStrip';
import {
  ALL_FILE_TABS,
  areFilesEqual,
  buildStudioCheckpoints,
  computeChangedLines,
  getVisibleFileTabs,
  languageToTab,
  tabToLanguage,
} from '@/components/lab/studio-checkpoints';
import { useAppState } from '@/components/providers/AppProvider';
import { CodeBlock } from '@/components/shared/CodeBlock';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { AiCodeAction } from '@/lib/core/ai-types';
import { normalizeExternalSandboxUrl } from '@/lib/core/codesandbox-embed';
import { openWorkspaceInCodeSandbox } from '@/lib/core/codesandbox-export';
import type {
  AutomatedTestCase,
  CodeLanguage,
  CoursePracticeRuntime,
  CourseWorkspaceFile,
  ExecutionResult,
  LabDifficulty,
  ScrimCheckpoint,
  WorkspaceFiles,
  WorkspaceTabKey,
} from '@/lib/core/lab-types';

export interface CodeWorkspaceProps {
  mode: 'exercise' | 'challenge' | 'project';
  targetId: string;
  targetSlug: string;
  title: string;
  description: string;
  category?: string;
  tags?: string[];
  difficulty: LabDifficulty;
  durationLabel: string;
  xpReward: number;
  primaryLanguage: CodeLanguage;
  objectives: string[];
  instructions: string[];
  validationCriteria: string[];
  starterFiles: WorkspaceFiles;
  tests: AutomatedTestCase[];
  solutionFiles: WorkspaceFiles;
  solutionExplanation: string;
  sandboxUrl?: string;
  scrimSteps?: ScrimCheckpoint[];
  backHref: string;
  backLabel: string;
  courseHref?: string;
  courseTitle?: string;
  initialPublishedToPortfolio?: boolean;
  skills?: string[];
}
function buildSandboxedSrcDoc(files: WorkspaceFiles, transpiledJs?: string): string {
  const safeJs = (transpiledJs ?? files.js ?? '').replace(/<\/script>/gi, '<\\/script>');
  const safeCss = (files.css ?? '').replace(/<\/style>/gi, '<\\/style>');
  const safeHtml = files.html ?? '';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;" />
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #141413; }
    ${safeCss}
  </style>
</head>
<body>
  ${safeHtml}
  <script>
    (function () {
      try {
        ${safeJs}
      } catch (err) {
        var box = document.createElement('pre');
        box.style.color = '#B91C1C';
        box.style.background = '#FEF2F2';
        box.style.padding = '8px 12px';
        box.style.borderRadius = '8px';
        box.style.fontSize = '12px';
        box.textContent = 'Erreur aperçu : ' + (err && err.message ? err.message : String(err));
        document.body.appendChild(box);
      }
    })();
  </script>
</body>
</html>`;
}

type OutputTab = 'preview' | 'console' | 'tests';

export function PracticeStudio(props: CodeWorkspaceProps) {
  const { state, setStateDirect } = useAppState();

  const existingDraft = useMemo(
    () => (state?.labDrafts ?? []).find((d) => d.targetId === props.targetId),
    [state?.labDrafts, props.targetId]
  );

  const existingProjectSub = useMemo(
    () =>
      props.mode === 'project'
        ? (state?.projectSubmissions ?? []).find(
            (p) => p.projectSlug === props.targetSlug
          )
        : undefined,
    [props.mode, state?.projectSubmissions, props.targetSlug]
  );

  const hydratedInitialFiles = useMemo<WorkspaceFiles>(() => {
    if (existingProjectSub?.files) return { ...existingProjectSub.files };
    if (existingDraft?.files) return { ...existingDraft.files };
    return { ...props.starterFiles };
  }, [existingProjectSub, existingDraft, props.starterFiles]);

  const [editedFiles, setEditedFiles] = useState<WorkspaceFiles | null>(null);
  const files = editedFiles ?? hydratedInitialFiles;

  const [activeTab, setActiveTab] = useState<WorkspaceTabKey>(() =>
    languageToTab(props.primaryLanguage)
  );
  const [extraTabs, setExtraTabs] = useState<WorkspaceTabKey[]>([]);
  const [addTabOpen, setAddTabOpen] = useState(false);

  const [outputTab, setOutputTab] = useState<OutputTab>(() =>
    props.primaryLanguage === 'html' || props.primaryLanguage === 'css'
      ? 'preview'
      : 'console'
  );
  const [mobilePane, setMobilePane] = useState<'code' | 'output'>('code');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>(
    'desktop'
  );

  // Mission modal, docked AI tutor panel, and layout preset (shared with CoursePracticeStudio)
  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showSolutionInModal, setShowSolutionInModal] = useState(false);
  const [layoutPreset, setLayoutPreset] = useState<LabLayoutPreset>('guided');

  useEffect(() => {
    const saved = readStoredLabLayout();
    if (saved) setLayoutPreset(saved);
  }, []);

  const applyLayoutPreset = useCallback((preset: LabLayoutPreset) => {
    setLayoutPreset(preset);
    if (preset === 'focus') {
      setDrawerOpen(false);
      setMobilePane('code');
    } else if (preset === 'result') {
      setDrawerOpen(false);
      setMobilePane('output');
    }
    writeStoredLabLayout(preset);
  }, []);

  // Checkpoint timeline (Scrimba-inspired soft innovation)
  const checkpoints = useMemo(
    () =>
      buildStudioCheckpoints({
        starterFiles: props.starterFiles,
        solutionFiles: props.solutionFiles,
        instructions: props.instructions,
        solutionExplanation: props.solutionExplanation,
        scrimSteps: props.scrimSteps,
      }),
    [
      props.starterFiles,
      props.solutionFiles,
      props.instructions,
      props.solutionExplanation,
      props.scrimSteps,
    ]
  );
  const [activeCheckpointIndex, setActiveCheckpointIndex] = useState(0);
  const [solutionUnlocked, setSolutionUnlocked] = useState(false);
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [pauseAudioSignal, setPauseAudioSignal] = useState(0);

  // Execution & persistence state
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [execution, setExecution] = useState<ExecutionResult | null>(null);
  const [previewDoc, setPreviewDoc] = useState(() =>
    buildSandboxedSrcDoc(props.starterFiles)
  );

  // AI assistant state
  const [aiActionLoading, setAiActionLoading] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<string | null>(null);
  const [aiHintLevel, setAiHintLevel] = useState<1 | 2 | 3>(1);
  const [unlockedHints, setUnlockedHints] = useState<
    Partial<Record<1 | 2 | 3, string>>
  >({});

  useEffect(() => {
    setAiHintLevel(1);
    setUnlockedHints({});
    setAiFeedback(null);
    setShowSolutionInModal(false);
  }, [props.targetId]);

  // Live debounced preview for HTML/CSS
  const isWebPreview =
    props.primaryLanguage === 'html' || props.primaryLanguage === 'css';
  useEffect(() => {
    if (!isWebPreview) return;
    const timer = window.setTimeout(() => {
      setPreviewDoc(buildSandboxedSrcDoc(files, execution?.transpiledJs));
    }, 320);
    return () => window.clearTimeout(timer);
  }, [isWebPreview, files, execution?.transpiledJs]);

  const visibleTabs = useMemo(
    () => getVisibleFileTabs(files, props.primaryLanguage, extraTabs),
    [files, props.primaryLanguage, extraTabs]
  );
  const hiddenTabs = useMemo(
    () => ALL_FILE_TABS.filter((t) => !visibleTabs.some((v) => v.key === t.key)),
    [visibleTabs]
  );
  const activeFileMeta =
    ALL_FILE_TABS.find((t) => t.key === activeTab) ?? ALL_FILE_TABS[2];

  const activeCheckpoint = checkpoints[activeCheckpointIndex] ?? checkpoints[0];
  const isDirtyFromCheckpoint = useMemo(
    () => !areFilesEqual(files, activeCheckpoint.files),
    [files, activeCheckpoint.files]
  );

  const changedLines = useMemo(() => {
    if (!compareEnabled || activeCheckpointIndex === 0) return [];
    const prevCheckpoint = checkpoints[activeCheckpointIndex - 1] ?? checkpoints[0];
    const baseText = prevCheckpoint?.files[activeTab] ?? props.starterFiles[activeTab] ?? '';
    const currentText = files[activeTab] ?? '';
    return computeChangedLines(baseText, currentText);
  }, [compareEnabled, activeCheckpointIndex, checkpoints, props.starterFiles, files, activeTab]);

  const hasUnsavedChanges = editedFiles !== null;
  const isAlreadyPassed = useMemo(() => {
    if (props.mode === 'project') {
      return Boolean(
        existingProjectSub &&
          ((existingProjectSub.totalTests > 0 &&
            existingProjectSub.testsPassed >= existingProjectSub.totalTests) ||
            existingProjectSub.xpAwarded > 0)
      );
    }
    return (state?.exerciseSubmissions ?? []).some(
      (s) =>
        s.passed &&
        (s.targetSlug === props.targetSlug || s.targetId === props.targetId)
    );
  }, [
    props.mode,
    props.targetSlug,
    props.targetId,
    existingProjectSub,
    state?.exerciseSubmissions,
  ]);
  const isPublishedToPortfolio =
    existingProjectSub?.publishedToPortfolio ??
    props.initialPublishedToPortfolio ??
    false;

  const handleFileChange = useCallback(
    (value: string) => {
      setPauseAudioSignal((n) => n + 1);
      setEditedFiles((prev) => ({
        ...(prev ?? hydratedInitialFiles),
        [activeTab]: value,
      }));
    },
    [activeTab, hydratedInitialFiles]
  );

  const handleSelectCheckpoint = useCallback(
    (index: number) => {
      const target = checkpoints[index];
      if (!target) return;
      if (target.kind === 'solution' && !solutionUnlocked) {
        setSolutionUnlocked(true);
        setCompareEnabled(true);
        toast.info('Solution débloquée — lignes modifiées surlignées.');
      }
      setActiveCheckpointIndex(index);
      if (target.focusFile) {
        setActiveTab(target.focusFile);
      }
      if (props.scrimSteps?.length || target.kind === 'start' || target.kind === 'solution') {
        setEditedFiles({ ...target.files });
        setPreviewDoc(buildSandboxedSrcDoc(target.files));
      }
    },
    [checkpoints, solutionUnlocked, props.scrimSteps]
  );

  const handleRestoreCheckpoint = useCallback(() => {
    setEditedFiles({ ...activeCheckpoint.files });
    setPreviewDoc(buildSandboxedSrcDoc(activeCheckpoint.files));
    toast.info(`Code restauré à « ${activeCheckpoint.label} ».`);
  }, [activeCheckpoint]);

  const runInSandbox = useCallback(
    async (submit: boolean) => {
      setRunning(true);
      try {
        const effectiveLanguage =
          props.primaryLanguage === 'typescript' || files.ts.trim().length > 0
            ? 'typescript'
            : tabToLanguage(activeTab);

        const res = await fetch('/api/sandbox/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            language: effectiveLanguage,
            files,
            targetType: props.mode,
            targetSlug: props.targetSlug,
            submit,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error ?? "Échec de l'exécution dans la sandbox.");
          return;
        }

        const result = data.execution as ExecutionResult;
        setExecution(result);
        setPreviewDoc(buildSandboxedSrcDoc(files, result.transpiledJs));
        if (data.state) setStateDirect(data.state);

        setMobilePane('output');

        if (result.timedOut) {
          toast.error('Délai dépassé : boucle infinie ou script trop lent stoppé.');
          setOutputTab('console');
        } else if (result.memoryLimitExceeded) {
          toast.error('Limite mémoire atteinte dans la sandbox (48 Mo max).');
          setOutputTab('console');
        } else if (submit) {
          setOutputTab('tests');
          if (result.allPassed) {
            toast.success(
              data.xpGained > 0
                ? `Bravo ! Tous les tests sont validés (+${data.xpGained} XP).`
                : 'Tous les tests sont validés !'
            );
          } else {
            toast.warning(
              `${result.passedCount}/${result.totalTests} test(s) validé(s).`
            );
          }
        } else {
          setOutputTab(isWebPreview ? 'preview' : 'console');
        }
      } catch {
        toast.error('Erreur réseau lors de la communication avec la sandbox.');
      } finally {
        setRunning(false);
      }
    },
    [
      props.primaryLanguage,
      props.mode,
      props.targetSlug,
      files,
      activeTab,
      isWebPreview,
      setStateDirect,
    ]
  );

  const handleSaveDraft = useCallback(async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_draft',
          targetId: props.targetId,
          language: props.primaryLanguage,
          files,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? 'Sauvegarde impossible.');
        return;
      }
      if (data.state) setStateDirect(data.state);
      toast.success('Sauvegardé.');
    } finally {
      setSaving(false);
    }
  }, [props.targetId, props.primaryLanguage, files, setStateDirect]);

  const handleReset = useCallback(async () => {
    const fresh = { ...props.starterFiles };
    setEditedFiles(fresh);
    setActiveCheckpointIndex(0);
    setCompareEnabled(false);
    setExecution(null);
    setPreviewDoc(buildSandboxedSrcDoc(fresh));
    try {
      const res = await fetch('/api/lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset_workspace',
          targetId: props.targetId,
        }),
      });
      const data = await res.json();
      if (res.ok && data.state) setStateDirect(data.state);
    } catch {
      // Ignore reset sync errors
    }
    toast.info('Code réinitialisé au départ.');
  }, [props.starterFiles, props.targetId, setStateDirect]);

  const handlePublishProject = useCallback(async () => {
    if (props.mode !== 'project') return;
    setPublishing(true);
    try {
      const res = await fetch('/api/lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_project',
          projectSlug: props.targetSlug,
          title: props.title,
          summary: props.description,
          skills: props.skills ?? [],
          files,
          publishToPortfolio: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? 'Publication impossible.');
        return;
      }
      if (data.state) setStateDirect(data.state);
      toast.success('Projet publié sur ton portfolio étudiant !');
    } finally {
      setPublishing(false);
    }
  }, [
    props.mode,
    props.targetSlug,
    props.title,
    props.description,
    props.skills,
    files,
    setStateDirect,
  ]);

  const handleAskCodeAssistant = useCallback(
    async (
      action: AiCodeAction,
      explicitError?: string,
      requestedHintLevel?: 1 | 2 | 3
    ) => {
      const effectiveHintLevel: 1 | 2 | 3 = requestedHintLevel ?? aiHintLevel;
      setAiActionLoading(true);
      setGuideModalOpen(false);
      setDrawerOpen(true);
      if (layoutPreset === 'result') {
        setLayoutPreset('guided');
      }
      try {
        const effectiveLanguage =
          props.primaryLanguage === 'typescript' || files.ts.trim().length > 0
            ? 'typescript'
            : tabToLanguage(activeTab);
        const activeCode =
          files[activeTab] ||
          files[languageToTab(props.primaryLanguage)] ||
          files.js ||
          files.html ||
          '';
        const failedTests = execution?.testResults
          ?.filter((t) => !t.passed)
          .map((t) => `${t.label}: ${t.message}`)
          .join(' | ');
        const errorContext = [
          explicitError,
          execution?.errorMessage,
          failedTests,
        ]
          .filter(Boolean)
          .join('\n');

        const res = await fetch('/api/ai/code-assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action,
            language: effectiveLanguage,
            targetSlug: props.targetSlug,
            targetTitle: props.title,
            code: activeCode,
            errorMessage: errorContext || undefined,
            hintLevel: effectiveHintLevel,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          toast.error(data?.error ?? 'Assistant Code IA indisponible.');
          return;
        }
        if (data.state) setStateDirect(data.state);
        const feedback = typeof data.feedback === 'string' ? data.feedback : null;
        if (action === 'hint' && feedback) {
          setUnlockedHints((prev) => ({
            ...prev,
            [effectiveHintLevel]: feedback,
          }));
          setAiFeedback(null);
          if (effectiveHintLevel < 3) {
            setAiHintLevel((effectiveHintLevel + 1) as 1 | 2 | 3);
          }
        } else {
          setAiFeedback(feedback);
        }
      } finally {
        setAiActionLoading(false);
      }
    },
    [
      props.primaryLanguage,
      props.targetSlug,
      props.title,
      files,
      activeTab,
      execution,
      aiHintLevel,
      layoutPreset,
      setStateDirect,
    ]
  );

  // Keyboard shortcuts: Ctrl+S (save), Ctrl+Enter (run), Ctrl+Shift+Enter (validate)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!saving) void handleSaveDraft();
      } else if (e.key === 'Enter' && e.shiftKey) {
        e.preventDefault();
        if (!running) void runInSandbox(true);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (!running) void runInSandbox(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saving, running, handleSaveDraft, runInSandbox]);

  const resolvedCustomSandbox = useMemo(
    () => normalizeExternalSandboxUrl(props.sandboxUrl),
    [props.sandboxUrl]
  );

  const csbRuntime = useMemo<CoursePracticeRuntime>(() => {
    const hints = `${props.category ?? ''} ${(props.tags ?? []).join(' ')} ${props.title}`.toLowerCase();
    if (/\bnext\.?js|nextjs\b/.test(hints)) return 'nextjs-sandbox';
    if (/\breact\b/.test(hints)) return 'react-sandpack';
    return 'web-static';
  }, [props.category, props.tags, props.title]);

  const handleOpenInCodeSandbox = useCallback(() => {
    if (resolvedCustomSandbox) {
      window.open(resolvedCustomSandbox.openUrl, '_blank', 'noopener,noreferrer');
      toast.success(`Ouverture dans ${resolvedCustomSandbox.label}…`, {
        duration: 1800,
      });
      return;
    }

    const now = new Date().toISOString();
    const csbFiles: CourseWorkspaceFile[] = [];

    if (csbRuntime === 'nextjs-sandbox') {
      const mainCode = (files.ts || files.js || '').trim();
      const pageCode = /\bexport\s+default\b/.test(mainCode)
        ? mainCode
        : `${mainCode}\n\nexport default function Page() {\n  return (\n    <main style={{ padding: 24, fontFamily: 'system-ui, sans-serif' }}>\n      <h1>${props.title.replace(/`/g, "'")}</h1>\n      <p>Ouvre la console ou modifie app/page.tsx pour tester ton exercice Next.js.</p>\n    </main>\n  );\n}\n`;
      csbFiles.push({
        path: 'app/page.tsx',
        language: 'tsx',
        content: pageCode,
        updatedAt: now,
      });
      if (files.css.trim()) {
        csbFiles.push({
          path: 'app/globals.css',
          language: 'css',
          content: files.css,
          updatedAt: now,
        });
      }
    } else if (csbRuntime === 'react-sandpack') {
      const isTs = Boolean(files.ts.trim()) || props.primaryLanguage === 'typescript';
      const mainCode = (isTs ? files.ts || files.js : files.js || files.ts).trim();
      const appCode = /\bexport\s+default\b/.test(mainCode)
        ? mainCode
        : `import './styles.css';\n\n${mainCode}\n\nexport default function App() {\n  return (\n    <main style={{ padding: 24, fontFamily: 'system-ui, sans-serif' }}>\n      <h1>${props.title.replace(/`/g, "'")}</h1>\n      <p>Atelier React exporté depuis Learnity LMS.</p>\n    </main>\n  );\n}\n`;
      csbFiles.push({
        path: isTs ? 'App.tsx' : 'App.jsx',
        language: isTs ? 'tsx' : 'jsx',
        content: appCode,
        updatedAt: now,
      });
      csbFiles.push({
        path: 'styles.css',
        language: 'css',
        content: files.css || 'body { font-family: system-ui, sans-serif; padding: 24px; }',
        updatedAt: now,
      });
    } else {
      if (files.html.trim()) {
        csbFiles.push({ path: 'index.html', language: 'html', content: files.html, updatedAt: now });
      }
      if (files.css.trim()) {
        csbFiles.push({ path: 'style.css', language: 'css', content: files.css, updatedAt: now });
      }
      if (files.ts.trim()) {
        csbFiles.push({ path: 'main.ts', language: 'typescript', content: files.ts, updatedAt: now });
      }
      if (files.js.trim() || csbFiles.length === 0) {
        csbFiles.push({ path: 'script.js', language: 'javascript', content: files.js, updatedAt: now });
      }
    }

    openWorkspaceInCodeSandbox({
      files: csbFiles,
      runtime: csbRuntime,
      projectFolder: props.targetSlug,
      useTailwind: false,
    });
    toast.success('Ouverture de l’exercice dans CodeSandbox…', { duration: 1800 });
  }, [
    resolvedCustomSandbox,
    csbRuntime,
    files,
    props.primaryLanguage,
    props.targetSlug,
    props.title,
  ]);

  const toggleAiPanel = () => {
    setDrawerOpen((prev) => {
      const next = !prev;
      if (next && layoutPreset === 'result') {
        setLayoutPreset('guided');
      }
      return next;
    });
  };

  const missionSummaryLine = useMemo(() => {
    const raw = props.instructions[0] || props.description || props.title;
    return raw
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[`*_#>]+/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }, [props.instructions, props.description, props.title]);

  const errorCount = useMemo(() => {
    if (!execution) return 0;
    const consoleErrors = execution.consoleLines.filter(
      (l) => l.level === 'error'
    ).length;
    return consoleErrors + (execution.errorMessage ? 1 : 0);
  }, [execution]);

  const passedCount = execution?.passedCount ?? 0;
  const totalTests = execution?.totalTests ?? props.tests.length;
  const modeLabel =
    props.mode === 'project'
      ? 'Projet'
      : props.mode === 'challenge'
        ? 'Défi'
        : 'Mission';

  return (
    <div className="h-[100dvh] bg-[#141413] text-[#FAF8F5] flex flex-col overflow-hidden">
      {/* Minimal Scrimba-style Top Bar */}
      <header className="shrink-0 h-[52px] bg-[#141413] border-b border-[#262522] px-3 sm:px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href={props.backHref}
            className="w-8 h-8 rounded-lg bg-[#1F1E1B] border border-[#2F2D28] text-[#C7C2B8] hover:text-white hover:border-[#4A4740] inline-flex items-center justify-center shrink-0 transition-colors"
            title={props.backLabel}
            aria-label={props.backLabel}
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>

          <div className="min-w-0 flex items-center gap-2">
            <h1 className="text-sm font-bold text-[#FAF8F5] truncate">
              {props.title}
            </h1>
            <Badge className="hidden md:inline-flex bg-[#242320] text-[#C7C2B8] border border-[#35332E] text-[10px] font-semibold">
              {props.difficulty}
            </Badge>
            <Badge className="hidden lg:inline-flex bg-[#FF5218]/15 text-[#FF8A65] border border-[#FF5218]/30 text-[10px] font-semibold">
              +{props.xpReward} XP
            </Badge>
            {props.courseHref && props.courseTitle && (
              <Link
                href={props.courseHref}
                className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#1F1E1B] border border-[#2F2D28] text-[10px] font-semibold text-[#C7C2B8] hover:text-white hover:border-[#FF5218]/50 transition-colors max-w-[200px] truncate"
                title={`Voir le cours : ${props.courseTitle}`}
              >
                <BookOpen className="w-3 h-3 text-[#FF5218] shrink-0" />
                <span className="truncate">{props.courseTitle}</span>
              </Link>
            )}
            {isAlreadyPassed && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Validé
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Desktop Layout Preset Switcher */}
          <LabLayoutSwitcher
            value={layoutPreset}
            onChange={applyLayoutPreset}
          />

          {/* Large Mission / Consigne Modal Trigger */}
          <button
            type="button"
            onClick={() => setGuideModalOpen(true)}
            className={`px-2.5 h-8 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
              guideModalOpen
                ? 'bg-[#2B2925] text-white border-[#FF5218]/60'
                : 'bg-[#1F1E1B] text-[#C7C2B8] border-[#2F2D28] hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Consigne</span>
            {totalTests > 0 && (
              <span className="text-[10px] font-mono text-[#9C968B]">
                {passedCount}/{totalTests}
              </span>
            )}
          </button>

          {/* Docked AI Tutor Toggle */}
          <button
            type="button"
            onClick={toggleAiPanel}
            className={`px-2.5 h-8 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
              drawerOpen
                ? 'bg-[#FF5218]/20 text-[#FF9B76] border-[#FF5218]/50'
                : 'bg-[#1F1E1B] text-[#C7C2B8] border-[#2F2D28] hover:text-white'
            }`}
            title="Ouvrir le Tuteur IA"
          >
            <Bot className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Tuteur IA</span>
          </button>

          {/* Open in CodeSandbox */}
          <button
            type="button"
            onClick={handleOpenInCodeSandbox}
            className="hidden md:inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-[11px] font-semibold bg-[#1F1E1B] border border-[#2F2D28] text-[#C7C2B8] hover:text-white hover:border-[#4A4740] transition-colors cursor-pointer"
            title="Ouvrir cet exercice dans CodeSandbox"
          >
            <ExternalLink className="w-3 h-3" />
            <span>CodeSandbox</span>
          </button>

          {/* Save indicator */}
          <button
            type="button"
            onClick={() => void handleSaveDraft()}
            disabled={saving}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-[11px] font-medium text-[#B8B3AA] hover:text-white hover:bg-[#1F1E1B] transition-colors cursor-pointer disabled:opacity-50"
            title="Sauvegarder le brouillon (Ctrl+S)"
          >
            {saving ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  hasUnsavedChanges ? 'bg-[#FBBF24]' : 'bg-emerald-400'
                }`}
              />
            )}
            <Save className="w-3 h-3" />
            <span>{hasUnsavedChanges ? 'Non sauvé' : 'Sauvé'}</span>
          </button>

          {props.mode === 'project' && (
            <Button
              type="button"
              onClick={() => void handlePublishProject()}
              disabled={publishing}
              className="hidden md:inline-flex h-8 px-3 rounded-lg bg-[#262522] hover:bg-[#32302B] text-[#FAF8F5] border border-[#3B3932] text-xs font-semibold"
            >
              <UploadCloud className="w-3.5 h-3.5 mr-1.5" />
              {isPublishedToPortfolio ? 'Mettre à jour' : 'Publier'}
            </Button>
          )}

          {/* Primary Actions */}
          <Button
            type="button"
            onClick={() => void runInSandbox(false)}
            disabled={running}
            className="h-8 px-3 rounded-lg bg-[#262522] hover:bg-[#35332E] text-white border border-[#3D3B35] text-xs font-semibold"
            title="Exécuter (Ctrl+Entrée)"
          >
            {running ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
            ) : (
              <Play className="w-3.5 h-3.5 mr-1.5 fill-current" />
            )}
            Lancer
          </Button>
          <Button
            type="button"
            onClick={() => void runInSandbox(true)}
            disabled={running}
            className="h-9 sm:h-8 px-3 sm:px-3.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
            title="Valider avec les tests (Ctrl+Maj+Entrée)"
          >
            <Check className="w-3.5 h-3.5 mr-1" />
            Valider
          </Button>

          {/* Mobile overflow menu for secondary actions hidden on small screens */}
          <div className="relative md:hidden">
            <button
              type="button"
              onClick={() => setMobileMoreOpen((v) => !v)}
              aria-label="Plus d'actions"
              aria-expanded={mobileMoreOpen}
              className="w-9 h-9 rounded-lg bg-[#1F1E1B] border border-[#2F2D28] text-[#C7C2B8] hover:text-white inline-flex items-center justify-center cursor-pointer"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
            {mobileMoreOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setMobileMoreOpen(false)}
                  aria-hidden="true"
                />
                <div className="absolute right-0 top-11 z-50 w-52 rounded-xl bg-[#1F1E1B] border border-[#35332E] shadow-xl p-1.5 space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      void handleSaveDraft();
                    }}
                    disabled={saving}
                    className="w-full px-3 py-2.5 rounded-lg text-left text-xs font-semibold text-[#FAF8F5] hover:bg-[#2B2925] flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5 text-[#FF5218]" />
                    <span>{hasUnsavedChanges ? 'Sauvegarder le brouillon' : 'Brouillon sauvé'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      handleOpenInCodeSandbox();
                    }}
                    className="w-full px-3 py-2.5 rounded-lg text-left text-xs font-semibold text-[#FAF8F5] hover:bg-[#2B2925] flex items-center gap-2 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#C7C2B8]" />
                    <span>Ouvrir dans CodeSandbox</span>
                  </button>
                  {props.mode === 'project' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMoreOpen(false);
                        void handlePublishProject();
                      }}
                      disabled={publishing}
                      className="w-full px-3 py-2.5 rounded-lg text-left text-xs font-semibold text-[#FAF8F5] hover:bg-[#2B2925] flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <UploadCloud className="w-3.5 h-3.5 text-[#FF5218]" />
                      <span>{isPublishedToPortfolio ? 'Mettre à jour le portfolio' : 'Publier au portfolio'}</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Pane Switcher */}
      <div className="flex lg:hidden shrink-0 bg-[#1B1A17] border-b border-[#262522] p-1 gap-1">
        <button
          type="button"
          onClick={() => setMobilePane('code')}
          className={`flex-1 h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            mobilePane === 'code'
              ? 'bg-[#FF5218] text-white'
              : 'text-[#A6A199] hover:text-white'
          }`}
        >
          <Code2 className="w-3.5 h-3.5" />
          Code
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('output')}
          className={`flex-1 h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            mobilePane === 'output'
              ? 'bg-[#FF5218] text-white'
              : 'text-[#A6A199] hover:text-white'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          Résultat
          {execution && (
            <span className="text-[10px] font-mono opacity-90">
              {passedCount}/{totalTests}
            </span>
          )}
        </button>
      </div>

      {/* Main 2- or 3-Pane Workspace */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        {/* Large Mission / Consigne Modal */}
        <LabMissionModal
          open={guideModalOpen}
          onClose={() => setGuideModalOpen(false)}
          onOpenAiTutor={() => {
            setDrawerOpen(true);
            if (layoutPreset === 'result') setLayoutPreset('guided');
          }}
          badgeLabel={modeLabel}
          subtitle={`${props.difficulty} · ${props.durationLabel} · +${props.xpReward} XP`}
          title={props.title}
          progressLabel={
            totalTests > 0 ? `${passedCount}/${totalTests} tests` : undefined
          }
          progressDone={Boolean(execution?.allPassed && totalTests > 0)}
          leftContent={
            <>
              <div className="p-4 sm:p-5 rounded-2xl bg-[#201F1C] border border-[#2F2D28] space-y-3">
                <p className="text-sm leading-relaxed text-[#EAE5DC]">
                  {props.description}
                </p>
                {props.objectives.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-[#2F2D28]">
                    <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#9C968B]">
                      Objectifs
                    </h3>
                    <ul className="space-y-1.5 text-xs">
                      {props.objectives.map((obj, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-[#EAE5DC]">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#FF5218] shrink-0 mt-0.5" />
                          <span>{obj}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {props.instructions.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#9C968B]">
                    Étapes à suivre
                  </h3>
                  <ol className="space-y-2">
                    {props.instructions.map((step, idx) => (
                      <li
                        key={idx}
                        className="rounded-xl bg-[#201F1C] border border-[#2F2D28] p-3 flex items-start gap-2.5 text-xs text-[#EAE5DC]"
                      >
                        <span className="mt-0.5 w-5 h-5 rounded-md bg-[#181715] border border-[#3B3832] text-[#9C968B] text-[10px] font-mono font-bold inline-flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="leading-relaxed">{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Optional expandable Solution section (clean separation from Tuteur IA) */}
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setShowSolutionInModal((v) => !v)}
                  className="w-full px-4 py-2.5 rounded-xl bg-[#201F1C] border border-[#2F2D28] hover:border-[#FBBF24]/50 text-left text-xs font-semibold text-[#FCD34D] inline-flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <Lightbulb className="w-4 h-4" />
                    {showSolutionInModal
                      ? 'Masquer la solution'
                      : 'Voir la solution guidée'}
                  </span>
                  <ChevronRight
                    className={`w-4 h-4 transition-transform ${
                      showSolutionInModal ? 'rotate-90' : ''
                    }`}
                  />
                </button>
                {showSolutionInModal && (
                  <div className="p-4 rounded-xl bg-[#141413] border border-[#2F2D28] space-y-3 text-xs">
                    {!solutionUnlocked ? (
                      <div className="text-center space-y-2.5 py-1">
                        <p className="text-[#B8B3AA]">
                          Essaie d’abord par toi-même. Tu peux aussi débloquer la solution directement sur la timeline en bas.
                        </p>
                        <Button
                          type="button"
                          onClick={() => {
                            setSolutionUnlocked(true);
                            const solIdx = checkpoints.findIndex(
                              (c) => c.kind === 'solution'
                            );
                            if (solIdx >= 0) handleSelectCheckpoint(solIdx);
                            setGuideModalOpen(false);
                          }}
                          className="h-8 px-3.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-semibold"
                        >
                          Révéler et charger la solution
                        </Button>
                      </div>
                    ) : (
                      <>
                        {props.solutionExplanation && (
                          <p className="text-[#D8D3C9] leading-relaxed">
                            {props.solutionExplanation}
                          </p>
                        )}
                        <CodeBlock
                          language={props.primaryLanguage}
                          code={
                            props.solutionFiles[
                              languageToTab(props.primaryLanguage)
                            ] ||
                            props.solutionFiles.js ||
                            props.solutionFiles.html
                          }
                        />
                      </>
                    )}
                  </div>
                )}
              </div>
            </>
          }
          rightContent={
            <>
              <div className="p-4 rounded-2xl bg-[#141413] border border-[#2F2D28] space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#9C968B]">
                    Vérifications en direct
                  </h3>
                  {execution?.allPassed ? (
                    <span className="text-[11px] font-semibold text-emerald-400">
                      OK
                    </span>
                  ) : errorCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setGuideModalOpen(false);
                        setOutputTab('console');
                        setMobilePane('output');
                      }}
                      className="text-[11px] font-semibold text-red-400 hover:underline cursor-pointer"
                    >
                      Voir console
                    </button>
                  ) : null}
                </div>
                <ul className="space-y-2 text-xs">
                  <li className="flex items-center gap-2.5">
                    <span
                      className={`w-4.5 h-4.5 rounded-full inline-flex items-center justify-center shrink-0 ${
                        errorCount === 0
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-red-500/20 text-red-400'
                      }`}
                    >
                      {errorCount === 0 ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <X className="w-3 h-3" />
                      )}
                    </span>
                    <span
                      className={
                        errorCount === 0 ? 'text-[#EAE5DC]' : 'text-red-300'
                      }
                    >
                      {errorCount === 0
                        ? 'Aucune erreur console'
                        : `${errorCount} erreur${errorCount > 1 ? 's' : ''} détectée${errorCount > 1 ? 's' : ''}`}
                    </span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <span
                      className={`w-4.5 h-4.5 rounded-full inline-flex items-center justify-center shrink-0 ${
                        execution?.allPassed
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : 'bg-[#2A2824] text-[#8C877E]'
                      }`}
                    >
                      <Check className="w-3 h-3" />
                    </span>
                    <span
                      className={
                        execution?.allPassed
                          ? 'text-emerald-200'
                          : 'text-[#C7C2B8]'
                      }
                    >
                      Tests : {passedCount}/{totalTests} validé(s)
                    </span>
                  </li>
                </ul>
              </div>

              {props.validationCriteria.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#9C968B]">
                    Critères de réussite
                  </h3>
                  <ul className="space-y-2">
                    {props.validationCriteria.map((c, idx) => (
                      <li
                        key={idx}
                        className="rounded-xl bg-[#201F1C] border border-[#2F2D28] p-3 flex items-start gap-2 text-xs text-[#D8D3C9]"
                      >
                        <span className="text-[#FF5218] shrink-0">•</span>
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          }
        />

        {/* Docked Side Panel (overlay on mobile): Tuteur IA — montée au premier clic */}
        {drawerOpen && (
        <LabAiTutorPanel
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          loading={aiActionLoading}
          hintLevel={aiHintLevel}
          onSelectHintLevel={setAiHintLevel}
          unlockedHints={unlockedHints}
          feedback={aiFeedback}
          onRequestHint={(lvl) =>
            void handleAskCodeAssistant('hint', undefined, lvl)
          }
          onExplainError={() =>
            void handleAskCodeAssistant(
              'explain_error',
              execution?.consoleLines.findLast((l) => l.level === 'error')?.text
            )
          }
        />
        )}

        {/* Left Pane: Minimal Code Editor */}
        <section
          className={`flex-1 min-w-0 flex-col bg-[#141413] ${
            layoutPreset === 'guided' ? 'lg:border-r lg:border-[#262522]' : ''
          } ${
            mobilePane === 'output' ? 'hidden' : 'flex'
          } ${
            layoutPreset === 'result' ? 'lg:hidden' : 'lg:flex'
          }`}
        >
          {/* Compact 1-line mission reminder strip */}
          <LabMissionStrip
            summary={missionSummaryLine}
            onClick={() => setGuideModalOpen(true)}
          />
          {/* Clean file tabs bar */}
          <div className="shrink-0 h-10 bg-[#1A1916] border-b border-[#262522] px-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 min-w-0">
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                {visibleTabs.map((tab) => {
                  const isActive = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveTab(tab.key)}
                      className={`h-7 px-3 rounded-lg text-xs font-mono inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                        isActive
                          ? 'bg-[#2A2824] text-white font-semibold'
                          : 'text-[#9C968B] hover:text-white hover:bg-[#22201D]'
                      }`}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: tab.accent }}
                      />
                      {tab.fileName}
                    </button>
                  );
                })}
              </div>

              {hiddenTabs.length > 0 && (
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setAddTabOpen((v) => !v)}
                    className="h-7 px-2 rounded-lg text-[#C7C2B8] hover:text-white hover:bg-[#262522] inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                    title="Ajouter un fichier"
                    aria-label="Ajouter un fichier"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Fichier</span>
                  </button>
                  {addTabOpen && (
                    <div className="absolute left-0 top-9 z-40 min-w-[150px] rounded-xl bg-[#1F1E1B] border border-[#35332E] shadow-2xl p-1">
                      {hiddenTabs.map((t) => (
                        <button
                          key={t.key}
                          type="button"
                          onClick={() => {
                            setExtraTabs((prev) => [...prev, t.key]);
                            setActiveTab(t.key);
                            setAddTabOpen(false);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-mono text-[#D5D1C8] hover:bg-[#2D2B26] hover:text-white inline-flex items-center gap-2 cursor-pointer"
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full"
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

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void handleAskCodeAssistant('hint')}
                className="h-7 px-2 rounded-lg text-[11px] font-semibold text-[#FF9B76] hover:bg-[#FF5218]/15 inline-flex items-center gap-1 cursor-pointer transition-colors"
                title="Demander un indice au Tuteur IA"
              >
                <Sparkles className="w-3 h-3" />
                <span className="hidden sm:inline">Indice IA</span>
              </button>
              <button
                type="button"
                onClick={() => void handleReset()}
                className="w-7 h-7 rounded-lg text-[#9C968B] hover:text-white hover:bg-[#262522] inline-flex items-center justify-center cursor-pointer"
                title="Réinitialiser l’exercice"
                aria-label="Réinitialiser l’exercice"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Editor Surface */}
          <div className="flex-1 min-h-0 relative">
            <LabCodeEditor
              path={`practice/${props.targetId}/${activeFileMeta.fileName}`}
              language={activeFileMeta.monacoLang}
              value={files[activeTab] ?? ''}
              changedLines={changedLines}
              onChange={handleFileChange}
            />
          </div>
        </section>

        {/* Right Pane: Single Unified Output Panel (Aperçu / Console / Tests) */}
        <section
          className={`flex-1 min-w-0 flex-col bg-[#FAF8F5] text-[#141413] ${
            layoutPreset === 'result' ? 'lg:max-w-none' : 'lg:max-w-[46%]'
          } ${
            mobilePane === 'code' ? 'hidden' : 'flex'
          } ${
            layoutPreset === 'focus' ? 'lg:hidden' : 'lg:flex'
          }`}
        >
          {/* Output Tabs */}
          <div className="shrink-0 h-10 bg-white border-b border-[#E8E5DE] px-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setOutputTab('preview')}
                className={`h-7 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  outputTab === 'preview'
                    ? 'bg-[#141413] text-white'
                    : 'text-[#6E6B65] hover:bg-[#F3F0EA]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Aperçu
              </button>
              <button
                type="button"
                onClick={() => setOutputTab('console')}
                className={`h-7 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  outputTab === 'console'
                    ? 'bg-[#141413] text-white'
                    : 'text-[#6E6B65] hover:bg-[#F3F0EA]'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                Console
                {execution && execution.consoleLines.length > 0 && (
                  <span className="text-[10px] font-mono opacity-80">
                    {execution.consoleLines.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setOutputTab('tests')}
                className={`h-7 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  outputTab === 'tests'
                    ? 'bg-[#141413] text-white'
                    : 'text-[#6E6B65] hover:bg-[#F3F0EA]'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Tests
                <span
                  className={`text-[10px] font-mono px-1 rounded ${
                    execution?.allPassed
                      ? 'bg-emerald-500/20 text-emerald-700'
                      : 'bg-[#F3F0EA] text-[#6E6B65]'
                  }`}
                >
                  {passedCount}/{totalTests}
                </span>
              </button>
            </div>

            {outputTab === 'preview' && (
              <div className="flex items-center gap-1 bg-[#F3F0EA] p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPreviewViewport('desktop')}
                  className={`w-6 h-6 rounded-md inline-flex items-center justify-center cursor-pointer ${
                    previewViewport === 'desktop'
                      ? 'bg-white text-[#141413] shadow-xs'
                      : 'text-[#6E6B65]'
                  }`}
                  title="Vue bureau"
                  aria-label="Vue bureau"
                >
                  <Monitor className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('mobile')}
                  className={`w-6 h-6 rounded-md inline-flex items-center justify-center cursor-pointer ${
                    previewViewport === 'mobile'
                      ? 'bg-white text-[#141413] shadow-xs'
                      : 'text-[#6E6B65]'
                  }`}
                  title="Vue mobile"
                  aria-label="Vue mobile"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Output Content */}
          <div className="flex-1 min-h-0 overflow-auto">
            {outputTab === 'preview' && (
              <div className="w-full h-full flex items-stretch justify-center p-3 bg-[#F3F0EA]">
                <iframe
                  title="Aperçu en direct"
                  sandbox="allow-scripts"
                  srcDoc={previewDoc}
                  className={`h-full bg-white rounded-xl border border-[#E8E5DE] transition-all duration-200 ${
                    previewViewport === 'mobile' ? 'w-[375px] max-w-full' : 'w-full'
                  }`}
                />
              </div>
            )}

            {outputTab === 'console' && (
              <div className="p-4 space-y-2 font-mono text-xs bg-[#181715] text-[#F5F2EC] min-h-full">
                {!execution ? (
                  <p className="text-[#8C877E]">
                    Clique sur « Lancer » (Ctrl+Entrée) pour voir la sortie console.
                  </p>
                ) : (
                  <>
                    {execution.errorMessage && (
                      <div className="p-2.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 flex items-start gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{execution.errorMessage}</span>
                      </div>
                    )}
                    {execution.consoleLines.length === 0 && !execution.errorMessage ? (
                      <p className="text-[#8C877E]">
                        Aucune sortie console ({execution.durationMs} ms).
                      </p>
                    ) : (
                      execution.consoleLines.map((line, i) => (
                        <div
                          key={i}
                          className={`px-2.5 py-2 rounded-md flex items-start justify-between gap-2 ${
                            line.level === 'error'
                              ? 'bg-red-500/15 text-red-300 border border-red-500/25'
                              : line.level === 'warn'
                                ? 'bg-amber-500/15 text-amber-200'
                                : 'bg-[#23221F] text-[#FAF8F5]'
                          }`}
                        >
                          <span className="min-w-0 break-words flex-1">
                            {line.text}
                          </span>
                          {line.level === 'error' && (
                            <button
                              type="button"
                              disabled={aiActionLoading}
                              onClick={() =>
                                void handleAskCodeAssistant(
                                  'explain_error',
                                  line.text
                                )
                              }
                              className="shrink-0 px-2 py-0.5 rounded-md bg-red-500/20 hover:bg-red-500/35 text-red-100 text-[10px] font-sans font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                              title="Expliquer cette erreur avec le Tuteur IA"
                            >
                              <Sparkles className="w-3 h-3" />
                              Expliquer
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </>
                )}
              </div>
            )}

            {outputTab === 'tests' && (
              <div className="p-4 space-y-3">
                {!execution ? (
                  <div className="rounded-xl bg-white border border-[#E8E5DE] p-4 space-y-2 text-xs text-[#6E6B65]">
                    <p className="font-semibold text-[#141413]">
                      {props.tests.length} test(s) prêt(s) à vérifier
                    </p>
                    <p>
                      Clique sur « Valider » (Ctrl+Maj+Entrée) pour lancer les vérifications automatiques.
                    </p>
                  </div>
                ) : (
                  <>
                    <div
                      className={`rounded-xl p-3 border text-xs font-semibold flex items-center justify-between ${
                        execution.allPassed
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      <span>
                        {execution.allPassed
                          ? 'Tous les tests sont validés !'
                          : `${execution.passedCount}/${execution.totalTests} test(s) validé(s)`}
                      </span>
                      {!execution.allPassed && (
                        <button
                          type="button"
                          onClick={() => void handleAskCodeAssistant('explain_error')}
                          className="text-[11px] underline text-[#FF5218] cursor-pointer"
                        >
                          Demander un indice IA
                        </button>
                      )}
                    </div>

                    <ul className="space-y-2">
                      {execution.testResults.map((tr) => (
                        <li
                          key={tr.id}
                          className="rounded-xl bg-white border border-[#E8E5DE] p-3 flex items-start gap-2.5 text-xs"
                        >
                          {tr.passed ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          ) : (
                            <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-semibold text-[#141413]">{tr.label}</p>
                            <p className="text-[#6E6B65]">{tr.message}</p>
                            {!tr.passed && tr.hint && (
                              <p className="text-[#FF5218] pt-0.5">
                                Indice : {tr.hint}
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Scrimba-style Checkpoint Timeline */}
      <CheckpointTimeline
        checkpoints={checkpoints}
        activeIndex={activeCheckpointIndex}
        isDirtyFromCheckpoint={isDirtyFromCheckpoint}
        compareEnabled={compareEnabled}
        solutionUnlocked={solutionUnlocked}
        changedLinesCount={changedLines.length}
        pauseAudioSignal={pauseAudioSignal}
        onSelectCheckpoint={handleSelectCheckpoint}
        onToggleCompare={() => setCompareEnabled((v) => !v)}
        onRestoreCheckpoint={handleRestoreCheckpoint}
      />
    </div>
  );
}
