'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  FileCode2,
  FolderOpen,
  GitBranch,
  Lightbulb,
  Loader2,
  Lock,
  Monitor,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Sparkles,
  Terminal,
  Trash2,
  Zap,
} from 'lucide-react';
import { AiRichResponse } from '@/components/ai/AiRichResponse';
import { useAppState } from '@/components/providers/AppProvider';
import { CodeBlock } from '@/components/shared/CodeBlock';
import {
  buildLivePreviewDocument,
  resolveLessonWorkspace,
  type WorkspaceTab,
} from '@/lib/core/lesson-workspace';
import { registerTailwindIntelliSense } from '@/lib/editor/monaco-tailwind';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

const MonacoEditor = dynamic(
  () => import('@monaco-editor/react').then((mod) => mod.default),
  {
    ssr: false,
    loading: () => (
      <div className="flex-1 flex items-center justify-center bg-[#0F1117] text-xs font-mono text-[#7C8296]">
        Initialisation de Monaco IDE…
      </div>
    ),
  }
);

type MobilePane = 'mission' | 'code' | 'preview';
type ActivityPanel = 'mission' | 'explorer' | 'ai';

interface ConsoleEntry {
  level: 'log' | 'warn' | 'error';
  text: string;
}

const FILE_META: Record<
  WorkspaceTab,
  { fileName: string; badge: string; color: string; languageLabel: string; monacoLang: string }
> = {
  html: {
    fileName: 'index.html',
    badge: '<>',
    color: 'text-[#FF7A45]',
    languageLabel: 'HTML5',
    monacoLang: 'html',
  },
  css: {
    fileName: 'style.css',
    badge: '#',
    color: 'text-[#38BDF8]',
    languageLabel: 'CSS3',
    monacoLang: 'css',
  },
  js: {
    fileName: 'script.js',
    badge: 'JS',
    color: 'text-[#FBBF24]',
    languageLabel: 'JavaScript',
    monacoLang: 'javascript',
  },
};

function detectTailwindDefault(technology?: string, codeLanguage?: string): boolean {
  const combined = `${technology ?? ''} ${codeLanguage ?? ''}`.toLowerCase();
  return combined.includes('tailwind');
}

export default function LessonExerciseStudioPage() {
  const params = useParams<{ slug: string; lessonId: string }>();
  const { state, setStateDirect } = useAppState();

  const allCourses = useMemo(
    () => (state ? [...state.courses, ...state.renforcementCourses] : []),
    [state]
  );
  const course = allCourses.find((c) => c.slug === params.slug || c.id === params.slug);
  const flatLessons = useMemo(
    () =>
      course
        ? course.chapters.flatMap((ch) =>
            ch.lessons.map((l) => ({ ...l, chapterTitle: ch.title, chapterOrder: ch.order }))
          )
        : [],
    [course]
  );
  const currentLesson = flatLessons.find((l) => l.id === params.lessonId);

  const initialTailwind = useMemo(
    () => detectTailwindDefault(course?.technology, currentLesson?.codeLanguage),
    [course?.technology, currentLesson?.codeLanguage]
  );

  const resolvedWorkspace = useMemo(
    () => resolveLessonWorkspace(course, currentLesson, initialTailwind),
    [course, currentLesson, initialTailwind]
  );

  const [useTailwind, setUseTailwind] = useState(initialTailwind);
  const [liveAutoReload, setLiveAutoReload] = useState(true);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(resolvedWorkspace.initialTab);
  const [activityPanel, setActivityPanel] = useState<ActivityPanel>('mission');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [terminalOpen, setTerminalOpen] = useState(true);
  const [showMinimap, setShowMinimap] = useState(false);
  const [mobilePane, setMobilePane] = useState<MobilePane>('code');
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');

  const [html, setHtml] = useState(resolvedWorkspace.html);
  const [css, setCss] = useState(resolvedWorkspace.css);
  const [js, setJs] = useState(resolvedWorkspace.js);

  const [previewHtml, setPreviewHtml] = useState(resolvedWorkspace.html);
  const [previewCss, setPreviewCss] = useState(resolvedWorkspace.css);
  const [previewJs, setPreviewJs] = useState(resolvedWorkspace.js);
  const [runNonce, setRunNonce] = useState(1);
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({ line: 1, col: 1 });

  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [completing, setCompleting] = useState(false);

  const channelIdRef = useRef(`learnity-ide-${params.lessonId}`);

  // Sync workspace whenever lesson or resolved course code changes
  useEffect(() => {
    setUseTailwind(initialTailwind);
    setActiveTab(resolvedWorkspace.initialTab);
    setHtml(resolvedWorkspace.html);
    setCss(resolvedWorkspace.css);
    setJs(resolvedWorkspace.js);
    setPreviewHtml(resolvedWorkspace.html);
    setPreviewCss(resolvedWorkspace.css);
    setPreviewJs(resolvedWorkspace.js);
    setLogs([]);
    setRunNonce((n) => n + 1);
  }, [
    params.lessonId,
    initialTailwind,
    resolvedWorkspace.initialTab,
    resolvedWorkspace.html,
    resolvedWorkspace.css,
    resolvedWorkspace.js,
  ]);

  // Debounced Live Server auto-refresh
  useEffect(() => {
    if (!liveAutoReload) return;
    const timer = window.setTimeout(() => {
      setPreviewHtml(html);
      setPreviewCss(css);
      setPreviewJs(js);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [html, css, js, liveAutoReload]);

  // Console message listener from iframe
  useEffect(() => {
    const channelId = channelIdRef.current;
    const handleMessage = (event: MessageEvent) => {
      const data = event.data as {
        channel?: string;
        type?: 'console';
        level?: 'log' | 'warn' | 'error';
        text?: string;
      } | null;
      if (!data || data.channel !== channelId || data.type !== 'console') return;
      setLogs((prev) => [
        ...prev.slice(-49),
        { level: data.level ?? 'log', text: String(data.text ?? '') },
      ]);
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const srcDoc = useMemo(
    () =>
      buildLivePreviewDocument({
        html: previewHtml,
        css: previewCss,
        js: previewJs,
        useTailwind,
        channelId: channelIdRef.current,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [previewHtml, previewCss, previewJs, useTailwind, runNonce]
  );

  const handleRun = useCallback(() => {
    setLogs([]);
    setPreviewHtml(html);
    setPreviewCss(css);
    setPreviewJs(js);
    setRunNonce((n) => n + 1);
    setMobilePane('preview');
  }, [html, css, js]);

  const handleReset = useCallback(() => {
    setHtml(resolvedWorkspace.html);
    setCss(resolvedWorkspace.css);
    setJs(resolvedWorkspace.js);
    setPreviewHtml(resolvedWorkspace.html);
    setPreviewCss(resolvedWorkspace.css);
    setPreviewJs(resolvedWorkspace.js);
    setLogs([]);
    setRunNonce((n) => n + 1);
    toast.info('Code du cours restauré dans l’IDE.');
  }, [resolvedWorkspace.html, resolvedWorkspace.css, resolvedWorkspace.js]);

  // Keyboard shortcut Ctrl+S / Cmd+S to trigger Live Server reload
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleRun();
        toast.success('Live Server rafraîchi (Ctrl+S)', { duration: 1200 });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRun]);

  if (!state) {
    return (
      <div className="min-h-screen bg-[#0B0D12] flex items-center justify-center p-6 text-xs font-mono text-[#8B92A7]">
        Initialisation de l&apos;environnement Antigravity · Learnity IDE…
      </div>
    );
  }

  if (!course || !currentLesson) {
    return (
      <div className="min-h-screen bg-[#0B0D12] flex items-center justify-center p-6">
        <Card className="max-w-md w-full rounded-2xl border border-[#232632] bg-[#13151B] text-white ring-0 py-0 shadow-none">
          <CardContent className="p-8 text-center space-y-4">
            <h1 className="text-xl font-extrabold">Atelier introuvable</h1>
            <p className="text-xs text-[#8B92A7]">
              Cette leçon n&apos;existe pas ou n&apos;est pas accessible.
            </p>
            <Button
              nativeButton={false}
              render={
                <Link
                  href="/formations"
                  className="px-5 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
                />
              }
            >
              Retour aux formations
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const isUnlocked =
    (currentLesson as unknown as { unlocked?: boolean }).unlocked ??
    currentLesson.previewRank === 1;

  if (!isUnlocked) {
    return (
      <div className="min-h-screen bg-[#0B0D12] flex items-center justify-center p-6">
        <Card className="max-w-md w-full rounded-3xl bg-[#13151B] text-white border border-[#232632] ring-0 py-0 shadow-none">
          <CardContent className="p-8 text-center space-y-4">
            <Lock className="w-10 h-10 text-[#FF5218] mx-auto" />
            <h1 className="text-xl font-extrabold">{currentLesson.title}</h1>
            <p className="text-xs text-[#8B92A7]">
              Cet atelier pratique est réservé aux membres disposant d&apos;un accès actif.
            </p>
            <Button
              nativeButton={false}
              render={
                <Link
                  href={`/cours/${course.slug}/lecons/${currentLesson.id}`}
                  className="px-5 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
                />
              }
            >
              Retour à la leçon
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const isExerciseDone = state.completedExerciseIds.includes(currentLesson.id);
  const currentCode = activeTab === 'html' ? html : activeTab === 'css' ? css : js;
  const setCurrentCode = (next: string) => {
    if (activeTab === 'html') setHtml(next);
    else if (activeTab === 'css') setCss(next);
    else setJs(next);
  };

  const dirtyMap: Record<WorkspaceTab, boolean> = {
    html: html !== resolvedWorkspace.html,
    css: css !== resolvedWorkspace.css,
    js: js !== resolvedWorkspace.js,
  };

  const importedFileCount = [
    resolvedWorkspace.importedSources.html,
    resolvedWorkspace.importedSources.css,
    resolvedWorkspace.importedSources.js,
  ].filter(Boolean).length;

  const handleCompleteExercise = async () => {
    setCompleting(true);
    try {
      const res = await fetch('/api/learning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'complete_exercise',
          courseId: course.id,
          lessonId: currentLesson.id,
          autoSession: true,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStateDirect(data.state);
        const msg =
          data.xpAdded > 0
            ? `Atelier validé (+${data.xpAdded} XP) !`
            : 'Atelier validé !';
        toast.success(msg);
      } else {
        toast.error('Impossible de valider cet atelier.');
      }
    } finally {
      setCompleting(false);
    }
  };

  const handleExerciseAi = async () => {
    setActivityPanel('ai');
    setSidebarOpen(true);
    setAiLoading(true);
    try {
      const res = await fetch('/api/ai/quiz-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scope: 'exercise',
          action: 'hint',
          courseId: course.id,
          lessonId: currentLesson.id,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error ?? 'Assistant IA indisponible pour cet exercice.');
        return;
      }
      setAiFeedback(data.message);
    } finally {
      setAiLoading(false);
    }
  };

  const handleLoadSolution = () => {
    const sol = currentLesson.exercise?.solutionCode ?? '';
    if (!sol.trim()) return;
    if (activeTab === 'css') {
      setCss(sol);
      setPreviewCss(sol);
    } else if (activeTab === 'js') {
      setJs(sol);
      setPreviewJs(sol);
    } else {
      setHtml(sol);
      setPreviewHtml(sol);
    }
    setRunNonce((n) => n + 1);
    toast.success(`Correction injectée dans ${FILE_META[activeTab].fileName}.`);
  };

  const toggleActivity = (panel: ActivityPanel) => {
    if (activityPanel === panel && sidebarOpen) {
      setSidebarOpen(false);
    } else {
      setActivityPanel(panel);
      setSidebarOpen(true);
    }
  };

  const errorCount = logs.filter((l) => l.level === 'error').length;

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#0B0D12] text-[#E6E8F0] select-none lg:overflow-hidden">
      {/* VS Code / Antigravity Title Bar */}
      <header className="h-11 shrink-0 bg-[#0B0D12] border-b border-[#1E212E] px-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Window traffic lights */}
          <div className="hidden sm:flex items-center gap-1.5 mr-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#FF5F56]/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#FFBD2E]/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#27C93F]/80" />
          </div>

          <Link
            href={`/cours/${course.slug}/lecons/${currentLesson.id}`}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-[#9BA1B7] hover:text-white hover:bg-[#1A1D29] transition-colors shrink-0"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Leçon</span>
          </Link>

          <span className="w-px h-4 bg-[#232632] hidden sm:inline-block" />

          <div className="min-w-0 flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-gradient-to-r from-[#FF5218]/20 to-[#A855F7]/20 border border-[#FF5218]/30 text-[10px] font-extrabold uppercase tracking-wider text-[#FF8A65] shrink-0">
              <Zap className="w-3 h-3" />
              Live IDE
            </span>
            <span className="text-xs font-bold text-[#E6E8F0] truncate">
              {currentLesson.title}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Live Server Toggle */}
          <button
            type="button"
            onClick={() => setLiveAutoReload((v) => !v)}
            className={`hidden md:inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
              liveAutoReload
                ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#34D399]'
                : 'bg-[#151822] border-[#232632] text-[#8B92A7] hover:text-white'
            }`}
            title="Rechargement automatique à la saisie (comme Live Server)"
          >
            <Radio className={`w-3 h-3 ${liveAutoReload ? 'animate-pulse' : ''}`} />
            <span>Live Server {liveAutoReload ? 'ON' : 'OFF'}</span>
          </button>

          {/* Tailwind Toggle */}
          <button
            type="button"
            onClick={() => {
              setUseTailwind((v) => !v);
              setRunNonce((n) => n + 1);
            }}
            className={`hidden xl:inline-flex px-2.5 h-7 rounded-md text-[11px] font-semibold items-center gap-1 cursor-pointer border transition-colors ${
              useTailwind
                ? 'bg-[#38BDF8]/15 border-[#38BDF8]/40 text-[#7DD3FC]'
                : 'bg-[#151822] border-[#232632] text-[#8B92A7] hover:text-white'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            <span>Tailwind {useTailwind ? 'ON' : 'OFF'}</span>
          </button>

          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={handleReset}
            className="h-7 px-2 rounded-md text-[11px] font-semibold text-[#9BA1B7] hover:text-white hover:bg-[#1A1D29] cursor-pointer gap-1"
            title="Restaurer le code du cours"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Restaurer</span>
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={handleRun}
            className="h-7 px-3 rounded-md bg-[#FF5218] hover:bg-[#E0430F] text-white text-[11px] font-bold cursor-pointer gap-1.5"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Exécuter</span>
          </Button>

          {isExerciseDone ? (
            <Badge className="bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30 text-[11px] font-bold px-2.5 h-7 rounded-md">
              ✓ Validé
            </Badge>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={completing}
              onClick={handleCompleteExercise}
              className="h-7 px-2.5 rounded-md bg-[#E6E8F0] hover:bg-white text-[#0B0D12] text-[11px] font-extrabold cursor-pointer gap-1"
            >
              {completing ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Check className="w-3 h-3 text-[#10B981]" />
              )}
              <span className="hidden sm:inline">Valider (+20 XP)</span>
              <span className="sm:hidden">+20 XP</span>
            </Button>
          )}
        </div>
      </header>

      {/* Mobile Pane Switcher */}
      <div className="flex lg:hidden border-b border-[#1E212E] bg-[#11131B]">
        {(
          [
            { id: 'mission', label: 'Mission' },
            { id: 'code', label: 'Éditeur' },
            { id: 'preview', label: 'Aperçu' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setMobilePane(t.id)}
            className={`flex-1 py-2.5 text-xs font-bold cursor-pointer ${
              mobilePane === t.id
                ? 'text-white border-b-2 border-[#FF5218]'
                : 'text-[#7C8296]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Main VS Code / Antigravity Workbench */}
      <div className="flex-1 min-h-0 flex">
        {/* Left Activity Bar (Desktop) */}
        <nav
          aria-label="Barre d'activités IDE"
          className="hidden lg:flex w-11 shrink-0 bg-[#0B0D12] border-r border-[#1E212E] flex-col items-center py-2.5 gap-2"
        >
          {(
            [
              { id: 'mission' as const, icon: Compass, label: 'Mission & Live-Coding' },
              { id: 'explorer' as const, icon: FolderOpen, label: 'Explorateur de fichiers' },
              { id: 'ai' as const, icon: Sparkles, label: 'Assistant IA Antigravity' },
            ]
          ).map((item) => {
            const Icon = item.icon;
            const active = sidebarOpen && activityPanel === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => toggleActivity(item.id)}
                title={item.label}
                className={`relative w-9 h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  active
                    ? 'text-white bg-[#1A1D29]'
                    : 'text-[#6D7388] hover:text-[#D5D8E3] hover:bg-[#141722]'
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r bg-[#FF5218]" />
                )}
                <Icon className="w-4 h-4" />
              </button>
            );
          })}
        </nav>

        {/* Collapsible Side Panel (Mission / Explorer / AI) */}
        {(sidebarOpen || mobilePane === 'mission') && (
          <aside
            className={`${
              mobilePane === 'mission' ? 'flex w-full' : 'hidden lg:flex lg:w-72 xl:w-80'
            } shrink-0 flex-col bg-[#11131B] border-r border-[#1E212E] min-h-0 select-text`}
          >
            {/* Panel Header */}
            <div className="h-9 px-3.5 border-b border-[#1E212E] flex items-center justify-between text-[10px] font-extrabold uppercase tracking-widest text-[#8B92A7]">
              <span>
                {activityPanel === 'explorer'
                  ? 'Explorateur'
                  : activityPanel === 'ai'
                    ? 'Antigravity AI Assist'
                    : 'Mission & Live-Coding'}
              </span>
              {importedFileCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[#10B981]/15 text-[#34D399] text-[9px] font-bold normal-case tracking-normal">
                  {importedFileCount} fichier{importedFileCount > 1 ? 's' : ''} du cours
                </span>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
              {/* EXPLORER VIEW */}
              {activityPanel === 'explorer' && (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#D5D8E3] px-1 py-1">
                      <ChevronDown className="w-3.5 h-3.5 text-[#7C8296]" />
                      <FolderOpen className="w-3.5 h-3.5 text-[#FBBF24]" />
                      <span className="font-mono truncate">{resolvedWorkspace.projectFolder}/</span>
                    </div>

                    <div className="pl-4 space-y-0.5">
                      {(['html', 'css', 'js'] as WorkspaceTab[]).map((tabKey) => {
                        const meta = FILE_META[tabKey];
                        const source = resolvedWorkspace.importedSources[tabKey];
                        const isActive = activeTab === tabKey;
                        return (
                          <button
                            key={tabKey}
                            type="button"
                            onClick={() => {
                              setActiveTab(tabKey);
                              setMobilePane('code');
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                              isActive
                                ? 'bg-[#1D2130] text-white font-semibold'
                                : 'text-[#9BA1B7] hover:bg-[#171A25] hover:text-white'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span className={`text-[10px] font-extrabold w-4 text-center ${meta.color}`}>
                                {meta.badge}
                              </span>
                              <span className="truncate">{meta.fileName}</span>
                            </span>
                            <span className="flex items-center gap-1.5 shrink-0">
                              {source && (
                                <span
                                  className="w-1.5 h-1.5 rounded-full bg-[#34D399]"
                                  title={`Importé depuis : ${source}`}
                                />
                              )}
                              {dirtyMap[tabKey] && (
                                <span
                                  className="w-1.5 h-1.5 rounded-full bg-[#FBBF24]"
                                  title="Modifié"
                                />
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Imported code provenance card */}
                  <div className="rounded-xl bg-[#161924] border border-[#232632] p-3 space-y-2 text-[11px]">
                    <p className="font-bold text-[#E6E8F0] flex items-center gap-1.5">
                      <FileCode2 className="w-3.5 h-3.5 text-[#38BDF8]" />
                      Codes synchronisés depuis le cours
                    </p>
                    {(['html', 'css', 'js'] as WorkspaceTab[]).map((tabKey) => {
                      const src = resolvedWorkspace.importedSources[tabKey];
                      return (
                        <div key={tabKey} className="flex items-start justify-between gap-2 text-[10px]">
                          <span className="font-mono text-[#9BA1B7]">{FILE_META[tabKey].fileName}</span>
                          <span className={src ? 'text-[#34D399] text-right truncate max-w-[140px]' : 'text-[#6D7388]'}>
                            {src ?? 'Modèle par défaut'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* MISSION & LIVE-CODING VIEW */}
              {activityPanel === 'mission' && (
                <div className="space-y-4">
                  {/* Live-Coding Atelier 4 signals (when present in the PDF chapter!) */}
                  {resolvedWorkspace.atelier && (
                    <div className="rounded-xl border border-[#2A2E3F] bg-[#161924] overflow-hidden">
                      <div className="px-3 py-2 bg-[#1D2130] border-b border-[#2A2E3F] flex items-center justify-between gap-2">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#FBBF24] truncate">
                          {resolvedWorkspace.atelier.title}
                        </span>
                        {resolvedWorkspace.atelier.duration && (
                          <span className="text-[10px] font-mono text-[#9BA1B7] shrink-0">
                            {resolvedWorkspace.atelier.duration}
                          </span>
                        )}
                      </div>
                      <div className="p-3 space-y-2.5">
                        {resolvedWorkspace.atelier.steps.map((st, idx) => (
                          <div key={idx} className="space-y-1">
                            <span className="inline-block px-1.5 py-0.5 rounded bg-[#232738] text-[9px] font-extrabold uppercase tracking-wider text-[#FF8A65]">
                              {st.number} · {st.label}
                            </span>
                            <p className="text-[11px] text-[#C8CDDC] leading-relaxed whitespace-pre-line">
                              {st.content}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Audit IA / Exercise Mission */}
                  {currentLesson.exercise ? (
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#FF5218]">
                          MISSION / AUDIT IA
                        </p>
                        <div className="text-xs text-[#D5D8E3] leading-relaxed bg-[#161924] p-3 rounded-xl border border-[#232632]">
                          {currentLesson.exercise.prompt}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {currentLesson.exercise.hint && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setShowHint((v) => !v)}
                            className="h-7 px-2.5 rounded-lg border-[#2A2E3F] bg-[#161924] hover:bg-[#1E2231] text-[#E6E8F0] text-[11px] font-semibold cursor-pointer gap-1.5"
                          >
                            <Lightbulb className="w-3 h-3 text-[#FBBF24]" />
                            <span>{showHint ? "Masquer l'indice" : 'Indice'}</span>
                          </Button>
                        )}

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={aiLoading}
                          onClick={handleExerciseAi}
                          className="h-7 px-2.5 rounded-lg border-[#2A2E3F] bg-[#161924] hover:bg-[#1E2231] text-[#E6E8F0] text-[11px] font-semibold cursor-pointer gap-1.5"
                        >
                          {aiLoading ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3 text-[#A78BFA]" />
                          )}
                          <span>Aide IA</span>
                        </Button>

                        {currentLesson.exercise.solutionCode && (
                          <button
                            type="button"
                            onClick={() => setShowSolution((v) => !v)}
                            className="text-[11px] font-bold text-[#38BDF8] hover:underline cursor-pointer"
                          >
                            {showSolution ? 'Masquer corrigé' : 'Voir corrigé'}
                          </button>
                        )}
                      </div>

                      {showHint && currentLesson.exercise.hint && (
                        <div className="rounded-xl bg-[#FBBF24]/10 border border-[#FBBF24]/25 p-3 text-xs text-[#FDE68A] leading-relaxed">
                          <strong className="text-[#FBBF24]">Indice : </strong>
                          {currentLesson.exercise.hint}
                        </div>
                      )}

                      {showSolution && currentLesson.exercise.solutionCode && (
                        <div className="space-y-2">
                          <CodeBlock
                            language={FILE_META[activeTab].languageLabel}
                            code={currentLesson.exercise.solutionCode}
                          />
                          <Button
                            type="button"
                            size="sm"
                            onClick={handleLoadSolution}
                            className="w-full h-8 rounded-lg bg-[#1E2231] hover:bg-[#282D40] border border-[#2E344A] text-white text-[11px] font-bold cursor-pointer"
                          >
                            Injecter dans {FILE_META[activeTab].fileName}
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl bg-[#161924] border border-[#232632] p-3.5 space-y-1.5">
                      <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#38BDF8]">
                        MODE LIVE-CODING LIBRE
                      </p>
                      <p className="text-xs text-[#C8CDDC] leading-relaxed">
                        Le code de cette leçon a été automatiquement chargé dans l&apos;éditeur.
                        Modifie les fichiers et appuie sur <code className="text-[#FF8A65]">Ctrl+S</code> pour
                        observer le rendu en temps réel.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* AI ASSISTANT VIEW */}
              {activityPanel === 'ai' && (
                <div className="space-y-3">
                  <div className="rounded-xl bg-gradient-to-br from-[#191D2B] to-[#141724] border border-[#2C3147] p-3.5 space-y-2">
                    <p className="text-xs font-extrabold text-white flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#A78BFA]" />
                      Coach Code Antigravity
                    </p>
                    <p className="text-[11px] text-[#9BA1B7] leading-relaxed">
                      Demande un indice progressif ou une explication sans te faire spoiler la solution complète.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      disabled={aiLoading}
                      onClick={handleExerciseAi}
                      className="w-full h-8 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer gap-1.5"
                    >
                      {aiLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>Générer un indice ciblé</span>
                    </Button>
                  </div>

                  {aiFeedback && (
                    <div className="rounded-xl bg-white text-[#141413] p-3.5 text-xs">
                      <AiRichResponse content={aiFeedback} />
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Center Editor + Bottom Terminal */}
        <section
          className={`${
            mobilePane === 'code' ? 'flex' : 'hidden lg:flex'
          } flex-1 min-w-0 flex-col bg-[#0F1117] border-r border-[#1E212E]`}
        >
          {/* VS Code Editor Tabs */}
          <div className="h-9 bg-[#0B0D12] border-b border-[#1E212E] flex items-center justify-between pr-2 overflow-x-auto">
            <div className="flex items-center h-full">
              {(['html', 'css', 'js'] as WorkspaceTab[]).map((tabKey) => {
                const meta = FILE_META[tabKey];
                const isActive = activeTab === tabKey;
                const isImported = Boolean(resolvedWorkspace.importedSources[tabKey]);
                return (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => setActiveTab(tabKey)}
                    className={`relative h-full px-3.5 flex items-center gap-2 text-xs font-mono border-r border-[#1E212E] transition-colors cursor-pointer shrink-0 ${
                      isActive
                        ? 'bg-[#0F1117] text-white font-semibold'
                        : 'bg-[#0B0D12] text-[#7C8296] hover:text-[#D5D8E3] hover:bg-[#131620]'
                    }`}
                  >
                    {isActive && (
                      <span className="absolute top-0 left-0 right-0 h-[2px] bg-[#FF5218]" />
                    )}
                    <span className={`text-[10px] font-extrabold ${meta.color}`}>{meta.badge}</span>
                    <span>{meta.fileName}</span>
                    {isImported && !dirtyMap[tabKey] && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-[#34D399]"
                        title="Code chargé depuis le cours"
                      />
                    )}
                    {dirtyMap[tabKey] && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-[#FBBF24]"
                        title="Modifications non sauvegardées"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowMinimap((v) => !v)}
              className="hidden xl:inline-flex px-2 py-0.5 rounded text-[10px] font-mono text-[#7C8296] hover:text-white hover:bg-[#1A1D29] cursor-pointer"
            >
              Minimap {showMinimap ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Breadcrumb Bar */}
          <div className="h-7 px-3 bg-[#0F1117] border-b border-[#1A1D29] flex items-center justify-between text-[11px] font-mono text-[#7C8296]">
            <div className="flex items-center gap-1 min-w-0 truncate">
              <span>{resolvedWorkspace.projectFolder}</span>
              <ChevronRight className="w-3 h-3 shrink-0" />
              <span className="text-[#D5D8E3]">{FILE_META[activeTab].fileName}</span>
            </div>
            {resolvedWorkspace.importedSources[activeTab] && (
              <span className="hidden sm:inline-block text-[10px] text-[#34D399] truncate max-w-[240px]">
                Source : {resolvedWorkspace.importedSources[activeTab]}
              </span>
            )}
          </div>

          {/* Monaco Code Editor */}
          <div className="flex-1 min-h-[300px] relative select-text">
            <MonacoEditor
              height="100%"
              language={FILE_META[activeTab].monacoLang}
              theme="learnity-antigravity"
              value={currentCode}
              onChange={(val) => setCurrentCode(val ?? '')}
              beforeMount={(monaco) => {
                registerTailwindIntelliSense(monaco);
                monaco.editor.defineTheme('learnity-antigravity', {
                  base: 'vs-dark',
                  inherit: true,
                  rules: [
                    { token: 'comment', foreground: '636B83', fontStyle: 'italic' },
                    { token: 'tag', foreground: 'FF7A45' },
                    { token: 'attribute.name', foreground: 'FBBF24' },
                    { token: 'attribute.value', foreground: '34D399' },
                    { token: 'keyword', foreground: 'C084FC' },
                    { token: 'string', foreground: '34D399' },
                    { token: 'number', foreground: '38BDF8' },
                    { token: 'type', foreground: '38BDF8' },
                  ],
                  colors: {
                    'editor.background': '#0F1117',
                    'editor.foreground': '#E6E8F0',
                    'editorLineNumber.foreground': '#454B60',
                    'editorLineNumber.activeForeground': '#E6E8F0',
                    'editor.lineHighlightBackground': '#161924',
                    'editor.selectionBackground': '#FF521833',
                    'editorCursor.foreground': '#FF5218',
                    'editorIndentGuide.background1': '#1E212E',
                    'editorIndentGuide.activeBackground1': '#343A52',
                  },
                });
              }}
              onMount={(editor, monaco) => {
                editor.onDidChangeCursorPosition((ev) => {
                  setCursorPos({ line: ev.position.lineNumber, col: ev.position.column });
                });
                editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
                  handleRun();
                });
                editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
                  handleRun();
                  toast.success('Live Server rafraîchi (Ctrl+S)', { duration: 1200 });
                });
              }}
              options={{
                fontSize: 13.5,
                lineHeight: 22,
                fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
                fontLigatures: true,
                minimap: { enabled: showMinimap },
                scrollBeyondLastLine: false,
                wordWrap: 'on',
                automaticLayout: true,
                tabSize: 2,
                padding: { top: 14, bottom: 14 },
                smoothScrolling: true,
                cursorBlinking: 'smooth',
                cursorSmoothCaretAnimation: 'on',
                bracketPairColorization: { enabled: true },
                renderLineHighlight: 'all',
              }}
            />
          </div>

          {/* Collapsible VS Code Bottom Terminal */}
          <div className="border-t border-[#1E212E] bg-[#0B0D12] shrink-0">
            <div className="h-8 px-3 flex items-center justify-between border-b border-[#1A1D29]">
              <button
                type="button"
                onClick={() => setTerminalOpen((v) => !v)}
                className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-wider text-[#D5D8E3] cursor-pointer"
              >
                <Terminal className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span>Console</span>
                {logs.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#1E2231] text-[#9BA1B7] text-[9px]">
                    {logs.length}
                  </span>
                )}
                {errorCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-red-500/20 text-red-400 text-[9px]">
                    {errorCount} err
                  </span>
                )}
              </button>
              <div className="flex items-center gap-1.5">
                {logs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLogs([])}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] text-[#7C8296] hover:text-white hover:bg-[#1A1D29] cursor-pointer"
                    title="Vider la console"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setTerminalOpen((v) => !v)}
                  className="p-0.5 rounded text-[#7C8296] hover:text-white cursor-pointer"
                  aria-label="Basculer la console"
                >
                  {terminalOpen ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronUp className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {terminalOpen && (
              <div className="h-28 overflow-y-auto px-3 py-2 font-mono text-[11px] space-y-1 select-text">
                {logs.length === 0 ? (
                  <p className="text-[#565C73]">
                    $ live-server ready · Les sorties console.log() et erreurs JS apparaissent ici.
                  </p>
                ) : (
                  logs.map((entry, idx) => (
                    <p
                      key={idx}
                      className={
                        entry.level === 'error'
                          ? 'text-red-400'
                          : entry.level === 'warn'
                            ? 'text-amber-300'
                            : 'text-[#34D399]'
                      }
                    >
                      <span className="text-[#565C73] mr-2">&gt;</span>
                      {entry.text}
                    </p>
                  ))
                )}
              </div>
            )}
          </div>
        </section>

        {/* Right Live Preview Pane (Browser Chrome) */}
        <section
          className={`${
            mobilePane === 'preview' ? 'flex w-full' : 'hidden lg:flex lg:w-[38%] xl:w-[40%]'
          } shrink-0 flex-col bg-[#0B0D12] min-h-0`}
        >
          {/* Browser Address Toolbar */}
          <div className="h-9 px-2.5 border-b border-[#1E212E] flex items-center justify-between gap-2 bg-[#11131B]">
            <div className="flex items-center gap-1.5 flex-1 min-w-0 bg-[#0B0D12] border border-[#232632] rounded-md px-2.5 h-6 text-[11px] font-mono text-[#9BA1B7]">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  liveAutoReload ? 'bg-[#34D399]' : 'bg-[#6D7388]'
                }`}
              />
              <span className="truncate">http://127.0.0.1:5500/index.html</span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleRun}
                title="Actualiser l'aperçu"
                className="p-1 rounded text-[#8B92A7] hover:text-white hover:bg-[#1E2231] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewportMode('desktop')}
                title="Aperçu Bureau"
                className={`p-1 rounded cursor-pointer ${
                  viewportMode === 'desktop'
                    ? 'bg-[#232738] text-white'
                    : 'text-[#6D7388] hover:text-white'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewportMode('mobile')}
                title="Aperçu Mobile (390px)"
                className={`p-1 rounded cursor-pointer ${
                  viewportMode === 'mobile'
                    ? 'bg-[#232738] text-white'
                    : 'text-[#6D7388] hover:text-white'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-[320px] p-3 flex items-stretch justify-center overflow-auto bg-[#0F1117]">
            <iframe
              key={runNonce}
              title="Aperçu Live Server"
              sandbox="allow-scripts"
              srcDoc={srcDoc}
              className={`bg-white border border-[#232632] rounded-xl shadow-lg transition-all ${
                viewportMode === 'mobile' ? 'w-[390px] max-w-full h-full' : 'w-full h-full'
              }`}
            />
          </div>
        </section>
      </div>

      {/* VS Code Bottom Status Bar */}
      <footer className="hidden lg:flex h-6 shrink-0 bg-[#11131B] border-t border-[#1E212E] px-3 items-center justify-between text-[10px] font-mono text-[#8B92A7]">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1 text-[#C084FC] font-semibold">
            <GitBranch className="w-3 h-3" />
            main
          </span>
          <span className="inline-flex items-center gap-1 text-[#34D399]">
            <Radio className="w-3 h-3" />
            Live Server: {liveAutoReload ? 'Actif' : 'Manuel'}
          </span>
          {importedFileCount > 0 && (
            <span className="text-[#7DD3FC]">
              ✓ {importedFileCount} fichier{importedFileCount > 1 ? 's' : ''} importé
              {importedFileCount > 1 ? 's' : ''} du cours
            </span>
          )}
        </div>

        <div className="flex items-center gap-4">
          <span>
            Ln {cursorPos.line}, Col {cursorPos.col}
          </span>
          <span>UTF-8</span>
          <span className="text-[#E6E8F0] font-semibold">
            {FILE_META[activeTab].languageLabel}
          </span>
          <span className="text-[#FF8A65] font-bold">
            {state.totalXp.toLocaleString('fr-FR')} XP
          </span>
        </div>
      </footer>
    </div>
  );
}
