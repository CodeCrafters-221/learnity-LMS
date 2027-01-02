'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Code2,
  Columns2,
  Copy,
  Eye,
  Maximize2,
  Minimize2,
  Monitor,
  RotateCw,
  ShieldCheck,
  Smartphone,
  Tablet,
  UploadCloud,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from 'cn';
import type { ProjectSubmission } from '@/lib/core/lab-types';
import { buildSandboxedSrcDoc } from '@/lib/core/preview-sandbox';
import { highlightCode } from '@/lib/highlighter';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';

type ViewportMode = 'desktop' | 'tablet' | 'mobile';
type ViewMode = 'preview' | 'split' | 'code';
type CodeTabKey = 'html' | 'css' | 'js' | 'ts';

const VIEWPORT_CONFIG: Record<
  ViewportMode,
  { label: string; widthLabel: string; frameClass: string }
> = {
  desktop: {
    label: 'Desktop',
    widthLabel: '100%',
    frameClass: 'w-full h-full',
  },
  tablet: {
    label: 'Tablette',
    widthLabel: '768px',
    frameClass:
      'w-[768px] max-w-full h-full rounded-xl border border-border shadow-xl overflow-hidden',
  },
  mobile: {
    label: 'Mobile',
    widthLabel: '375px',
    frameClass:
      'w-[375px] max-w-full h-full rounded-[22px] border border-border shadow-xl overflow-hidden',
  },
};

const CODE_TABS: Array<{ key: CodeTabKey; filename: string; lang: string }> = [
  { key: 'html', filename: 'index.html', lang: 'HTML' },
  { key: 'css', filename: 'styles.css', lang: 'CSS' },
  { key: 'js', filename: 'script.js', lang: 'JS' },
  { key: 'ts', filename: 'script.ts', lang: 'TS' },
];

function formatFrenchDate(iso?: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

interface ProjectPreviewDialogProps {
  project: ProjectSubmission | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPublish?: (project: ProjectSubmission) => void;
  publishing?: boolean;
  hideIdeLink?: boolean;
}

export function ProjectPreviewDialog({
  project,
  open,
  onOpenChange,
  onPublish,
  publishing = false,
  hideIdeLink = false,
}: ProjectPreviewDialogProps) {
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [viewMode, setViewMode] = useState<ViewMode>('preview');
  const [activeTab, setActiveTab] = useState<CodeTabKey>('html');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [isReloading, setIsReloading] = useState(false);
  const [copiedTab, setCopiedTab] = useState<CodeTabKey | null>(null);
  const [highlightedLines, setHighlightedLines] = useState<ReactNode[][] | null>(
    null
  );

  // Reset transient state when switching projects or closing
  useEffect(() => {
    if (!open) {
      setIsFullscreen(false);
      setViewMode('preview');
      setViewport('desktop');
      setActiveTab('html');
      setCopiedTab(null);
      return;
    }
    setReloadKey((k) => k + 1);
  }, [open, project?.id]);

  const srcDoc = useMemo(
    () => (project ? buildSandboxedSrcDoc(project.files) : ''),
    [project]
  );

  const visibleCodeTabs = useMemo(() => {
    if (!project) return CODE_TABS.slice(0, 3);
    const hasTs = Boolean(project.files.ts?.trim());
    return hasTs ? CODE_TABS : CODE_TABS.slice(0, 3);
  }, [project]);

  const activeCode = project?.files[activeTab] ?? '';
  const codeLines = useMemo(
    () => (activeCode ? activeCode.split('\n') : []),
    [activeCode]
  );

  const handleReload = () => {
    setReloadKey((k) => k + 1);
    setIsReloading(true);
    window.setTimeout(() => setIsReloading(false), 380);
  };

  const handleCopyCode = async () => {
    if (!activeCode.trim()) return;
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopiedTab(activeTab);
      toast.success('Code copié dans le presse-papiers.');
      window.setTimeout(() => setCopiedTab(null), 1800);
    } catch {
      toast.error('Impossible de copier le code.');
    }
  };

  const publishedDate = formatFrenchDate(project?.publishedAt ?? project?.updatedAt);
  const allTestsPassed =
    Boolean(project) &&
    (project?.totalTests ?? 0) > 0 &&
    (project?.testsPassed ?? 0) >= (project?.totalTests ?? 0);

  const showPreview = viewMode === 'preview' || viewMode === 'split';
  const showCode = viewMode === 'code' || viewMode === 'split';

  useEffect(() => {
    let cancelled = false;
    if (!open || !showCode || !activeCode.trim()) {
      setHighlightedLines(null);
      return;
    }

    highlightCode(activeCode, activeTab)
      .then((lines) => {
        if (!cancelled) {
          setHighlightedLines(lines);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHighlightedLines(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, showCode, activeCode, activeTab]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          'p-0 gap-0 overflow-hidden flex flex-col border-border bg-card text-foreground shadow-2xl transition-[width,height,max-width,border-radius] duration-200',
          isFullscreen
            ? 'w-screen max-w-none sm:max-w-none h-dvh max-h-dvh rounded-none border-0'
            : 'w-[95vw] max-w-[95vw] sm:max-w-6xl h-[88dvh] max-h-[88dvh] rounded-2xl border'
        )}
      >
        {/* Top Studio Toolbar */}
        <header className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-border bg-card">
          {/* Left: Window Dots + Title */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="hidden sm:flex items-center gap-1.5 shrink-0" aria-hidden="true">
              <span className="size-2.5 rounded-full bg-[#FF5F56]/85" />
              <span className="size-2.5 rounded-full bg-[#FFBD2E]/85" />
              <span className="size-2.5 rounded-full bg-[#27C93F]/85" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <DialogTitle className="text-sm font-extrabold text-foreground truncate">
                  {project?.title ?? 'Aperçu du projet'}
                </DialogTitle>
                <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted border border-border text-[10px] font-bold text-muted-foreground shrink-0">
                  <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  Sandbox isolée
                </span>
              </div>
              <DialogDescription className="sr-only">
                Aperçu interactif et code source du projet {project?.title}
              </DialogDescription>
            </div>
          </div>

          {/* Center: Mode Switcher + Responsive Viewport Controls */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* View Mode Toggle */}
            <div
              role="group"
              aria-label="Mode d'affichage"
              className="inline-flex items-center rounded-lg border border-border bg-muted/70 p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer',
                  viewMode === 'preview'
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Eye className="w-3.5 h-3.5" />
                Aperçu
              </button>
              <button
                type="button"
                onClick={() => setViewMode('split')}
                className={cn(
                  'hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer',
                  viewMode === 'split'
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Columns2 className="w-3.5 h-3.5" />
                Split
              </button>
              <button
                type="button"
                onClick={() => setViewMode('code')}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer',
                  viewMode === 'code'
                    ? 'bg-card text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Code2 className="w-3.5 h-3.5" />
                Code
              </button>
            </div>

            {/* Responsive Viewport Switcher (visible when preview is active) */}
            {showPreview && (
              <div
                role="group"
                aria-label="Taille d'écran"
                className="hidden sm:inline-flex items-center rounded-lg border border-border bg-muted/70 p-0.5"
              >
                {(
                  [
                    { id: 'desktop', icon: Monitor, label: 'Desktop (100%)' },
                    { id: 'tablet', icon: Tablet, label: 'Tablette (768px)' },
                    { id: 'mobile', icon: Smartphone, label: 'Mobile (375px)' },
                  ] as const
                ).map(({ id, icon: Icon, label }) => (
                  <button
                    key={id}
                    type="button"
                    title={label}
                    aria-label={label}
                    aria-pressed={viewport === id}
                    onClick={() => setViewport(id)}
                    className={cn(
                      'inline-flex items-center justify-center size-7 rounded-md transition-colors cursor-pointer',
                      viewport === id
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right: Actions */}
          <div className="flex items-center gap-1 shrink-0">
            {showPreview && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={handleReload}
                title="Recharger l'aperçu"
                aria-label="Recharger l'aperçu"
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <RotateCw
                  className={cn('w-3.5 h-3.5', isReloading && 'animate-spin')}
                />
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setIsFullscreen((f) => !f)}
              title={isFullscreen ? 'Quitter le plein écran' : 'Plein écran'}
              aria-label={isFullscreen ? 'Quitter le plein écran' : 'Plein écran'}
              className="text-muted-foreground hover:text-foreground cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </Button>
            <DialogClose
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Fermer l'aperçu"
                  className="text-muted-foreground hover:text-foreground cursor-pointer"
                />
              }
            >
              <X className="w-4 h-4" />
            </DialogClose>
          </div>
        </header>

        {/* Main Workspace Stage */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden bg-background">
          {/* Preview Pane */}
          {showPreview && project && (
            <div
              className={cn(
                'flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden',
                showCode && 'lg:border-r border-border'
              )}
            >
              {/* Browser Address Sub-bar */}
              <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-1.5 border-b border-border bg-muted/40 text-[11px] text-muted-foreground">
                <div className="flex items-center gap-1.5 min-w-0 font-mono">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">
                    learnity.preview/{project.projectSlug}
                  </span>
                </div>
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider shrink-0">
                  {VIEWPORT_CONFIG[viewport].label} · {VIEWPORT_CONFIG[viewport].widthLabel}
                </span>
              </div>

              {/* Viewport Canvas */}
              <div
                className={cn(
                  'flex-1 min-h-0 flex justify-center overflow-auto bg-muted/50',
                  viewport === 'desktop' ? 'p-0' : 'p-4 sm:p-6'
                )}
              >
                <div
                  className={cn(
                    'transition-[width] duration-300 ease-out bg-white shrink-0',
                    VIEWPORT_CONFIG[viewport].frameClass
                  )}
                >
                  <iframe
                    key={`${project.id}-${reloadKey}`}
                    title={`Aperçu projet ${project.title}`}
                    sandbox="allow-scripts"
                    srcDoc={srcDoc}
                    className="w-full h-full bg-white border-0 block"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Code Inspector Pane */}
          {showCode && project && (
            <div
              className={cn(
                'min-w-0 min-h-0 flex flex-col bg-card overflow-hidden',
                viewMode === 'split' ? 'lg:w-[44%] xl:w-[42%] shrink-0' : 'flex-1'
              )}
            >
              {/* File Tabs Header */}
              <div className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-border bg-muted/40">
                <div className="flex items-center gap-1 overflow-x-auto">
                  {visibleCodeTabs.map((tab) => {
                    const content = project.files[tab.key] ?? '';
                    const isEmpty = !content.trim();
                    const isActive = activeTab === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setActiveTab(tab.key)}
                        className={cn(
                          'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono font-semibold transition-colors cursor-pointer shrink-0',
                          isActive
                            ? 'bg-card text-foreground border border-border shadow-2xs'
                            : 'text-muted-foreground hover:text-foreground border border-transparent',
                          isEmpty && !isActive && 'opacity-55'
                        )}
                      >
                        <span>{tab.filename}</span>
                      </button>
                    );
                  })}
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!activeCode.trim()}
                  onClick={() => void handleCopyCode()}
                  className="h-7 px-2.5 rounded-md text-[11px] font-bold text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
                >
                  {copiedTab === activeTab ? (
                    <>
                      <Check className="w-3.5 h-3.5 mr-1 text-emerald-600 dark:text-emerald-400" />
                      Copié
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 mr-1" />
                      Copier
                    </>
                  )}
                </Button>
              </div>

              {/* Read-only Code Body */}
              <div className="flex-1 min-h-0 overflow-auto bg-background/60 p-3 sm:p-4">
                {activeCode.trim() ? (
                  <pre className="font-mono text-xs leading-6 text-foreground m-0">
                    <code>
                      {codeLines.map((line, index) => {
                        const shikiLine = highlightedLines?.[index];
                        return (
                          <div key={index} className="flex gap-4">
                            <span
                              aria-hidden="true"
                              className="w-8 shrink-0 select-none text-right text-muted-foreground/50 tabular-nums"
                            >
                              {index + 1}
                            </span>
                            <span className="whitespace-pre">
                              {shikiLine && shikiLine.length > 0
                                ? shikiLine
                                : line || ' '}
                            </span>
                          </div>
                        );
                      })}
                    </code>
                  </pre>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                    Aucun code dans ce fichier.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Contextual Project Footer */}
        {project && (
          <footer className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-t border-border bg-card">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                {project.totalTests > 0 && (
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-bold tabular-nums border',
                      allTestsPassed
                        ? 'bg-success-subtle text-success-foreground border-success-border'
                        : 'bg-muted text-muted-foreground border-border'
                    )}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    {project.testsPassed}/{project.totalTests} tests
                  </span>
                )}
                {project.skills.slice(0, 4).map((skill) => (
                  <span
                    key={skill}
                    className="px-2 py-0.5 rounded-md bg-muted border border-border text-[11px] font-semibold text-foreground"
                  >
                    {skill}
                  </span>
                ))}
                {project.skills.length > 4 && (
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    +{project.skills.length - 4}
                  </span>
                )}
                {publishedDate && (
                  <span className="text-[11px] text-muted-foreground hidden md:inline">
                    · {project.publishedToPortfolio ? 'Publié' : 'Mis à jour'} le {publishedDate}
                  </span>
                )}
              </div>
              {project.summary && (
                <p
                  title={project.summary}
                  className="text-xs text-muted-foreground truncate max-w-2xl"
                >
                  {project.summary}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!project.publishedToPortfolio && onPublish && (
                <Button
                  type="button"
                  disabled={publishing}
                  onClick={() => onPublish(project)}
                  className="h-8 px-3 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
                >
                  <UploadCloud className="w-3.5 h-3.5 mr-1.5" />
                  {publishing ? 'Publication...' : 'Publier sur mon portfolio'}
                </Button>
              )}
              {!hideIdeLink && (
                <Button
                  nativeButton={false}
                  variant="outline"
                  render={
                    <Link
                      href={`/projets/${project.projectSlug}`}
                      className="h-8 px-3 rounded-lg border-border bg-card text-xs font-bold text-foreground hover:text-[#FF5218] inline-flex items-center gap-1.5"
                    />
                  }
                >
                  Ouvrir dans l’IDE
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>
          </footer>
        )}
      </DialogContent>
    </Dialog>
  );
}
