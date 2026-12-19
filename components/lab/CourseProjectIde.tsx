'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCopy,
  Code2,
  Columns2,
  Compass,
  CornerDownLeft,
  Eye,
  FileCode2,
  FilePlus2,
  FolderOpen,
  GitBranch,
  History,
  Lightbulb,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  Terminal,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type { editor as MonacoEditorNS } from 'monaco-editor';
import { AiRichResponse } from '@/components/ai/AiRichResponse';
import { useAppState } from '@/components/providers/AppProvider';
import { CodeBlock } from '@/components/shared/CodeBlock';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useCourseWorkspace } from '@/hooks/use-course-workspace';
import type { CodeLanguage } from '@/lib/core/lab-types';
import {
  buildMultiFilePreviewDocument,
  type LessonCodeSnippet,
} from '@/lib/core/lesson-workspace';
import type { Course, Lesson } from '@/lib/core/types';
import { registerTailwindIntelliSense } from '@/lib/editor/monaco-tailwind';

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

type MobilePane = 'panel' | 'code' | 'preview';
type ActivityPanel = 'snippets' | 'explorer' | 'mission' | 'ai';
type SplitSubLayout = 'vertical' | 'horizontal' | 'code_only' | 'preview_only';

interface ConsoleEntry {
  level: 'log' | 'warn' | 'error';
  text: string;
}

const LANG_META: Record<
  CodeLanguage,
  { badge: string; color: string; label: string; monacoLang: string }
> = {
  html: {
    badge: '<>',
    color: 'text-[#FF7A45]',
    label: 'HTML5',
    monacoLang: 'html',
  },
  css: {
    badge: '#',
    color: 'text-[#38BDF8]',
    label: 'CSS3',
    monacoLang: 'css',
  },
  javascript: {
    badge: 'JS',
    color: 'text-[#FBBF24]',
    label: 'JavaScript',
    monacoLang: 'javascript',
  },
  typescript: {
    badge: 'TS',
    color: 'text-[#60A5FA]',
    label: 'TypeScript',
    monacoLang: 'typescript',
  },
};

export interface CourseProjectIdeProps {
  course: Course;
  currentLesson: Lesson;
  layout: 'split' | 'fullscreen';
  snippetFocusRequest?: { nonce: number; code?: string } | null;
  onCloseSplit?: () => void;
}

export function CourseProjectIde({
  course,
  currentLesson,
  layout,
  snippetFocusRequest,
  onCloseSplit,
}: CourseProjectIdeProps) {
  const { state, setStateDirect } = useAppState();
  const {
    workspace,
    sectionSnippets,
    atelier,
    saveStatus,
    activeFile,
    htmlFiles,
    selectFile,
    setPreviewEntryPath,
    toggleTailwind,
    updateActiveFileContent,
    updateFileContentByPath,
    createFile,
    renameFile,
    deleteFile,
    applySnippetCheckpoint,
    applySectionCheckpoint,
    restorePreviousSnapshot,
    flushSave,
  } = useCourseWorkspace({ course, currentLesson });

  const isSplit = layout === 'split';
  const [liveAutoReload, setLiveAutoReload] = useState(true);
  const [manualActivityPanel, setManualActivityPanel] = useState<ActivityPanel>(() =>
    sectionSnippets.length > 0 ? 'snippets' : 'mission'
  );
  const [manualSidebarOpen, setManualSidebarOpen] = useState(!isSplit);
  const [dismissedFocusNonce, setDismissedFocusNonce] = useState<number>(0);

  const hasPendingSnippetFocus = Boolean(
    snippetFocusRequest && snippetFocusRequest.nonce > dismissedFocusNonce
  );
  const sidebarOpen = hasPendingSnippetFocus ? true : manualSidebarOpen;
  const activityPanel: ActivityPanel = hasPendingSnippetFocus
    ? 'snippets'
    : manualActivityPanel;
  const focusedSnippetCode = snippetFocusRequest?.code ?? null;

  const setActivityPanel = (next: ActivityPanel) => {
    if (snippetFocusRequest) setDismissedFocusNonce(snippetFocusRequest.nonce);
    setManualActivityPanel(next);
  };
  const setSidebarOpen = (next: boolean) => {
    if (snippetFocusRequest) setDismissedFocusNonce(snippetFocusRequest.nonce);
    setManualSidebarOpen(next);
  };
  const [splitSubLayout, setSplitSubLayout] = useState<SplitSubLayout>('vertical');
  const [terminalOpen, setTerminalOpen] = useState(!isSplit);
  const [showMinimap, setShowMinimap] = useState(false);
  const [mobilePane, setMobilePane] = useState<MobilePane>('code');
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile'>('desktop');

  // File creation / rename inline inputs
  const [creatingFile, setCreatingFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Preview state
  const [previewFiles, setPreviewFiles] = useState(workspace.files);
  const [runNonce, setRunNonce] = useState(1);
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({
    line: 1,
    col: 1,
  });

  // Pedagogical helpers
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [completing, setCompleting] = useState(false);

  const editorInstanceRef = useRef<MonacoEditorNS.IStandaloneCodeEditor | null>(null);
  const channelId = useMemo(
    () => `learnity-course-ide-${course.slug}`,
    [course.slug]
  );

  // Debounced Live Server auto-refresh whenever workspace files change
  useEffect(() => {
    if (!liveAutoReload) return;
    const timer = window.setTimeout(() => {
      setPreviewFiles(workspace.files);
    }, 420);
    return () => window.clearTimeout(timer);
  }, [workspace.files, liveAutoReload]);

  // Listen to console & multi-page HTML link navigation events from preview iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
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
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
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
    if (isSplit && splitSubLayout === 'code_only') {
      setSplitSubLayout('vertical');
    }
    setMobilePane('preview');
  }, [workspace.files, isSplit, splitSubLayout]);

  const handleManualSave = useCallback(async () => {
    handleRun();
    const ok = await flushSave();
    if (ok) {
      toast.success(`Projet ${workspace.projectFolder}/ sauvegardé (Ctrl+S)`, {
        duration: 1400,
      });
    } else {
      toast.info('Sauvegardé localement dans ton navigateur.', { duration: 1500 });
    }
  }, [handleRun, flushSave, workspace.projectFolder]);

  // Global Ctrl+S / Cmd+S handler
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleManualSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleManualSave]);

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
    toast.success(`Fichier ${res.createdPath} ajouté à ${workspace.projectFolder}/`);
  };

  const handleRenameSubmit = (oldPath: string) => {
    const trimmed = renameDraft.trim();
    setRenamingPath(null);
    if (!trimmed || trimmed === oldPath) return;
    const res = renameFile(oldPath, trimmed);
    if (!res.ok) {
      toast.error(res.error ?? 'Renommage impossible.');
      return;
    }
    toast.success(`Renommé en ${trimmed}`);
  };

  const handleDeleteFile = (path: string) => {
    const res = deleteFile(path);
    if (!res.ok) {
      toast.error(res.error ?? 'Suppression impossible.');
      return;
    }
    toast.info(`Fichier ${path} supprimé.`);
  };

  const handleInsertSnippetAtCursor = (snippet: LessonCodeSnippet) => {
    const targetExists = workspace.files.some(
      (f) => f.path.toLowerCase() === snippet.suggestedFilePath.toLowerCase()
    );

    if (!targetExists) {
      const created = createFile(snippet.suggestedFilePath, snippet.code);
      if (!created.ok) {
        toast.error(created.error ?? 'Création du fichier impossible.');
        return;
      }
      setPreviewFiles((prev) => [
        ...prev,
        {
          path: created.createdPath ?? snippet.suggestedFilePath,
          language: snippet.language,
          content: snippet.code,
          updatedAt: new Date().toISOString(),
        },
      ]);
      toast.success(`Fichier ${created.createdPath} créé avec le code de la section !`);
      return;
    }

    // If user is currently editing a file of the same language, insert right at cursor
    const editor = editorInstanceRef.current;
    if (editor && activeFile.language === snippet.language) {
      const selection = editor.getSelection();
      if (selection) {
        editor.executeEdits('lesson-snippet', [
          {
            range: selection,
            text: `\n${snippet.code}\n`,
            forceMoveMarkers: true,
          },
        ]);
        editor.focus();
        toast.success(`Extrait inséré au curseur dans ${activeFile.path}`);
        return;
      }
    }

    // Otherwise append cleanly to the suggested target file (or before </body> for HTML fragments)
    const targetFile =
      workspace.files.find(
        (f) => f.path.toLowerCase() === snippet.suggestedFilePath.toLowerCase()
      ) ?? activeFile;

    let mergedContent = `${targetFile.content.trimEnd()}\n\n${snippet.code}\n`;
    if (
      targetFile.language === 'html' &&
      !snippet.isFullDocument &&
      /<\/body>/i.test(targetFile.content)
    ) {
      mergedContent = targetFile.content.replace(
        /<\/body>/i,
        `  ${snippet.code}\n</body>`
      );
    }

    selectFile(targetFile.path);
    const updated = updateFileContentByPath(targetFile.path, mergedContent);
    if (!updated.ok) {
      toast.error(updated.error ?? "Impossible d'insérer l'extrait.");
      return;
    }
    toast.success(`Extrait ajouté dans ${targetFile.path}`);
  };

  const handleCopySnippet = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success('Extrait copié dans le presse-papiers.');
    } catch {
      toast.error('Impossible de copier automatiquement.');
    }
  };

  const handleCompleteExercise = async () => {
    setCompleting(true);
    try {
      await flushSave();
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
        toast.success(
          data.xpAdded > 0
            ? `Section validée (+${data.xpAdded} XP) !`
            : 'Section validée !'
        );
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
      const res = await fetch('/api/ai/code-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'hint',
          language: activeFile.language,
          targetSlug: course.slug,
          targetTitle: `${course.title} — ${currentLesson.title} (${activeFile.path})`,
          code: activeFile.content,
          errorMessage:
            logs
              .filter((l) => l.level === 'error')
              .map((l) => l.text)
              .join(' | ') || undefined,
          hintLevel: 1,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(data?.error ?? 'Coach IA indisponible pour le moment.');
        return;
      }
      if (data.state) setStateDirect(data.state);
      setAiFeedback(data.feedback ?? data.message ?? null);
    } finally {
      setAiLoading(false);
    }
  };

  const handleLoadExerciseSolution = () => {
    const sol = currentLesson.exercise?.solutionCode ?? '';
    if (!sol.trim()) return;
    applySnippetCheckpoint(
      {
        id: 'solution',
        title: `Corrigé ${currentLesson.title}`,
        language: activeFile.language,
        rawLanguage: activeFile.language,
        code: sol,
        suggestedFilePath: activeFile.path,
        isFullDocument: /<!doctype\s+html|<html[\s>]/i.test(sol),
      },
      activeFile.path
    );
    setRunNonce((n) => n + 1);
    toast.success(`Corrigé appliqué dans ${activeFile.path} (annulable en 1 clic).`);
  };

  const toggleActivity = (panel: ActivityPanel) => {
    if (activityPanel === panel && sidebarOpen) {
      setSidebarOpen(false);
    } else {
      setActivityPanel(panel);
      setSidebarOpen(true);
    }
  };

  const isExerciseDone = Boolean(
    state?.completedExerciseIds.includes(currentLesson.id)
  );
  const errorCount = logs.filter((l) => l.level === 'error').length;
  const activeMeta = LANG_META[activeFile.language];

  return (
    <div
      className={`${
        isSplit ? 'h-full' : 'min-h-screen lg:h-screen'
      } flex flex-col bg-[#0B0D12] text-[#E6E8F0] select-none overflow-hidden`}
    >
      {/* Top Studio Header */}
      <header className="h-11 shrink-0 bg-[#0B0D12] border-b border-[#1E212E] px-2.5 sm:px-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {!isSplit && (
            <>
              <div className="hidden sm:flex items-center gap-1.5 mr-0.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FF5F56]/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#FFBD2E]/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#27C93F]/80" />
              </div>
              <Link
                href={`/cours/${course.slug}/lecons/${currentLesson.id}`}
                onClick={() => void flushSave()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-[#9BA1B7] hover:text-white hover:bg-[#1A1D29] transition-colors shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Retour au cours</span>
              </Link>
              <span className="w-px h-4 bg-[#232632] hidden sm:inline-block" />
            </>
          )}

          {/* Persistent Project Folder Badge */}
          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#161924] border border-[#262B3D] text-[11px] font-mono font-bold text-[#FBBF24] shrink-0">
            <FolderOpen className="w-3.5 h-3.5 text-[#FF5218]" />
            <span className="truncate max-w-[130px]">{workspace.projectFolder}/</span>
          </div>

          {/* Live Auto-save Indicator */}
          <span
            className="hidden sm:inline-flex items-center gap-1 text-[10px] font-semibold shrink-0"
            title="Toutes tes modifications sont conservées d'une section à l'autre de ce cours"
          >
            {saveStatus === 'saving' ? (
              <span className="text-[#FBBF24] inline-flex items-center gap-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                Sauvegarde…
              </span>
            ) : saveStatus === 'dirty' ? (
              <span className="text-[#FBBF24]">● Modifié</span>
            ) : saveStatus === 'local' ? (
              <span className="text-[#7DD3FC]">● Cache local</span>
            ) : (
              <span className="text-[#34D399] inline-flex items-center gap-1">
                <Check className="w-3 h-3" />
                Synchronisé
              </span>
            )}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isSplit && (
            <div className="hidden md:inline-flex items-center rounded-md bg-[#151822] border border-[#232632] p-0.5">
              <button
                type="button"
                onClick={() => setSplitSubLayout('vertical')}
                title="Éditeur en haut + Aperçu en bas"
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                  splitSubLayout === 'vertical'
                    ? 'bg-[#252A3D] text-white'
                    : 'text-[#8B92A7] hover:text-white'
                }`}
              >
                Split H
              </button>
              <button
                type="button"
                onClick={() => setSplitSubLayout('horizontal')}
                title="Éditeur à gauche + Aperçu à droite"
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                  splitSubLayout === 'horizontal'
                    ? 'bg-[#252A3D] text-white'
                    : 'text-[#8B92A7] hover:text-white'
                }`}
              >
                <Columns2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setSplitSubLayout('code_only')}
                title="Éditeur uniquement"
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                  splitSubLayout === 'code_only'
                    ? 'bg-[#252A3D] text-white'
                    : 'text-[#8B92A7] hover:text-white'
                }`}
              >
                Code
              </button>
              <button
                type="button"
                onClick={() => setSplitSubLayout('preview_only')}
                title="Aperçu uniquement"
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                  splitSubLayout === 'preview_only'
                    ? 'bg-[#252A3D] text-white'
                    : 'text-[#8B92A7] hover:text-white'
                }`}
              >
                Aperçu
              </button>
            </div>
          )}

          {!isSplit && (
            <button
              type="button"
              onClick={() => setLiveAutoReload((v) => !v)}
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 h-7 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                liveAutoReload
                  ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#34D399]'
                  : 'bg-[#151822] border-[#232632] text-[#8B92A7] hover:text-white'
              }`}
            >
              <Radio className={`w-3 h-3 ${liveAutoReload ? 'animate-pulse' : ''}`} />
              <span>Live {liveAutoReload ? 'ON' : 'OFF'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              toggleTailwind();
              setRunNonce((n) => n + 1);
            }}
            className={`hidden xl:inline-flex px-2 h-7 rounded-md text-[11px] font-semibold items-center gap-1 cursor-pointer border transition-colors ${
              workspace.useTailwind
                ? 'bg-[#38BDF8]/15 border-[#38BDF8]/40 text-[#7DD3FC]'
                : 'bg-[#151822] border-[#232632] text-[#8B92A7] hover:text-white'
            }`}
            title="Activer/désactiver Tailwind CSS dans le projet"
          >
            <Sparkles className="w-3 h-3" />
            <span>TW {workspace.useTailwind ? 'ON' : 'OFF'}</span>
          </button>

          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => void handleManualSave()}
            className="h-7 px-2 rounded-md text-[11px] font-semibold text-[#9BA1B7] hover:text-white hover:bg-[#1A1D29] cursor-pointer gap-1"
            title="Sauvegarder maintenant (Ctrl+S)"
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Sauvegarder</span>
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={handleRun}
            className="h-7 px-2.5 rounded-md bg-[#FF5218] hover:bg-[#E0430F] text-white text-[11px] font-bold cursor-pointer gap-1"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Exécuter</span>
          </Button>

          {!isSplit &&
            (isExerciseDone ? (
              <Badge className="bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30 text-[11px] font-bold px-2 h-7 rounded-md">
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
              </Button>
            ))}

          {isSplit ? (
            <>
              <Link
                href={`/cours/${course.slug}/lecons/${currentLesson.id}/exercice`}
                onClick={() => void flushSave()}
                title="Ouvrir l'IDE en plein écran"
                className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[#9BA1B7] hover:text-white hover:bg-[#1A1D29] transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </Link>
              {onCloseSplit && (
                <button
                  type="button"
                  onClick={() => {
                    void flushSave();
                    onCloseSplit();
                  }}
                  title="Fermer le panneau IDE (ton code reste sauvegardé)"
                  className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[#9BA1B7] hover:text-white hover:bg-[#1A1D29] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </>
          ) : (
            <Link
              href={`/cours/${course.slug}/lecons/${currentLesson.id}?ide=1`}
              onClick={() => void flushSave()}
              title="Revenir en mode Split-Screen à côté du cours"
              className="hidden sm:inline-flex items-center gap-1 px-2 h-7 rounded-md bg-[#151822] border border-[#232632] text-[11px] font-semibold text-[#C8CDDC] hover:text-white hover:bg-[#1D2130]"
            >
              <Minimize2 className="w-3 h-3" />
              <span>Split cours</span>
            </Link>
          )}
        </div>
      </header>

      {/* Non-destructive Checkpoint Undo Banner */}
      {workspace.previousSnapshot && (
        <div className="px-3 py-1.5 bg-[#1D2233] border-b border-[#2E3650] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="text-[#C8CDDC] flex items-center gap-1.5 truncate">
            <History className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
            <span className="truncate">
              Point de contrôle appliqué ({workspace.previousSnapshot.label}) — ton code précédent est protégé.
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              if (restorePreviousSnapshot()) {
                setRunNonce((n) => n + 1);
                toast.success('Ton code précédent a été restauré.');
              }
            }}
            className="px-2.5 py-0.5 rounded bg-[#FBBF24] hover:bg-[#F59E0B] text-[#0B0D12] font-extrabold text-[10px] cursor-pointer shrink-0"
          >
            ↺ Restaurer mon code précédent
          </button>
        </div>
      )}

      {/* Mobile Switcher */}
      <div className="flex lg:hidden border-b border-[#1E212E] bg-[#11131B] shrink-0">
        {(
          [
            {
              id: 'panel' as const,
              label: `Fichiers & Extraits (${sectionSnippets.length})`,
            },
            { id: 'code' as const, label: 'Éditeur' },
            { id: 'preview' as const, label: 'Aperçu' },
          ]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setMobilePane(t.id)}
            className={`flex-1 py-2 text-xs font-bold cursor-pointer ${
              mobilePane === t.id
                ? 'text-white border-b-2 border-[#FF5218]'
                : 'text-[#7C8296]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Main Workbench */}
      <div className="flex-1 min-h-0 flex relative">
        {/* Left Activity Rail (Desktop) */}
        <nav
          aria-label="Barre d'outils IDE"
          className="hidden lg:flex w-10 shrink-0 bg-[#0B0D12] border-r border-[#1E212E] flex-col items-center py-2 gap-1.5"
        >
          {(
            [
              {
                id: 'snippets' as const,
                icon: FileCode2,
                label: `Extraits de la section (${sectionSnippets.length})`,
                badgeCount: sectionSnippets.length,
              },
              {
                id: 'explorer' as const,
                icon: FolderOpen,
                label: `Fichiers du projet (${workspace.files.length})`,
                badgeCount: 0,
              },
              {
                id: 'mission' as const,
                icon: Compass,
                label: 'Consignes & Checkpoint',
                badgeCount: 0,
              },
              {
                id: 'ai' as const,
                icon: Sparkles,
                label: 'Coach Code IA',
                badgeCount: 0,
              },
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
                className={`relative w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                  active
                    ? 'text-white bg-[#1A1D29]'
                    : 'text-[#6D7388] hover:text-[#D5D8E3] hover:bg-[#141722]'
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r bg-[#FF5218]" />
                )}
                <Icon className="w-4 h-4" />
                {item.badgeCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-1 rounded-full bg-[#FF5218] text-white text-[9px] font-extrabold flex items-center justify-center">
                    {item.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Collapsible Side Drawer */}
        {(sidebarOpen || mobilePane === 'panel') && (
          <aside
            className={`${
              mobilePane === 'panel'
                ? 'flex w-full'
                : isSplit
                  ? 'hidden lg:flex lg:w-64 xl:w-72'
                  : 'hidden lg:flex lg:w-72 xl:w-80'
            } shrink-0 flex-col bg-[#11131B] border-r border-[#1E212E] min-h-0 select-text`}
          >
            <div className="h-9 px-3 border-b border-[#1E212E] flex items-center justify-between text-[10px] font-extrabold uppercase tracking-widest text-[#8B92A7]">
              <span className="truncate">
                {activityPanel === 'snippets'
                  ? `Codes de la section (${sectionSnippets.length})`
                  : activityPanel === 'explorer'
                    ? `Dossier ${workspace.projectFolder}/`
                    : activityPanel === 'ai'
                      ? 'Coach Code IA'
                      : 'Mission & Rattrapage'}
              </span>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="hidden lg:inline-flex p-1 rounded text-[#6D7388] hover:text-white cursor-pointer"
                title="Masquer le panneau"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Mobile Sub-tabs inside panel */}
            <div className="flex lg:hidden border-b border-[#1E212E] bg-[#0E1017] px-2 py-1.5 gap-1">
              {(
                [
                  { id: 'snippets' as const, label: 'Extraits' },
                  { id: 'explorer' as const, label: 'Fichiers' },
                  { id: 'mission' as const, label: 'Mission' },
                  { id: 'ai' as const, label: 'IA' },
                ]
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setActivityPanel(sub.id)}
                  className={`flex-1 py-1 rounded text-[11px] font-bold cursor-pointer ${
                    activityPanel === sub.id
                      ? 'bg-[#1D2130] text-white'
                      : 'text-[#8B92A7]'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto no-scrollbar p-3 space-y-3.5">
              {/* 1. SECTION SNIPPETS (Non-destructive integration) */}
              {activityPanel === 'snippets' && (
                <div className="space-y-3">
                  <div className="rounded-xl bg-[#161924] border border-[#232632] p-2.5 text-[11px] text-[#B4BCD0] leading-relaxed">
                    Ton code des sections précédentes est <strong className="text-[#34D399]">conservé intact</strong>.
                    Insère ou crée uniquement les briques dont tu as besoin pour cette étape.
                  </div>

                  {sectionSnippets.length === 0 ? (
                    <p className="text-xs text-[#7C8296] italic">
                      Aucun bloc de code détecté dans cette section. Tu peux continuer à coder librement dans ton dossier projet.
                    </p>
                  ) : (
                    sectionSnippets.map((snip) => {
                      const isHighlighted =
                        Boolean(focusedSnippetCode) &&
                        snip.code.trim() === focusedSnippetCode?.trim();
                      const fileExists = workspace.files.some(
                        (f) =>
                          f.path.toLowerCase() ===
                          snip.suggestedFilePath.toLowerCase()
                      );
                      return (
                        <div
                          key={snip.id}
                          className={`rounded-xl border p-2.5 space-y-2 transition-colors ${
                            isHighlighted
                              ? 'border-[#FF5218] bg-[#1A1822]'
                              : 'border-[#25293A] bg-[#151823]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[11px] font-bold text-white truncate">
                                {snip.title}
                              </p>
                              <p className="text-[10px] font-mono text-[#8B92A7]">
                                Cible suggérée :{' '}
                                <span className="text-[#FBBF24]">
                                  {snip.suggestedFilePath}
                                </span>
                              </p>
                            </div>
                            <span className="px-1.5 py-0.5 rounded bg-[#232738] text-[9px] font-mono font-bold uppercase text-[#9BA1B7] shrink-0">
                              {snip.language}
                            </span>
                          </div>

                          <pre className="max-h-28 overflow-auto rounded-lg bg-[#0B0D12] border border-[#1E212E] p-2 text-[10px] font-mono text-[#D5D8E3] leading-relaxed">
                            {snip.code}
                          </pre>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleInsertSnippetAtCursor(snip)}
                              className="flex-1 min-w-[115px] h-7 px-2 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-[10px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              {fileExists ? (
                                <>
                                  <CornerDownLeft className="w-3 h-3" />
                                  <span>Insérer dans le code</span>
                                </>
                              ) : (
                                <>
                                  <FilePlus2 className="w-3 h-3" />
                                  <span>Créer {snip.suggestedFilePath}</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleCopySnippet(snip.code)}
                              title="Copier cet extrait"
                              className="h-7 px-2 rounded-lg bg-[#1E2231] hover:bg-[#282D40] text-[#D5D8E3] text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <ClipboardCopy className="w-3 h-3" />
                              <span>Copier</span>
                            </button>

                            {fileExists && (
                              <button
                                type="button"
                                onClick={() => {
                                  applySnippetCheckpoint(snip);
                                  setRunNonce((n) => n + 1);
                                  toast.info(
                                    `${snip.suggestedFilePath} remplacé (annulable en haut de l'IDE).`
                                  );
                                }}
                                title={`Remplacer tout ${snip.suggestedFilePath} par cet extrait (avec sauvegarde de secours)`}
                                className="w-full h-6 px-2 rounded-md bg-[#191D2B] hover:bg-[#23283B] border border-[#2A3045] text-[#9BA1B7] hover:text-white text-[10px] font-semibold cursor-pointer"
                              >
                                Remplacer {snip.suggestedFilePath} (Checkpoint)
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}

                  {sectionSnippets.length > 0 && (
                    <div className="pt-2 border-t border-[#1E212E]">
                      <button
                        type="button"
                        onClick={() => {
                          applySectionCheckpoint();
                          setRunNonce((n) => n + 1);
                          toast.success(
                            'Projet synchronisé avec le point de contrôle de cette section (annulable en 1 clic).'
                          );
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-[#191D2B] hover:bg-[#23283B] border border-[#2D334A] text-[11px] font-bold text-[#FBBF24] flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Rattraper l&apos;étape complète du cours</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* 2. MULTI-FILE EXPLORER */}
              {activityPanel === 'explorer' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#D5D8E3] min-w-0">
                      <FolderOpen className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" />
                      <span className="font-mono truncate">
                        {workspace.projectFolder}/
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingFile(true);
                        setNewFileName('');
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#1E2231] hover:bg-[#2A3045] text-[10px] font-bold text-white cursor-pointer"
                    >
                      <Plus className="w-3 h-3 text-[#FF5218]" />
                      <span>Fichier</span>
                    </button>
                  </div>

                  {creatingFile && (
                    <form onSubmit={handleCreateFileSubmit} className="space-y-1.5">
                      <input
                        type="text"
                        autoFocus
                        value={newFileName}
                        onChange={(e) => setNewFileName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setCreatingFile(false);
                        }}
                        placeholder="ex: catalogue.html, hero.css, app.js"
                        className="w-full h-8 px-2.5 rounded-lg bg-[#0B0D12] border border-[#FF5218] text-xs font-mono text-white focus:outline-none"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setCreatingFile(false)}
                          className="px-2 py-1 rounded text-[10px] text-[#8B92A7] hover:text-white cursor-pointer"
                        >
                          Annuler
                        </button>
                        <button
                          type="submit"
                          className="px-2.5 py-1 rounded bg-[#FF5218] text-white text-[10px] font-bold cursor-pointer"
                        >
                          Créer
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="space-y-0.5">
                    {workspace.files.map((file) => {
                      const meta = LANG_META[file.language];
                      const isActive = file.path === activeFile.path;
                      const isRootIndex = file.path.toLowerCase() === 'index.html';

                      if (renamingPath === file.path) {
                        return (
                          <form
                            key={file.path}
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleRenameSubmit(file.path);
                            }}
                            className="px-1 py-0.5"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onBlur={() => handleRenameSubmit(file.path)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') setRenamingPath(null);
                              }}
                              className="w-full h-7 px-2 rounded bg-[#0B0D12] border border-[#38BDF8] text-xs font-mono text-white focus:outline-none"
                            />
                          </form>
                        );
                      }

                      return (
                        <div
                          key={file.path}
                          className={`group flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg text-xs font-mono transition-colors ${
                            isActive
                              ? 'bg-[#1D2130] text-white font-semibold'
                              : 'text-[#9BA1B7] hover:bg-[#171A25] hover:text-white'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              selectFile(file.path);
                              setMobilePane('code');
                            }}
                            className="flex-1 flex items-center gap-2 min-w-0 text-left cursor-pointer"
                          >
                            <span
                              className={`text-[10px] font-extrabold w-4 text-center shrink-0 ${meta.color}`}
                            >
                              {meta.badge}
                            </span>
                            <span className="truncate">{file.path}</span>
                          </button>

                          {!isRootIndex && (
                            <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingPath(file.path);
                                  setRenameDraft(file.path);
                                }}
                                title="Renommer"
                                className="p-1 rounded text-[#8B92A7] hover:text-white cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteFile(file.path)}
                                title="Supprimer"
                                className="p-1 rounded text-[#8B92A7] hover:text-red-400 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="rounded-xl bg-[#161924] border border-[#232632] p-2.5 text-[10px] text-[#8B92A7] leading-relaxed">
                    Astuce : Lie tes pages avec{' '}
                    <code className="text-[#FBBF24]">&lt;a href=&quot;catalogue.html&quot;&gt;</code>,{' '}
                    <code className="text-[#38BDF8]">&lt;link href=&quot;style.css&quot;&gt;</code> et{' '}
                    <code className="text-[#34D399]">&lt;script src=&quot;script.js&quot;&gt;</code>.
                    Le Live Server résout tout automatiquement.
                  </div>
                </div>
              )}

              {/* 3. MISSION & CHECKPOINTS */}
              {activityPanel === 'mission' && (
                <div className="space-y-3.5">
                  <div className="rounded-xl bg-[#161924] border border-[#232632] p-3 space-y-1">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#FF8A65]">
                      Section actuelle
                    </p>
                    <p className="text-xs font-bold text-white">
                      {currentLesson.title}
                    </p>
                    {currentLesson.summary && (
                      <p className="text-[11px] text-[#9BA1B7] leading-relaxed">
                        {currentLesson.summary}
                      </p>
                    )}
                  </div>

                  {atelier && (
                    <div className="rounded-xl border border-[#2A2E3F] bg-[#161924] overflow-hidden">
                      <div className="px-3 py-2 bg-[#1D2130] border-b border-[#2A2E3F] flex items-center justify-between gap-2">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#FBBF24] truncate">
                          {atelier.title}
                        </span>
                        {atelier.duration && (
                          <span className="text-[10px] font-mono text-[#9BA1B7] shrink-0">
                            {atelier.duration}
                          </span>
                        )}
                      </div>
                      <div className="p-3 space-y-2.5">
                        {atelier.steps.map((st, idx) => (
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

                  {currentLesson.exercise && (
                    <div className="space-y-2.5">
                      <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#FF5218]">
                        Exercice de la section
                      </p>
                      <div className="text-xs text-[#D5D8E3] leading-relaxed bg-[#161924] p-3 rounded-xl border border-[#232632]">
                        {currentLesson.exercise.prompt}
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
                            language={activeMeta.label}
                            code={currentLesson.exercise.solutionCode}
                          />
                          <Button
                            type="button"
                            size="sm"
                            onClick={handleLoadExerciseSolution}
                            className="w-full h-8 rounded-lg bg-[#1E2231] hover:bg-[#282D40] border border-[#2E344A] text-white text-[11px] font-bold cursor-pointer"
                          >
                            Appliquer dans {activeFile.path}
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 4. AI COACH */}
              {activityPanel === 'ai' && (
                <div className="space-y-3">
                  <div className="rounded-xl bg-gradient-to-br from-[#191D2B] to-[#141724] border border-[#2C3147] p-3.5 space-y-2">
                    <p className="text-xs font-extrabold text-white flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#A78BFA]" />
                      Coach Code sur {activeFile.path}
                    </p>
                    <p className="text-[11px] text-[#9BA1B7] leading-relaxed">
                      Analyse ton fichier actuel dans{' '}
                      <span className="font-mono text-[#FBBF24]">
                        {workspace.projectFolder}/
                      </span>{' '}
                      et donne un indice ciblé sans spoiler la solution.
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
                      <span>Analyser mon code &amp; m&apos;aider</span>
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

        {/* Editor + Live Preview Split Container */}
        <div
          className={`flex-1 min-w-0 min-h-0 flex ${
            isSplit && splitSubLayout === 'vertical'
              ? 'flex-col'
              : 'flex-col lg:flex-row'
          }`}
        >
          {/* CODE EDITOR SECTION */}
          {(!isSplit || splitSubLayout !== 'preview_only') && (
            <section
              className={`${
                mobilePane === 'code' ? 'flex' : 'hidden lg:flex'
              } ${
                isSplit && splitSubLayout === 'vertical'
                  ? 'h-[54%] border-b border-[#1E212E]'
                  : 'flex-1 border-r border-[#1E212E]'
              } min-w-0 min-h-0 flex-col bg-[#0F1117]`}
            >
              {/* Dynamic Multi-file Tabs Bar */}
              <div className="h-9 bg-[#0B0D12] border-b border-[#1E212E] flex items-center justify-between pr-2 overflow-x-auto shrink-0">
                <div className="flex items-center h-full">
                  {workspace.files.map((file) => {
                    const meta = LANG_META[file.language];
                    const isActive = file.path === activeFile.path;
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => selectFile(file.path)}
                        className={`relative h-full px-3 flex items-center gap-1.5 text-xs font-mono border-r border-[#1E212E] transition-colors cursor-pointer shrink-0 ${
                          isActive
                            ? 'bg-[#0F1117] text-white font-semibold'
                            : 'bg-[#0B0D12] text-[#7C8296] hover:text-[#D5D8E3] hover:bg-[#131620]'
                        }`}
                      >
                        {isActive && (
                          <span className="absolute top-0 left-0 right-0 h-[2px] bg-[#FF5218]" />
                        )}
                        <span className={`text-[10px] font-extrabold ${meta.color}`}>
                          {meta.badge}
                        </span>
                        <span>{file.path}</span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      setActivityPanel('explorer');
                      setSidebarOpen(true);
                      setCreatingFile(true);
                      setNewFileName('');
                    }}
                    title="Ajouter un fichier au projet (ex: catalogue.html)"
                    className="h-full px-2.5 flex items-center justify-center text-[#7C8296] hover:text-white hover:bg-[#151822] cursor-pointer shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {!isSplit && (
                  <button
                    type="button"
                    onClick={() => setShowMinimap((v) => !v)}
                    className="hidden xl:inline-flex px-2 py-0.5 rounded text-[10px] font-mono text-[#7C8296] hover:text-white hover:bg-[#1A1D29] cursor-pointer shrink-0"
                  >
                    Minimap {showMinimap ? 'ON' : 'OFF'}
                  </button>
                )}
              </div>

              {/* Breadcrumb */}
              <div className="h-6 px-3 bg-[#0F1117] border-b border-[#1A1D29] flex items-center justify-between text-[10px] font-mono text-[#7C8296] shrink-0">
                <div className="flex items-center gap-1 min-w-0 truncate">
                  <span>{workspace.projectFolder}</span>
                  <ChevronRight className="w-3 h-3 shrink-0" />
                  <span className="text-[#D5D8E3]">{activeFile.path}</span>
                </div>
                {sectionSnippets.length > 0 && !sidebarOpen && (
                  <button
                    type="button"
                    onClick={() => {
                      setActivityPanel('snippets');
                      setSidebarOpen(true);
                    }}
                    className="text-[10px] font-sans font-bold text-[#FF8A65] hover:underline cursor-pointer"
                  >
                    Voir les {sectionSnippets.length} extraits de la section →
                  </button>
                )}
              </div>

              {/* Monaco Editor */}
              <div className="flex-1 min-h-[180px] relative select-text">
                <MonacoEditor
                  height="100%"
                  path={`${workspace.projectFolder}/${activeFile.path}`}
                  language={activeMeta.monacoLang}
                  theme="learnity-antigravity"
                  value={activeFile.content}
                  onChange={(val) => {
                    const res = updateActiveFileContent(val ?? '');
                    if (!res.ok && res.error) {
                      toast.error(res.error);
                    }
                  }}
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
                    editorInstanceRef.current = editor;
                    editor.onDidChangeCursorPosition((ev) => {
                      setCursorPos({
                        line: ev.position.lineNumber,
                        col: ev.position.column,
                      });
                    });
                    editor.addCommand(
                      monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter,
                      () => {
                        handleRun();
                      }
                    );
                    editor.addCommand(
                      monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS,
                      () => {
                        void handleManualSave();
                      }
                    );
                  }}
                  options={{
                    fontSize: isSplit ? 12.5 : 13.5,
                    lineHeight: isSplit ? 20 : 22,
                    fontFamily: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
                    fontLigatures: true,
                    minimap: { enabled: showMinimap },
                    scrollBeyondLastLine: false,
                    wordWrap: 'on',
                    automaticLayout: true,
                    tabSize: 2,
                    padding: { top: 10, bottom: 10 },
                    smoothScrolling: true,
                    cursorBlinking: 'smooth',
                    bracketPairColorization: { enabled: true },
                    renderLineHighlight: 'all',
                  }}
                />
              </div>

              {/* Collapsible Console */}
              <div className="border-t border-[#1E212E] bg-[#0B0D12] shrink-0">
                <div className="h-7 px-3 flex items-center justify-between border-b border-[#1A1D29]">
                  <button
                    type="button"
                    onClick={() => setTerminalOpen((v) => !v)}
                    className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-wider text-[#D5D8E3] cursor-pointer"
                  >
                    <Terminal className="w-3.5 h-3.5 text-[#38BDF8]" />
                    <span>Console</span>
                    {logs.length > 0 && (
                      <span className="px-1.5 rounded-full bg-[#1E2231] text-[#9BA1B7] text-[9px]">
                        {logs.length}
                      </span>
                    )}
                    {errorCount > 0 && (
                      <span className="px-1.5 rounded-full bg-red-500/20 text-red-400 text-[9px]">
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
                  <div className="h-24 overflow-y-auto px-3 py-1.5 font-mono text-[11px] space-y-1 select-text">
                    {logs.length === 0 ? (
                      <p className="text-[#565C73]">
                        $ live-server ready · {workspace.projectFolder}/ (les console.log s&apos;affichent ici)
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
          )}

          {/* LIVE PREVIEW BROWSER SECTION */}
          {(!isSplit || splitSubLayout !== 'code_only') && (
            <section
              className={`${
                mobilePane === 'preview' ? 'flex w-full' : 'hidden lg:flex'
              } ${
                isSplit && splitSubLayout === 'vertical'
                  ? 'flex-1'
                  : isSplit && splitSubLayout === 'preview_only'
                    ? 'flex-1'
                    : 'lg:w-[42%] xl:w-[42%]'
              } shrink-0 flex-col bg-[#0B0D12] min-h-0`}
            >
              {/* Address Bar with Multi-page HTML Selector */}
              <div className="h-8 px-2.5 border-b border-[#1E212E] flex items-center justify-between gap-2 bg-[#11131B] shrink-0">
                <div className="flex items-center gap-1.5 flex-1 min-w-0 bg-[#0B0D12] border border-[#232632] rounded-md px-2 h-6 text-[11px] font-mono text-[#9BA1B7]">
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      liveAutoReload ? 'bg-[#34D399]' : 'bg-[#6D7388]'
                    }`}
                  />
                  <span className="text-[#6D7388] hidden sm:inline">127.0.0.1:5500/</span>
                  {htmlFiles.length > 1 ? (
                    <select
                      value={workspace.previewEntryPath}
                      onChange={(e) => {
                        setPreviewEntryPath(e.target.value);
                        setRunNonce((n) => n + 1);
                      }}
                      aria-label="Page HTML affichée dans l'aperçu"
                      className="bg-transparent text-[#E6E8F0] font-semibold focus:outline-none cursor-pointer truncate flex-1"
                    >
                      {htmlFiles.map((hf) => (
                        <option
                          key={hf.path}
                          value={hf.path}
                          className="bg-[#11131B] text-white"
                        >
                          {hf.path}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="truncate text-[#E6E8F0]">
                      {workspace.previewEntryPath}
                    </span>
                  )}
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

              <div className="flex-1 min-h-[180px] p-2.5 flex items-stretch justify-center overflow-auto bg-[#0F1117]">
                <iframe
                  key={`${workspace.previewEntryPath}-${runNonce}`}
                  title="Aperçu Live Server"
                  sandbox="allow-scripts"
                  srcDoc={srcDoc}
                  className={`bg-white border border-[#232632] rounded-xl shadow-lg transition-all ${
                    viewportMode === 'mobile'
                      ? 'w-[390px] max-w-full h-full'
                      : 'w-full h-full'
                  }`}
                />
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Status Bar */}
      <footer className="hidden lg:flex h-6 shrink-0 bg-[#11131B] border-t border-[#1E212E] px-3 items-center justify-between text-[10px] font-mono text-[#8B92A7]">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1 text-[#C084FC] font-semibold">
            <GitBranch className="w-3 h-3" />
            fil-rouge
          </span>
          <span className="inline-flex items-center gap-1 text-[#34D399]">
            <Zap className="w-3 h-3" />
            {workspace.files.length} fichier{workspace.files.length > 1 ? 's' : ''} dans{' '}
            {workspace.projectFolder}/
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span>
            Ln {cursorPos.line}, Col {cursorPos.col}
          </span>
          <span className="text-[#E6E8F0] font-semibold">{activeMeta.label}</span>
          {state && (
            <span className="text-[#FF8A65] font-bold">
              {state.totalXp.toLocaleString('fr-FR')} XP
            </span>
          )}
        </div>
      </footer>
    </div>
  );
}
