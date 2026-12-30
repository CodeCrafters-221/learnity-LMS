'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useMutation } from 'convex/react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  FileJson,
  Flame,
  FolderGit2,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { LabAutomationModal } from '@/components/admin/pratique/LabAutomationModal';
import { AdminShell } from '@/components/layout/AdminShell';
import { useAppState } from '@/components/providers/AppProvider';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import {
  computeLabCatalogKpis,
  getLabItemHealth,
  type LabCatalogItem,
  type LabItemKind,
} from '@/lib/core/lab-health';
import type { LabUpsertPayload } from '@/lib/core/lab-import';
import type {
  CodingChallenge,
  CodingExercise,
  GuidedProject,
} from '@/lib/core/lab-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

type ViewMode = 'grid' | 'table';
type QuickFilter = 'all' | 'published' | 'draft' | 'no_tests' | 'no_course' | 'with_audio';
type KindFilter = 'all' | LabItemKind;

const VIEW_STORAGE_KEY = 'learnity_admin_pratique_view';
const viewListeners = new Set<() => void>();

function subscribeViewMode(callback: () => void) {
  viewListeners.add(callback);
  const onStorage = (e: StorageEvent) => {
    if (e.key === VIEW_STORAGE_KEY) callback();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    viewListeners.delete(callback);
    window.removeEventListener('storage', onStorage);
  };
}
function getViewModeSnapshot(): ViewMode {
  try {
    return window.localStorage.getItem(VIEW_STORAGE_KEY) === 'table' ? 'table' : 'grid';
  } catch {
    return 'grid';
  }
}
function getViewModeServerSnapshot(): ViewMode {
  return 'grid';
}

interface ConvexHandlers {
  upsertExercise?: (args: Omit<CodingExercise, 'id'>) => Promise<unknown>;
  deleteExercise?: (args: { slug: string }) => Promise<unknown>;
  upsertChallenge?: (args: Omit<CodingChallenge, 'id'>) => Promise<unknown>;
  deleteChallenge?: (args: { slug: string }) => Promise<unknown>;
  upsertProject?: (args: Omit<GuidedProject, 'id'>) => Promise<unknown>;
  deleteProject?: (args: { slug: string }) => Promise<unknown>;
}

export default function AdminPratiquePage() {
  if (isConvexAuthConfigured()) {
    return <AdminPratiqueConvex />;
  }
  return <AdminPratiqueInner handlers={{}} />;
}

function AdminPratiqueConvex() {
  const upsertExercise = useMutation(api.codingExercises.upsertExercise);
  const deleteExercise = useMutation(api.codingExercises.deleteExercise);
  const upsertChallenge = useMutation(api.codingChallenges.upsertChallenge);
  const deleteChallenge = useMutation(api.codingChallenges.deleteChallenge);
  const upsertProject = useMutation(api.projects.upsertGuidedProject);
  const deleteProject = useMutation(api.projects.deleteProject);

  return (
    <AdminPratiqueInner
      handlers={{
        upsertExercise: (args) => upsertExercise(args),
        deleteExercise: (args) => deleteExercise(args),
        upsertChallenge: (args) => upsertChallenge(args),
        deleteChallenge: (args) => deleteChallenge(args),
        upsertProject: (args) => upsertProject(args),
        deleteProject: (args) => deleteProject(args),
      }}
    />
  );
}

function AdminPratiqueInner({ handlers }: { handlers: ConvexHandlers }) {
  const { state, setStateDirect } = useAppState();
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [search, setSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<LabCatalogItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [automationOpen, setAutomationOpen] = useState(false);
  const [automationTab, setAutomationTab] = useState<'ai' | 'json'>('ai');

  const viewMode = useSyncExternalStore(
    subscribeViewMode,
    getViewModeSnapshot,
    getViewModeServerSnapshot
  );

  const setViewMode = (next: ViewMode) => {
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    viewListeners.forEach((cb) => cb());
  };

  const allCourses = useMemo(
    () => [...(state?.courses ?? []), ...(state?.renforcementCourses ?? [])],
    [state?.courses, state?.renforcementCourses]
  );
  const courseBySlug = useMemo(
    () => new Map(allCourses.map((c) => [c.slug, c])),
    [allCourses]
  );

  const allItems = useMemo<LabCatalogItem[]>(() => {
    const exercises: LabCatalogItem[] = (state?.codingExercises ?? []).map((data) => ({
      kind: 'exercise',
      data,
    }));
    const challenges: LabCatalogItem[] = (state?.codingChallenges ?? []).map((data) => ({
      kind: 'challenge',
      data,
    }));
    const projects: LabCatalogItem[] = (state?.guidedProjects ?? []).map((data) => ({
      kind: 'project',
      data,
    }));
    return [...exercises, ...challenges, ...projects];
  }, [state?.codingExercises, state?.codingChallenges, state?.guidedProjects]);

  const kpis = useMemo(
    () => computeLabCatalogKpis(allItems, state?.exerciseSubmissions ?? []),
    [allItems, state?.exerciseSubmissions]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
      const health = getLabItemHealth(item);
      if (quickFilter === 'published' && !item.data.isPublished) return false;
      if (quickFilter === 'draft' && item.data.isPublished) return false;
      if (quickFilter === 'no_tests' && health.hasTests) return false;
      if (quickFilter === 'no_course' && health.hasLinkedCourse) return false;
      if (quickFilter === 'with_audio' && !health.hasAudio) return false;

      if (!q) return true;
      const courseTitle =
        item.kind !== 'challenge' && item.data.courseSlug
          ? (courseBySlug.get(item.data.courseSlug)?.title ?? '')
          : '';
      return `${item.data.title} ${item.data.slug} ${item.data.description} ${courseTitle}`
        .toLowerCase()
        .includes(q);
    });
  }, [allItems, kindFilter, quickFilter, search, courseBySlug]);

  const persistUpsert = async (
    item: LabCatalogItem,
    override: Partial<CodingExercise & CodingChallenge & GuidedProject>,
    originalSlug?: string
  ) => {
    if (item.kind === 'exercise') {
      const { id: _ignored, ...rest } = item.data;
      void _ignored;
      const payload: Omit<CodingExercise, 'id'> = {
        ...rest,
        ...override,
      } as Omit<CodingExercise, 'id'>;
      if (handlers.upsertExercise) await handlers.upsertExercise(payload);
      return { action: 'upsert_coding_exercise', originalSlug, ...payload };
    }
    if (item.kind === 'challenge') {
      const { id: _ignored, ...rest } = item.data;
      void _ignored;
      const payload: Omit<CodingChallenge, 'id'> = {
        ...rest,
        ...override,
      } as Omit<CodingChallenge, 'id'>;
      if (handlers.upsertChallenge) await handlers.upsertChallenge(payload);
      return { action: 'upsert_coding_challenge', originalSlug, ...payload };
    }
    const { id: _ignored, ...rest } = item.data;
    void _ignored;
    const payload: Omit<GuidedProject, 'id'> = {
      ...rest,
      ...override,
    } as Omit<GuidedProject, 'id'>;
    if (handlers.upsertProject) await handlers.upsertProject(payload);
    return { action: 'upsert_guided_project', originalSlug, ...payload };
  };

  const handleTogglePublish = async (item: LabCatalogItem) => {
    try {
      const nextPublished = !item.data.isPublished;
      const apiPayload = await persistUpsert(
        item,
        { isPublished: nextPublished },
        item.data.slug
      );
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? 'Action impossible.');
        return;
      }
      if (data.state) setStateDirect(data.state);
      toast.success(nextPublished ? 'Contenu publié.' : 'Repassé en brouillon.');
    } catch {
      toast.error('Impossible de changer le statut.');
    }
  };

  const handleDuplicate = async (item: LabCatalogItem) => {
    try {
      const newSlug = `${item.data.slug}-copie-${Date.now().toString(36).slice(-3)}`;
      const apiPayload = await persistUpsert(item, {
        slug: newSlug,
        title: `${item.data.title} (copie)`,
        isPublished: false,
      });
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? 'Duplication impossible.');
        return;
      }
      if (data.state) setStateDirect(data.state);
      toast.success('Copie créée en brouillon.');
    } catch {
      toast.error('Erreur lors de la duplication.');
    }
  };

  const handleSaveAutomatedDrafts = async (drafts: LabUpsertPayload[]) => {
    let savedCount = 0;
    let firstSlug: string | undefined;
    let firstKind: LabItemKind | undefined;
    let latestState = null;

    for (const draft of drafts) {
      let apiPayload: Record<string, unknown>;
      if (draft.kind === 'exercise') {
        if (handlers.upsertExercise) await handlers.upsertExercise(draft.data);
        apiPayload = { action: 'upsert_coding_exercise', ...draft.data };
      } else if (draft.kind === 'challenge') {
        if (handlers.upsertChallenge) await handlers.upsertChallenge(draft.data);
        apiPayload = { action: 'upsert_coding_challenge', ...draft.data };
      } else {
        if (handlers.upsertProject) await handlers.upsertProject(draft.data);
        apiPayload = { action: 'upsert_guided_project', ...draft.data };
      }

      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(apiPayload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? `Échec sur « ${draft.data.title} ».`);
        continue;
      }
      if (data.state) latestState = data.state;
      if (!firstSlug) {
        firstSlug = draft.data.slug;
        firstKind = draft.kind;
      }
      savedCount += 1;
    }

    if (latestState) setStateDirect(latestState);
    return { savedCount, firstSlug, firstKind };
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const actionMap: Record<LabItemKind, string> = {
        exercise: 'delete_coding_exercise',
        challenge: 'delete_coding_challenge',
        project: 'delete_guided_project',
      };
      if (deleteTarget.kind === 'exercise' && handlers.deleteExercise) {
        await handlers.deleteExercise({ slug: deleteTarget.data.slug });
      } else if (deleteTarget.kind === 'challenge' && handlers.deleteChallenge) {
        await handlers.deleteChallenge({ slug: deleteTarget.data.slug });
      } else if (deleteTarget.kind === 'project' && handlers.deleteProject) {
        await handlers.deleteProject({ slug: deleteTarget.data.slug });
      }
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: actionMap[deleteTarget.kind],
          slug: deleteTarget.data.slug,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? 'Suppression impossible.');
        return;
      }
      if (data.state) setStateDirect(data.state);
      toast.success(`« ${deleteTarget.data.title} » supprimé.`);
      setDeleteTarget(null);
    } catch {
      toast.error('Erreur lors de la suppression.');
    } finally {
      setDeleting(false);
    }
  };

  const kindLabel = (k: LabItemKind) =>
    k === 'exercise' ? 'Exercice' : k === 'challenge' ? 'Défi' : 'Projet';

  const learnerHref = (item: LabCatalogItem) =>
    item.kind === 'project'
      ? `/projets/${item.data.slug}`
      : `/pratique/${item.data.slug}`;

  const studioHref = (item: LabCatalogItem) =>
    `/admin/pratique/${item.kind}/${item.data.slug}`;

  const newHref =
    kindFilter === 'challenge'
      ? '/admin/pratique/nouveau?kind=challenge'
      : kindFilter === 'project'
        ? '/admin/pratique/nouveau?kind=project'
        : '/admin/pratique/nouveau?kind=exercise';

  return (
    <AdminShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Pratique, Défis &amp; Projets
            </h1>
            <p className="text-sm text-muted-foreground">
              Édite tes exercices dans le Studio plein écran façon Scrimba avec étapes, audio et certification Red/Green.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              onClick={() => {
                setAutomationTab('ai');
                setAutomationOpen(true);
              }}
              className="h-9 px-3.5 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#FF5218]" />
              Générer IA
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setAutomationTab('json');
                setAutomationOpen(true);
              }}
              className="h-9 px-3 rounded-xl bg-white hover:bg-background border border-border hover:border-[#141413] text-foreground text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5 text-muted-foreground" />
              Importer JSON
            </Button>
            <Button
              nativeButton={false}
              variant="outline"
              render={
                <Link
                  href="/admin/pratique/nouveau?kind=challenge"
                  className="h-9 px-3 rounded-xl bg-white hover:bg-background border border-border hover:border-[#141413] text-foreground hover:text-foreground text-xs font-bold inline-flex items-center gap-1.5"
                />
              }
            >
              <Flame className="w-3.5 h-3.5 text-[#FF5218]" />
              Nouveau défi
            </Button>
            <Button
              nativeButton={false}
              variant="outline"
              render={
                <Link
                  href="/admin/pratique/nouveau?kind=project"
                  className="h-9 px-3 rounded-xl bg-white hover:bg-background border border-border hover:border-[#141413] text-foreground hover:text-foreground text-xs font-bold inline-flex items-center gap-1.5"
                />
              }
            >
              <FolderGit2 className="w-3.5 h-3.5 text-[#FF5218]" />
              Nouveau projet
            </Button>
            <Button
              nativeButton={false}
              render={
                <Link
                  href={newHref}
                  className="h-9 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold inline-flex items-center gap-1.5"
                />
              }
            >
              <Plus className="w-4 h-4" />
              Nouvel exercice
            </Button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
            <CardContent className="p-4 space-y-1">
              <p className="text-[11px] font-semibold text-muted-foreground">Catalogue</p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums">
                {kpis.published}
                <span className="text-xs font-semibold text-muted-foreground ml-1.5">
                  publié{kpis.published > 1 ? 's' : ''} · {kpis.drafts} brouillon{kpis.drafts > 1 ? 's' : ''}
                </span>
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
            <CardContent className="p-4 space-y-1">
              <p className="text-[11px] font-semibold text-muted-foreground">Étapes Scrimba &amp; Audio</p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums">
                {kpis.withScrimSteps}
                <span className="text-xs font-semibold text-muted-foreground ml-1.5">
                  ({kpis.withAudio} audio)
                </span>
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
            <CardContent className="p-4 space-y-1">
              <p className="text-[11px] font-semibold text-muted-foreground">Sans tests automatisés</p>
              <p
                className={`text-2xl font-extrabold tabular-nums ${
                  kpis.missingTests > 0 ? 'text-amber-600' : 'text-emerald-600'
                }`}
              >
                {kpis.missingTests}
                <span className="text-xs font-semibold text-muted-foreground ml-1.5">
                  à compléter
                </span>
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
            <CardContent className="p-4 space-y-1">
              <p className="text-[11px] font-semibold text-muted-foreground">Taux de réussite</p>
              <p className="text-2xl font-extrabold text-foreground tabular-nums">
                {kpis.avgPassRate !== null ? `${kpis.avgPassRate} %` : '—'}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Filters & View toggle */}
        <div className="space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <Tabs
              value={kindFilter}
              onValueChange={(v) => {
                if (v === 'all' || v === 'exercise' || v === 'challenge' || v === 'project') {
                  setKindFilter(v);
                }
              }}
            >
              <TabsList className="inline-flex !h-10 items-center gap-1 p-1 rounded-xl bg-muted">
                <TabsTrigger value="all" className="px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer">
                  Tous ({allItems.length})
                </TabsTrigger>
                <TabsTrigger value="exercise" className="px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer">
                  <Code2 className="w-3.5 h-3.5 mr-1" />
                  Exercices ({state?.codingExercises?.length ?? 0})
                </TabsTrigger>
                <TabsTrigger value="challenge" className="px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer">
                  <Flame className="w-3.5 h-3.5 mr-1" />
                  Défis ({state?.codingChallenges?.length ?? 0})
                </TabsTrigger>
                <TabsTrigger value="project" className="px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer">
                  <FolderGit2 className="w-3.5 h-3.5 mr-1" />
                  Projets ({state?.guidedProjects?.length ?? 0})
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-72">
                <Search className="w-3.5 h-3.5 text-[#8A867E] absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher par titre, slug, cours..."
                  className="h-9 pl-8 rounded-xl bg-white border-border text-xs"
                />
              </div>
              <div className="inline-flex p-1 rounded-xl bg-muted">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`w-8 h-7 rounded-lg inline-flex items-center justify-center cursor-pointer ${
                    viewMode === 'grid' ? 'bg-white text-foreground shadow-xs' : 'text-muted-foreground'
                  }`}
                  aria-label="Vue grille"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`w-8 h-7 rounded-lg inline-flex items-center justify-center cursor-pointer ${
                    viewMode === 'table' ? 'bg-white text-foreground shadow-xs' : 'text-muted-foreground'
                  }`}
                  aria-label="Vue tableau"
                >
                  <List className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Tous' },
                { id: 'published', label: 'Publiés' },
                { id: 'draft', label: 'Brouillons' },
                { id: 'no_tests', label: 'Sans tests' },
                { id: 'no_course', label: 'Sans cours lié' },
                { id: 'with_audio', label: 'Avec audio' },
              ] as { id: QuickFilter; label: string }[]
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setQuickFilter(chip.id)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                  quickFilter === chip.id
                    ? 'bg-[#141413] text-white border-[#141413]'
                    : 'bg-white text-muted-foreground border-border hover:border-[#141413]'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        {/* Grid View */}
        {viewMode === 'grid' && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredItems.map((item) => {
              const health = getLabItemHealth(item);
              const linkedCourse =
                item.kind !== 'challenge' && item.data.courseSlug
                  ? courseBySlug.get(item.data.courseSlug)
                  : undefined;

              return (
                <Card
                  key={`${item.kind}:${item.data.slug}`}
                  className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none hover:border-[#D0CBC2] transition-colors"
                >
                  <CardContent className="p-4 flex flex-col justify-between h-full gap-3.5">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-bold uppercase text-muted-foreground">
                          {kindLabel(item.kind)} · {item.data.difficulty}
                        </span>
                        <div className="flex items-center gap-1">
                          <Badge
                            className={`text-[10px] font-bold border-0 h-auto py-0.5 px-2 ${
                              health.ready
                                ? 'bg-[#EAF7EF] text-[#1D9A56]'
                                : 'bg-[#FEF3C7] text-[#B45309]'
                            }`}
                          >
                            {health.ready ? (
                              <CheckCircle2 className="w-2.5 h-2.5 mr-1" />
                            ) : (
                              <AlertTriangle className="w-2.5 h-2.5 mr-1" />
                            )}
                            {health.label}
                          </Badge>
                          <button
                            type="button"
                            onClick={() => void handleTogglePublish(item)}
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full cursor-pointer ${
                              item.data.isPublished
                                ? 'bg-[#141413] text-white'
                                : 'bg-muted text-muted-foreground'
                            }`}
                            title="Cliquer pour basculer Publié / Brouillon"
                          >
                            {item.data.isPublished ? 'Publié' : 'Brouillon'}
                          </button>
                        </div>
                      </div>

                      <h3 className="text-sm font-extrabold text-foreground leading-snug">
                        {item.data.title}
                      </h3>
                      <p className="text-xs text-muted-foreground line-clamp-2">
                        {item.kind === 'project' ? item.data.tagline : item.data.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span className="font-mono">
                          {item.data.tests.length} test{item.data.tests.length > 1 ? 's' : ''} · +{item.data.xpReward} XP
                        </span>
                        {health.scrimStepsCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-[#FFF3ED] text-[#C2410C] font-semibold text-[10px]">
                            {health.scrimStepsCount} étapes
                          </span>
                        )}
                        {health.hasAudio && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[#EFF6FF] text-[#1D4ED8] font-semibold text-[10px]">
                            <Volume2 className="w-2.5 h-2.5" />
                            Audio
                          </span>
                        )}
                        {linkedCourse && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-background border border-border text-[#3D3B37] font-semibold text-[10px]">
                            <BookOpen className="w-2.5 h-2.5 text-[#FF5218]" />
                            {linkedCourse.title}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2.5 border-t border-border">
                      <Link
                        href={learnerHref(item)}
                        target="_blank"
                        className="text-[11px] font-semibold text-muted-foreground hover:text-[#FF5218] inline-flex items-center gap-1"
                      >
                        Voir
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                      <div className="flex items-center gap-1">
                        <Button
                          nativeButton={false}
                          render={
                            <Link
                              href={studioHref(item)}
                              className="h-8 px-2.5 rounded-lg bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold inline-flex items-center gap-1"
                            />
                          }
                        >
                          <Pencil className="w-3 h-3" />
                          Studio
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void handleDuplicate(item)}
                          className="h-8 px-2 rounded-lg cursor-pointer"
                          title="Dupliquer en brouillon"
                          aria-label="Dupliquer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setDeleteTarget(item)}
                          className="h-8 px-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Supprimer"
                          aria-label="Supprimer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
            {filteredItems.length === 0 && (
              <p className="text-xs text-muted-foreground col-span-full py-12 text-center">
                Aucun contenu ne correspond à ces filtres.
              </p>
            )}
          </div>
        )}

        {/* Table View */}
        {viewMode === 'table' && (
          <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-background">
                  <TableHead className="text-xs font-bold">Titre</TableHead>
                  <TableHead className="text-xs font-bold">Type</TableHead>
                  <TableHead className="text-xs font-bold">Santé</TableHead>
                  <TableHead className="text-xs font-bold">Tests</TableHead>
                  <TableHead className="text-xs font-bold">Étapes</TableHead>
                  <TableHead className="text-xs font-bold">Statut</TableHead>
                  <TableHead className="text-xs font-bold text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredItems.map((item) => {
                  const health = getLabItemHealth(item);
                  return (
                    <TableRow key={`${item.kind}:${item.data.slug}`}>
                      <TableCell>
                        <div className="font-bold text-xs text-foreground">
                          {item.data.title}
                        </div>
                        <div className="text-[11px] font-mono text-[#8A867E]">
                          {item.data.slug}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">{kindLabel(item.kind)}</TableCell>
                      <TableCell>
                        <Badge
                          className={`text-[10px] font-bold border-0 ${
                            health.ready
                              ? 'bg-[#EAF7EF] text-[#1D9A56]'
                              : 'bg-[#FEF3C7] text-[#B45309]'
                          }`}
                        >
                          {health.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs font-mono">
                        {item.data.tests.length}
                      </TableCell>
                      <TableCell className="text-xs">
                        {health.scrimStepsCount > 0 ? `${health.scrimStepsCount}` : '—'}
                        {health.hasAudio && (
                          <Volume2 className="w-3 h-3 inline ml-1 text-[#1D4ED8]" />
                        )}
                      </TableCell>
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => void handleTogglePublish(item)}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full cursor-pointer ${
                            item.data.isPublished
                              ? 'bg-[#141413] text-white'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {item.data.isPublished ? 'Publié' : 'Brouillon'}
                        </button>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            nativeButton={false}
                            render={
                              <Link
                                href={studioHref(item)}
                                className="h-7 px-2.5 rounded-lg bg-[#141413] text-white text-[11px] font-bold inline-flex items-center gap-1"
                              />
                            }
                          >
                            <Pencil className="w-3 h-3" />
                            Studio
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void handleDuplicate(item)}
                            className="h-7 px-2 rounded-lg cursor-pointer"
                            aria-label="Dupliquer"
                          >
                            <Copy className="w-3 h-3" />
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setDeleteTarget(item)}
                            className="h-7 px-2 rounded-lg text-red-600 cursor-pointer"
                            aria-label="Supprimer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        )}

        <LabAutomationModal
          open={automationOpen}
          onOpenChange={setAutomationOpen}
          activeTab={automationTab}
          onActiveTabChange={setAutomationTab}
          defaultKind={kindFilter === 'all' ? 'exercise' : kindFilter}
          courses={allCourses}
          existingSlugs={allItems.map((i) => i.data.slug)}
          onSaveDrafts={handleSaveAutomatedDrafts}
        />

        {/* Delete confirmation dialog */}
        <Dialog
          open={Boolean(deleteTarget)}
          onOpenChange={(open) => !open && setDeleteTarget(null)}
        >
          <DialogContent className="sm:max-w-md rounded-2xl">
            <DialogHeader>
              <DialogTitle className="text-base font-extrabold text-foreground">
                Confirmer la suppression
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Veux-tu vraiment supprimer « {deleteTarget?.data.title} » ? Cette action est irréversible.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteTarget(null)}
                className="h-9 rounded-xl text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="h-9 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                Supprimer
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AdminShell>
  );
}
