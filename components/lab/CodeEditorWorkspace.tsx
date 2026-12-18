'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Eye,
  Lightbulb,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  Play,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Sun,
  Moon,
  Terminal,
  Trash2,
  UploadCloud,
  WrapText,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { AiRichResponse } from '@/components/ai/AiRichResponse';
import { CodeBlock } from '@/components/shared/CodeBlock';
import type { AiCodeAction } from '@/lib/core/ai-types';
import type {
  AutomatedTestCase,
  CodeLanguage,
  ExecutionResult,
  LabDifficulty,
  WorkspaceFiles,
  WorkspaceTabKey,
} from '@/lib/core/lab-types';
import { useAppState } from '@/components/providers/AppProvider';
import { registerTailwindIntelliSense } from '@/lib/editor/monaco-tailwind';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

const MonacoEditor = dynamic(
  () => import('@monaco-editor/react').then((mod) => mod.default),
  { ssr: false }
);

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
  backHref: string;
  backLabel: string;
  initialPublishedToPortfolio?: boolean;
  skills?: string[];
}

const FILE_TABS: { key: WorkspaceTabKey; fileName: string; monacoLang: CodeLanguage }[] = [
  { key: 'html', fileName: 'index.html', monacoLang: 'html' },
  { key: 'css', fileName: 'styles.css', monacoLang: 'css' },
  { key: 'js', fileName: 'script.js', monacoLang: 'javascript' },
  { key: 'ts', fileName: 'main.ts', monacoLang: 'typescript' },
];

function languageToTab(lang: CodeLanguage): WorkspaceTabKey {
  if (lang === 'html') return 'html';
  if (lang === 'css') return 'css';
  if (lang === 'typescript') return 'ts';
  return 'js';
}

function tabToLanguage(tab: WorkspaceTabKey): CodeLanguage {
  if (tab === 'html') return 'html';
  if (tab === 'css') return 'css';
  if (tab === 'ts') return 'typescript';
  return 'javascript';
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
  <style>${safeCss}</style>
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

export function CodeEditorWorkspace(props: CodeWorkspaceProps) {
  const { state, setStateDirect } = useAppState();

  const existingDraft = useMemo(
    () => (state?.labDrafts ?? []).find((d) => d.targetId === props.targetId),
    [state?.labDrafts, props.targetId]
  );

  const existingProjectSub = useMemo(
    () =>
      props.mode === 'project'
        ? (state?.projectSubmissions ?? []).find((p) => p.projectSlug === props.targetSlug)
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
  const [leftTab, setLeftTab] = useState<'guide' | 'tests' | 'solution' | 'ai'>('guide');
  const [aiActionLoading, setAiActionLoading] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<string | null>(null);
  const [aiHintLevel, setAiHintLevel] = useState<1 | 2 | 3>(1);
  const [outputTab, setOutputTab] = useState<'preview' | 'console'>(
    props.primaryLanguage === 'html' || props.primaryLanguage === 'css' ? 'preview' : 'console'
  );
  const [useLightweightEditor, setUseLightweightEditor] = useState(false);
  const [monacoMounted, setMonacoMounted] = useState(false);
  const [editorTheme, setEditorTheme] = useState<'vs-dark' | 'light'>('vs-dark');
  const [editorFontSize, setEditorFontSize] = useState<number>(13);
  const [wordWrap, setWordWrap] = useState<boolean>(true);
  const [autoPreview, setAutoPreview] = useState<boolean>(
    props.primaryLanguage === 'html' || props.primaryLanguage === 'css'
  );
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [focusPane, setFocusPane] = useState<'none' | 'editor' | 'output'>('none');
  const [copiedFile, setCopiedFile] = useState(false);

  useEffect(() => {
    if (monacoMounted || useLightweightEditor) return;
    const fallbackTimer = setTimeout(() => {
      if (!monacoMounted) {
        setUseLightweightEditor(true);
      }
    }, 5500);
    return () => clearTimeout(fallbackTimer);
  }, [monacoMounted, useLightweightEditor]);

  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [execution, setExecution] = useState<ExecutionResult | null>(null);
  const [previewDoc, setPreviewDoc] = useState(() =>
    buildSandboxedSrcDoc(props.starterFiles)
  );
  const [solutionRevealed, setSolutionRevealed] = useState(false);

  const hasUnsavedChanges = editedFiles !== null;

  // Live debounced preview for HTML/CSS when autoPreview is enabled
  useEffect(() => {
    if (!autoPreview) return;
    const timer = setTimeout(() => {
      setPreviewDoc(buildSandboxedSrcDoc(files, execution?.transpiledJs));
    }, 320);
    return () => clearTimeout(timer);
  }, [autoPreview, files, execution?.transpiledJs]);

  const activeFileMeta =
    FILE_TABS.find((t) => t.key === activeTab) ?? FILE_TABS[2];

  const activeCodeText = files[activeTab] ?? '';
  const activeLineCount = useMemo(
    () => (activeCodeText ? activeCodeText.split('\n').length : 1),
    [activeCodeText]
  );

  const handleFileChange = useCallback(
    (value: string) => {
      setEditedFiles((prev) => ({
        ...(prev ?? hydratedInitialFiles),
        [activeTab]: value,
      }));
    },
    [activeTab, hydratedInitialFiles]
  );

  const runInSandbox = async (submit: boolean) => {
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
      if (data.state) {
        setStateDirect(data.state);
      }

      if (result.timedOut) {
        toast.error('Délai dépassé : boucle infinie ou script trop lent stoppé.');
        setOutputTab('console');
      } else if (result.memoryLimitExceeded) {
        toast.error('Limite mémoire atteinte dans la sandbox (48 Mo max).');
        setOutputTab('console');
      } else if (submit) {
        if (result.allPassed) {
          toast.success(
            data.xpGained > 0
              ? `Bravo ! Tous les tests sont validés (+${data.xpGained} XP).`
              : 'Tous les tests sont validés !'
          );
          setLeftTab('tests');
        } else {
          toast.warning(
            `${result.passedCount}/${result.totalTests} test(s) validé(s). Consulte les indices.`
          );
          setLeftTab('tests');
        }
      } else {
        setOutputTab(
          props.primaryLanguage === 'html' || props.primaryLanguage === 'css'
            ? 'preview'
            : 'console'
        );
      }
    } catch {
      toast.error('Erreur réseau lors de la communication avec la sandbox.');
    } finally {
      setRunning(false);
    }
  };

  const handleSaveDraft = async () => {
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
      toast.success('Travaux sauvegardés.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    const fresh = { ...props.starterFiles };
    setEditedFiles(fresh);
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
    toast.info('Environnement réinitialisé avec le code de départ.');
  };

  const handlePublishProject = async () => {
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
  };

  const handleAskCodeAssistant = async (action: AiCodeAction) => {
    setAiActionLoading(true);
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
      const errorContext = [execution?.errorMessage, failedTests].filter(Boolean).join('\n');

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
  };

  const handleCopyActiveFile = async () => {
    try {
      await navigator.clipboard.writeText(files[activeTab] ?? '');
      setCopiedFile(true);
      setTimeout(() => setCopiedFile(false), 1600);
    } catch {
      toast.error('Impossible de copier le fichier.');
    }
  };

  // Keyboard shortcuts: Ctrl+Enter (Run), Ctrl+Shift+Enter (Validate), Ctrl+S (Save)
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
  });

  const isAlreadyPassed = useMemo(() => {
    return (state?.exerciseSubmissions ?? []).some(
      (s) => s.targetId === props.targetId && s.passed
    );
  }, [state?.exerciseSubmissions, props.targetId]);

  const isPublishedToPortfolio =
    existingProjectSub?.publishedToPortfolio ?? props.initialPublishedToPortfolio ?? false;

  return (
    <div className="min-h-screen lg:h-screen bg-[#FAF8F5] text-[#141413] flex flex-col lg:overflow-hidden">
      {/* Studio Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FAF8F5]/95 backdrop-blur border-b border-[#E8E5DE] px-4 sm:px-5 py-2.5 shrink-0">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href={props.backHref}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6E6B65] hover:text-[#141413] whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{props.backLabel}</span>
            </Link>
            <span className="text-[#D8D4CC]" aria-hidden="true">
              /
            </span>
            <h1 className="text-sm sm:text-base font-extrabold tracking-tight truncate">
              {props.title}
            </h1>
            {isAlreadyPassed && (
              <Badge className="bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0] text-[11px] font-bold h-auto py-0.5 px-2 whitespace-nowrap shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                Validé
              </Badge>
            )}
            {hasUnsavedChanges && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-[#D97706] bg-[#FFFBEB] border border-[#FDE68A] px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
                ● Modifié
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden xl:inline text-xs font-mono text-[#6E6B65] tabular-nums mr-1 whitespace-nowrap">
              {props.difficulty} · {props.durationLabel} · +{props.xpReward} XP
            </span>
            <Button
              type="button"
              variant="outline"
              onClick={handleReset}
              title="Réinitialiser le code"
              className="h-8 px-2.5 rounded-xl border-[#E8E5DE] bg-white text-xs font-semibold text-[#141413] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1" />
              Réinitialiser
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={handleSaveDraft}
              title="Sauvegarder (Ctrl+S)"
              className="h-8 px-2.5 rounded-xl border-[#E8E5DE] bg-white text-xs font-semibold text-[#141413] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 mr-1" />
              {saving ? 'Sauvegarde…' : 'Sauvegarder'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={running}
              onClick={() => runInSandbox(false)}
              title="Exécuter (Ctrl+Entrée)"
              className="h-8 px-3 rounded-xl border-[#141413] bg-white text-xs font-bold text-[#141413] hover:bg-[#F1EFEA] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 mr-1" />
              {running ? 'Exécution…' : 'Exécuter'}
            </Button>
            <Button
              type="button"
              disabled={running}
              onClick={() => runInSandbox(true)}
              title="Valider le code (Ctrl+Maj+Entrée)"
              className="h-8 px-3.5 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
              {props.mode === 'project' ? 'Vérifier & Enregistrer' : 'Valider le code'}
            </Button>
            {props.mode === 'project' && (
              <Button
                type="button"
                disabled={publishing}
                onClick={handlePublishProject}
                className="h-8 px-3.5 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UploadCloud className="w-3.5 h-3.5 mr-1" />
                {isPublishedToPortfolio
                  ? 'Mettre à jour portfolio'
                  : 'Publier sur mon portfolio'}
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* Main Split IDE Workbench */}
      <div className="flex-1 min-h-0 max-w-[1600px] w-full mx-auto p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left Pane: Instructions, Criteria, Automated Tests, AI Assistant, Solution */}
        <Card className="lg:col-span-5 rounded-2xl border border-[#E8E5DE] bg-white ring-0 py-0 shadow-none flex flex-col min-h-0 lg:h-full">
          <CardContent className="p-4 sm:p-5 space-y-4 flex-1 overflow-y-auto">
            <Tabs
              value={leftTab}
              onValueChange={(v) => {
                if (v === 'guide' || v === 'tests' || v === 'solution' || v === 'ai') {
                  setLeftTab(v);
                }
              }}
            >
              <TabsList className="grid grid-cols-4 w-full !h-9 p-1 rounded-xl bg-[#EFECE6]">
                <TabsTrigger
                  value="guide"
                  className="rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] cursor-pointer"
                >
                  Consignes
                </TabsTrigger>
                <TabsTrigger
                  value="tests"
                  className="rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] cursor-pointer tabular-nums"
                >
                  Tests ({execution ? `${execution.passedCount}/${execution.totalTests}` : props.tests.length})
                </TabsTrigger>
                <TabsTrigger
                  value="ai"
                  className="rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] cursor-pointer"
                >
                  Code IA
                </TabsTrigger>
                <TabsTrigger
                  value="solution"
                  className="rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] cursor-pointer"
                >
                  Solution
                </TabsTrigger>
              </TabsList>
            </Tabs>

            {leftTab === 'guide' && (
              <div className="space-y-5 text-sm">
                <div className="space-y-1.5">
                  <h2 className="text-base font-extrabold text-[#141413]">Mission</h2>
                  <p className="text-xs sm:text-sm text-[#4D4A44] leading-relaxed">
                    {props.description}
                  </p>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#6E6B65]">
                    Objectifs pédagogiques
                  </h3>
                  <ul className="space-y-1.5">
                    {props.objectives.map((obj, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-xs sm:text-sm text-[#141413]"
                      >
                        <Sparkles className="w-4 h-4 text-[#FF5218] shrink-0 mt-0.5" />
                        <span>{obj}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#6E6B65]">
                    Instructions étape par étape
                  </h3>
                  <ol className="space-y-2 list-decimal list-inside text-xs sm:text-sm text-[#3D3B37]">
                    {props.instructions.map((step, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {step}
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] p-3.5 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#6E6B65]">
                    Critères de validation
                  </h3>
                  <ul className="space-y-1 text-xs text-[#3D3B37]">
                    {props.validationCriteria.map((crit, idx) => (
                      <li key={idx} className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#141413]" aria-hidden="true" />
                        <span>{crit}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {leftTab === 'tests' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-extrabold text-[#141413]">
                    Vérifications automatiques isolées
                  </h2>
                  {execution && (
                    <span className="text-xs font-mono text-[#6E6B65] tabular-nums">
                      {execution.durationMs} ms
                    </span>
                  )}
                </div>

                {execution && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className={execution.allPassed ? 'text-[#059669]' : 'text-[#D97706]'}>
                        {execution.allPassed
                          ? 'Tous les tests sont validés'
                          : `${execution.passedCount} / ${execution.totalTests} test(s) réussi(s)`}
                      </span>
                      <span className="font-mono text-[#6E6B65] tabular-nums">
                        {execution.totalTests > 0
                          ? Math.round((execution.passedCount / execution.totalTests) * 100)
                          : 0}
                        %
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#EFECE6] overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          execution.allPassed ? 'bg-[#1D9A56]' : 'bg-[#FF5218]'
                        }`}
                        style={{
                          width: `${
                            execution.totalTests > 0
                              ? Math.round((execution.passedCount / execution.totalTests) * 100)
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                    {!execution.allPassed && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setLeftTab('ai');
                          void handleAskCodeAssistant('explain_error');
                        }}
                        className="w-full h-8 mt-1 rounded-xl border-[#F3D7B6] bg-[#FFF9F0] hover:bg-[#FFEFE8] text-[11px] font-bold text-[#141413] cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5 mr-1.5 text-[#FF5218]" />
                        Demander à l&apos;IA pourquoi ça échoue
                      </Button>
                    )}
                  </div>
                )}

                {execution?.errorMessage && (
                  <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-xs text-[#991B1B] flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{execution.errorMessage}</span>
                  </div>
                )}

                <div className="space-y-2.5">
                  {(execution ? execution.testResults : props.tests).map((item) => {
                    const resultItem = 'passed' in item ? item : null;
                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl border p-3.5 space-y-1.5 ${
                          resultItem
                            ? resultItem.passed
                              ? 'border-[#A7F3D0] bg-[#ECFDF5]'
                              : 'border-[#FCA5A5] bg-[#FEF2F2]'
                            : 'border-[#E8E5DE] bg-[#FAF8F5]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2">
                            {resultItem ? (
                              resultItem.passed ? (
                                <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
                              ) : (
                                <XCircle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                              )
                            ) : (
                              <Code2 className="w-4 h-4 text-[#6E6B65] shrink-0 mt-0.5" />
                            )}
                            <span className="text-xs font-bold text-[#141413]">
                              {item.label}
                            </span>
                          </div>
                          <span className="text-[11px] font-semibold uppercase tracking-wide shrink-0 text-[#3D3B37]">
                            {resultItem
                              ? resultItem.passed
                                ? 'Validé'
                                : 'Échoué'
                              : 'En attente'}
                          </span>
                        </div>
                        {resultItem && (
                          <p className="text-xs text-[#3D3B37] pl-6">
                            {resultItem.message}
                          </p>
                        )}
                        {resultItem && !resultItem.passed && resultItem.hint && (
                          <p className="text-xs text-[#92400E] pl-6 flex items-start gap-1.5">
                            <Lightbulb className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>Indice : {resultItem.hint}</span>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {leftTab === 'ai' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bot className="w-4 h-4 text-[#FF5218]" />
                    <h2 className="text-sm font-extrabold text-[#141413]">
                      Assistant Code IA (indices progressifs)
                    </h2>
                  </div>
                  {state?.aiQuota && (
                    <span className="text-[11px] font-mono text-[#6E6B65] tabular-nums">
                      {state.aiQuota.remainingRequests}/{state.aiQuota.requestsLimitToday} req.
                    </span>
                  )}
                </div>

                <p className="text-xs text-[#6E6B65]">
                  Comprends tes erreurs, améliore ton code et débloque des indices sans révéler la solution d’emblée.
                </p>

                {/* Progressive Hint Selector */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#6E6B65]">
                    Niveau d&apos;indice progressif
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([1, 2, 3] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setAiHintLevel(lvl)}
                        className={`h-8 rounded-lg text-xs font-bold cursor-pointer border transition-colors ${
                          aiHintLevel === lvl
                            ? 'bg-[#141413] text-white border-[#141413]'
                            : 'bg-[#FAF8F5] text-[#3D3B37] border-[#E8E5DE] hover:border-[#141413]'
                        }`}
                      >
                        Niveau {lvl}/3
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={aiActionLoading}
                    onClick={() => void handleAskCodeAssistant('hint')}
                    className="h-9 px-3 rounded-xl border-[#D8D4CC] text-xs font-bold justify-start cursor-pointer"
                  >
                    <Lightbulb className="w-3.5 h-3.5 mr-1.5 text-[#FF5218]" />
                    Indice ciblé (niv. {aiHintLevel})
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={aiActionLoading}
                    onClick={() => void handleAskCodeAssistant('explain_error')}
                    className="h-9 px-3 rounded-xl border-[#D8D4CC] text-xs font-bold justify-start cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 mr-1.5 text-[#D97706]" />
                    Expliquer l&apos;erreur
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={aiActionLoading}
                    onClick={() => void handleAskCodeAssistant('explain_code')}
                    className="h-9 px-3 rounded-xl border-[#D8D4CC] text-xs font-bold justify-start cursor-pointer"
                  >
                    <Code2 className="w-3.5 h-3.5 mr-1.5 text-[#141413]" />
                    Expliquer mon code
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={aiActionLoading}
                    onClick={() => void handleAskCodeAssistant('bad_practices')}
                    className="h-9 px-3 rounded-xl border-[#D8D4CC] text-xs font-bold justify-start cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5 mr-1.5 text-[#DC2626]" />
                    Mauvaises pratiques
                  </Button>
                </div>

                <Button
                  type="button"
                  disabled={aiActionLoading}
                  onClick={() => void handleAskCodeAssistant('improve_code')}
                  className="w-full h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
                >
                  {aiActionLoading ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                  )}
                  {aiActionLoading ? 'Analyse du code…' : 'Améliorer la qualité du code'}
                </Button>

                {aiFeedback && (
                  <div className="rounded-2xl border border-[#F3D7B6] bg-[#FFF9F0] p-4 space-y-2.5 max-h-[340px] overflow-y-auto">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#F3D7B6]/70">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#141413]">
                        <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
                        Assistant Code IA
                      </span>
                      <button
                        type="button"
                        onClick={() => setAiFeedback(null)}
                        className="text-[11px] font-semibold text-[#6E6B65] hover:text-[#141413] cursor-pointer"
                      >
                        Fermer
                      </button>
                    </div>
                    <AiRichResponse content={aiFeedback} />
                  </div>
                )}
              </div>
            )}

            {leftTab === 'solution' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] p-4 space-y-2">
                  <h2 className="text-sm font-extrabold text-[#141413]">
                    Explication pédagogique de la solution
                  </h2>
                  <p className="text-xs sm:text-sm text-[#3D3B37] leading-relaxed">
                    {props.solutionExplanation}
                  </p>
                </div>

                {!solutionRevealed ? (
                  <div className="text-center py-4 space-y-3">
                    <p className="text-xs text-[#6E6B65]">
                      Essaie d’abord de passer les tests avant d’afficher le code corrigé.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setSolutionRevealed(true)}
                      className="h-9 px-4 rounded-xl border-[#E8E5DE] bg-white text-xs font-bold cursor-pointer"
                    >
                      Afficher la solution commentée
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <CodeBlock
                      language={activeFileMeta.fileName}
                      code={
                        props.solutionFiles[activeTab] ||
                        props.solutionFiles[languageToTab(props.primaryLanguage)] ||
                        props.solutionFiles.js ||
                        props.solutionFiles.html
                      }
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setEditedFiles({ ...props.solutionFiles });
                        setPreviewDoc(buildSandboxedSrcDoc(props.solutionFiles));
                        toast.info('Solution chargée dans votre éditeur.');
                      }}
                      className="w-full h-9 rounded-xl border-[#E8E5DE] bg-white text-xs font-bold cursor-pointer"
                    >
                      Charger la solution dans l’éditeur
                    </Button>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right Pane: Monaco Editor + Sandboxed Preview / Console */}
        <div className="lg:col-span-7 flex flex-col gap-3 min-h-0 lg:h-full">
          {focusPane !== 'output' && (
            <Card
              className={`rounded-2xl border border-[#E8E5DE] ${
                editorTheme === 'vs-dark' ? 'bg-[#1E1E1E] text-white' : 'bg-white text-[#141413]'
              } ring-0 py-0 overflow-hidden shadow-none flex flex-col ${
                focusPane === 'editor' ? 'flex-1 min-h-[460px]' : 'flex-[1.3] min-h-[300px]'
              }`}
            >
              <div
                className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b ${
                  editorTheme === 'vs-dark'
                    ? 'bg-[#141413] border-[#2D2C29]'
                    : 'bg-[#FAF8F5] border-[#E8E5DE]'
                }`}
              >
                <div className="flex items-center gap-1 overflow-x-auto">
                  {FILE_TABS.map((tab) => {
                    const hasCode = Boolean(files[tab.key]?.trim());
                    const isCurrent = activeTab === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setActiveTab(tab.key)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          isCurrent
                            ? editorTheme === 'vs-dark'
                              ? 'bg-[#2B2A27] text-white'
                              : 'bg-[#141413] text-white'
                            : editorTheme === 'vs-dark'
                              ? 'text-[#A6A199] hover:text-white'
                              : 'text-[#6E6B65] hover:text-[#141413]'
                        }`}
                      >
                        {tab.fileName}
                        {hasCode ? ' •' : ''}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setEditorFontSize((s) => (s >= 16 ? 12 : s + 1))
                    }
                    title="Taille de police"
                    className={`px-2 py-1 rounded text-[11px] font-mono cursor-pointer ${
                      editorTheme === 'vs-dark'
                        ? 'text-[#A6A199] hover:text-white hover:bg-[#262522]'
                        : 'text-[#6E6B65] hover:text-[#141413] hover:bg-[#EFECE6]'
                    }`}
                  >
                    {editorFontSize}px
                  </button>
                  <button
                    type="button"
                    onClick={() => setWordWrap((w) => !w)}
                    title="Retour à la ligne automatique"
                    className={`p-1.5 rounded cursor-pointer ${
                      wordWrap
                        ? 'text-[#FF5218]'
                        : editorTheme === 'vs-dark'
                          ? 'text-[#A6A199] hover:text-white'
                          : 'text-[#6E6B65] hover:text-[#141413]'
                    }`}
                  >
                    <WrapText className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setEditorTheme((t) => (t === 'vs-dark' ? 'light' : 'vs-dark'))
                    }
                    title={editorTheme === 'vs-dark' ? 'Thème clair' : 'Thème sombre'}
                    className={`p-1.5 rounded cursor-pointer ${
                      editorTheme === 'vs-dark'
                        ? 'text-[#A6A199] hover:text-white hover:bg-[#262522]'
                        : 'text-[#6E6B65] hover:text-[#141413] hover:bg-[#EFECE6]'
                    }`}
                  >
                    {editorTheme === 'vs-dark' ? (
                      <Sun className="w-3.5 h-3.5" />
                    ) : (
                      <Moon className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyActiveFile()}
                    title="Copier ce fichier"
                    className={`p-1.5 rounded cursor-pointer ${
                      editorTheme === 'vs-dark'
                        ? 'text-[#A6A199] hover:text-white hover:bg-[#262522]'
                        : 'text-[#6E6B65] hover:text-[#141413] hover:bg-[#EFECE6]'
                    }`}
                  >
                    {copiedFile ? (
                      <Check className="w-3.5 h-3.5 text-[#1D9A56]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseLightweightEditor((v) => !v)}
                    className={`text-[11px] font-medium px-2 py-1 rounded cursor-pointer whitespace-nowrap ${
                      editorTheme === 'vs-dark'
                        ? 'text-[#A6A199] hover:text-white'
                        : 'text-[#6E6B65] hover:text-[#141413]'
                    }`}
                  >
                    {useLightweightEditor ? 'Monaco' : 'Léger'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFocusPane((p) => (p === 'editor' ? 'none' : 'editor'))
                    }
                    title={focusPane === 'editor' ? 'Réduire' : 'Agrandir l’éditeur'}
                    className={`p-1.5 rounded cursor-pointer ${
                      editorTheme === 'vs-dark'
                        ? 'text-[#A6A199] hover:text-white hover:bg-[#262522]'
                        : 'text-[#6E6B65] hover:text-[#141413] hover:bg-[#EFECE6]'
                    }`}
                  >
                    {focusPane === 'editor' ? (
                      <Minimize2 className="w-3.5 h-3.5" />
                    ) : (
                      <Maximize2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-[260px] w-full relative">
                {useLightweightEditor ? (
                  <textarea
                    aria-label={`Éditeur de code ${activeFileMeta.fileName}`}
                    value={files[activeTab]}
                    onChange={(e) => handleFileChange(e.target.value)}
                    spellCheck={false}
                    style={{ fontSize: `${editorFontSize}px` }}
                    className={`w-full h-full p-4 font-mono resize-none focus:outline-none ${
                      editorTheme === 'vs-dark'
                        ? 'bg-[#1E1E1E] text-white'
                        : 'bg-white text-[#141413]'
                    }`}
                  />
                ) : (
                  <MonacoEditor
                    height="100%"
                    language={activeFileMeta.monacoLang}
                    theme={editorTheme}
                    value={files[activeTab]}
                    onChange={(val) => handleFileChange(val ?? '')}
                    onMount={(_, monaco) => {
                      registerTailwindIntelliSense(monaco);
                      setMonacoMounted(true);
                    }}
                    options={{
                      fontSize: editorFontSize,
                      wordWrap: wordWrap ? 'on' : 'off',
                      minimap: { enabled: false },
                      scrollBeyondLastLine: false,
                      automaticLayout: true,
                      tabSize: 2,
                      padding: { top: 12 },
                    }}
                  />
                )}
              </div>

              {/* Editor Status Bar */}
              <div
                className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-1.5 text-[11px] font-mono border-t ${
                  editorTheme === 'vs-dark'
                    ? 'bg-[#141413] border-[#2D2C29] text-[#8C887E]'
                    : 'bg-[#FAF8F5] border-[#E8E5DE] text-[#6E6B65]'
                }`}
              >
                <span>
                  {activeFileMeta.fileName} · {activeLineCount} ligne(s) · {activeCodeText.length} car.
                </span>
                <span className="hidden sm:inline">
                  Ctrl+Entrée: Exécuter · Ctrl+Maj+Entrée: Valider · Ctrl+S: Sauvegarder
                </span>
              </div>
            </Card>
          )}

          {/* Execution Output / Preview Card */}
          {focusPane !== 'editor' && (
            <Card
              className={`rounded-2xl border border-[#E8E5DE] bg-white ring-0 py-0 overflow-hidden shadow-none flex flex-col ${
                focusPane === 'output' ? 'flex-1 min-h-[460px]' : 'flex-1 min-h-[220px]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#FAF8F5] border-b border-[#E8E5DE]">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-[#141413]" />
                  <span className="text-xs font-extrabold text-[#141413]">
                    Rendu &amp; Console
                  </span>
                  {execution && (
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                        execution.errorMessage
                          ? 'bg-[#FEE2E2] text-[#991B1B]'
                          : 'bg-[#ECFDF5] text-[#065F46]'
                      }`}
                    >
                      {execution.errorMessage ? 'Erreur' : `${execution.durationMs} ms`}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {outputTab === 'preview' && (
                    <>
                      <button
                        type="button"
                        onClick={() => setAutoPreview((v) => !v)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                          autoPreview
                            ? 'bg-[#FFEFE8] border-[#FF5218] text-[#D94312]'
                            : 'bg-white border-[#E8E5DE] text-[#6E6B65]'
                        }`}
                      >
                        Aperçu auto {autoPreview ? 'ON' : 'OFF'}
                      </button>
                      <div className="hidden sm:flex items-center bg-[#EFECE6] p-0.5 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setPreviewViewport('desktop')}
                          title="Vue Desktop"
                          className={`p-1 rounded-md cursor-pointer ${
                            previewViewport === 'desktop'
                              ? 'bg-white text-[#141413] shadow-xs'
                              : 'text-[#6E6B65]'
                          }`}
                        >
                          <Monitor className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewViewport('mobile')}
                          title="Vue Mobile (375px)"
                          className={`p-1 rounded-md cursor-pointer ${
                            previewViewport === 'mobile'
                              ? 'bg-white text-[#141413] shadow-xs'
                              : 'text-[#6E6B65]'
                          }`}
                        >
                          <Smartphone className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}

                  {outputTab === 'console' && execution && execution.consoleLines.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setExecution(null)}
                      title="Vider la console"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-[#6E6B65] hover:text-[#141413] hover:bg-[#EFECE6] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Vider
                    </button>
                  )}

                  <div className="flex items-center gap-1 bg-[#EFECE6] p-0.5 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setOutputTab('preview')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        outputTab === 'preview'
                          ? 'bg-white text-[#141413] shadow-xs'
                          : 'text-[#6E6B65] hover:text-[#141413]'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5 inline mr-1" />
                      Aperçu
                    </button>
                    <button
                      type="button"
                      onClick={() => setOutputTab('console')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        outputTab === 'console'
                          ? 'bg-white text-[#141413] shadow-xs'
                          : 'text-[#6E6B65] hover:text-[#141413]'
                      }`}
                    >
                      <Terminal className="w-3.5 h-3.5 inline mr-1" />
                      Console ({execution?.consoleLines.length ?? 0})
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setFocusPane((p) => (p === 'output' ? 'none' : 'output'))
                    }
                    title={focusPane === 'output' ? 'Réduire' : 'Agrandir le rendu'}
                    className="p-1.5 rounded-lg text-[#6E6B65] hover:text-[#141413] hover:bg-[#EFECE6] cursor-pointer"
                  >
                    {focusPane === 'output' ? (
                      <Minimize2 className="w-3.5 h-3.5" />
                    ) : (
                      <Maximize2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-[180px] w-full bg-[#EFECE6]/50 relative flex justify-center overflow-auto">
                {outputTab === 'preview' ? (
                  <iframe
                    srcDoc={previewDoc}
                    sandbox="allow-scripts"
                    title="Aperçu isolé du code étudiant"
                    className={`h-full border-0 bg-white transition-all ${
                      previewViewport === 'mobile'
                        ? 'w-[375px] border-x border-[#E8E5DE] shadow-sm'
                        : 'w-full'
                    }`}
                  />
                ) : (
                  <div className="w-full h-full p-4 bg-[#141413] text-[#FAF8F5] font-mono text-xs overflow-y-auto space-y-1.5">
                    {!execution || execution.consoleLines.length === 0 ? (
                      <p className="text-[#8C887E]">
                        Exécutez votre code (Ctrl+Entrée) pour voir les résultats de `console.log` et les retours d&apos;exécution.
                      </p>
                    ) : (
                      execution.consoleLines.map((line, idx) => (
                        <div
                          key={idx}
                          className={`flex items-start gap-2 ${
                            line.level === 'error'
                              ? 'text-[#FCA5A5]'
                              : line.level === 'warn'
                                ? 'text-[#FCD34D]'
                                : 'text-[#FAF8F5]'
                          }`}
                        >
                          <span className="text-[10px] text-[#6E6B65] select-none mt-0.5">
                            {idx + 1}
                          </span>
                          <span className="whitespace-pre-wrap">{line.text}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
