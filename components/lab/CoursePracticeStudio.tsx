'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  Columns3,
  Eye,
  Lightbulb,
  Loader2,
  Maximize2,
  Monitor,
  Play,
  Plus,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { AiRichResponse } from '@/components/ai/AiRichResponse';
import { LabCodeEditor } from '@/components/lab/LabCodeEditor';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useAppState } from '@/components/providers/AppProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useCourseWorkspace } from '@/hooks/use-course-workspace';
import type { AiCodeAction } from '@/lib/core/ai-types';
import type { CodeLanguage } from '@/lib/core/lab-types';
import {
  buildMultiFilePreviewDocument,
  type LessonCodeSnippet,
} from '@/lib/core/lesson-workspace';
import type { Course, Lesson } from '@/lib/core/types';

interface ConsoleEntry {
  level: 'log' | 'warn' | 'error';
  text: string;
}

const LANG_ACCENT: Record<CodeLanguage, string> = {
  html: '#FF7A45',
  css: '#38BDF8',
  javascript: '#FBBF24',
  typescript: '#60A5FA',
};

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
  const markExerciseMutation = useMutation(api.learning.markExerciseComplete);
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
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'guide' | 'ai'>('guide');
  const [layoutPreset, setLayoutPreset] = useState<'focus' | 'guided' | 'result'>('guided');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('learnity-studio-layout');
      if (saved === 'focus' || saved === 'guided' || saved === 'result') {
        setLayoutPreset(saved);
        setDrawerOpen(saved === 'guided');
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const applyLayoutPreset = useCallback((preset: 'focus' | 'guided' | 'result') => {
    setLayoutPreset(preset);
    if (preset === 'guided') {
      setDrawerOpen(true);
    } else if (preset === 'focus') {
      setDrawerOpen(false);
      setMobilePane('code');
    } else {
      setDrawerOpen(false);
      setMobilePane('output');
    }
    try {
      window.localStorage.setItem('learnity-studio-layout', preset);
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Inline new file creation
  const [creatingFile, setCreatingFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');

  // Preview & console state
  const [previewFiles, setPreviewFiles] = useState(workspace.files);
  const [runNonce, setRunNonce] = useState(1);
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);

  // Timeline checkpoint index (maps to sectionSnippets)
  const [activeSnippetIdx, setActiveSnippetIdx] = useState<number>(0);

  // Pedagogical AI tutor
  const [aiFeedback, setAiFeedback] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [hintLevel, setHintLevel] = useState<1 | 2 | 3>(1);
  const [unlockedHints, setUnlockedHints] = useState<
    Partial<Record<1 | 2 | 3, string>>
  >({});
  const [checkedSteps, setCheckedSteps] = useState<number[]>([]);
  const [showExerciseHint, setShowExerciseHint] = useState(false);
  const [completing, setCompleting] = useState(false);

  useEffect(() => {
    setHintLevel(1);
    setUnlockedHints({});
    setAiFeedback(null);
    setShowExerciseHint(false);
    try {
      const saved = window.localStorage.getItem(
        `learnity-checkpoints-${currentLesson.id}`
      );
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setCheckedSteps(parsed.filter((n): n is number => typeof n === 'number'));
          return;
        }
      }
    } catch {
      // Ignore storage errors
    }
    setCheckedSteps([]);
  }, [currentLesson.id]);

  const toggleStepCheckpoint = useCallback(
    (stepNumber: number) => {
      setCheckedSteps((prev) => {
        const next = prev.includes(stepNumber)
          ? prev.filter((n) => n !== stepNumber)
          : [...prev, stepNumber];
        try {
          window.localStorage.setItem(
            `learnity-checkpoints-${currentLesson.id}`,
            JSON.stringify(next)
          );
        } catch {
          // Ignore storage errors
        }
        return next;
      });
    },
    [currentLesson.id]
  );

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
  const stepsProgressPct =
    totalSteps > 0 ? Math.round((completedStepsCount / totalSteps) * 100) : 0;

  const channelId = useMemo(
    () => `learnity-course-studio-${course.slug}`,
    [course.slug]
  );

  // Debounced live preview refresh
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPreviewFiles(workspace.files);
    }, 360);
    return () => window.clearTimeout(timer);
  }, [workspace.files]);

  // Listen to preview iframe console & multi-page navigation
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
        setLogs((prev) => [
          ...prev.slice(-59),
          { level: data.level ?? 'log', text: String(data.text ?? '') },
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
    if (layoutPreset === 'focus') {
      setLayoutPreset('guided');
    }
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

  const handleCreateFileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFileName.trim()) {
      setCreatingFile(false);
      return;
    }
    const res = createFile(newFileName);
    if (!res.ok) {
      toast.error(res.error ?? 'Impossible de créer ce fichier.');
      return;
    }
    setNewFileName('');
    setCreatingFile(false);
    toast.success(`Fichier ${res.createdPath} ajouté.`);
  };

  const handleApplySnippet = useCallback(
    (snippet: LessonCodeSnippet, index: number) => {
      applySnippetCheckpoint(snippet);
      setActiveSnippetIdx(index);
      toast.success(`Étape « ${snippet.title} » chargée.`, { duration: 1500 });
    },
    [applySnippetCheckpoint]
  );

  const handleRestore = useCallback(() => {
    const ok = restorePreviousSnapshot();
    if (ok) {
      toast.info('État précédent restauré.');
    }
  }, [restorePreviousSnapshot]);

  const handleAskAi = useCallback(
    async (
      action: AiCodeAction,
      errorMessage?: string,
      requestedHintLevel?: 1 | 2 | 3
    ) => {
      const effectiveHintLevel: 1 | 2 | 3 = requestedHintLevel ?? hintLevel;
      setAiLoading(true);
      setDrawerOpen(true);
      setDrawerTab('ai');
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
            setHintLevel((effectiveHintLevel + 1) as 1 | 2 | 3);
          }
        } else {
          setAiFeedback(feedback);
        }
      } finally {
        setAiLoading(false);
      }
    },
    [
      activeFile,
      course.slug,
      course.title,
      currentLesson.title,
      hintLevel,
      setStateDirect,
    ]
  );

  const isExerciseDone = (
    learningState?.completedExerciseKeys ??
    state?.completedExerciseIds ??
    []
  ).includes(currentLesson.id);

  const handleCompleteExercise = async () => {
    setCompleting(true);
    try {
      const data = await markExerciseMutation({
        lessonKey: currentLesson.id,
        courseSlug: course.slug,
      });
      toast.success(
        data.xpAdded > 0
          ? `Atelier validé (+${data.xpAdded} XP) !`
          : 'Atelier validé.'
      );
    } catch {
      toast.error('Connecte-toi pour valider cet atelier.');
    } finally {
      setCompleting(false);
    }
  };

  const openDrawer = (tab: 'guide' | 'ai') => {
    if (drawerOpen && drawerTab === tab) {
      setDrawerOpen(false);
    } else {
      setDrawerTab(tab);
      setDrawerOpen(true);
      if (layoutPreset === 'result') {
        setLayoutPreset('guided');
      }
    }
  };

  const activeSnippet = sectionSnippets[activeSnippetIdx] ?? null;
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

  return (
    <div className="h-screen bg-[#141413] text-[#FAF8F5] flex flex-col overflow-hidden">
      {/* Minimal Top Bar */}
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
            {isExerciseDone && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                <Check className="w-3.5 h-3.5" />
                Validé
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Desktop Layout Preset Switcher */}
          <div
            className="hidden lg:inline-flex items-center gap-0.5 p-0.5 h-8 rounded-lg bg-[#1F1E1B] border border-[#2F2D28]"
            role="group"
            aria-label="Mise en page de l’atelier"
          >
            <button
              type="button"
              onClick={() => applyLayoutPreset('focus')}
              className={`h-full px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                layoutPreset === 'focus'
                  ? 'bg-[#2E2C27] text-white'
                  : 'text-[#9C968B] hover:text-white'
              }`}
              title="Focus Code (éditeur plein écran)"
            >
              <Code2 className="w-3 h-3" />
              <span>Focus</span>
            </button>
            <button
              type="button"
              onClick={() => applyLayoutPreset('guided')}
              className={`h-full px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                layoutPreset === 'guided'
                  ? 'bg-[#2E2C27] text-white'
                  : 'text-[#9C968B] hover:text-white'
              }`}
              title="Mode Guidé (Consigne + Code + Aperçu)"
            >
              <Columns3 className="w-3 h-3" />
              <span>Guidé</span>
            </button>
            <button
              type="button"
              onClick={() => applyLayoutPreset('result')}
              className={`h-full px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                layoutPreset === 'result'
                  ? 'bg-[#2E2C27] text-white'
                  : 'text-[#9C968B] hover:text-white'
              }`}
              title="Mode Résultat (Aperçu plein écran)"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Résultat</span>
            </button>
          </div>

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
        </button>
      </div>

      {/* Main 2- or 3-Pane Workspace */}
      <div className="relative flex-1 min-h-0 flex overflow-hidden">
        {/* Docked Side Panel (overlay on mobile): Consigne / Tuteur IA */}
        {drawerOpen && (
          <aside className="absolute inset-y-0 left-0 z-20 w-full max-w-[360px] lg:static lg:z-auto lg:w-[340px] lg:max-w-none lg:shrink-0 bg-[#1A1916] text-[#F5F2EC] border-r border-[#262522] shadow-2xl lg:shadow-none flex flex-col">
            <div className="px-3.5 h-10 border-b border-[#262522] flex items-center justify-between gap-2 bg-[#161513] shrink-0">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setDrawerTab('guide')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    drawerTab === 'guide'
                      ? 'bg-[#2A2824] text-white'
                      : 'text-[#9C968B] hover:text-white hover:bg-[#22201D]'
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
                      : 'text-[#9C968B] hover:text-white hover:bg-[#22201D]'
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" />
                  Tuteur IA
                </button>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="w-7 h-7 rounded-lg text-[#9C968B] hover:text-white hover:bg-[#262522] inline-flex items-center justify-center cursor-pointer transition-colors"
                aria-label="Fermer le panneau"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto no-scrollbar p-4 space-y-4 text-xs leading-relaxed">
              {drawerTab === 'guide' && (
                <>
                  <p className="font-semibold text-[#FAF8F5] text-[13px]">
                    {course.title}
                  </p>
                  {atelier?.title ? (
                    <div className="p-3 rounded-xl bg-[#22201D] border border-[#2F2D28] text-[#EAE5DC]">
                      <AiRichResponse
                        variant="dark"
                        content={atelier.title}
                        className="text-xs sm:text-[12.5px]"
                      />
                    </div>
                  ) : currentLesson.exercise?.prompt ? (
                    <div className="p-3 rounded-xl bg-[#22201D] border border-[#2F2D28] text-[#EAE5DC]">
                      <AiRichResponse
                        variant="dark"
                        content={currentLesson.exercise.prompt}
                        className="text-xs sm:text-[12.5px]"
                      />
                    </div>
                  ) : (
                    <AiRichResponse
                      variant="dark"
                      content={
                        currentLesson.summary ||
                        'Explore le code du projet fil rouge et teste tes modifications en direct.'
                      }
                      className="text-xs sm:text-[12.5px] text-[#B8B3AA]"
                    />
                  )}

                  {/* Live automatic checks */}
                  <div className="p-3 rounded-xl bg-[#161513] border border-[#2F2D28] space-y-2">
                    <div className="flex items-center justify-between">
                      <h2 className="text-[10px] font-bold uppercase tracking-wider text-[#8C877E]">
                        Vérifications en direct
                      </h2>
                      {errorCount === 0 ? (
                        <span className="text-[10px] font-semibold text-emerald-400">
                          OK
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setOutputTab('console');
                            setMobilePane('output');
                          }}
                          className="text-[10px] font-semibold text-red-400 hover:underline cursor-pointer"
                        >
                          Voir console
                        </button>
                      )}
                    </div>
                    <ul className="space-y-1.5 text-[11px]">
                      <li className="flex items-center gap-2">
                        <span
                          className={`w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0 ${
                            errorCount === 0
                              ? 'bg-emerald-500/20 text-emerald-400'
                              : 'bg-red-500/20 text-red-400'
                          }`}
                        >
                          {errorCount === 0 ? (
                            <Check className="w-2.5 h-2.5" />
                          ) : (
                            <X className="w-2.5 h-2.5" />
                          )}
                        </span>
                        <span
                          className={
                            errorCount === 0
                              ? 'text-[#D8D3C9]'
                              : 'text-red-300'
                          }
                        >
                          {errorCount === 0
                            ? 'Aucune erreur console'
                            : `${errorCount} erreur${errorCount > 1 ? 's' : ''} détectée${errorCount > 1 ? 's' : ''}`}
                        </span>
                      </li>
                      {(activeFile.language === 'javascript' ||
                        activeFile.language === 'typescript' ||
                        outputCount > 0) && (
                        <li className="flex items-center gap-2">
                          <span
                            className={`w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0 ${
                              outputCount > 0
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : 'bg-[#2A2824] text-[#8C877E]'
                            }`}
                          >
                            <Check className="w-2.5 h-2.5" />
                          </span>
                          <span
                            className={
                              outputCount > 0
                                ? 'text-[#D8D3C9]'
                                : 'text-[#8C877E]'
                            }
                          >
                            {outputCount > 0
                              ? `Sortie console (${outputCount} ligne${outputCount > 1 ? 's' : ''})`
                              : 'En attente d’une sortie console'}
                          </span>
                        </li>
                      )}
                    </ul>
                  </div>

                  {/* Quick exercise hint toggle (if provided by lesson) */}
                  {currentLesson.exercise?.hint && (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => setShowExerciseHint((v) => !v)}
                        className="w-full px-3 py-2 rounded-xl bg-[#22201D] border border-[#2F2D28] hover:border-[#FBBF24]/50 text-left text-[11px] font-semibold text-[#FCD34D] inline-flex items-center justify-between gap-2 cursor-pointer transition-colors"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Lightbulb className="w-3.5 h-3.5" />
                          {showExerciseHint
                            ? 'Masquer l’indice de l’exercice'
                            : 'Voir l’indice de l’exercice'}
                        </span>
                        <ChevronRight
                          className={`w-3.5 h-3.5 transition-transform ${
                            showExerciseHint ? 'rotate-90' : ''
                          }`}
                        />
                      </button>
                      {showExerciseHint && (
                        <div className="p-3 rounded-xl bg-[#FBBF24]/10 border border-[#FBBF24]/25">
                          <AiRichResponse
                            variant="dark"
                            content={currentLesson.exercise.hint}
                            className="text-xs sm:text-[12px]"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {atelier?.steps && atelier.steps.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#8C877E]">
                            Étapes à valider
                          </h2>
                          <span
                            className={`text-[11px] font-mono font-semibold ${
                              completedStepsCount === totalSteps
                                ? 'text-emerald-400'
                                : 'text-[#C7C2B8]'
                            }`}
                          >
                            {completedStepsCount}/{totalSteps}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#2A2824] overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${
                              completedStepsCount === totalSteps
                                ? 'bg-emerald-400'
                                : 'bg-[#FF5218]'
                            }`}
                            style={{ width: `${stepsProgressPct}%` }}
                          />
                        </div>
                      </div>
                      <ol className="space-y-2">
                        {atelier.steps.map((step) => {
                          const isChecked = checkedSteps.includes(step.number);
                          return (
                            <li
                              key={step.number}
                              className={`rounded-xl border p-3 transition-colors ${
                                isChecked
                                  ? 'bg-emerald-500/10 border-emerald-500/35'
                                  : 'bg-[#22201D] border-[#2F2D28]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => toggleStepCheckpoint(step.number)}
                                className="w-full text-left flex items-start gap-2.5 cursor-pointer"
                              >
                                <span
                                  className={`mt-0.5 w-5 h-5 rounded-md border inline-flex items-center justify-center shrink-0 transition-colors ${
                                    isChecked
                                      ? 'bg-emerald-500 border-emerald-500 text-white'
                                      : 'bg-[#1A1916] border-[#3B3832] text-[#9C968B] text-[10px] font-mono font-bold'
                                  }`}
                                >
                                  {isChecked ? (
                                    <Check className="w-3 h-3" />
                                  ) : (
                                    step.number
                                  )}
                                </span>
                                <span className="min-w-0 flex-1 space-y-1">
                                  <span
                                    className={`block font-bold ${
                                      isChecked
                                        ? 'text-emerald-200 line-through decoration-emerald-400/50'
                                        : 'text-[#FAF8F5]'
                                    }`}
                                  >
                                    {step.label}
                                  </span>
                                  <AiRichResponse
                                    variant="dark"
                                    content={step.content}
                                    className="text-xs sm:text-[12px]"
                                  />
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  )}
                </>
              )}

              {drawerTab === 'ai' && (
                <div className="space-y-3">
                  {/* Progressive hint level selector */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-[#9C968B]">
                      <span className="font-semibold uppercase tracking-wider">
                        Indices progressifs
                      </span>
                      <span className="font-mono">
                        {Object.keys(unlockedHints).length}/3
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-[#161513] border border-[#2F2D28]">
                      {(
                        [
                          { level: 1 as const, label: '1 · Piste' },
                          { level: 2 as const, label: '2 · Zone' },
                          { level: 3 as const, label: '3 · Guide' },
                        ]
                      ).map(({ level, label }) => {
                        const unlocked = Boolean(unlockedHints[level]);
                        const selected = hintLevel === level;
                        return (
                          <button
                            key={level}
                            type="button"
                            disabled={aiLoading}
                            onClick={() => {
                              setHintLevel(level);
                              if (!unlocked) {
                                void handleAskAi('hint', undefined, level);
                              }
                            }}
                            className={`h-7 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                              unlocked
                                ? 'bg-[#FBBF24]/15 text-[#FCD34D]'
                                : selected
                                  ? 'bg-[#2A2824] text-white'
                                  : 'text-[#8C877E] hover:text-white'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void handleAskAi('hint', undefined, hintLevel)}
                      className="h-9 rounded-xl bg-[#2A2824] hover:bg-[#36332E] text-[#FAF8F5] border border-[#3B3832] text-xs font-semibold"
                    >
                      <Lightbulb className="w-3.5 h-3.5 mr-1.5 text-[#FBBF24]" />
                      Indice {hintLevel}/3
                    </Button>
                    <Button
                      type="button"
                      disabled={aiLoading}
                      onClick={() =>
                        void handleAskAi(
                          'explain_error',
                          logs.findLast((l) => l.level === 'error')?.text
                        )
                      }
                      className="h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-semibold"
                    >
                      <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                      Expliquer
                    </Button>
                  </div>

                  {aiLoading && (
                    <div className="p-4 rounded-xl bg-[#22201D] border border-[#2F2D28] flex items-center gap-2 text-[#B8B3AA]">
                      <Loader2 className="w-4 h-4 animate-spin text-[#FF5218]" />
                      Analyse de ton fichier…
                    </div>
                  )}

                  {aiFeedback && !aiLoading && (
                    <div className="p-3.5 rounded-xl bg-[#22201D] border border-[#FF5218]/35 space-y-2">
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#FF9B76]">
                        <Sparkles className="w-3 h-3" />
                        Explication
                      </span>
                      <AiRichResponse
                        variant="dark"
                        content={aiFeedback}
                        className="text-xs sm:text-[12.5px]"
                      />
                    </div>
                  )}

                  {([1, 2, 3] as const)
                    .filter((lvl) => Boolean(unlockedHints[lvl]))
                    .map((lvl) => (
                      <div
                        key={lvl}
                        className="p-3.5 rounded-xl bg-[#22201D] border border-[#2F2D28] space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#FCD34D]">
                            <Lightbulb className="w-3 h-3" />
                            Indice {lvl}/3
                          </span>
                          <span className="text-[10px] text-[#8C877E]">
                            {lvl === 1
                              ? 'Piste'
                              : lvl === 2
                                ? 'Zone ciblée'
                                : 'Guidage'}
                          </span>
                        </div>
                        <AiRichResponse
                          variant="dark"
                          content={unlockedHints[lvl] ?? ''}
                          className="text-xs sm:text-[12.5px]"
                        />
                      </div>
                    ))}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Left Pane: Minimal Multi-File Editor */}
        <section
          className={`flex-1 min-w-0 flex-col bg-[#141413] ${
            layoutPreset === 'guided' ? 'lg:border-r lg:border-[#262522]' : ''
          } ${
            mobilePane === 'output' ? 'hidden' : 'flex'
          } ${
            layoutPreset === 'result' ? 'lg:hidden' : 'lg:flex'
          }`}
        >
          {/* File Tabs */}
          <div className="shrink-0 h-10 bg-[#1A1916] border-b border-[#262522] px-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {workspace.files.map((file) => {
                const isActive = file.path === activeFile.path;
                const canDelete =
                  workspace.files.length > 1 &&
                  file.path !== workspace.previewEntryPath;
                return (
                  <div
                    key={file.path}
                    className={`group h-7 rounded-lg inline-flex items-center shrink-0 transition-colors ${
                      isActive
                        ? 'bg-[#2A2824] text-white'
                        : 'text-[#9C968B] hover:text-white hover:bg-[#22201D]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectFile(file.path)}
                      className="h-full pl-2.5 pr-2 text-xs font-mono inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{
                          backgroundColor: LANG_ACCENT[file.language] ?? '#9C968B',
                        }}
                      />
                      {file.path}
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => deleteFile(file.path)}
                        className="pr-1.5 opacity-0 group-hover:opacity-80 hover:opacity-100 text-[#9C968B] hover:text-red-400 cursor-pointer"
                        title={`Supprimer ${file.path}`}
                        aria-label={`Supprimer ${file.path}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}

              {creatingFile ? (
                <form
                  onSubmit={handleCreateFileSubmit}
                  className="inline-flex items-center gap-1 ml-1"
                >
                  <input
                    autoFocus
                    type="text"
                    value={newFileName}
                    onChange={(e) => setNewFileName(e.target.value)}
                    onBlur={() => {
                      if (!newFileName.trim()) setCreatingFile(false);
                    }}
                    placeholder="page.html"
                    className="h-7 w-28 px-2 rounded-lg bg-[#262522] border border-[#FF5218]/60 text-xs font-mono text-white focus:outline-none"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setCreatingFile(true)}
                  className="w-7 h-7 rounded-lg text-[#9C968B] hover:text-white hover:bg-[#22201D] inline-flex items-center justify-center cursor-pointer"
                  title="Créer un fichier"
                  aria-label="Créer un fichier"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void handleAskAi('hint')}
                className="h-7 px-2 rounded-lg text-[11px] font-semibold text-[#FF9B76] hover:bg-[#FF5218]/15 inline-flex items-center gap-1 cursor-pointer"
                title="Demander un indice IA"
              >
                <Sparkles className="w-3 h-3" />
                <span className="hidden sm:inline">Indice IA</span>
              </button>
              {workspace.previousSnapshot && (
                <button
                  type="button"
                  onClick={handleRestore}
                  className="w-7 h-7 rounded-lg text-[#9C968B] hover:text-white hover:bg-[#262522] inline-flex items-center justify-center cursor-pointer"
                  title="Revenir à l’état précédent"
                  aria-label="Revenir à l’état précédent"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Editor Surface */}
          <div className="flex-1 min-h-0">
            <LabCodeEditor
              path={`course/${course.slug}/${activeFile.path}`}
              language={activeFile.language}
              value={activeFile.content}
              onChange={updateActiveFileContent}
            />
          </div>
        </section>

        {/* Right Pane: Unified Preview / Console */}
        <section
          className={`flex-1 min-w-0 flex-col bg-[#FAF8F5] text-[#141413] ${
            layoutPreset === 'result' ? 'lg:max-w-none' : 'lg:max-w-[44%]'
          } ${
            mobilePane === 'code' ? 'hidden' : 'flex'
          } ${
            layoutPreset === 'focus' ? 'lg:hidden' : 'lg:flex'
          }`}
        >
          <div className="shrink-0 h-10 bg-white border-b border-[#E8E5DE] px-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setOutputTab('preview')}
                className={`h-7 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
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
                className={`h-7 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  outputTab === 'console'
                    ? 'bg-[#141413] text-white'
                    : 'text-[#6E6B65] hover:bg-[#F3F0EA]'
                }`}
              >
                <Terminal className="w-3.5 h-3.5" />
                Console
                {logs.length > 0 && (
                  <span className="text-[10px] font-mono opacity-80">
                    {logs.length}
                  </span>
                )}
              </button>
            </div>

            {outputTab === 'preview' && (
              <div className="flex items-center gap-1 bg-[#F3F0EA] p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setViewportMode('desktop')}
                  className={`w-6 h-6 rounded-md inline-flex items-center justify-center cursor-pointer ${
                    viewportMode === 'desktop'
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
                  onClick={() => setViewportMode('mobile')}
                  className={`w-6 h-6 rounded-md inline-flex items-center justify-center cursor-pointer ${
                    viewportMode === 'mobile'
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

          <div className="flex-1 min-h-0 overflow-auto">
            {outputTab === 'preview' ? (
              <div className="w-full h-full flex items-stretch justify-center p-3 bg-[#F3F0EA]">
                <iframe
                  title="Aperçu en direct"
                  sandbox="allow-scripts"
                  srcDoc={srcDoc}
                  className={`h-full bg-white rounded-xl border border-[#E8E5DE] transition-all duration-200 ${
                    viewportMode === 'mobile' ? 'w-[375px] max-w-full' : 'w-full'
                  }`}
                />
              </div>
            ) : (
              <div className="p-4 space-y-2 font-mono text-xs bg-[#181715] text-[#F5F2EC] min-h-full">
                {logs.length === 0 ? (
                  <p className="text-[#8C877E]">Aucune sortie console.</p>
                ) : (
                  logs.map((entry, idx) => (
                    <div
                      key={idx}
                      className={`px-2.5 py-2 rounded-md flex items-start justify-between gap-2 ${
                        entry.level === 'error'
                          ? 'bg-red-500/15 text-red-300 border border-red-500/25'
                          : entry.level === 'warn'
                            ? 'bg-amber-500/15 text-amber-200'
                            : 'bg-[#23221F] text-[#FAF8F5]'
                      }`}
                    >
                      <span className="min-w-0 break-words flex-1">
                        {entry.text}
                      </span>
                      {entry.level === 'error' && (
                        <button
                          type="button"
                          disabled={aiLoading}
                          onClick={() =>
                            void handleAskAi('explain_error', entry.text)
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
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Scrimba-style Snippet Checkpoints Timeline */}
      {sectionSnippets.length > 0 && (
        <footer className="shrink-0 bg-[#141413] text-[#FAF8F5] border-t border-[#262522] px-4 py-2.5">
          <div className="max-w-[1600px] mx-auto flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0 flex-1 overflow-x-auto no-scrollbar">
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={activeSnippetIdx <= 0}
                    onClick={() =>
                      handleApplySnippet(
                        sectionSnippets[activeSnippetIdx - 1],
                        activeSnippetIdx - 1
                      )
                    }
                    className="w-7 h-7 rounded-lg bg-[#1F1E1B] border border-[#2F2D28] text-[#D5D1C8] hover:text-white disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
                    aria-label="Étape précédente"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={activeSnippetIdx >= sectionSnippets.length - 1}
                    onClick={() =>
                      handleApplySnippet(
                        sectionSnippets[activeSnippetIdx + 1],
                        activeSnippetIdx + 1
                      )
                    }
                    className="w-7 h-7 rounded-lg bg-[#1F1E1B] border border-[#2F2D28] text-[#D5D1C8] hover:text-white disabled:opacity-35 inline-flex items-center justify-center cursor-pointer"
                    aria-label="Étape suivante"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {sectionSnippets.map((snippet, index) => {
                  const isActive = index === activeSnippetIdx;
                  return (
                    <button
                      key={snippet.id}
                      type="button"
                      onClick={() => handleApplySnippet(snippet, index)}
                      className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#FF5218] text-white border-[#FF5218]'
                          : 'bg-[#1F1E1B] text-[#C7C2B8] border-[#2F2D28] hover:text-white hover:border-[#4A4740]'
                      }`}
                    >
                      {index + 1}. {snippet.title}
                    </button>
                  );
                })}
              </div>
            </div>

            {activeSnippet && (
              <p className="text-xs text-[#C7C2B8] truncate">
                <span className="font-semibold text-[#FF8A65] mr-1.5">
                  {activeSnippet.title} :
                </span>
                Clique sur une étape pour charger son code dans{' '}
                <span className="font-mono text-[#FAF8F5]">
                  {activeSnippet.suggestedFilePath}
                </span>
                .
              </p>
            )}
          </div>
        </footer>
      )}
    </div>
  );
}
