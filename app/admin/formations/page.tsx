'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Copy, ExternalLink, Plus, Search, Trash2 } from 'lucide-react';
import { AdminShell } from '@/components/layout/AdminShell';
import { useAppState } from '@/components/providers/AppProvider';
import type { CourseFormat, CourseLevel, CourseStatus } from '@/lib/core/types';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';

export default function AdminFormationsPage() {
  const router = useRouter();
  const { state, setStateDirect } = useAppState();

  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState('Tous');
  const [statusFilter, setStatusFilter] = useState('Tous');

  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newDomain, setNewDomain] = useState('Développement web');
  const [newTech, setNewTech] = useState('JavaScript');
  const [newLevel, setNewLevel] = useState<CourseLevel>('Débutant');
  const [newFormat, setNewFormat] = useState<CourseFormat>('Vidéo');
  const [newPrice, setNewPrice] = useState('15000');
  const [newStatus, setNewStatus] = useState<CourseStatus>('Brouillon');

  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);

  const courses = state?.courses ?? [];
  const categories = state?.categories ?? [];
  const domainNames = ['Tous', ...categories.map((c) => c.domain)];

  const availableTechs =
    categories.find((c) => c.domain === newDomain)?.technologies ??
    categories.flatMap((c) => c.technologies);

  const filtered = courses.filter((c) => {
    if (domainFilter !== 'Tous' && c.domain !== domainFilter) return false;
    if (statusFilter !== 'Tous' && c.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const hay = `${c.title} ${c.technology} ${c.domain} ${c.slug}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleDomainChange = (nextDomain: string) => {
    setNewDomain(nextDomain);
    const techs = categories.find((c) => c.domain === nextDomain)?.technologies ?? [];
    if (techs.length > 0) setNewTech(techs[0]);
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_course',
        title: newTitle,
        subtitle: newSubtitle,
        domain: newDomain,
        technology: newTech,
        level: newLevel,
        format: newFormat,
        lifetimePriceFcfa: Number(newPrice) || 15000,
        status: newStatus,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success(`Formation « ${newTitle.trim()} » créée.`);
      setNewTitle('');
      setNewSubtitle('');
      setCreateOpen(false);
      if (data.createdCourseId) {
        router.push(`/admin/cours/${data.createdCourseId}`);
      }
    } else {
      toast.error('Impossible de créer la formation.');
    }
  };

  const handleToggleStatus = async (courseId: string) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'toggle_course_status', courseId }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success('Statut de publication mis à jour.');
    } else {
      toast.error('Impossible de modifier le statut de publication.');
    }
  };

  const handleDuplicate = async (courseId: string) => {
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
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_course', courseId: deleteTarget.id }),
    });
    if (res.ok) {
      const data = await res.json();
      setStateDirect(data.state);
      toast.success(`Formation « ${deleteTarget.title} » supprimée.`);
      setDeleteTarget(null);
    } else {
      toast.error('Impossible de supprimer cette formation.');
    }
  };

  return (
    <AdminShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#141413]">
              Formations ({courses.length})
            </h1>
            <p className="text-sm text-[#6E6B65] mt-1">
              Gère l&apos;ensemble du catalogue, publie tes brouillons et édite chapitres, leçons et PDF.
            </p>
          </div>

          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger
              render={
                <Button
                  type="button"
                  className="px-4 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-1.5 cursor-pointer"
                />
              }
            >
              <Plus className="w-4 h-4" />
              <span>Nouvelle formation</span>
            </DialogTrigger>
            <DialogContent className="sm:max-w-lg rounded-2xl border border-[#E8E5DE] bg-white p-6">
              <DialogHeader>
                <DialogTitle className="text-lg font-extrabold text-[#141413]">
                  Créer une formation
                </DialogTitle>
                <DialogDescription className="text-xs text-[#6E6B65]">
                  La nouvelle formation est initialisée avec un premier chapitre et prête à être éditée.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleCreateCourse} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="adm-new-title" className="text-xs font-semibold text-[#141413]">
                    Titre de la formation
                  </Label>
                  <Input
                    id="adm-new-title"
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Ex. TypeScript avancé pour React"
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="adm-new-sub" className="text-xs font-semibold text-[#141413]">
                    Description courte
                  </Label>
                  <Textarea
                    id="adm-new-sub"
                    rows={2}
                    value={newSubtitle}
                    onChange={(e) => setNewSubtitle(e.target.value)}
                    placeholder="Ce que l'apprenant saura construire à la fin du cours..."
                    className="p-3 rounded-xl border-[#D8D4CC] text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="adm-new-dom" className="text-xs font-semibold text-[#141413]">
                      Domaine
                    </Label>
                    <Select
                      value={newDomain}
                      onValueChange={(v) => {
                        if (v !== null) handleDomainChange(v);
                      }}
                    >
                      <SelectTrigger id="adm-new-dom" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                        <SelectValue>{newDomain}</SelectValue>
                      </SelectTrigger>
                      <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                        {categories.map((c) => (
                          <SelectItem key={c.id} value={c.domain} className="text-xs">
                            {c.domain}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="adm-new-tech" className="text-xs font-semibold text-[#141413]">
                      Technologie
                    </Label>
                    <Select
                      value={newTech}
                      onValueChange={(v) => {
                        if (v !== null) setNewTech(v);
                      }}
                    >
                      <SelectTrigger id="adm-new-tech" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                        <SelectValue>{newTech}</SelectValue>
                      </SelectTrigger>
                      <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                        {availableTechs.map((t) => (
                          <SelectItem key={t} value={t} className="text-xs">
                            {t}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="adm-new-lvl" className="text-xs font-semibold text-[#141413]">
                      Niveau
                    </Label>
                    <Select
                      value={newLevel}
                      onValueChange={(v) => {
                        if (v === 'Débutant' || v === 'Intermédiaire' || v === 'Avancé') {
                          setNewLevel(v);
                        }
                      }}
                    >
                      <SelectTrigger id="adm-new-lvl" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                        <SelectValue>{newLevel}</SelectValue>
                      </SelectTrigger>
                      <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                        <SelectItem value="Débutant" className="text-xs">Débutant</SelectItem>
                        <SelectItem value="Intermédiaire" className="text-xs">Intermédiaire</SelectItem>
                        <SelectItem value="Avancé" className="text-xs">Avancé</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="adm-new-fmt" className="text-xs font-semibold text-[#141413]">
                      Format
                    </Label>
                    <Select
                      value={newFormat}
                      onValueChange={(v) => {
                        if (v === 'Vidéo' || v === 'Texte') setNewFormat(v);
                      }}
                    >
                      <SelectTrigger id="adm-new-fmt" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                        <SelectValue>{newFormat}</SelectValue>
                      </SelectTrigger>
                      <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                        <SelectItem value="Vidéo" className="text-xs">Vidéo</SelectItem>
                        <SelectItem value="Texte" className="text-xs">Texte</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="adm-new-price" className="text-xs font-semibold text-[#141413]">
                      Prix à vie (FCFA)
                    </Label>
                    <Input
                      id="adm-new-price"
                      type="number"
                      min={0}
                      value={newPrice}
                      onChange={(e) => setNewPrice(e.target.value)}
                      className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="adm-new-status" className="text-xs font-semibold text-[#141413]">
                    Statut initial
                  </Label>
                  <Select
                    value={newStatus}
                    onValueChange={(v) => {
                      if (v === 'Publié' || v === 'Brouillon' || v === 'Bientôt') setNewStatus(v);
                    }}
                  >
                    <SelectTrigger id="adm-new-status" className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                      <SelectValue>{newStatus}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                      <SelectItem value="Brouillon" className="text-xs">Brouillon</SelectItem>
                      <SelectItem value="Publié" className="text-xs">Publié</SelectItem>
                      <SelectItem value="Bientôt" className="text-xs">Bientôt</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCreateOpen(false)}
                    className="rounded-xl border-[#D8D4CC] text-xs font-bold text-[#141413] cursor-pointer"
                  >
                    Annuler
                  </Button>
                  <Button
                    type="submit"
                    className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                  >
                    Créer et ouvrir l&apos;éditeur
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        {/* Filters Toolbar */}
        <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
          <CardContent className="p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#6E6B65] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher une formation, technologie, slug..."
                aria-label="Rechercher une formation"
                className="h-10 pl-9 pr-3 rounded-xl border-[#D8D4CC] bg-white text-xs"
              />
            </div>

            <div className="flex items-center gap-2.5">
              <Select
                value={domainFilter}
                onValueChange={(v) => {
                  if (v !== null) setDomainFilter(v);
                }}
              >
                <SelectTrigger className="w-44 !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                  <SelectValue>{domainFilter}</SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                  {domainNames.map((d) => (
                    <SelectItem key={d} value={d} className="text-xs">
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={statusFilter}
                onValueChange={(v) => {
                  if (v !== null) setStatusFilter(v);
                }}
              >
                <SelectTrigger className="w-36 !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-xs">
                  <SelectValue>{statusFilter}</SelectValue>
                </SelectTrigger>
                <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                  <SelectItem value="Tous" className="text-xs">Tous statuts</SelectItem>
                  <SelectItem value="Publié" className="text-xs">Publié</SelectItem>
                  <SelectItem value="Brouillon" className="text-xs">Brouillon</SelectItem>
                  <SelectItem value="Bientôt" className="text-xs">Bientôt</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Full Formations Table */}
        <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none overflow-hidden">
          {filtered.length === 0 ? (
            <CardContent className="p-10 text-center space-y-3">
              <p className="text-sm font-bold text-[#141413]">
                Aucune formation ne correspond à votre recherche.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSearch('');
                  setDomainFilter('Tous');
                  setStatusFilter('Tous');
                }}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                Réinitialiser les filtres
              </Button>
            </CardContent>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-[#E8E5DE] hover:bg-transparent text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                    <TableHead className="py-3 pl-4 pr-2 h-auto text-[#6E6B65]">FORMATION</TableHead>
                    <TableHead className="py-3 px-2 h-auto text-[#6E6B65]">DOMAINE</TableHead>
                    <TableHead className="py-3 px-2 h-auto text-[#6E6B65]">CONTENU</TableHead>
                    <TableHead className="py-3 px-2 h-auto text-[#6E6B65]">PRIX</TableHead>
                    <TableHead className="py-3 px-2 h-auto text-[#6E6B65]">STATUT</TableHead>
                    <TableHead className="py-3 pl-2 pr-4 h-auto text-right text-[#6E6B65]">ACTIONS</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-[#F1EFEA] text-sm">
                  {filtered.map((c) => (
                    <TableRow key={c.id} className="hover:bg-[#FAF8F5]/60">
                      <TableCell className="py-3 pl-4 pr-2 max-w-[270px]">
                        <Link
                          href={`/admin/cours/${c.id}`}
                          className="font-bold text-[#141413] hover:text-[#FF5218] transition-colors block truncate"
                          title={c.title}
                        >
                          {c.title}
                        </Link>
                        <span className="text-[11px] font-mono text-[#6E6B65] block truncate">/{c.slug}</span>
                      </TableCell>
                      <TableCell className="py-3 px-2 text-xs text-[#6E6B65] whitespace-nowrap">
                        <span className="font-semibold text-[#141413]">{c.domain}</span> · {c.technology}
                      </TableCell>
                      <TableCell className="py-3 px-2 text-xs text-[#3D3B37] tabular-nums whitespace-nowrap">
                        {c.chapters.length} ch. · {c.lessonCount} l. · {c.quizCount} q.
                      </TableCell>
                      <TableCell className="py-3 px-2 font-mono text-xs tabular-nums whitespace-nowrap">
                        {c.lifetimePriceFcfa.toLocaleString('fr-FR')} F
                      </TableCell>
                      <TableCell className="py-3 px-2 whitespace-nowrap">
                        <Badge
                          variant="secondary"
                          className={`rounded px-2 py-0.5 text-[11px] font-bold h-auto ${
                            c.status === 'Publié'
                              ? 'bg-[#EAF7EF] text-[#1D9A56]'
                              : c.status === 'Bientôt'
                                ? 'bg-[#FEF3C7] text-[#B45309]'
                                : 'bg-[#F1EFEA] text-[#6E6B65]'
                          }`}
                        >
                          {c.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="py-3 pl-2 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            nativeButton={false}
                            size="xs"
                            render={
                              <Link
                                href={`/admin/cours/${c.id}`}
                                className="px-2.5 h-8 rounded-lg bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                              />
                            }
                          >
                            Éditer
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => handleToggleStatus(c.id)}
                            className="px-2.5 h-8 rounded-lg border-[#D8D4CC] text-xs font-semibold cursor-pointer"
                          >
                            {c.status === 'Publié' ? 'Dépublier' : 'Publier'}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => handleDuplicate(c.id)}
                            aria-label={`Dupliquer ${c.title}`}
                            title="Dupliquer"
                            className="h-8 w-8 rounded-lg text-[#6E6B65] hover:text-[#141413] cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            nativeButton={false}
                            variant="ghost"
                            size="icon-xs"
                            render={
                              <Link
                                href={`/cours/${c.slug}`}
                                aria-label={`Aperçu public de ${c.title}`}
                                title="Voir la fiche publique"
                                className="h-8 w-8 rounded-lg text-[#6E6B65] hover:text-[#141413]"
                              />
                            }
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => setDeleteTarget({ id: c.id, title: c.title })}
                            aria-label={`Supprimer ${c.title}`}
                            title="Supprimer"
                            className="h-8 w-8 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Card>

        {/* Delete Confirmation Dialog */}
        <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
          <DialogContent className="sm:max-w-md rounded-2xl border border-[#E8E5DE] bg-white p-6">
            <DialogHeader>
              <DialogTitle className="text-lg font-extrabold text-[#141413]">
                Supprimer cette formation ?
              </DialogTitle>
              <DialogDescription className="text-xs text-[#6E6B65]">
                La formation « {deleteTarget?.title} » et son programme seront retirés du catalogue.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold text-[#141413] cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="button"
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
