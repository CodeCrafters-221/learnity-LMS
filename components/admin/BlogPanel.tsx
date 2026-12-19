'use client';

import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import {
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { useAppState } from '@/components/providers/AppProvider';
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
import { Textarea } from '@/components/ui/textarea';

type AccentVariant = 'orange' | 'yellow' | 'cream' | 'dark' | 'peach';

type BlogSectionDraft = {
  heading?: string;
  body: string;
  codeLanguage?: string;
  code?: string;
  calloutTitle?: string;
  calloutBody?: string;
};

const BLOG_CATEGORIES = ['Tutoriels', 'JavaScript', 'React', 'Mobile', 'IA', 'Carrière'];
const ACCENT_VARIANTS: { value: AccentVariant; label: string }[] = [
  { value: 'orange', label: 'Orange' },
  { value: 'yellow', label: 'Jaune' },
  { value: 'cream', label: 'Crème' },
  { value: 'dark', label: 'Noir' },
  { value: 'peach', label: 'Pêche' },
];

export function BlogPanel() {
  const { state } = useAppState();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Tous');
  const [editorOpen, setEditorOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<Id<'blogPosts'> | null>(null);

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [category, setCategory] = useState('Tutoriels');
  const [excerpt, setExcerpt] = useState('');
  const [readTime, setReadTime] = useState('Lecture 5 min');
  const [accentVariant, setAccentVariant] = useState<AccentVariant>('orange');
  const [iconText, setIconText] = useState('</>');
  const [associatedCourseSlug, setAssociatedCourseSlug] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [featured, setFeatured] = useState(false);
  const [status, setStatus] = useState<'published' | 'draft'>('published');
  const [sections, setSections] = useState<BlogSectionDraft[]>([{ heading: '', body: '' }]);

  const posts = useQuery(api.blog.listAllPosts, {});
  const createPost = useMutation(api.blog.createPost);
  const updatePost = useMutation(api.blog.updatePost);
  const togglePublishStatus = useMutation(api.blog.togglePublishStatus);
  const deletePost = useMutation(api.blog.deletePost);

  const courses = (state?.courses ?? []).filter((c) => c.status === 'Publié');
  const list = posts ?? [];
  const filtered = list.filter((p) => {
    if (categoryFilter !== 'Tous' && p.category !== categoryFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        p.title.toLowerCase().includes(q) ||
        p.excerpt.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const publishedCount = list.filter((p) => p.status === 'published').length;
  const draftCount = list.filter((p) => p.status === 'draft').length;

  const openCreate = () => {
    setEditingId(null);
    setTitle('');
    setSlug('');
    setCategory('Tutoriels');
    setExcerpt('');
    setReadTime('Lecture 5 min');
    setAccentVariant('orange');
    setIconText('</>');
    setAssociatedCourseSlug('');
    setTagsText('');
    setFeatured(false);
    setStatus('published');
    setSections([{ heading: '', body: '' }]);
    setEditorOpen(true);
  };

  const openEdit = (post: (typeof list)[number]) => {
    setEditingId(post._id);
    setTitle(post.title);
    setSlug(post.slug);
    setCategory(post.category);
    setExcerpt(post.excerpt);
    setReadTime(post.readTime);
    setAccentVariant(post.accentVariant);
    setIconText(post.iconText);
    setAssociatedCourseSlug(post.associatedCourseSlug);
    setTagsText(post.tags.join(', '));
    setFeatured(Boolean(post.featured));
    setStatus(post.status);
    setSections(post.sections.length > 0 ? post.sections : [{ heading: '', body: '' }]);
    setEditorOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !excerpt.trim()) {
      toast.error('Le titre et le résumé sont obligatoires.');
      return;
    }

    const cleanedTags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const cleanedSections = sections
      .map((s) => ({
        ...(s.heading?.trim() ? { heading: s.heading.trim() } : {}),
        body: s.body.trim(),
        ...(s.code?.trim()
          ? {
              code: s.code,
              codeLanguage: s.codeLanguage?.trim() || 'JAVASCRIPT',
            }
          : {}),
        ...(s.calloutBody?.trim()
          ? {
              calloutTitle: s.calloutTitle?.trim() || 'MÉTHODE',
              calloutBody: s.calloutBody.trim(),
            }
          : {}),
      }))
      .filter((s) => s.body.length > 0);

    setSaving(true);
    try {
      if (editingId) {
        await updatePost({
          postId: editingId,
          title: title.trim(),
          slug: slug.trim() || undefined,
          category,
          excerpt: excerpt.trim(),
          readTime: readTime.trim() || 'Lecture 5 min',
          accentVariant,
          iconText: iconText.trim() || '</>',
          associatedCourseSlug: associatedCourseSlug.trim(),
          tags: cleanedTags,
          featured,
          status,
          sections: cleanedSections,
        });
        toast.success('Article mis à jour.');
      } else {
        await createPost({
          title: title.trim(),
          slug: slug.trim() || undefined,
          category,
          excerpt: excerpt.trim(),
          readTime: readTime.trim() || 'Lecture 5 min',
          accentVariant,
          iconText: iconText.trim() || '</>',
          associatedCourseSlug: associatedCourseSlug.trim(),
          tags: cleanedTags,
          featured,
          status,
          sections: cleanedSections,
        });
        toast.success('Article créé et enregistré.');
      }
      setEditorOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (post: (typeof list)[number]) => {
    const next = post.status === 'published' ? 'draft' : 'published';
    try {
      await togglePublishStatus({ postId: post._id, status: next });
      toast.success(next === 'published' ? 'Article publié.' : 'Article repassé en brouillon.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action impossible.');
    }
  };

  const handleToggleFeatured = async (post: (typeof list)[number]) => {
    try {
      await updatePost({ postId: post._id, featured: !post.featured });
      toast.success(post.featured ? 'Retiré de la une.' : 'Mis à la une !');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action impossible.');
    }
  };

  const handleDelete = async (postId: Id<'blogPosts'>) => {
    try {
      await deletePost({ postId });
      toast.success('Article supprimé.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Suppression impossible.');
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3.5">
        <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
              Total articles
            </p>
            <p className="text-2xl font-extrabold text-[#141413] tabular-nums">{list.length}</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
              Publiés
            </p>
            <p className="text-2xl font-extrabold text-[#1D9A56] tabular-nums">{publishedCount}</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
              Brouillons
            </p>
            <p className="text-2xl font-extrabold text-[#6E6B65] tabular-nums">{draftCount}</p>
          </CardContent>
        </Card>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-[#6E6B65] absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un article..."
              className="h-9 pl-9 bg-white border-[#D8D4CC] rounded-xl text-xs"
            />
          </div>

          <Select value={categoryFilter} onValueChange={(v) => setCategoryFilter(v ?? 'Tous')}>
            <SelectTrigger className="w-40 !h-9 bg-white border-[#D8D4CC] rounded-xl text-xs">
              <SelectValue>{categoryFilter}</SelectValue>
            </SelectTrigger>
            <SelectContent className="bg-white border-[#E8E5DE] rounded-xl">
              <SelectItem value="Tous" className="text-xs">
                Toutes catégories
              </SelectItem>
              {BLOG_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c} className="text-xs">
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button
          type="button"
          onClick={openCreate}
          className="h-9 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 mr-1.5" />
          Nouvel article
        </Button>
      </div>

      {/* Articles Table */}
      <Card className="rounded-2xl border border-[#E8E5DE] bg-white ring-0 py-0 shadow-none overflow-hidden">
        {posts === undefined ? (
          <div className="p-8 text-center text-xs text-[#6E6B65]">Chargement des articles…</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-bold text-[#141413]">Aucun article dans Convex</p>
            <p className="text-xs text-[#6E6B65]">
              Crée ton premier article éditorial ci-dessus : il apparaîtra immédiatement sur{' '}
              <code>/blog</code>.
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-[#FAF8F5]">
                <TableHead className="text-[11px] font-bold">Article</TableHead>
                <TableHead className="text-[11px] font-bold">Catégorie</TableHead>
                <TableHead className="text-[11px] font-bold">Lecture</TableHead>
                <TableHead className="text-[11px] font-bold">Statut</TableHead>
                <TableHead className="text-[11px] font-bold text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((post) => (
                <TableRow key={post._id} className="hover:bg-[#FAF8F5]">
                  <TableCell className="max-w-sm">
                    <div className="flex items-center gap-2">
                      {post.featured && (
                        <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#141413] truncate">{post.title}</p>
                        <p className="text-[11px] text-[#6E6B65] truncate">/blog/{post.slug}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge className="bg-[#FAF8F5] text-[#3D3B37] border border-[#E8E5DE] text-[10px] font-bold">
                      {post.category}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-[#6E6B65]">{post.readTime}</TableCell>
                  <TableCell>
                    {post.status === 'published' ? (
                      <Badge className="bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0] text-[10px] font-bold">
                        Publié
                      </Badge>
                    ) : (
                      <Badge className="bg-[#F1EFEA] text-[#5C5953] border border-[#D8D4CC] text-[10px] font-bold">
                        Brouillon
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title={post.featured ? 'Retirer de la une' : 'Mettre à la une'}
                        onClick={() => void handleToggleFeatured(post)}
                        className="h-7 w-7 text-[#6E6B65] hover:text-amber-500 cursor-pointer"
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            post.featured ? 'text-amber-500 fill-amber-500' : ''
                          }`}
                        />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title={post.status === 'published' ? 'Passer en brouillon' : 'Publier'}
                        onClick={() => void handleToggleStatus(post)}
                        className="h-7 w-7 text-[#6E6B65] hover:text-[#141413] cursor-pointer"
                      >
                        {post.status === 'published' ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title="Modifier"
                        onClick={() => openEdit(post)}
                        className="h-7 w-7 text-[#6E6B65] hover:text-[#FF5218] cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title="Supprimer"
                        onClick={() => void handleDelete(post._id)}
                        className="h-7 w-7 text-[#6E6B65] hover:text-[#C93B10] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* Create / Edit Blog Post Dialog */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-[#E8E5DE] bg-white p-0 overflow-hidden">
          <DialogHeader className="p-6 pb-4 border-b border-[#F1EFEA]">
            <DialogTitle className="text-lg font-extrabold text-[#141413]">
              {editingId ? 'Modifier l’article' : 'Nouvel article de blog'}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#6E6B65]">
              Rédige et publie un article visible par tous les visiteurs et étudiants sur /blog.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-semibold">Titre</Label>
                <Input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex. Bien démarrer avec Next.js et Convex"
                  className="h-9 bg-white border-[#D8D4CC] rounded-xl text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Slug (optionnel)</Label>
                <Input
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="auto-généré depuis le titre"
                  className="h-9 bg-white border-[#D8D4CC] rounded-xl text-xs font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Catégorie</Label>
                <Select value={category} onValueChange={(v) => v && setCategory(v)}>
                  <SelectTrigger className="w-full !h-9 bg-white border-[#D8D4CC] rounded-xl text-xs">
                    <SelectValue>{category}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="bg-white border-[#E8E5DE] rounded-xl">
                    {BLOG_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c} className="text-xs">
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-semibold">Résumé (excerpt)</Label>
                <Textarea
                  required
                  rows={2}
                  value={excerpt}
                  onChange={(e) => setExcerpt(e.target.value)}
                  placeholder="Court résumé affiché sur la page /blog..."
                  className="bg-white border-[#D8D4CC] rounded-xl text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Temps de lecture</Label>
                <Input
                  value={readTime}
                  onChange={(e) => setReadTime(e.target.value)}
                  placeholder="Lecture 5 min"
                  className="h-9 bg-white border-[#D8D4CC] rounded-xl text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Symbole visuel</Label>
                <Input
                  value={iconText}
                  onChange={(e) => setIconText(e.target.value)}
                  placeholder="</>"
                  className="h-9 bg-white border-[#D8D4CC] rounded-xl text-xs font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Couleur de carte</Label>
                <Select
                  value={accentVariant}
                  onValueChange={(v) => v && setAccentVariant(v as AccentVariant)}
                >
                  <SelectTrigger className="w-full !h-9 bg-white border-[#D8D4CC] rounded-xl text-xs">
                    <SelectValue>
                      {ACCENT_VARIANTS.find((a) => a.value === accentVariant)?.label ?? 'Orange'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="bg-white border-[#E8E5DE] rounded-xl">
                    {ACCENT_VARIANTS.map((a) => (
                      <SelectItem key={a.value} value={a.value} className="text-xs">
                        {a.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Cours associé (slug)</Label>
                <Select
                  value={associatedCourseSlug || '__none__'}
                  onValueChange={(v) => setAssociatedCourseSlug(v === '__none__' ? '' : (v ?? ''))}
                >
                  <SelectTrigger className="w-full !h-9 bg-white border-[#D8D4CC] rounded-xl text-xs">
                    <SelectValue>
                      {associatedCourseSlug
                        ? courses.find((c) => c.slug === associatedCourseSlug)?.title ??
                          associatedCourseSlug
                        : 'Aucun'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="bg-white border-[#E8E5DE] rounded-xl">
                    <SelectItem value="__none__" className="text-xs">
                      Aucun
                    </SelectItem>
                    {courses.map((c) => (
                      <SelectItem key={c.slug} value={c.slug} className="text-xs">
                        {c.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-semibold">Tags (séparés par des virgules)</Label>
                <Input
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="JavaScript, React, Débutant"
                  className="h-9 bg-white border-[#D8D4CC] rounded-xl text-xs"
                />
              </div>

              <div className="flex items-center gap-6 sm:col-span-2 pt-1">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <Switch checked={featured} onCheckedChange={setFeatured} />
                  <span>À la une</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <Switch
                    checked={status === 'published'}
                    onCheckedChange={(checked) => setStatus(checked ? 'published' : 'draft')}
                  />
                  <span>Publier immédiatement</span>
                </label>
              </div>
            </div>

            {/* Sections Editor */}
            <div className="space-y-3 pt-4 border-t border-[#F1EFEA]">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-extrabold uppercase tracking-wider text-[#6E6B65]">
                  Sections de l’article
                </Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSections((prev) => [...prev, { heading: '', body: '' }])}
                  className="h-8 rounded-lg border-[#D8D4CC] text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3 h-3 mr-1" />
                  Ajouter une section
                </Button>
              </div>

              {sections.map((sec, idx) => (
                <div
                  key={idx}
                  className="rounded-xl bg-[#FAF8F5] border border-[#E8E5DE] p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#6E6B65]">
                      Section {idx + 1}
                    </span>
                    {sections.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setSections((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="h-6 px-2 text-[11px] text-[#C93B10] cursor-pointer"
                      >
                        Supprimer
                      </Button>
                    )}
                  </div>
                  <Input
                    value={sec.heading ?? ''}
                    onChange={(e) =>
                      setSections((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, heading: e.target.value } : s))
                      )
                    }
                    placeholder="Titre de la section (optionnel)"
                    className="h-8 bg-white border-[#D8D4CC] rounded-lg text-xs"
                  />
                  <Textarea
                    required
                    rows={3}
                    value={sec.body}
                    onChange={(e) =>
                      setSections((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, body: e.target.value } : s))
                      )
                    }
                    placeholder="Paragraphe de la section..."
                    className="bg-white border-[#D8D4CC] rounded-lg text-xs"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Input
                      value={sec.codeLanguage ?? ''}
                      onChange={(e) =>
                        setSections((prev) =>
                          prev.map((s, i) =>
                            i === idx ? { ...s, codeLanguage: e.target.value } : s
                          )
                        )
                      }
                      placeholder="Langage code (ex: JS)"
                      className="h-8 bg-white border-[#D8D4CC] rounded-lg text-[11px]"
                    />
                    <Textarea
                      rows={2}
                      value={sec.code ?? ''}
                      onChange={(e) =>
                        setSections((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, code: e.target.value } : s))
                        )
                      }
                      placeholder="Extrait de code (optionnel)"
                      className="sm:col-span-2 bg-white border-[#D8D4CC] rounded-lg text-[11px] font-mono"
                    />
                  </div>
                </div>
              ))}
            </div>

            <DialogFooter className="pt-4 border-t border-[#F1EFEA]">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditorOpen(false)}
                className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                {editingId ? 'Enregistrer' : 'Créer l’article'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
