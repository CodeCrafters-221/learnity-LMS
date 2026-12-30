'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Eye,
  LayoutGrid,
  List,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { AdminShell } from '@/components/layout/AdminShell';
import { CourseCard } from '@/components/admin/formations/CourseCard';

const PdfCourseImportModal = dynamic(
  () => import('@/components/admin/PdfCourseImportModal').then((m) => m.PdfCourseImportModal),
  { ssr: false }
);
const CourseQuickDrawer = dynamic(
  () => import('@/components/admin/formations/CourseQuickDrawer').then((m) => m.CourseQuickDrawer),
  { ssr: false }
);
import {
  getCourseHealth,
  getStatusBadgeClass,
  isCourseOnLanding,
} from '@/components/admin/formations/course-health';
import { useAppState } from '@/components/providers/AppProvider';
import type { Course, CourseStatus } from '@/lib/core/types';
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
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

type QuickFilter = 'all' | 'Publié' | 'Brouillon' | 'Bientôt' | 'landing' | 'incomplete';
type SortOption = 'title' | 'health_desc' | 'health_asc' | 'price_desc' | 'lessons_desc';
type ViewMode = 'grid' | 'table';

const VIEW_STORAGE_KEY = 'learnity_admin_formations_view';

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
    const saved = window.localStorage.getItem(VIEW_STORAGE_KEY);
    return saved === 'table' ? 'table' : 'grid';
  } catch {
    return 'grid';
  }
}
function getViewModeServerSnapshot(): ViewMode {
  return 'grid';
}

export default function AdminFormationsPage() {
  const router = useRouter();
  const { state, setStateDirect } = useAppState();

  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState('Tous');
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('title');
  const viewMode = useSyncExternalStore(
    subscribeViewMode,
    getViewModeSnapshot,
    getViewModeServerSnapshot
  );

  const [inspectedCourseId, setInspectedCourseId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDomain, setNewDomain] = useState('Développement web');
  const [newTech, setNewTech] = useState('JavaScript');
  const [creating, setCreating] = useState(false);
  const [busyCourseAction, setBusyCourseAction] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);

  const handleViewChange = (next: ViewMode) => {
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    viewListeners.forEach((cb) => cb());
  };

  const courses = useMemo(() => state?.courses ?? [], [state?.courses]);
  const categories = useMemo(() => state?.categories ?? [], [state?.categories]);
  const domainNames = useMemo(() => ['Tous', ...categories.map((c) => c.domain)], [categories]);

  const availableTechs =
    categories.find((c) => c.domain === newDomain)?.technologies ??
    categories.flatMap((c) => c.technologies);

  const courseHealthMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getCourseHealth>>();
    for (const c of courses) {
      map.set(c.id, getCourseHealth(c));
    }
    return map;
  }, [courses]);

  const stats = useMemo(() => {
    const published = courses.filter((c) => c.status === 'Publié').length;
    const draft = courses.filter((c) => c.status === 'Brouillon').length;
    const soon = courses.filter((c) => c.status === 'Bientôt').length;
    const available = courses.filter((c) => c.isAvailable !== false).length;
    const publishedAvailable = courses.filter(
      (c) => c.status === 'Publié' && c.isAvailable !== false
    ).length;
    const landing = courses.filter(
      (c) => isCourseOnLanding(c) && c.status !== 'Brouillon' && c.status !== 'Archivé'
    ).length;
    const incomplete = courses.filter((c) => {
      const h = courseHealthMap.get(c.id);
      return h && h.level !== 'ready';
    }).length;
    const avgHealth =
      courses.length > 0
        ? Math.round(
            courses.reduce((acc, c) => acc + (courseHealthMap.get(c.id)?.score ?? 0), 0) /
              courses.length
          )
        : 0;

    return {
      total: courses.length,
      published,
      draft,
      soon,
      available,
      publishedAvailable,
      landing,
      incomplete,
      avgHealth,
    };
  }, [courses, courseHealthMap]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = courses.filter((c) => {
      if (domainFilter !== 'Tous' && c.domain !== domainFilter) return false;

      if (quickFilter === 'Publié' && c.status !== 'Publié') return false;
      if (quickFilter === 'Brouillon' && c.status !== 'Brouillon') return false;
      if (quickFilter === 'Bientôt' && c.status !== 'Bientôt') return false;
      if (
        quickFilter === 'landing' &&
        !(isCourseOnLanding(c) && c.status !== 'Brouillon' && c.status !== 'Archivé')
      ) {
        return false;
      }
      if (quickFilter === 'incomplete' && courseHealthMap.get(c.id)?.level === 'ready') {
        return false;
      }

      if (q) {
        const hay = `${c.title} ${c.subtitle} ${c.technology} ${c.domain} ${c.slug}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'health_desc':
          return (courseHealthMap.get(b.id)?.score ?? 0) - (courseHealthMap.get(a.id)?.score ?? 0);
        case 'health_asc':
          return (courseHealthMap.get(a.id)?.score ?? 0) - (courseHealthMap.get(b.id)?.score ?? 0);
        case 'price_desc':
          return b.lifetimePriceFcfa - a.lifetimePriceFcfa;
        case 'lessons_desc':
          return b.lessonCount - a.lessonCount;
        case 'title':
        default:
          return a.title.localeCompare(b.title, 'fr');
      }
    });
  }, [courses, domainFilter, quickFilter, search, sortBy, courseHealthMap]);

  const inspectedCourse: Course | null = inspectedCourseId
    ? courses.find((c) => c.id === inspectedCourseId) ?? null
    : null;

  const handleDomainChange = (nextDomain: string) => {
    setNewDomain(nextDomain);
    const techs = categories.find((c) => c.domain === nextDomain)?.technologies ?? [];
    if (techs.length > 0) setNewTech(techs[0]);
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || creating) return;
    setCreating(true);
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_course',
          title: newTitle.trim(),
          domain: newDomain,
          technology: newTech,
          level: 'Débutant',
          format: 'Vidéo',
          lifetimePriceFcfa: 15000,
          status: 'Brouillon',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStateDirect(data.state);
        toast.success(`Formation « ${newTitle.trim()} » créée.`);
        setNewTitle('');
        setCreateOpen(false);
        if (data.createdCourseId) {
          router.push(`/admin/cours/${data.createdCourseId}`);
        }
      } else {
        toast.error('Impossible de créer la formation.');
      }
    } finally {
      setCreating(false);
    }
  };

  const handleToggleVisibility = async (
    courseId: string,
    field: 'isAvailable' | 'showOnLanding'
  ) => {
    setBusyCourseAction(`toggle:${courseId}:${field}`);
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'toggle_course_visibility', courseId, field }),
      });
      if (res.ok) {
        const data = await res.json();
        setStateDirect(data.state);
        toast.success(
          field === 'isAvailable'
            ? 'Disponibilité du cours mise à jour.'
            : "Visibilité sur la page d'accueil mise à jour."
        );
      } else {
        toast.error('Impossible de mettre à jour la visibilité.');
      }
    } finally {
      setBusyCourseAction(null);
    }
  };

  const handleSetStatus = async (courseId: string, status: CourseStatus) => {
    setBusyCourseAction(`status:${courseId}`);
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_course_settings',
          courseId,
          status,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setStateDirect(data.state);
        toast.success(`Statut mis à jour : ${status}.`);
      } else {
        toast.error('Impossible de modifier le statut de publication.');
      }
    } finally {
      setBusyCourseAction(null);
    }
  };

  const handleDuplicate = async (courseId: string) => {
    setBusyCourseAction(`duplicate:${courseId}`);
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'duplicate_course', courseId }),
      });
      if (res.ok) {
        const data = await res.json();
        setStateDirect(data.state);
        toast.success('Formation dupliquée en brouillon.');
      } else {
        toast.error('Impossible de dupliquer cette formation.');
      }
    } finally {
      setBusyCourseAction(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyCourseAction(`delete:${deleteTarget.id}`);
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_course', courseId: deleteTarget.id }),
      });
      if (res.ok) {
        const data = await res.json();
        setStateDirect(data.state);
        toast.success(`Formation « ${deleteTarget.title} » supprimée.`);
        if (inspectedCourseId === deleteTarget.id) {
          setInspectedCourseId(null);
        }
        setDeleteTarget(null);
      } else {
        toast.error('Impossible de supprimer cette formation.');
      }
    } finally {
      setBusyCourseAction(null);
    }
  };

  const quickFilterOptions: { id: QuickFilter; label: string; count: number }[] = [
    { id: 'all', label: 'Toutes', count: stats.total },
    { id: 'Publié', label: 'Publiées', count: stats.published },
    { id: 'Brouillon', label: 'Brouillons', count: stats.draft },
    { id: 'Bientôt', label: 'Bientôt', count: stats.soon },
    { id: 'landing', label: 'Accueil', count: stats.landing },
    { id: 'incomplete', label: 'À compléter', count: stats.incomplete },
  ];

  const hasActiveFilters =
    search.trim() !== '' || domainFilter !== 'Tous' || quickFilter !== 'all';

  return (
    <AdminShell>
      <div className="space-y-8">
        {/* Hero Header */}
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FFEFE8] border border-[#FFD8C7] text-[11px] font-bold text-[#D94312]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Studio Catalogue</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
              Formations
            </h1>
            <p className="text-sm sm:text-[15px] text-muted-foreground max-w-2xl leading-relaxed">
              Pilote la disponibilité, la mise en avant sur l’accueil et la qualité éditoriale de
              tes {stats.total} formation{stats.total > 1 ? 's' : ''} depuis une vue claire et aérée.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <PdfCourseImportModal kind="training" triggerLabel="Importer un PDF" />

            <Dialog open={createOpen} onOpenChange={setCreateOpen}>
              <DialogTrigger
                render={
                  <Button
                    type="button"
                    className="px-5 h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-sm font-bold gap-2 cursor-pointer shadow-xs"
                  />
                }
              >
                <Plus className="w-4 h-4" />
                <span>Nouvelle formation</span>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white p-6">
                <DialogHeader>
                  <DialogTitle className="text-lg font-extrabold text-foreground">
                    Nouvelle formation
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground">
                    Indique simplement le titre et le thème. Tu pourras ajuster le prix, le niveau
                    et le programme directement dans le studio.
                  </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleCreateCourse} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="adm-new-title" className="text-xs font-semibold text-foreground">
                      Titre de la formation
                    </Label>
                    <Input
                      id="adm-new-title"
                      type="text"
                      required
                      autoFocus
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Ex. TypeScript avancé pour React"
                      className="h-10 px-3 rounded-xl border-input text-sm"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="adm-new-dom" className="text-xs font-semibold text-foreground">
                        Domaine
                      </Label>
                      <Select
                        value={newDomain}
                        onValueChange={(v) => {
                          if (v !== null) handleDomainChange(v);
                        }}
                      >
                        <SelectTrigger
                          id="adm-new-dom"
                          className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs"
                        >
                          <SelectValue>{newDomain}</SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-border bg-white">
                          {categories.map((c) => (
                            <SelectItem key={c.id} value={c.domain} className="text-xs">
                              {c.domain}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="adm-new-tech" className="text-xs font-semibold text-foreground">
                        Technologie
                      </Label>
                      <Select
                        value={newTech}
                        onValueChange={(v) => {
                          if (v !== null) setNewTech(v);
                        }}
                      >
                        <SelectTrigger
                          id="adm-new-tech"
                          className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs"
                        >
                          <SelectValue>{newTech}</SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-border bg-white">
                          {availableTechs.map((t) => (
                            <SelectItem key={t} value={t} className="text-xs">
                              {t}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setCreateOpen(false)}
                      className="rounded-xl border-input text-xs font-bold text-foreground cursor-pointer"
                    >
                      Annuler
                    </Button>
                    <Button
                      type="submit"
                      disabled={creating}
                      loading={creating}
                      className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                    >
                      {creating ? 'Création…' : 'Créer et ouvrir le studio'}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </header>

        {/* Interactive KPI Cards */}
        <section
          aria-label="Synthèse du catalogue"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
        >
          <button
            type="button"
            onClick={() => setQuickFilter('all')}
            className={`text-left rounded-2xl p-5 border transition-all cursor-pointer ${
              quickFilter === 'all'
                ? 'bg-[#141413] text-white border-[#141413] shadow-sm'
                : 'bg-white text-foreground border-border hover:border-[#D3CEC3]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span
                className={`text-xs font-semibold ${
                  quickFilter === 'all' ? 'text-[#C9C4BB]' : 'text-muted-foreground'
                }`}
              >
                Catalogue total
              </span>
              <BookOpen
                className={`w-4 h-4 ${
                  quickFilter === 'all' ? 'text-[#FF7A4D]' : 'text-[#8C877E]'
                }`}
              />
            </div>
            <p className="mt-3 text-3xl font-extrabold tabular-nums">{stats.total}</p>
            <p
              className={`mt-1 text-xs ${
                quickFilter === 'all' ? 'text-[#A6A199]' : 'text-muted-foreground'
              }`}
            >
              Score qualité moyen : {stats.avgHealth}%
            </p>
          </button>

          <button
            type="button"
            onClick={() => setQuickFilter('Publié')}
            className={`text-left rounded-2xl p-5 border transition-all cursor-pointer ${
              quickFilter === 'Publié'
                ? 'bg-[#EAF7EF] text-foreground border-[#1D9A56]'
                : 'bg-white text-foreground border-border hover:border-[#C9EBD5]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">Publiées & ouvertes</span>
              <CheckCircle2 className="w-4 h-4 text-[#1D9A56]" />
            </div>
            <p className="mt-3 text-3xl font-extrabold tabular-nums">{stats.publishedAvailable}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {stats.available} disponible{stats.available > 1 ? 's' : ''} à l’inscription
            </p>
          </button>

          <button
            type="button"
            onClick={() => setQuickFilter('landing')}
            className={`text-left rounded-2xl p-5 border transition-all cursor-pointer ${
              quickFilter === 'landing'
                ? 'bg-[#FFEFE8] text-foreground border-[#FF5218]'
                : 'bg-white text-foreground border-border hover:border-[#FFD8C7]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">En avant (accueil)</span>
              <Eye className="w-4 h-4 text-[#FF5218]" />
            </div>
            <p className="mt-3 text-3xl font-extrabold tabular-nums">{stats.landing}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Visible{stats.landing > 1 ? 's' : ''} dès la page d’accueil
            </p>
          </button>

          <button
            type="button"
            onClick={() => setQuickFilter('incomplete')}
            className={`text-left rounded-2xl p-5 border transition-all cursor-pointer ${
              quickFilter === 'incomplete'
                ? 'bg-[#FEF3C7] text-foreground border-[#D97706]'
                : 'bg-white text-foreground border-border hover:border-[#FDE293]'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">À compléter</span>
              <AlertCircle className="w-4 h-4 text-[#D97706]" />
            </div>
            <p className="mt-3 text-3xl font-extrabold tabular-nums">{stats.incomplete}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {stats.incomplete === 0
                ? 'Toutes les formations sont prêtes'
                : 'Aperçu, quiz, prix ou objectifs'}
            </p>
          </button>
        </section>

        {/* Smart Toolbar: Search + Quick Pills + Sort + View Switch */}
        <section className="rounded-2xl bg-white border border-border p-4 sm:p-5 space-y-4">
          <div className="flex flex-col lg:flex-row gap-3 lg:items-center">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher par titre, technologie, domaine ou slug…"
                aria-label="Rechercher une formation"
                className="h-11 pl-10 pr-4 rounded-xl border-input bg-background focus:bg-white text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Select
                value={domainFilter}
                onValueChange={(v) => {
                  if (v !== null) setDomainFilter(v);
                }}
              >
                <SelectTrigger className="w-48 !h-11 px-3.5 rounded-xl border-input bg-white text-xs font-medium">
                  <SelectValue>{domainFilter === 'Tous' ? 'Tous domaines' : domainFilter}</SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  {domainNames.map((d) => (
                    <SelectItem key={d} value={d} className="text-xs">
                      {d === 'Tous' ? 'Tous domaines' : d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={sortBy}
                onValueChange={(v) => {
                  if (v !== null) setSortBy(v as SortOption);
                }}
              >
                <SelectTrigger className="w-44 !h-11 px-3.5 rounded-xl border-input bg-white text-xs font-medium">
                  <SelectValue>
                    {sortBy === 'title'
                      ? 'Tri : Nom (A–Z)'
                      : sortBy === 'health_desc'
                        ? 'Tri : Plus complètes'
                        : sortBy === 'health_asc'
                          ? 'Tri : À compléter'
                          : sortBy === 'price_desc'
                            ? 'Tri : Prix décroissant'
                            : 'Tri : Plus de leçons'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-border bg-white">
                  <SelectItem value="title" className="text-xs">Nom (A–Z)</SelectItem>
                  <SelectItem value="health_desc" className="text-xs">Plus complètes</SelectItem>
                  <SelectItem value="health_asc" className="text-xs">À compléter d’abord</SelectItem>
                  <SelectItem value="price_desc" className="text-xs">Prix décroissant</SelectItem>
                  <SelectItem value="lessons_desc" className="text-xs">Plus de leçons</SelectItem>
                </SelectContent>
              </Select>

              {/* View Mode Switcher */}
              <div
                role="group"
                aria-label="Mode d'affichage"
                className="inline-flex items-center p-1 rounded-xl bg-muted border border-border"
              >
                <button
                  type="button"
                  onClick={() => handleViewChange('grid')}
                  aria-pressed={viewMode === 'grid'}
                  className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-white text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Grille</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleViewChange('table')}
                  aria-pressed={viewMode === 'table'}
                  className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-white text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Tableau</span>
                </button>
              </div>
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              {quickFilterOptions.map((pill) => {
                const active = quickFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setQuickFilter(pill.id)}
                    className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full text-xs font-semibold transition-all cursor-pointer border ${
                      active
                        ? 'bg-[#141413] text-white border-[#141413]'
                        : 'bg-background text-[#57534E] border-border hover:border-[#CFCAC0] hover:text-foreground'
                    }`}
                  >
                    <span>{pill.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none ${
                        active ? 'bg-white/20 text-white' : 'bg-secondary text-muted-foreground'
                      }`}
                    >
                      {pill.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setDomainFilter('Tous');
                  setQuickFilter('all');
                }}
                className="text-xs font-bold text-[#FF5218] hover:text-[#D94312] cursor-pointer"
              >
                Réinitialiser les filtres
              </button>
            )}
          </div>
        </section>

        {/* Results */}
        {filtered.length === 0 ? (
          <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
            <CardContent className="p-14 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-background border border-border mx-auto flex items-center justify-center">
                <Search className="w-5 h-5 text-[#8C877E]" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-extrabold text-foreground">
                  Aucune formation ne correspond à tes filtres.
                </p>
                <p className="text-sm text-muted-foreground">
                  Modifie ta recherche ou réinitialise les filtres pour revoir tout le catalogue.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSearch('');
                  setDomainFilter('Tous');
                  setQuickFilter('all');
                }}
                className="rounded-xl border-input text-xs font-bold cursor-pointer h-10 px-4"
              >
                Réinitialiser les filtres
              </Button>
            </CardContent>
          </Card>
        ) : viewMode === 'grid' ? (
          <section
            aria-label="Grille des formations"
            className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6"
          >
            {filtered.map((course) => (
              <CourseCard
                key={course.id}
                course={course}
                onInspect={(c) => setInspectedCourseId(c.id)}
                onToggleVisibility={handleToggleVisibility}
              />
            ))}
          </section>
        ) : (
          <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none overflow-hidden">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-border bg-background hover:bg-background text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    <TableHead className="py-3.5 pl-6 pr-3 h-auto text-muted-foreground">
                      Formation
                    </TableHead>
                    <TableHead className="py-3.5 px-3 h-auto text-muted-foreground">
                      Programme & santé
                    </TableHead>
                    <TableHead className="py-3.5 px-3 h-auto text-muted-foreground">
                      Statut & prix
                    </TableHead>
                    <TableHead className="py-3.5 px-3 h-auto text-muted-foreground">
                      Diffusion
                    </TableHead>
                    <TableHead className="py-3.5 pl-3 pr-6 h-auto text-right text-muted-foreground">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-border">
                  {filtered.map((c) => {
                    const health = courseHealthMap.get(c.id) ?? getCourseHealth(c);
                    const isAvailable = c.isAvailable !== false;
                    const onLanding = isCourseOnLanding(c);
                    const barColor =
                      health.level === 'ready'
                        ? 'bg-[#1D9A56]'
                        : health.level === 'warning'
                          ? 'bg-[#D97706]'
                          : 'bg-[#A8A29E]';

                    return (
                      <TableRow key={c.id} className="hover:bg-background/70 transition-colors">
                        <TableCell className="py-4 pl-6 pr-3 max-w-[340px]">
                          <button
                            type="button"
                            onClick={() => setInspectedCourseId(c.id)}
                            className="text-left group cursor-pointer space-y-1 block w-full"
                          >
                            <p className="text-sm font-extrabold text-foreground group-hover:text-[#FF5218] transition-colors truncate">
                              {c.title}
                            </p>
                            <p className="text-xs text-muted-foreground truncate">
                              <span className="font-semibold text-[#3D3B37]">{c.domain}</span> ·{' '}
                              {c.technology} · {c.level}
                            </p>
                          </button>
                        </TableCell>

                        <TableCell className="py-4 px-3 min-w-[200px]">
                          <div className="space-y-1.5">
                            <p className="text-xs font-medium text-[#3D3B37] tabular-nums">
                              {c.chapters.length} chap. · {c.lessonCount} leçons · {c.quizCount} quiz
                            </p>
                            <div className="flex items-center gap-2.5 max-w-[180px]">
                              <Progress
                                value={health.score}
                                trackClassName="h-1.5 bg-muted rounded-full"
                                indicatorClassName={`${barColor} rounded-full`}
                              />
                              <span className="text-[11px] font-mono font-bold text-[#57534E] tabular-nums">
                                {health.score}%
                              </span>
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="py-4 px-3 whitespace-nowrap">
                          <div className="space-y-1.5">
                            <Badge
                              variant="outline"
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold h-auto border ${getStatusBadgeClass(c.status)}`}
                            >
                              {c.status}
                            </Badge>
                            <p className="text-xs font-mono font-bold text-foreground tabular-nums">
                              {c.lifetimePriceFcfa > 0
                                ? `${c.lifetimePriceFcfa.toLocaleString('fr-FR')} F`
                                : '0 F'}
                            </p>
                          </div>
                        </TableCell>

                        <TableCell className="py-4 px-3 whitespace-nowrap">
                          <div className="flex flex-col gap-2">
                            <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-[#3D3B37]">
                              <Switch
                                size="sm"
                                checked={isAvailable}
                                disabled={busyCourseAction === `toggle:${c.id}:isAvailable`}
                                onCheckedChange={() => void handleToggleVisibility(c.id, 'isAvailable')}
                                className="data-checked:bg-[#1D9A56] data-unchecked:bg-[#D8D4CC]"
                              />
                              <span>Disponible</span>
                            </label>
                            <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-[#3D3B37]">
                              <Switch
                                size="sm"
                                checked={onLanding}
                                disabled={busyCourseAction === `toggle:${c.id}:showOnLanding`}
                                onCheckedChange={() =>
                                  void handleToggleVisibility(c.id, 'showOnLanding')
                                }
                                className="data-checked:bg-[#FF5218] data-unchecked:bg-[#D8D4CC]"
                              />
                              <span>Accueil</span>
                            </label>
                          </div>
                        </TableCell>

                        <TableCell className="py-4 pl-3 pr-6 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setInspectedCourseId(c.id)}
                              className="h-9 px-3 rounded-xl border-input bg-white hover:bg-background text-xs font-semibold text-foreground gap-1.5 cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
                              <span>Aperçu</span>
                            </Button>
                            <Button
                              nativeButton={false}
                              size="sm"
                              render={
                                <Link
                                  href={`/admin/cours/${c.id}`}
                                  className="h-9 px-3.5 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold gap-1 inline-flex items-center"
                                />
                              }
                            >
                              <span>Studio</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </Card>
        )}

        {/* Quick Inspector Drawer */}
        <CourseQuickDrawer
          course={inspectedCourse}
          open={Boolean(inspectedCourse)}
          onOpenChange={(open) => {
            if (!open) setInspectedCourseId(null);
          }}
          onSetStatus={(courseId, status) => void handleSetStatus(courseId, status)}
          onToggleVisibility={(courseId, field) => void handleToggleVisibility(courseId, field)}
          onDuplicate={(courseId) => void handleDuplicate(courseId)}
          onRequestDelete={(target) => setDeleteTarget(target)}
        />

        {/* Delete Confirmation Dialog */}
        <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
          <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white p-6">
            <DialogHeader>
              <DialogTitle className="text-lg font-extrabold text-foreground">
                Supprimer cette formation ?
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                La formation « {deleteTarget?.title} » et son programme seront retirés du catalogue.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border-input text-xs font-bold text-foreground cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="button"
                loading={busyCourseAction?.startsWith('delete:') ?? false}
                onClick={handleConfirmDelete}
                className="rounded-xl bg-[#D9383A] hover:bg-[#b82b2d] text-white text-xs font-bold cursor-pointer"
              >
                Supprimer définitivement
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AdminShell>
  );
}
