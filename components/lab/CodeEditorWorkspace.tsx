'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Code2,
  Eye,
  Lightbulb,
  Loader2,
  Play,
  RotateCcw,
  Save,
  Sparkles,
  Terminal,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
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

  const activeFileMeta =
    FILE_TABS.find((t) => t.key === activeTab) ?? FILE_TABS[2];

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

  const isAlreadyPassed = useMemo(() => {
    return (state?.exerciseSubmissions ?? []).some(
      (s) => s.targetId === props.targetId && s.passed
    );
  }, [state?.exerciseSubmissions, props.targetId]);

  const isPublishedToPortfolio =
    existingProjectSub?.publishedToPortfolio ?? props.initialPublishedToPortfolio ?? false;

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#141413] flex flex-col">
      {/* Studio Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FAF8F5]/95 backdrop-blur border-b border-[#E8E5DE] px-4 sm:px-6 py-3">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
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
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono text-[#6E6B65] tabular-nums mr-1 whitespace-nowrap">
              {props.difficulty} · {props.durationLabel} · +{props.xpReward} XP
            </span>
            <Button
              type="button"
              variant="outline"
              onClick={handleReset}
              className="h-9 px-3 rounded-xl border-[#E8E5DE] bg-white text-xs font-semibold text-[#141413] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
              Réinitialiser
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={handleSaveDraft}
              className="h-9 px-3 rounded-xl border-[#E8E5DE] bg-white text-xs font-semibold text-[#141413] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 mr-1.5" />
              {saving ? 'Enregistrement...' : 'Sauvegarder'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={running}
              onClick={() => runInSandbox(false)}
              className="h-9 px-3.5 rounded-xl border-[#141413] bg-white text-xs font-bold text-[#141413] hover:bg-[#F1EFEA] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 mr-1.5" />
              {running ? 'Exécution...' : 'Exécuter'}
            </Button>
            <Button
              type="button"
              disabled={running}
              onClick={() => runInSandbox(true)}
              className="h-9 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
              {props.mode === 'project' ? 'Vérifier & Enregistrer' : 'Valider le code'}
            </Button>
            {props.mode === 'project' && (
              <Button
                type="button"
                disabled={publishing}
                onClick={handlePublishProject}
                className="h-9 px-4 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UploadCloud className="w-3.5 h-3.5 mr-1.5" />
                {isPublishedToPortfolio
                  ? 'Mettre à jour portfolio'
                  : 'Publier sur mon portfolio'}
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* Main Two-Column IDE Layout */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Pane: Instructions, Criteria, Automated Tests, Solution */}
        <Card className="lg:col-span-5 rounded-2xl border border-[#E8E5DE] bg-white ring-0 py-0 shadow-none">
          <CardContent className="p-5 space-y-4">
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
                  <div className="rounded-xl border border-[#F3D7B6] bg-[#FFF9F0] p-3.5 text-xs text-[#3D3B37] leading-relaxed whitespace-pre-wrap max-h-[260px] overflow-y-auto">
                    {aiFeedback}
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
                    <pre className="rounded-xl bg-[#141413] text-[#FAF8F5] p-3.5 text-xs font-mono overflow-x-auto max-h-[260px]">
                      <code>
                        {props.solutionFiles[activeTab] ||
                          props.solutionFiles[languageToTab(props.primaryLanguage)] ||
                          props.solutionFiles.js ||
                          props.solutionFiles.html}
                      </code>
                    </pre>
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
        <div className="lg:col-span-7 space-y-4">
          <Card className="rounded-2xl border border-[#E8E5DE] bg-[#1E1E1E] text-white ring-0 py-0 overflow-hidden shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#141413] border-b border-[#2D2C29]">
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
                          ? 'bg-[#2B2A27] text-white'
                          : 'text-[#A6A199] hover:text-white'
                      }`}
                    >
                      {tab.fileName}
                      {hasCode ? ' •' : ''}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setUseLightweightEditor((v) => !v)}
                className="text-[11px] font-medium text-[#A6A199] hover:text-white px-2 py-1 rounded cursor-pointer whitespace-nowrap shrink-0"
              >
                {useLightweightEditor ? 'Activer Monaco' : 'Mode léger'}
              </button>
            </div>

            <div className="h-[340px] sm:h-[380px] w-full relative">
              {useLightweightEditor ? (
                <textarea
                  aria-label={`Éditeur de code ${activeFileMeta.fileName}`}
                  value={files[activeTab]}
                  onChange={(e) => handleFileChange(e.target.value)}
                  spellCheck={false}
                  className="w-full h-full p-4 bg-[#1E1E1E] text-white font-mono text-xs sm:text-sm resize-none focus:outline-none"
                />
              ) : (
                <MonacoEditor
                  height="100%"
                  language={activeFileMeta.monacoLang}
                  theme="vs-dark"
                  value={files[activeTab]}
                  onChange={(val) => handleFileChange(val ?? '')}
                  onMount={() => setMonacoMounted(true)}
                  options={{
                    fontSize: 13,
                    minimap: { enabled: false },
                    scrollBeyondLastLine: false,
                    automaticLayout: true,
                    tabSize: 2,
                  }}
                />
              )}
            </div>
          </Card>

          {/* Execution Output / Preview Card */}
          <Card className="rounded-2xl border border-[#E8E5DE] bg-white ring-0 py-0 overflow-hidden shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#FAF8F5] border-b border-[#E8E5DE]">
              <div className="flex items-center gap-1.5">
                <Terminal className="w-4 h-4 text-[#141413]" />
                <span className="text-xs font-extrabold text-[#141413]">
                  Console &amp; Aperçu de rendu
                </span>
              </div>
              <div className="flex items-center gap-1 bg-[#EFECE6] p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setOutputTab('preview')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    outputTab === 'preview'
                      ? 'bg-white text-[#141413] shadow-xs'
                      : 'text-[#6E6B65] hover:text-[#141413]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5 inline mr-1" />
                  Aperçu live
                </button>
                <button
                  type="button"
                  onClick={() => setOutputTab('console')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                    outputTab === 'console'
                      ? 'bg-white text-[#141413] shadow-xs'
                      : 'text-[#6E6B65] hover:text-[#141413]'
                  }`}
                >
                  <Terminal className="w-3.5 h-3.5 inline mr-1" />
                  Console ({execution?.consoleLines.length ?? 0})
                </button>
              </div>
            </div>

            <div className="h-[220px] sm:h-[260px] w-full bg-white relative">
              {outputTab === 'preview' ? (
                <iframe
                  srcDoc={previewDoc}
                  sandbox="allow-scripts"
                  title="Aperçu isolé du code étudiant"
                  className="w-full h-full border-0 bg-white"
                />
              ) : (
                <div className="w-full h-full p-4 bg-[#141413] text-[#FAF8F5] font-mono text-xs overflow-y-auto space-y-1.5">
                  {!execution || execution.consoleLines.length === 0 ? (
                    <p className="text-[#8C887E]">
                      Exécutez votre code pour voir les résultats de `console.log` et les retours d&apos;exécution.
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
        </div>
      </div>
    </div>
  );
}
