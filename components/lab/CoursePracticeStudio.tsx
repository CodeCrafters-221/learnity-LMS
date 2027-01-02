'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  Code2,
  ExternalLink,
  Eye,
  Loader2,
  Play,
  Save,
  Sparkles,
} from 'lucide-react';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { AiRichResponse } from '@/components/ai/AiRichResponse';
import { LabCodeEditor } from '@/components/lab/LabCodeEditor';
import { DynamicLabAiTutorPanel as LabAiTutorPanel } from '@/components/lab/studio-shared';
import type { LabDrawerTab } from '@/components/lab/LabAiTutorPanel';
import { LabFloatingVoicePill } from '@/components/lab/LabFloatingVoicePill';
import type {
  LiveSessionControls,
  LiveSessionStatusSnapshot,
} from '@/components/live-coach';
import {
  LabLayoutSwitcher,
  readStoredLabLayout,
  writeStoredLabLayout,
  type LabLayoutPreset,
} from '@/components/lab/LabLayoutSwitcher';
import { LabMissionStrip } from '@/components/lab/LabMissionStrip';
import { useAppState } from '@/components/providers/AppProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useCourseWorkspace } from '@/hooks/use-course-workspace';
import { parseAiQuotaErrorResponse } from '@/lib/client/ai-quota-ui';
import type { AiCodeAction } from '@/lib/core/ai-types';
import { normalizeExternalSandboxUrl } from '@/lib/core/codesandbox-embed';
import { openWorkspaceInCodeSandbox } from '@/lib/core/codesandbox-export';
import {
  buildMultiFilePreviewDocument,
  detectCoursePracticeRuntime,
  type LessonCodeSnippet,
} from '@/lib/core/lesson-workspace';
import type { Course, Lesson } from '@/lib/core/types';
import { CoursePracticeFileTabs } from './CoursePracticeFileTabs';
import {
  CoursePracticeOutputPane,
  type CourseConsoleEntry,
} from './CoursePracticeOutputPane';
import { CoursePracticeSnippetBar } from './CoursePracticeSnippetBar';

const CodeSandboxEmbedStudio = dynamic(
  () =>
    import('@/components/lab/CodeSandboxEmbedStudio').then(
      (m) => m.CodeSandboxEmbedStudio
    ),
  { ssr: false }
);

const CoursePracticeMissionModal = dynamic(
  () =>
    import('./CoursePracticeMissionModal').then(
      (m) => m.CoursePracticeMissionModal
    ),
  { ssr: false }
);

export interface CoursePracticeStudioProps {
  course: Course;
  currentLesson: Lesson;
}

export function CoursePracticeStudio({
  course,
  currentLesson,
}: CoursePracticeStudioProps) {
  const { state, setStateDirect } = useAppState();
  const learningState = useQuery(api.learning.getMyLearningState, {});
  const markExerciseMutation = useMutation(
    api.learning.markExerciseComplete
  ).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.learning.getMyLearningState, {});
    if (current) {
      store.setQuery(api.learning.getMyLearningState, {}, {
        ...current,
        completedExerciseKeys: current.completedExerciseKeys.includes(args.lessonKey)
          ? current.completedExerciseKeys
          : [...current.completedExerciseKeys, args.lessonKey],
      });
    }
  });

  const {
    workspace,
    sectionSnippets,
    atelier,
    saveStatus,
    conflict,
    guestDraft,
    activeFile,
    selectFile,
    setPreviewEntryPath,
    toggleTailwind,
    updateActiveFileContent,
    createFile,
    deleteFile,
    applySnippetCheckpoint,
    restorePreviousSnapshot,
    flushSave,
    resolveConflict,
    importGuestDraft,
    dismissGuestDraft,
  } = useCourseWorkspace({ course, currentLesson });

  const [outputTab, setOutputTab] = useState<'preview' | 'console'>('preview');
  const [mobilePane, setMobilePane] = useState<'code' | 'output'>('code');
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');
  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMounted, setDrawerMounted] = useState(false);
  const [drawerTab, setDrawerTab] = useState<LabDrawerTab>('tutor');
  const [voiceActive, setVoiceActive] = useState(false);
  const [liveStatus, setLiveStatus] = useState<LiveSessionStatusSnapshot | null>(null);
  const voiceControlsRef = useRef<LiveSessionControls | null>(null);
  const [formatSignal, setFormatSignal] = useState(0);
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

  const [previewFiles, setPreviewFiles] = useState(workspace.files);
  const [runNonce, setRunNonce] = useState(1);
  const [logs, setLogs] = useState<CourseConsoleEntry[]>([]);
  const [activeSnippetIdx, setActiveSnippetIdx] = useState<number>(0);

  const [aiFeedback, setAiFeedback] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [hintLevel, setHintLevel] = useState<1 | 2 | 3>(1);
  const [unlockedHints, setUnlockedHints] = useState<Partial<Record<1 | 2 | 3, string>>>({});
  const [checkedSteps, setCheckedSteps] = useState<number[]>([]);
  const [showExerciseHint, setShowExerciseHint] = useState(false);
  const [completing, setCompleting] = useState(false);

  useEffect(() => {
    setHintLevel(1);
    setUnlockedHints({});
    setAiFeedback(null);
    setShowExerciseHint(false);
    setCheckedSteps([]);
  }, [currentLesson.id]);

  const toggleStepCheckpoint = useCallback((stepNumber: number) => {
    setCheckedSteps((prev) =>
      prev.includes(stepNumber)
        ? prev.filter((n) => n !== stepNumber)
        : [...prev, stepNumber]
    );
  }, []);

  const errorCount = useMemo(
    () => logs.filter((l) => l.level === 'error').length,
    [logs]
  );
  const outputCount = useMemo(
    () => logs.filter((l) => l.level !== 'error').length,
    [logs]
  );
  const totalSteps = atelier?.steps?.length ?? 0;
  const completedStepsCount = useMemo(() => {
    if (!atelier?.steps) return 0;
    return atelier.steps.filter((s) => checkedSteps.includes(s.number)).length;
  }, [atelier?.steps, checkedSteps]);

  const resolvedExternalSandbox = useMemo(
    () => normalizeExternalSandboxUrl(currentLesson.sandboxUrl),
    [currentLesson.sandboxUrl]
  );

  const runtime = useMemo(
    () => detectCoursePracticeRuntime(course, currentLesson),
    [course, currentLesson]
  );
  const isReactRuntime = runtime === 'react-sandpack';
  const isNextjsRuntime = runtime === 'nextjs-sandbox';

  const handleOpenInCodeSandbox = useCallback(() => {
    openWorkspaceInCodeSandbox({
      files: workspace.files,
      runtime:
        runtime === 'react-sandpack' || runtime === 'nextjs-sandbox'
          ? runtime
          : 'web-static',
      projectFolder: workspace.projectFolder,
      useTailwind: workspace.useTailwind,
    });
    toast.success(
      isNextjsRuntime
        ? 'Génération de la Devbox Next.js sur CodeSandbox…'
        : 'Ouverture du projet dans CodeSandbox…',
      { duration: 1800 }
    );
  }, [workspace.files, workspace.projectFolder, workspace.useTailwind, runtime, isNextjsRuntime]);

  const channelId = useMemo(() => `learnity-course-studio-${course.slug}`, [course.slug]);

  const isInitialPreviewRef = useRef(true);
  useEffect(() => {
    if (isInitialPreviewRef.current) {
      isInitialPreviewRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      setLogs([]);
      setPreviewFiles(workspace.files);
    }, 360);
    return () => window.clearTimeout(timer);
  }, [workspace.files]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        channel?: string;
        type?: 'console' | 'navigate';
        level?: 'log' | 'warn' | 'error';
        text?: string;
        path?: string;
      } | null;
      if (!data || data.channel !== channelId) return;
      if (data.type === 'console') {
        const timestamp = new Date().toLocaleTimeString('fr-FR', { hour12: false });
        setLogs((prev) => [
          ...prev.slice(-59),
          {
            level: data.level ?? 'log',
            text: String(data.text ?? ''),
            timestamp,
          },
        ]);
      } else if (data.type === 'navigate' && data.path) {
        setPreviewEntryPath(data.path);
        setLogs([]);
        setRunNonce((n) => n + 1);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [channelId, setPreviewEntryPath]);

  const srcDoc = useMemo(
    () =>
      buildMultiFilePreviewDocument({
        files: previewFiles,
        entryHtmlPath: workspace.previewEntryPath,
        useTailwind: workspace.useTailwind,
        channelId,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [previewFiles, workspace.previewEntryPath, workspace.useTailwind, channelId, runNonce]
  );

  const handleRun = useCallback(() => {
    setLogs([]);
    setPreviewFiles(workspace.files);
    setRunNonce((n) => n + 1);
    setMobilePane('output');
    if (layoutPreset === 'focus') setLayoutPreset('guided');
  }, [workspace.files, layoutPreset]);

  const handleManualSave = useCallback(async () => {
    handleRun();
    const ok = await flushSave();
    toast[ok ? 'success' : 'info'](
      ok ? 'Projet sauvegardé (Ctrl+S).' : 'Sauvegardé localement dans le navigateur.',
      { duration: 1500 }
    );
  }, [handleRun, flushSave]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleManualSave();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleRun();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleManualSave, handleRun]);

  const handleApplySnippet = useCallback(
    (snippet: LessonCodeSnippet, index: number) => {
      applySnippetCheckpoint(snippet);
      setActiveSnippetIdx(index);
      toast.success(`Étape « ${snippet.title} » chargée.`, { duration: 1500 });
    },
    [applySnippetCheckpoint]
  );

  const handleRestore = useCallback(() => {
    if (restorePreviousSnapshot()) toast.info('État précédent restauré.');
  }, [restorePreviousSnapshot]);

  const missionSourceText =
    atelier?.title ||
    currentLesson.exercise?.prompt ||
    currentLesson.summary ||
    'Explore le code du projet fil rouge et teste tes modifications en direct.';

  const missionSummaryLine = useMemo(
    () =>
      missionSourceText
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/[`*_#>]+/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    [missionSourceText]
  );

  const handleAskAi = useCallback(
    async (
      action: AiCodeAction,
      errorMessage?: string,
      requestedHintLevel?: 1 | 2 | 3
    ) => {
      const effectiveHintLevel: 1 | 2 | 3 = requestedHintLevel ?? hintLevel;
      setAiLoading(true);
      setGuideModalOpen(false);
      setDrawerTab('tutor');
      setDrawerOpen(true);
      if (layoutPreset === 'result') setLayoutPreset('guided');
      try {
        const res = await fetch('/api/ai/code-assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action,
            language: activeFile.language,
            targetSlug: course.slug,
            targetTitle: `${course.title} — ${currentLesson.title}`,
            code: activeFile.content,
            errorMessage,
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
            setHintLevel((effectiveHintLevel + 1) as 1 | 2 | 3);
          }
        } else {
          setAiFeedback(feedback);
        }
      } finally {
        setAiLoading(false);
      }
    },
    [activeFile, course.slug, course.title, currentLesson.title, hintLevel, layoutPreset, setStateDirect]
  );

  const isExerciseDone = (
    learningState?.completedExerciseKeys ??
    state?.completedExerciseIds ??
    []
  ).includes(currentLesson.id);

  const handleCompleteExercise = async () => {
    handleRun();
    setCompleting(true);
    try {
      void flushSave();
      const data = await markExerciseMutation({
        lessonKey: currentLesson.id,
        courseSlug: course.slug,
      });
      toast.success(
        data.xpAdded > 0 ? `Atelier validé (+${data.xpAdded} XP) !` : 'Atelier validé.'
      );
    } catch {
      toast.error('Connecte-toi pour valider cet atelier.');
    } finally {
      setCompleting(false);
    }
  };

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
    voiceControlsRef.current?.sendCodeContext({
      fileName: activeFile.path,
      language: activeFile.language,
      code: activeFile.content,
      errorMessage: logs.findLast((l) => l.level === 'error')?.text,
    });
  }, [activeFile.path, activeFile.language, activeFile.content, logs]);

  const saveDotColor =
    saveStatus === 'saved'
      ? 'bg-emerald-400'
      : saveStatus === 'saving'
        ? 'bg-[#FF8A65]'
        : saveStatus === 'conflict'
          ? 'bg-rose-400'
          : saveStatus === 'offline'
            ? 'bg-sky-400'
            : 'bg-[#FBBF24]';
  const saveLabel =
    saveStatus === 'saved'
      ? 'Synchronisé'
      : saveStatus === 'saving'
        ? 'Sauvegarde…'
        : saveStatus === 'conflict'
          ? 'Conflit'
          : saveStatus === 'offline'
            ? 'Hors-ligne'
            : saveStatus === 'local'
              ? 'Local'
              : 'Non sauvé';

  if (runtime === 'codesandbox-embed' && resolvedExternalSandbox) {
    return (
      <CodeSandboxEmbedStudio
        course={course}
        currentLesson={currentLesson}
        sandbox={resolvedExternalSandbox}
        atelier={atelier}
        missionSummaryLine={missionSummaryLine}
        isExerciseDone={isExerciseDone}
        completing={completing}
        onCompleteExercise={handleCompleteExercise}
      />
    );
  }

  return (
    <div className="h-screen bg-[#141413] text-[#FAF8F5] flex flex-col overflow-hidden">
      <header className="shrink-0 h-[52px] bg-[#141413] border-b border-[#262522] px-3 sm:px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href={`/cours/${course.slug}/lecons/${currentLesson.id}`}
            className="w-8 h-8 rounded-lg bg-[#1F1E1B] border border-[#2F2D28] text-[#C7C2B8] hover:text-white hover:border-[#4A4740] inline-flex items-center justify-center shrink-0 transition-colors"
            title="Retour à la leçon"
            aria-label="Retour à la leçon"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>

          <div className="min-w-0 flex items-center gap-2">
            <h1 className="text-sm font-bold text-[#FAF8F5] truncate">
              {currentLesson.title}
            </h1>
            <Badge className="hidden md:inline-flex bg-[#242320] text-[#C7C2B8] border border-[#35332E] text-[10px] font-mono">
              {workspace.projectFolder}/
            </Badge>
            {isReactRuntime && (
              <Badge className="hidden lg:inline-flex bg-[#0EA5E9]/15 text-[#7DD3FC] border border-[#0EA5E9]/35 text-[10px] font-semibold">
                React · Sandpack
              </Badge>
            )}
            {isNextjsRuntime && (
              <Badge className="hidden lg:inline-flex bg-[#FAF8F5]/10 text-[#FAF8F5] border border-[#3D3B35] text-[10px] font-semibold">
                Next.js · App Router
              </Badge>
            )}
            {isExerciseDone && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                <Check className="w-3.5 h-3.5" />
                Validé
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <LabLayoutSwitcher value={layoutPreset} onChange={applyLayoutPreset} />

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
            {totalSteps > 0 && (
              <span className="text-[10px] font-mono text-[#9C968B]">
                {completedStepsCount}/{totalSteps}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={toggleAiPanel}
            className={`px-2.5 h-8 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
              drawerOpen || voiceActive
                ? 'bg-[#FF5218]/20 text-[#FF9B76] border-[#FF5218]/50'
                : 'bg-[#1F1E1B] text-[#C7C2B8] border-[#2F2D28] hover:text-white'
            }`}
            title={voiceActive ? 'Coach Vocal Live actif — ouvrir le panneau' : 'Ouvrir le Tuteur IA'}
          >
            <Bot className="w-3.5 h-3.5" />
            {voiceActive && (
              <span
                className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"
                aria-label="Mode vocal actif"
              />
            )}
            <span className="hidden xl:inline">
              {voiceActive && !drawerOpen ? 'Vocal actif' : 'Tuteur IA'}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleTailwind}
            className={`hidden md:inline-flex items-center gap-1 px-2.5 h-8 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
              workspace.useTailwind
                ? 'bg-[#FF5218]/18 border-[#FF5218]/50 text-[#FF9B76]'
                : 'bg-[#1F1E1B] border-[#2F2D28] text-[#9C968B] hover:text-white'
            }`}
            title="Activer ou désactiver Tailwind CSS"
          >
            <Sparkles className="w-3 h-3" />
            Tailwind
          </button>

          <button
            type="button"
            onClick={handleOpenInCodeSandbox}
            className="hidden md:inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-[11px] font-semibold bg-[#1F1E1B] border border-[#2F2D28] text-[#C7C2B8] hover:text-white hover:border-[#4A4740] transition-colors cursor-pointer"
            title="Ouvrir ce projet dans CodeSandbox"
          >
            <ExternalLink className="w-3 h-3" />
            <span>CodeSandbox</span>
          </button>

          <button
            type="button"
            onClick={() => void handleManualSave()}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-[11px] font-medium text-[#B8B3AA] hover:text-white hover:bg-[#1F1E1B] transition-colors cursor-pointer"
            title="Sauvegarder le projet (Ctrl+S)"
          >
            <span className={`w-1.5 h-1.5 rounded-full ${saveDotColor}`} />
            <Save className="w-3 h-3" />
            <span>{saveLabel}</span>
          </button>

          <Button
            type="button"
            onClick={handleRun}
            className="h-8 px-3 rounded-lg bg-[#262522] hover:bg-[#35332E] text-white border border-[#3D3B35] text-xs font-semibold"
            title="Actualiser l’aperçu (Ctrl+Entrée)"
          >
            <Play className="w-3.5 h-3.5 mr-1.5 fill-current" />
            Lancer
          </Button>

          {(currentLesson.exercise || atelier) && !isExerciseDone && (
            <Button
              type="button"
              onClick={() => void handleCompleteExercise()}
              disabled={completing}
              className="h-8 px-3.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
            >
              {completing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
              ) : (
                <Check className="w-3.5 h-3.5 mr-1" />
              )}
              Valider
            </Button>
          )}
        </div>
      </header>

      {conflict && (
        <div className="shrink-0 bg-rose-950/70 border-b border-rose-500/40 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-100">
          <span>
            Ce projet a été modifié sur un autre onglet ou appareil (version serveur #{conflict.serverVersion}).
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void resolveConflict('use_server')}
              className="h-7 px-2.5 text-xs bg-transparent border-rose-400/50 text-rose-100 hover:bg-rose-900/60"
            >
              Charger serveur
            </Button>
            <Button
              size="sm"
              onClick={() => void resolveConflict('keep_local')}
              className="h-7 px-2.5 text-xs bg-rose-600 hover:bg-rose-500 text-white"
            >
              Garder ma version
            </Button>
          </div>
        </div>
      )}

      {!conflict && guestDraft && (
        <div className="shrink-0 bg-amber-950/60 border-b border-amber-500/40 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
          <span>
            Un brouillon invité local a été trouvé pour ce cours. Voulez-vous l&apos;importer ?
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void dismissGuestDraft()}
              className="h-7 px-2.5 text-xs bg-transparent border-amber-400/50 text-amber-100 hover:bg-amber-900/50"
            >
              Ignorer
            </Button>
            <Button
              size="sm"
              onClick={() => void importGuestDraft()}
              className="h-7 px-2.5 text-xs bg-amber-600 hover:bg-amber-500 text-white"
            >
              Importer
            </Button>
          </div>
        </div>
      )}

      <div className="flex lg:hidden shrink-0 bg-[#1B1A17] border-b border-[#262522] p-1 gap-1">
        <button
          type="button"
          onClick={() => setMobilePane('code')}
          className={`flex-1 h-8 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            mobilePane === 'code' ? 'bg-[#FF5218] text-white' : 'text-[#A6A199] hover:text-white'
          }`}
        >
          <Code2 className="w-3.5 h-3.5" />
          Code
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('output')}
          className={`flex-1 h-8 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            mobilePane === 'output' ? 'bg-[#FF5218] text-white' : 'text-[#A6A199] hover:text-white'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          Résultat
        </button>
      </div>

      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        {guideModalOpen && (
          <CoursePracticeMissionModal
            open={guideModalOpen}
            courseTitle={course.title}
            lessonTitle={currentLesson.title}
            missionSourceText={missionSourceText}
            exerciseHint={currentLesson.exercise?.hint}
            showExerciseHint={showExerciseHint}
            onToggleExerciseHint={() => setShowExerciseHint((v) => !v)}
            errorCount={errorCount}
            outputCount={outputCount}
            activeFileLanguage={activeFile.language}
            steps={atelier?.steps}
            checkedSteps={checkedSteps}
            onToggleStep={toggleStepCheckpoint}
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
            loading={aiLoading}
            hintLevel={hintLevel}
            onSelectHintLevel={setHintLevel}
            unlockedHints={unlockedHints}
            feedback={aiFeedback}
            loadingLabel="Analyse de ton fichier…"
            liveContext={{
              surface: 'lab',
              courseId: course.id,
              lessonId: currentLesson.id,
              title: `${course.title} · ${currentLesson.title}`,
            }}
            onVoiceActiveChange={setVoiceActive}
            voiceControlsRef={voiceControlsRef}
            onLiveStatusChange={setLiveStatus}
            voiceActive={voiceActive}
            onShareCodeWithVoice={handleShareCodeWithVoice}
            activeTab={drawerTab}
            onTabChange={setDrawerTab}
            missionContent={
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-[#201F1C] border border-[#2F2D28]">
                  <AiRichResponse
                    variant="dark"
                    content={missionSourceText}
                    className="text-xs leading-relaxed"
                  />
                </div>
                {atelier?.steps && atelier.steps.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#9C968B]">
                      <span>Étapes à valider</span>
                      <span className="font-mono text-[#EAE5DC]">
                        {completedStepsCount}/{totalSteps}
                      </span>
                    </div>
                    <ol className="space-y-1.5">
                      {atelier.steps.map((step) => {
                        const isChecked = checkedSteps.includes(step.number);
                        return (
                          <li
                            key={step.number}
                            className={`rounded-xl border p-2.5 transition-colors ${
                              isChecked
                                ? 'bg-emerald-500/10 border-emerald-500/35'
                                : 'bg-[#201F1C] border-[#2F2D28]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleStepCheckpoint(step.number)}
                              className="w-full text-left flex items-start gap-2 cursor-pointer"
                            >
                              <span
                                className={`mt-0.5 w-4 h-4 rounded border inline-flex items-center justify-center shrink-0 text-[10px] font-mono ${
                                  isChecked
                                    ? 'bg-emerald-500 border-emerald-500 text-white'
                                    : 'bg-[#181715] border-[#3B3832] text-[#9C968B]'
                                }`}
                              >
                                {isChecked ? <Check className="w-2.5 h-2.5" /> : step.number}
                              </span>
                              <span className="min-w-0 flex-1 space-y-1">
                                <span
                                  className={`block text-[11px] font-bold ${
                                    isChecked ? 'text-emerald-200 line-through' : 'text-[#FAF8F5]'
                                  }`}
                                >
                                  {step.label}
                                </span>
                                <AiRichResponse
                                  variant="dark"
                                  content={step.content}
                                  className="text-[11px]"
                                />
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                )}
              </div>
            }
            onRequestHint={(lvl) => void handleAskAi('hint', undefined, lvl)}
            onExplainError={() =>
              void handleAskAi(
                'explain_error',
                logs.findLast((l) => l.level === 'error')?.text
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
          <div
            data-anchor-id="lab-mission"
            data-anchor-kind="mission"
            data-anchor-label="Consigne de l'exercice"
          >
            <LabMissionStrip
              summary={missionSummaryLine}
              onClick={() => setGuideModalOpen(true)}
            />
          </div>

          <CoursePracticeFileTabs
            files={workspace.files}
            activeFilePath={activeFile.path}
            previewEntryPath={workspace.previewEntryPath}
            hasPreviousSnapshot={Boolean(workspace.previousSnapshot)}
            isNextjsRuntime={isNextjsRuntime}
            isReactRuntime={isReactRuntime}
            onSelectFile={selectFile}
            onDeleteFile={deleteFile}
            onCreateFile={createFile}
            onAskAiHint={() => void handleAskAi('hint')}
            onFormatCode={() => setFormatSignal((n) => n + 1)}
            onRestore={handleRestore}
          />

          <div
            className="flex-1 min-h-0"
            data-anchor-id="lab-editor"
            data-anchor-kind="code"
            data-anchor-label={`Éditeur · ${activeFile.path}`}
          >
            <LabCodeEditor
              path={`course/${course.slug}/${activeFile.path}`}
              language={activeFile.language}
              value={activeFile.content}
              formatSignal={formatSignal}
              onChange={updateActiveFileContent}
            />
          </div>
        </section>

        <CoursePracticeOutputPane
          layoutPreset={layoutPreset}
          mobilePane={mobilePane}
          outputTab={outputTab}
          onOutputTabChange={setOutputTab}
          viewportMode={viewportMode}
          onViewportModeChange={setViewportMode}
          isReactRuntime={isReactRuntime}
          isNextjsRuntime={isNextjsRuntime}
          previewFiles={previewFiles}
          workspaceFiles={workspace.files}
          useTailwind={workspace.useTailwind}
          runNonce={runNonce}
          srcDoc={srcDoc}
          logs={logs}
          onClearLogs={() => setLogs([])}
          aiLoading={aiLoading}
          onExplainError={(errorText) => void handleAskAi('explain_error', errorText)}
          onOpenInCodeSandbox={handleOpenInCodeSandbox}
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

      <CoursePracticeSnippetBar
        snippets={sectionSnippets}
        activeIdx={activeSnippetIdx}
        onSelectSnippet={handleApplySnippet}
      />
    </div>
  );
}
