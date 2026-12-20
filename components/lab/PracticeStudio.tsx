'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  Code2,
  Eye,
  Lightbulb,
  Loader2,
  Monitor,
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
import type { editor as MonacoEditorNS } from 'monaco-editor';
import { toast } from 'sonner';
import { AiRichResponse } from '@/components/ai/AiRichResponse';
import { CheckpointTimeline } from '@/components/lab/CheckpointTimeline';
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
import type {
  AutomatedTestCase,
  CodeLanguage,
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
  scrimSteps?: ScrimCheckpoint[];
  backHref: string;
  backLabel: string;
  courseHref?: string;
  courseTitle?: string;
  initialPublishedToPortfolio?: boolean;
  skills?: string[];
}
import { registerTailwindIntelliSense } from '@/lib/editor/monaco-tailwind';

const MonacoEditor = dynamic(
  () => import('@monaco-editor/react').then((mod) => mod.default),
  {
    ssr: false,
    loading: () => (
      <div className="flex-1 flex items-center justify-center bg-[#141413] text-xs font-mono text-[#8C877E]">
        Chargement de l’éditeur…
      </div>
    ),
  }
);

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
type DrawerTab = 'guide' | 'ai' | 'solution';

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

  // Slide-over drawer for instructions / AI tutor / solution
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('guide');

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

  // Monaco mount / automatic lightweight fallback
  const [monacoMounted, setMonacoMounted] = useState(false);
  const [useLightweightEditor, setUseLightweightEditor] = useState(false);
  const editorRef = useRef<MonacoEditorNS.IStandaloneCodeEditor | null>(null);
  const decorationsRef = useRef<string[]>([]);

  useEffect(() => {
    if (monacoMounted || useLightweightEditor) return;
    const timer = window.setTimeout(() => {
      if (!monacoMounted) setUseLightweightEditor(true);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [monacoMounted, useLightweightEditor]);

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

  // Apply gentle changed-line decorations inside Monaco
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !monacoMounted) return;
    const nextDecorations: MonacoEditorNS.IModelDeltaDecoration[] = changedLines.map(
      (line) => ({
        range: {
          startLineNumber: line,
          startColumn: 1,
          endLineNumber: line,
          endColumn: 1,
        },
        options: {
          isWholeLine: true,
          className: 'studio-line-diff',
          linesDecorationsClassName: 'studio-gutter-diff',
        },
      })
    );
    decorationsRef.current = editor.deltaDecorations(
      decorationsRef.current,
      nextDecorations
    );
  }, [changedLines, monacoMounted, activeTab]);

  const hasUnsavedChanges = editedFiles !== null;
  const isAlreadyPassed = useMemo(
    () =>
      (state?.exerciseSubmissions ?? []).some(
        (s) => s.targetId === props.targetId && s.passed
      ),
    [state?.exerciseSubmissions, props.targetId]
  );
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
    async (action: AiCodeAction) => {
      setAiActionLoading(true);
      setDrawerOpen(true);
      setDrawerTab('ai');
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
        const errorContext = [execution?.errorMessage, failedTests]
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
            hintLevel: aiHintLevel,
          }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          toast.error(data?.error ?? 'Assistant Code IA indisponible.');
          return;
        }
        if (data.state) setStateDirect(data.state);
        setAiFeedback(data.feedback ?? null);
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

  const openDrawer = (tab: DrawerTab) => {
    if (drawerOpen && drawerTab === tab) {
      setDrawerOpen(false);
    } else {
      setDrawerTab(tab);
      setDrawerOpen(true);
    }
  };

  const passedCount = execution?.passedCount ?? 0;
  const totalTests = execution?.totalTests ?? props.tests.length;

  return (
    <div className="h-screen bg-[#141413] text-[#FAF8F5] flex flex-col overflow-hidden">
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
          {/* Drawer toggle: Consigne / Indice */}
          <button
            type="button"
            onClick={() => openDrawer('guide')}
            className={`px-2.5 h-8 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
              drawerOpen && drawerTab === 'guide'
                ? 'bg-[#2B2925] text-white border-[#FF5218]/60'
                : 'bg-[#1F1E1B] text-[#C7C2B8] border-[#2F2D28] hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Consigne</span>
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
            className="h-8 px-3.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
            title="Valider avec les tests (Ctrl+Maj+Entrée)"
          >
            <Check className="w-3.5 h-3.5 mr-1" />
            Valider
          </Button>
        </div>
      </header>

      {/* Mobile Pane Switcher */}
      <div className="flex lg:hidden shrink-0 bg-[#1B1A17] border-b border-[#262522] p-1 gap-1">
        <button
          type="button"
          onClick={() => setMobilePane('code')}
          className={`flex-1 h-8 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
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
          className={`flex-1 h-8 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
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

      {/* Main 2-Pane Workspace */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        {/* Slide-over Drawer: Consigne / IA / Solution */}
        {drawerOpen && (
          <aside className="absolute inset-y-0 left-0 z-20 w-full max-w-[380px] bg-[#FAF8F5] text-[#141413] border-r border-[#E8E5DE] shadow-2xl flex flex-col">
            <div className="px-4 py-2.5 border-b border-[#E8E5DE] flex items-center justify-between gap-2 bg-white">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setDrawerTab('guide')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    drawerTab === 'guide'
                      ? 'bg-[#141413] text-white'
                      : 'text-[#6E6B65] hover:bg-[#F3F0EA]'
                  }`}
                >
                  Consigne
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('ai')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    drawerTab === 'ai'
                      ? 'bg-[#FF5218] text-white'
                      : 'text-[#6E6B65] hover:bg-[#F3F0EA]'
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" />
                  Tuteur IA
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('solution')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    drawerTab === 'solution'
                      ? 'bg-[#141413] text-white'
                      : 'text-[#6E6B65] hover:bg-[#F3F0EA]'
                  }`}
                >
                  Solution
                </button>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="w-7 h-7 rounded-lg text-[#6E6B65] hover:bg-[#F3F0EA] inline-flex items-center justify-center cursor-pointer"
                aria-label="Fermer le panneau"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-4 text-xs leading-relaxed">
              {drawerTab === 'guide' && (
                <>
                  <p className="text-[#4F4C46]">{props.description}</p>

                  {props.objectives.length > 0 && (
                    <div className="space-y-1.5">
                      <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#8C877E]">
                        Objectifs
                      </h2>
                      <ul className="space-y-1.5">
                        {props.objectives.map((obj, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-[#141413]">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#FF5218] shrink-0 mt-0.5" />
                            <span>{obj}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {props.instructions.length > 0 && (
                    <div className="space-y-1.5">
                      <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#8C877E]">
                        Étapes
                      </h2>
                      <ol className="space-y-2 list-decimal list-inside text-[#141413]">
                        {props.instructions.map((step, idx) => (
                          <li key={idx} className="bg-white rounded-xl border border-[#E8E5DE] p-2.5">
                            {step}
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {props.validationCriteria.length > 0 && (
                    <div className="space-y-1.5">
                      <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#8C877E]">
                        Critères de réussite
                      </h2>
                      <ul className="space-y-1 text-[#4F4C46]">
                        {props.validationCriteria.map((c, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="text-[#FF5218]">•</span>
                            <span>{c}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}

              {drawerTab === 'ai' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#8C877E]">
                      Niveau d’indice
                    </span>
                    <div className="flex items-center gap-1">
                      {([1, 2, 3] as const).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setAiHintLevel(lvl)}
                          className={`w-6 h-6 rounded-md text-[11px] font-bold cursor-pointer ${
                            aiHintLevel === lvl
                              ? 'bg-[#FF5218] text-white'
                              : 'bg-white border border-[#E8E5DE] text-[#6E6B65]'
                          }`}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      disabled={aiActionLoading}
                      onClick={() => void handleAskCodeAssistant('hint')}
                      className="h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-semibold"
                    >
                      <Lightbulb className="w-3.5 h-3.5 mr-1.5" />
                      Indice
                    </Button>
                    <Button
                      type="button"
                      disabled={aiActionLoading}
                      onClick={() => void handleAskCodeAssistant('explain_error')}
                      className="h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-semibold"
                    >
                      <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                      Déboguer
                    </Button>
                  </div>

                  {aiActionLoading && (
                    <div className="p-4 rounded-xl bg-white border border-[#E8E5DE] flex items-center gap-2 text-[#6E6B65]">
                      <Loader2 className="w-4 h-4 animate-spin text-[#FF5218]" />
                      Analyse de ton code…
                    </div>
                  )}

                  {aiFeedback && !aiActionLoading && (
                    <div className="p-3.5 rounded-xl bg-white border border-[#E8E5DE]">
                      <AiRichResponse content={aiFeedback} />
                    </div>
                  )}
                </div>
              )}

              {drawerTab === 'solution' && (
                <div className="space-y-3">
                  {!solutionUnlocked ? (
                    <div className="rounded-xl bg-white border border-[#E8E5DE] p-4 text-center space-y-3">
                      <p className="text-[#4F4C46]">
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
                        }}
                        className="h-9 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-semibold"
                      >
                        Révéler et charger la solution
                      </Button>
                    </div>
                  ) : (
                    <>
                      <p className="text-[#4F4C46]">
                        {props.solutionExplanation}
                      </p>
                      <CodeBlock
                        language={props.primaryLanguage}
                        code={
                          props.solutionFiles[languageToTab(props.primaryLanguage)] ||
                          props.solutionFiles.js ||
                          props.solutionFiles.html
                        }
                      />
                    </>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Left Pane: Minimal Code Editor */}
        <section
          className={`flex-1 min-w-0 flex flex-col bg-[#141413] lg:border-r lg:border-[#262522] ${
            mobilePane === 'output' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Clean file tabs bar */}
          <div className="shrink-0 h-10 bg-[#1A1916] border-b border-[#262522] px-2 flex items-center justify-between gap-2">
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

              {hiddenTabs.length > 0 && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setAddTabOpen((v) => !v)}
                    className="w-7 h-7 rounded-lg text-[#9C968B] hover:text-white hover:bg-[#22201D] inline-flex items-center justify-center cursor-pointer"
                    title="Afficher un autre fichier"
                    aria-label="Afficher un autre fichier"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  {addTabOpen && (
                    <div className="absolute left-0 top-8 z-30 min-w-[140px] rounded-xl bg-[#1F1E1B] border border-[#35332E] shadow-xl p-1">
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
                onClick={() => openDrawer('ai')}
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
            {useLightweightEditor ? (
              <textarea
                value={files[activeTab] ?? ''}
                onChange={(e) => handleFileChange(e.target.value)}
                spellCheck={false}
                className="w-full h-full bg-[#141413] text-[#FAF8F5] font-mono text-[13px] leading-6 p-4 resize-none focus:outline-none"
                aria-label={`Éditeur ${activeFileMeta.fileName}`}
              />
            ) : (
              <MonacoEditor
                height="100%"
                language={activeFileMeta.monacoLang}
                theme="vs-dark"
                value={files[activeTab] ?? ''}
                onChange={(val) => handleFileChange(val ?? '')}
                beforeMount={(monaco) => {
                  registerTailwindIntelliSense(monaco);
                }}
                onMount={(editor) => {
                  editorRef.current = editor;
                  setMonacoMounted(true);
                }}
                options={{
                  fontSize: 13.5,
                  lineHeight: 22,
                  padding: { top: 14, bottom: 14 },
                  minimap: { enabled: false },
                  scrollBeyondLastLine: false,
                  wordWrap: 'on',
                  tabSize: 2,
                  renderLineHighlight: 'line',
                  automaticLayout: true,
                  overviewRulerBorder: false,
                  scrollbar: {
                    verticalScrollbarSize: 8,
                    horizontalScrollbarSize: 8,
                  },
                }}
              />
            )}
          </div>
        </section>

        {/* Right Pane: Single Unified Output Panel (Aperçu / Console / Tests) */}
        <section
          className={`flex-1 lg:max-w-[46%] min-w-0 flex flex-col bg-[#FAF8F5] text-[#141413] ${
            mobilePane === 'code' ? 'hidden lg:flex' : 'flex'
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
                          className={`px-2.5 py-1.5 rounded-md ${
                            line.level === 'error'
                              ? 'bg-red-500/15 text-red-300'
                              : line.level === 'warn'
                                ? 'bg-amber-500/15 text-amber-200'
                                : 'bg-[#23221F] text-[#FAF8F5]'
                          }`}
                        >
                          {line.text}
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
