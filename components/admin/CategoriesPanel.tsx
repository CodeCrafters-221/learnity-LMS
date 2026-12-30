'use client';

import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import {
  FolderTree,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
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
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

export function CategoriesPanel() {
  const [search, setSearch] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<Id<'categories'> | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<Id<'categories'> | null>(null);
  const [deletingId, setDeletingId] = useState<Id<'categories'> | null>(null);
  const [togglingId, setTogglingId] = useState<Id<'categories'> | null>(null);

  const [domain, setDomain] = useState('');
  const [description, setDescription] = useState('');
  const [technologies, setTechnologies] = useState<string[]>([]);
  const [techDraft, setTechDraft] = useState('');
  const [isActive, setIsActive] = useState(true);

  const categories = useQuery(api.categories.list, { includeInactive: true });
  const createCategory = useMutation(api.categories.create);
  const updateCategory = useMutation(api.categories.update);
  const removeCategory = useMutation(api.categories.remove);

  const list = categories ?? [];
  const filtered = list.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.domain.toLowerCase().includes(q) ||
      (c.description ?? '').toLowerCase().includes(q) ||
      c.technologies.some((t) => t.toLowerCase().includes(q))
    );
  });

  const activeCount = list.filter((c) => c.isActive).length;
  const totalTechs = new Set(list.flatMap((c) => c.technologies)).size;

  const openCreate = () => {
    setEditingId(null);
    setDomain('');
    setDescription('');
    setTechnologies([]);
    setTechDraft('');
    setIsActive(true);
    setEditorOpen(true);
  };

  const openEdit = (cat: (typeof list)[number]) => {
    setEditingId(cat._id);
    setDomain(cat.domain);
    setDescription(cat.description ?? '');
    setTechnologies(cat.technologies);
    setTechDraft('');
    setIsActive(cat.isActive);
    setEditorOpen(true);
  };

  const addTechChips = (raw: string) => {
    const items = raw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (items.length === 0) return;
    setTechnologies((prev) => Array.from(new Set([...prev, ...items])));
    setTechDraft('');
  };

  const removeTechChip = (tech: string) => {
    setTechnologies((prev) => prev.filter((t) => t !== tech));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedDomain = domain.trim();
    if (!trimmedDomain) {
      toast.error('Le nom du domaine / de la catégorie est requis.');
      return;
    }

    const pendingTechs = techDraft
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const finalTechs = Array.from(new Set([...technologies, ...pendingTechs]));

    setSaving(true);
    try {
      if (editingId) {
        await updateCategory({
          categoryId: editingId,
          domain: trimmedDomain,
          description: description.trim(),
          technologies: finalTechs,
          isActive,
        });
        toast.success('Catégorie mise à jour.');
      } else {
        await createCategory({
          domain: trimmedDomain,
          description: description.trim() || undefined,
          technologies: finalTechs,
        });
        toast.success('Catégorie créée.');
      }
      setEditorOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (categoryId: Id<'categories'>) => {
    setDeletingId(categoryId);
    try {
      await removeCategory({ categoryId });
      setConfirmDeleteId(null);
      toast.success('Catégorie supprimée.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleActive = async (cat: (typeof list)[number]) => {
    setTogglingId(cat._id);
    try {
      await updateCategory({
        categoryId: cat._id,
        isActive: !cat.isActive,
      });
      toast.success(cat.isActive ? 'Catégorie désactivée.' : 'Catégorie réactivée.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Impossible de modifier le statut.');
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3.5">
        <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Catégories
            </p>
            <p className="text-2xl font-extrabold text-foreground tabular-nums">{list.length}</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Actives
            </p>
            <p className="text-2xl font-extrabold text-[#1D9A56] tabular-nums">{activeCount}</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none col-span-2 lg:col-span-1">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Technologies
            </p>
            <p className="text-2xl font-extrabold text-[#FF5218] tabular-nums">{totalTechs}</p>
          </CardContent>
        </Card>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un domaine ou une techno..."
            className="h-9 pl-9 bg-white border-input rounded-xl text-xs"
          />
        </div>

        <Button
          type="button"
          onClick={openCreate}
          className="h-9 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 mr-1.5" />
          Nouvelle catégorie
        </Button>
      </div>

      {/* Category Cards Grid */}
      {categories === undefined ? (
        <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
          <CardContent className="p-8 text-center text-xs text-muted-foreground">
            Chargement des catégories…
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
          <CardContent className="p-8 text-center space-y-2">
            <FolderTree className="w-9 h-9 text-muted-foreground mx-auto opacity-50" />
            <p className="text-sm font-bold text-foreground">Aucune catégorie trouvée</p>
            <p className="text-xs text-muted-foreground">
              Ajoute une nouvelle catégorie pour organiser ton catalogue de formations.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((cat) => (
            <Card
              key={cat._id}
              className={`rounded-2xl border bg-white ring-0 py-0 shadow-none transition-colors ${
                cat.isActive
                  ? 'border-border hover:border-input'
                  : 'border-dashed border-input opacity-75'
              }`}
            >
              <CardContent className="p-5 space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-extrabold text-foreground truncate">
                        {cat.domain}
                      </h3>
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-bold px-2 py-0.5 h-auto ${
                          cat.isActive
                            ? 'bg-success-subtle text-success-foreground border-success-border'
                            : 'bg-muted text-[#5C5953] border-input'
                        }`}
                      >
                        {cat.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </div>
                    {cat.description && (
                      <p className="text-xs text-muted-foreground line-clamp-2">{cat.description}</p>
                    )}
                    <p className="text-[11px] font-mono text-[#8C877E]">/{cat.slug}</p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <Switch
                      checked={cat.isActive}
                      disabled={togglingId === cat._id}
                      onCheckedChange={() => void handleToggleActive(cat)}
                      aria-label={`Activer ou désactiver ${cat.domain}`}
                      className="mr-1 data-checked:bg-[#1D9A56] data-unchecked:bg-input"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      title="Modifier la catégorie"
                      onClick={() => openEdit(cat)}
                      className="h-8 w-8 text-muted-foreground hover:text-[#FF5218] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    {confirmDeleteId === cat._id ? (
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          loading={deletingId === cat._id}
                          onClick={() => void handleDelete(cat._id)}
                          className="h-7 px-2 rounded-lg bg-[#D9383A] hover:bg-[#B91C1C] text-white text-[10px] font-bold cursor-pointer"
                        >
                          Oui
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={deletingId === cat._id}
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-7 px-2 rounded-lg border-input text-[10px] font-bold cursor-pointer"
                        >
                          Non
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title="Supprimer la catégorie"
                        onClick={() => setConfirmDeleteId(cat._id)}
                        className="h-8 w-8 text-muted-foreground hover:text-[#D9383A] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                {/* Tech chips */}
                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-border">
                  {cat.technologies.length === 0 ? (
                    <span className="text-[11px] text-[#8C877E] italic">
                      Aucune technologie associée
                    </span>
                  ) : (
                    cat.technologies.map((tech) => (
                      <span
                        key={tech}
                        className="px-2.5 py-1 rounded-lg bg-background border border-border text-[11px] font-semibold text-[#3D3B37]"
                      >
                        {tech}
                      </span>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create / Edit Dialog */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="sm:max-w-lg rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              {editingId ? 'Modifier la catégorie' : 'Nouvelle catégorie'}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Organise tes domaines de formation et les technologies associées.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="cat-domain" className="text-xs font-semibold text-foreground">
                Nom du domaine / catégorie
              </Label>
              <Input
                id="cat-domain"
                required
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="Ex. Développement Web, IA, Mobile..."
                className="h-10 bg-white border-input rounded-xl text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cat-desc" className="text-xs font-semibold text-foreground">
                Description (optionnel)
              </Label>
              <Textarea
                id="cat-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Courte description du domaine..."
                className="bg-white border-input rounded-xl text-xs"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="cat-tech-input" className="text-xs font-semibold text-foreground">
                Technologies associées
              </Label>
              <div className="flex gap-2">
                <Input
                  id="cat-tech-input"
                  value={techDraft}
                  onChange={(e) => setTechDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addTechChips(techDraft);
                    }
                  }}
                  placeholder="Ex. React, Next.js (séparées par des virgules)"
                  className="h-9 bg-white border-input rounded-xl text-xs flex-1"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => addTechChips(techDraft)}
                  className="h-9 px-3 rounded-xl border-input text-xs font-bold cursor-pointer"
                >
                  Ajouter
                </Button>
              </div>
              {technologies.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {technologies.map((tech) => (
                    <span
                      key={tech}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-background border border-border text-[11px] font-semibold text-foreground"
                    >
                      {tech}
                      <button
                        type="button"
                        onClick={() => removeTechChip(tech)}
                        aria-label={`Retirer ${tech}`}
                        className="text-[#8C877E] hover:text-[#D9383A] cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {editingId && (
              <label className="flex items-center justify-between pt-2 border-t border-border cursor-pointer">
                <span className="text-xs font-semibold text-foreground">Catégorie active</span>
                <Switch
                  checked={isActive}
                  onCheckedChange={setIsActive}
                  className="data-checked:bg-[#1D9A56] data-unchecked:bg-input"
                />
              </label>
            )}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditorOpen(false)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                {editingId ? 'Enregistrer' : 'Créer la catégorie'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
