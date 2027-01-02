'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { CheckCircle2, Code2, Eye, Plus, RotateCcw, Sparkles, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { CheckpointTimeline } from '@/components/lab/CheckpointTimeline';
import { LabCodeEditor } from '@/components/lab/LabCodeEditor';
import { DynamicLabAiTutorPanel as LabAiTutorPanel } from '@/components/lab/studio-shared';
import type { LabDrawerTab } from '@/components/lab/LabAiTutorPanel';
import { LabFloatingVoicePill } from '@/components/lab/LabFloatingVoicePill';
import type {
  LiveSessionControls,
  LiveSessionStatusSnapshot,
} from '@/components/live-coach';
import {
  readStoredLabLayout,
  writeStoredLabLayout,
  type LabLayoutPreset,
} from '@/components/lab/LabLayoutSwitcher';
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
import { parseAiQuotaErrorResponse } from '@/lib/client/ai-quota-ui';
import type { AiCodeAction } from '@/lib/core/ai-types';
import { normalizeExternalSandboxUrl } from '@/lib/core/codesandbox-embed';
import { openWorkspaceInCodeSandbox } from '@/lib/core/codesandbox-export';
import { buildSandboxedSrcDoc } from '@/lib/core/preview-sandbox';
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
import { PracticeStudioHeader } from './PracticeStudioHeader';
import {
  PracticeStudioOutputPane,
  type PracticeOutputTab,
} from './PracticeStudioOutputPane';

const PracticeStudioMissionModal = dynamic(
  () =>
    import('./PracticeStudioMissionModal').then(
      (m) => m.PracticeStudioMissionModal
    ),
  { ssr: false }
);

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
    if (existingProjectSub?.files && existingDraft?.files) {
      return (existingDraft.updatedAt || '') > (existingProjectSub.updatedAt || '')
        ? { ...existingDraft.files }
        : { ...existingProjectSub.files };
    }
    if (existingProjectSub?.files) return { ...existingProjectSub.files };
    if (existingDraft?.files) return { ...existingDraft.files };
    return { ...props.starterFiles };
  }, [existingProjectSub, existingDraft, props.starterFiles]);

  const [editedFilesEntry, setEditedFilesEntry] = useState<{
    targetId: string;
    files: WorkspaceFiles;
  } | null>(null);
  const [savedFilesEntry, setSavedFilesEntry] = useState<{
    targetId: string;
    files: WorkspaceFiles;
  } | null>(null);
  const editedFiles =
    editedFilesEntry?.targetId === props.targetId ? editedFilesEntry.files : null;
  const savedFilesOverride =
    savedFilesEntry?.targetId === props.targetId ? savedFilesEntry.files : null;
  const files = editedFiles ?? hydratedInitialFiles;

  const [activeTab, setActiveTab] = useState<WorkspaceTabKey>(() =>
    languageToTab(props.primaryLanguage)
  );
  const [extraTabs, setExtraTabs] = useState<WorkspaceTabKey[]>([]);
  const [addTabOpen, setAddTabOpen] = useState(false);

  const [outputTab, setOutputTab] = useState<PracticeOutputTab>(() =>
    props.primaryLanguage === 'html' || props.primaryLanguage === 'css'
      ? 'preview'
      : 'console'
  );
  const [mobilePane, setMobilePane] = useState<'code' | 'output'>('code');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');

  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMounted, setDrawerMounted] = useState(false);
  const [drawerTab, setDrawerTab] = useState<LabDrawerTab>('tutor');
  const [voiceActive, setVoiceActive] = useState(false);
  const [liveStatus, setLiveStatus] = useState<LiveSessionStatusSnapshot | null>(null);
  const voiceControlsRef = useRef<LiveSessionControls | null>(null);
  const [formatSignal, setFormatSignal] = useState(0);
  const [showSolutionInModal, setShowSolutionInModal] = useState(false);
  const [layoutPreset, setLayoutPreset] = useState<LabLayoutPreset>('guided');

  useEffect(() => {
    if (drawerOpen) setDrawerMounted(true);
  }, [drawerOpen]);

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

  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFeedbackEntry, setSaveFeedbackEntry] = useState<{
    targetId: string;
    status: 'saved' | 'error';
  } | null>(null);
  const saveFeedback: 'idle' | 'saved' | 'error' =
    saveFeedbackEntry?.targetId === props.targetId ? saveFeedbackEntry.status : 'idle';
  const saveFeedbackTimerRef = useRef<number | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [execution, setExecution] = useState<ExecutionResult | null>(null);
  const [previewDoc, setPreviewDoc] = useState(() =>
    buildSandboxedSrcDoc(props.starterFiles)
  );

  const [aiActionLoading, setAiActionLoading] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<string | null>(null);
  const [aiHintLevel, setAiHintLevel] = useState<1 | 2 | 3>(1);
  const [unlockedHints, setUnlockedHints] = useState<Partial<Record<1 | 2 | 3, string>>>({});

  const clearSaveFeedback = useCallback(() => {
    if (saveFeedbackTimerRef.current !== null) {
      window.clearTimeout(saveFeedbackTimerRef.current);
      saveFeedbackTimerRef.current = null;
    }
    setSaveFeedbackEntry(null);
  }, []);

  const triggerSaveFeedback = useCallback(
    (next: 'saved' | 'error') => {
      if (saveFeedbackTimerRef.current !== null) {
        window.clearTimeout(saveFeedbackTimerRef.current);
      }
      setSaveFeedbackEntry({ targetId: props.targetId, status: next });
      saveFeedbackTimerRef.current = window.setTimeout(
        () => {
          setSaveFeedbackEntry(null);
          saveFeedbackTimerRef.current = null;
        },
        next === 'saved' ? 2200 : 3000
      );
    },
    [props.targetId]
  );

  useEffect(() => {
    return () => {
      if (saveFeedbackTimerRef.current !== null) {
        window.clearTimeout(saveFeedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setAiHintLevel(1);
    setUnlockedHints({});
    setAiFeedback(null);
    setShowSolutionInModal(false);
  }, [props.targetId]);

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
    return computeChangedLines(baseText, files[activeTab] ?? '');
  }, [compareEnabled, activeCheckpointIndex, checkpoints, props.starterFiles, files, activeTab]);

  const savedBaselineFiles = savedFilesOverride ?? hydratedInitialFiles;
  const hasUnsavedChanges = useMemo(
    () => !areFilesEqual(files, savedBaselineFiles),
    [files, savedBaselineFiles]
  );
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
      clearSaveFeedback();
      setEditedFilesEntry((prev) => ({
        targetId: props.targetId,
        files: {
          ...(prev?.targetId === props.targetId ? prev.files : hydratedInitialFiles),
          [activeTab]: value,
        },
      }));
    },
    [props.targetId, activeTab, hydratedInitialFiles, clearSaveFeedback]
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
      if (target.focusFile) setActiveTab(target.focusFile);
      if (props.scrimSteps?.length || target.kind === 'start' || target.kind === 'solution') {
        clearSaveFeedback();
        setEditedFilesEntry({ targetId: props.targetId, files: { ...target.files } });
        setPreviewDoc(buildSandboxedSrcDoc(target.files));
      }
    },
    [checkpoints, solutionUnlocked, props.scrimSteps, props.targetId, clearSaveFeedback]
  );

  const handleRestoreCheckpoint = useCallback(() => {
    clearSaveFeedback();
    setEditedFilesEntry({ targetId: props.targetId, files: { ...activeCheckpoint.files } });
    setPreviewDoc(buildSandboxedSrcDoc(activeCheckpoint.files));
    toast.info(`Code restauré à « ${activeCheckpoint.label} ».`);
  }, [activeCheckpoint, props.targetId, clearSaveFeedback]);

  const handlePublishProject = useCallback(async () => {
    if (props.mode !== 'project') return;
    const filesSnapshot = { ...files };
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
          files: filesSnapshot,
          publishToPortfolio: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? 'Publication impossible.');
        return;
      }
      if (data.state) setStateDirect(data.state);
      setSavedFilesEntry({ targetId: props.targetId, files: filesSnapshot });
      triggerSaveFeedback('saved');
      toast.success('Projet publié sur ton portfolio étudiant !');
    } finally {
      setPublishing(false);
    }
  }, [props.mode, props.targetId, props.targetSlug, props.title, props.description, props.skills, files, setStateDirect, triggerSaveFeedback]);

  const runInSandbox = useCallback(
    async (submit: boolean) => {
      const filesSnapshot = { ...files };
      setRunning(true);
      try {
        const effectiveLanguage =
          props.primaryLanguage === 'typescript' || filesSnapshot.ts.trim().length > 0
            ? 'typescript'
            : tabToLanguage(activeTab);

        const res = await fetch('/api/sandbox/execute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            language: effectiveLanguage,
            files: filesSnapshot,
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
        setPreviewDoc(buildSandboxedSrcDoc(filesSnapshot, result.transpiledJs));
        if (data.state) setStateDirect(data.state);
        setSavedFilesEntry({ targetId: props.targetId, files: filesSnapshot });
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
            const msg =
              data.xpGained > 0
                ? `Bravo ! Tous les tests sont validés (+${data.xpGained} XP).`
                : 'Tous les tests sont validés !';
            if (props.mode === 'project' && !isPublishedToPortfolio) {
              toast.success(msg, {
                description: 'Tu peux maintenant publier ce projet sur ton portfolio.',
                action: {
                  label: 'Publier au portfolio',
                  onClick: () => void handlePublishProject(),
                },
              });
            } else {
              toast.success(msg);
            }
          } else {
            toast.warning(`${result.passedCount}/${result.totalTests} test(s) validé(s).`);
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
      props.targetId,
      props.targetSlug,
      files,
      activeTab,
      isWebPreview,
      isPublishedToPortfolio,
      handlePublishProject,
      setStateDirect,
    ]
  );

  const handleSaveDraft = useCallback(async () => {
    const filesToSave = { ...files };
    clearSaveFeedback();
    setSaving(true);
    try {
      const res = await fetch('/api/lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_draft',
          targetId: props.targetId,
          language: props.primaryLanguage,
          files: filesToSave,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        triggerSaveFeedback('error');
        toast.error(data?.error ?? 'Sauvegarde impossible.');
        return;
      }
      if (data?.state) setStateDirect(data.state);
      setSavedFilesEntry({ targetId: props.targetId, files: filesToSave });
      triggerSaveFeedback('saved');
      toast.success('Sauvegardé.');
    } catch {
      triggerSaveFeedback('error');
      toast.error('Erreur réseau lors de la sauvegarde.');
    } finally {
      setSaving(false);
    }
  }, [
    props.targetId,
    props.primaryLanguage,
    files,
    setStateDirect,
    clearSaveFeedback,
    triggerSaveFeedback,
  ]);

  const handleReset = useCallback(async () => {
    const fresh = { ...props.starterFiles };
    setEditedFilesEntry({ targetId: props.targetId, files: fresh });
    setSavedFilesEntry({ targetId: props.targetId, files: fresh });
    clearSaveFeedback();
    setActiveCheckpointIndex(0);
    setCompareEnabled(false);
    setExecution(null);
    setPreviewDoc(buildSandboxedSrcDoc(fresh));
    try {
      const res = await fetch('/api/lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_workspace', targetId: props.targetId }),
      });
      const data = await res.json();
      if (res.ok && data.state) setStateDirect(data.state);
    } catch {
      // Ignore reset sync errors
    }
    toast.info('Code réinitialisé au départ.');
  }, [props.starterFiles, props.targetId, setStateDirect, clearSaveFeedback]);

  const handleAskCodeAssistant = useCallback(
    async (
      action: AiCodeAction,
      explicitError?: string,
      requestedHintLevel?: 1 | 2 | 3
    ) => {
      const effectiveHintLevel: 1 | 2 | 3 = requestedHintLevel ?? aiHintLevel;
      setAiActionLoading(true);
      setGuideModalOpen(false);
      setDrawerTab('tutor');
      setDrawerOpen(true);
      if (layoutPreset === 'result') setLayoutPreset('guided');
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
        const errorContext = [explicitError, execution?.errorMessage, failedTests]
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
          const parsed = parseAiQuotaErrorResponse(
            res,
            data as Record<string, unknown> | null,
            'Assistant Code IA indisponible.'
          );
          if (parsed.kind === 'rate_limit' && parsed.retryAfterSeconds) {
            toast.error(`${parsed.message} (réessaye dans ${parsed.retryAfterSeconds} s)`);
          } else if (parsed.kind === 'quota_exceeded' && parsed.upgradeAvailable) {
            toast.error(parsed.message, {
              action: {
                label: 'Passer à Premium',
                onClick: () => {
                  window.location.href = '/abonnement';
                },
              },
            });
          } else {
            toast.error(parsed.message);
          }
          return;
        }
        if (data.state) setStateDirect(data.state);
        const feedback = typeof data.feedback === 'string' ? data.feedback : null;
        if (action === 'hint' && feedback) {
          setUnlockedHints((prev) => ({ ...prev, [effectiveHintLevel]: feedback }));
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
    [props.primaryLanguage, props.targetSlug, props.title, files, activeTab, execution, aiHintLevel, layoutPreset, setStateDirect]
  );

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
      toast.success(`Ouverture dans ${resolvedCustomSandbox.label}…`, { duration: 1800 });
      return;
    }

    const now = new Date().toISOString();
    const csbFiles: CourseWorkspaceFile[] = [];

    if (csbRuntime === 'nextjs-sandbox') {
      const mainCode = (files.ts || files.js || '').trim();
      const pageCode = /\bexport\s+default\b/.test(mainCode)
        ? mainCode
        : `${mainCode}\n\nexport default function Page() {\n  return (\n    <main style={{ padding: 24, fontFamily: 'system-ui, sans-serif' }}>\n      <h1>${props.title.replace(/`/g, "'")}</h1>\n      <p>Ouvre la console ou modifie app/page.tsx pour tester ton exercice Next.js.</p>\n    </main>\n  );\n}\n`;
      csbFiles.push({ path: 'app/page.tsx', language: 'tsx', content: pageCode, updatedAt: now });
      if (files.css.trim()) {
        csbFiles.push({ path: 'app/globals.css', language: 'css', content: files.css, updatedAt: now });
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
  }, [resolvedCustomSandbox, csbRuntime, files, props.primaryLanguage, props.targetSlug, props.title]);

  const toggleAiPanel = () => {
    setDrawerOpen((prev) => {
      if (prev && drawerTab !== 'tutor') {
        setDrawerTab('tutor');
        return true;
      }
      const next = !prev;
      if (next) {
        setDrawerTab('tutor');
        if (layoutPreset === 'result') setLayoutPreset('guided');
      }
      return next;
    });
  };

  const handleShareCodeWithVoice = useCallback(() => {
    const failedTests = execution?.testResults
      ?.filter((t) => !t.passed)
      .map((t) => `${t.label}: ${t.message}`)
      .join(' | ');
    const errCtx = [execution?.errorMessage, failedTests].filter(Boolean).join('\n');
    voiceControlsRef.current?.sendCodeContext({
      fileName: activeFileMeta.fileName,
      language: activeFileMeta.monacoLang,
      code: files[activeTab] ?? '',
      errorMessage: errCtx || undefined,
    });
  }, [activeFileMeta.fileName, activeFileMeta.monacoLang, files, activeTab, execution]);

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
    const consoleErrors = execution.consoleLines.filter((l) => l.level === 'error').length;
    return consoleErrors + (execution.errorMessage ? 1 : 0);
  }, [execution]);

  const passedCount = execution?.passedCount ?? 0;
  const totalTests = execution?.totalTests ?? props.tests.length;
  const modeLabel =
    props.mode === 'project' ? 'Projet' : props.mode === 'challenge' ? 'Défi' : 'Mission';

  return (
    <div className="h-[100dvh] bg-[#141413] text-[#FAF8F5] flex flex-col overflow-hidden">
      <PracticeStudioHeader
        mode={props.mode}
        backHref={props.backHref}
        backLabel={props.backLabel}
        title={props.title}
        difficulty={props.difficulty}
        xpReward={props.xpReward}
        courseHref={props.courseHref}
        courseTitle={props.courseTitle}
        isAlreadyPassed={isAlreadyPassed}
        layoutPreset={layoutPreset}
        onLayoutPresetChange={applyLayoutPreset}
        guideModalOpen={guideModalOpen}
        onOpenGuideModal={() => setGuideModalOpen(true)}
        drawerOpen={drawerOpen}
        voiceActive={voiceActive}
        onToggleAiPanel={toggleAiPanel}
        passedCount={passedCount}
        totalTests={totalTests}
        hasUnsavedChanges={hasUnsavedChanges}
        saving={saving}
        saveFeedback={saveFeedback}
        running={running}
        publishing={publishing}
        isPublishedToPortfolio={isPublishedToPortfolio}
        onOpenInCodeSandbox={handleOpenInCodeSandbox}
        onSaveDraft={() => void handleSaveDraft()}
        onPublishProject={() => void handlePublishProject()}
        onRun={() => void runInSandbox(false)}
        onValidate={() => void runInSandbox(true)}
      />

      {/* Mobile Pane Switcher */}
      <div className="flex lg:hidden shrink-0 bg-[#1B1A17] border-b border-[#262522] p-1 gap-1">
        <button
          type="button"
          onClick={() => setMobilePane('code')}
          className={`flex-1 h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            mobilePane === 'code' ? 'bg-[#FF5218] text-white' : 'text-[#A6A199] hover:text-white'
          }`}
        >
          <Code2 className="w-3.5 h-3.5" />
          Code
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('output')}
          className={`flex-1 h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            mobilePane === 'output' ? 'bg-[#FF5218] text-white' : 'text-[#A6A199] hover:text-white'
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

      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        {guideModalOpen && (
          <PracticeStudioMissionModal
            open={guideModalOpen}
            modeLabel={modeLabel}
            difficulty={props.difficulty}
            durationLabel={props.durationLabel}
            xpReward={props.xpReward}
            title={props.title}
            description={props.description}
            primaryLanguage={props.primaryLanguage}
            objectives={props.objectives}
            instructions={props.instructions}
            validationCriteria={props.validationCriteria}
            solutionFiles={props.solutionFiles}
            solutionExplanation={props.solutionExplanation}
            solutionUnlocked={solutionUnlocked}
            showSolution={showSolutionInModal}
            onToggleShowSolution={() => setShowSolutionInModal((v) => !v)}
            onRevealSolution={() => {
              setSolutionUnlocked(true);
              const solIdx = checkpoints.findIndex((c) => c.kind === 'solution');
              if (solIdx >= 0) handleSelectCheckpoint(solIdx);
              setGuideModalOpen(false);
            }}
            execution={execution}
            errorCount={errorCount}
            passedCount={passedCount}
            totalTests={totalTests}
            onClose={() => setGuideModalOpen(false)}
            onOpenAiTutor={() => {
              setDrawerTab('tutor');
              setDrawerOpen(true);
              if (layoutPreset === 'result') setLayoutPreset('guided');
            }}
            onDockToSidebar={() => {
              setDrawerTab('mission');
              setDrawerOpen(true);
              if (layoutPreset === 'result') setLayoutPreset('guided');
            }}
            onOpenConsole={() => {
              setGuideModalOpen(false);
              setOutputTab('console');
              setMobilePane('output');
            }}
          />
        )}

        {drawerMounted && (
          <LabAiTutorPanel
            open={drawerOpen}
            onClose={() => setDrawerOpen(false)}
            loading={aiActionLoading}
            hintLevel={aiHintLevel}
            onSelectHintLevel={setAiHintLevel}
            unlockedHints={unlockedHints}
            feedback={aiFeedback}
            liveContext={{
              surface: 'lab',
              title: props.title,
            }}
            onVoiceActiveChange={setVoiceActive}
            voiceControlsRef={voiceControlsRef}
            onLiveStatusChange={setLiveStatus}
            voiceActive={voiceActive}
            onShareCodeWithVoice={handleShareCodeWithVoice}
            activeTab={drawerTab}
            onTabChange={setDrawerTab}
            missionContent={
              <div className="space-y-3.5">
                <div className="p-3.5 rounded-xl bg-[#201F1C] border border-[#2F2D28] space-y-2.5">
                  <p className="text-xs leading-relaxed text-[#EAE5DC]">{props.description}</p>
                  {props.objectives.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-[#2F2D28]">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#9C968B]">
                        Objectifs
                      </p>
                      <ul className="space-y-1 text-[11px]">
                        {props.objectives.map((obj, idx) => (
                          <li key={idx} className="flex items-start gap-1.5 text-[#EAE5DC]">
                            <CheckCircle2 className="w-3 h-3 text-[#FF5218] shrink-0 mt-0.5" />
                            <span>{obj}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                {props.instructions.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#9C968B]">
                      Étapes à suivre
                    </p>
                    <ol className="space-y-1.5">
                      {props.instructions.map((step, idx) => (
                        <li
                          key={idx}
                          className="rounded-xl bg-[#201F1C] border border-[#2F2D28] p-2.5 flex items-start gap-2 text-[11px] text-[#EAE5DC]"
                        >
                          <span className="mt-0.5 w-4 h-4 rounded bg-[#181715] border border-[#3B3832] text-[#9C968B] text-[10px] font-mono font-bold inline-flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <span className="leading-relaxed">{step}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
                {props.validationCriteria.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#9C968B]">
                      Critères de réussite
                    </p>
                    <ul className="space-y-1.5">
                      {props.validationCriteria.map((c, idx) => (
                        <li
                          key={idx}
                          className="rounded-xl bg-[#201F1C] border border-[#2F2D28] p-2.5 flex items-start gap-1.5 text-[11px] text-[#D8D3C9]"
                        >
                          <span className="text-[#FF5218] shrink-0">•</span>
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            }
            onRequestHint={(lvl) => void handleAskCodeAssistant('hint', undefined, lvl)}
            onExplainError={() =>
              void handleAskCodeAssistant(
                'explain_error',
                execution?.consoleLines.findLast((l) => l.level === 'error')?.text
              )
            }
          />
        )}

        <section
          className={`flex-1 min-w-0 flex-col bg-[#141413] ${
            layoutPreset === 'guided' ? 'lg:border-r lg:border-[#262522]' : ''
          } ${mobilePane === 'output' ? 'hidden' : 'flex'} ${
            layoutPreset === 'result' ? 'lg:hidden' : 'lg:flex'
          }`}
        >
          <LabMissionStrip
            summary={missionSummaryLine}
            onClick={() => setGuideModalOpen(true)}
          />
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
                onClick={() => setFormatSignal((n) => n + 1)}
                className="h-7 px-2 rounded-lg text-[11px] font-semibold text-[#C7C2B8] hover:text-white hover:bg-[#262522] inline-flex items-center gap-1 cursor-pointer transition-colors"
                title="Formater le fichier (Shift+Alt+F)"
              >
                <Wand2 className="w-3 h-3" />
                <span className="hidden md:inline">Formater</span>
              </button>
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

          <div className="flex-1 min-h-0 relative">
            <LabCodeEditor
              path={`practice/${props.targetId}/${activeFileMeta.fileName}`}
              language={activeFileMeta.monacoLang}
              value={files[activeTab] ?? ''}
              changedLines={changedLines}
              formatSignal={formatSignal}
              onChange={handleFileChange}
            />
          </div>
        </section>

        <PracticeStudioOutputPane
          layoutPreset={layoutPreset}
          mobilePane={mobilePane}
          outputTab={outputTab}
          onOutputTabChange={setOutputTab}
          previewViewport={previewViewport}
          onPreviewViewportChange={setPreviewViewport}
          category={props.category}
          tags={props.tags}
          primaryLanguage={props.primaryLanguage}
          files={files}
          previewDoc={previewDoc}
          execution={execution}
          tests={props.tests}
          passedCount={passedCount}
          totalTests={totalTests}
          aiActionLoading={aiActionLoading}
          onExplainError={(err) => void handleAskCodeAssistant('explain_error', err)}
          onClearConsole={() =>
            setExecution((prev) =>
              prev ? { ...prev, consoleLines: [], errorMessage: undefined } : prev
            )
          }
        />
      </div>

      <LabFloatingVoicePill
        visible={voiceActive && !drawerOpen}
        status={liveStatus}
        onToggleMic={() => voiceControlsRef.current?.toggleMic()}
        onShareCode={handleShareCodeWithVoice}
        onExpand={() => {
          setDrawerTab('tutor');
          setDrawerOpen(true);
          if (layoutPreset === 'result') setLayoutPreset('guided');
        }}
        onEndSession={() => voiceControlsRef.current?.endSession()}
      />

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
