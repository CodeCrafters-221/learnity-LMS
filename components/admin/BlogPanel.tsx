'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery } from 'convex/react';
import {
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { BlogAutomationModal } from '@/components/admin/blog/BlogAutomationModal';
import { useAppState } from '@/components/providers/AppProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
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
import {
  BLOG_CATEGORIES,
  BLOG_STUDIO_AUTORUN_STORAGE_KEY,
  type BlogAutomationStartConfig,
} from '@/lib/core/blog-ai-stream';

export function BlogPanel() {
  const router = useRouter();
  const { state } = useAppState();
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Tous');
  const [automationOpen, setAutomationOpen] = useState(false);

  const posts = useQuery(api.blog.listAllPosts, {});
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

  const handleStartAutomatedArticle = (config: BlogAutomationStartConfig) => {
    try {
      window.sessionStorage.setItem(
        BLOG_STUDIO_AUTORUN_STORAGE_KEY,
        JSON.stringify(config)
      );
    } catch {
      toast.error('Impossible de préparer le lancement automatique dans le navigateur.');
      return;
    }
    router.push('/admin/blog/studio?autorun=1');
  };

  const handleToggleStatus = async (post: (typeof list)[number]) => {
    const next = post.status === 'published' ? 'draft' : 'published';
    try {
      await togglePublishStatus({ postId: post._id, status: next });
      toast.success(
        next === 'published' ? 'Article publié.' : 'Article repassé en brouillon.'
      );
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
        <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Total articles
            </p>
            <p className="text-2xl font-extrabold text-foreground tabular-nums">
              {list.length}
            </p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Publiés
            </p>
            <p className="text-2xl font-extrabold text-[#1D9A56] tabular-nums">
              {publishedCount}
            </p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Brouillons
            </p>
            <p className="text-2xl font-extrabold text-muted-foreground tabular-nums">
              {draftCount}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un article..."
              className="h-9 pl-9 bg-white border-input rounded-xl text-xs"
            />
          </div>

          <Select
            value={categoryFilter}
            onValueChange={(v) => setCategoryFilter(v ?? 'Tous')}
          >
            <SelectTrigger className="w-40 !h-9 bg-white border-input rounded-xl text-xs">
              <SelectValue>{categoryFilter}</SelectValue>
            </SelectTrigger>
            <SelectContent className="bg-white border-border rounded-xl">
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

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setAutomationOpen(true)}
            className="h-9 px-4 rounded-xl bg-[#FFF1EB] hover:bg-[#FFE3D6] border-[#FFD8C7] text-[#FF5218] text-xs font-bold cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 mr-1.5" />
            Automatiser avec l’IA
          </Button>
          <Button
            nativeButton={false}
            render={
              <Link
                href="/admin/blog/studio"
                className="h-9 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
              />
            }
          >
            <Plus className="w-3.5 h-3.5 mr-1.5" />
            Nouvel article
          </Button>
        </div>
      </div>

      {/* Articles Table */}
      <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none overflow-hidden">
        {posts === undefined ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            Chargement des articles…
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-bold text-foreground">
              Aucun article dans Convex
            </p>
            <p className="text-xs text-muted-foreground">
              Lance le Studio Blog IA pour rédiger un article en temps réel : il apparaîtra immédiatement sur{' '}
              <code>/blog</code>.
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-background">
                <TableHead className="text-[11px] font-bold">Article</TableHead>
                <TableHead className="text-[11px] font-bold">Catégorie</TableHead>
                <TableHead className="text-[11px] font-bold">Lecture</TableHead>
                <TableHead className="text-[11px] font-bold">Statut</TableHead>
                <TableHead className="text-[11px] font-bold text-right">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((post) => (
                <TableRow key={post._id} className="hover:bg-background">
                  <TableCell className="max-w-sm">
                    <Link
                      href={`/admin/blog/studio/${post._id}`}
                      className="flex items-center gap-2 group"
                    >
                      {post.featured && (
                        <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground group-hover:text-[#FF5218] transition-colors truncate">
                          {post.title}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                          /blog/{post.slug}
                        </p>
                      </div>
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Badge className="bg-background text-[#3D3B37] border border-border text-[10px] font-bold">
                      {post.category}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {post.readTime}
                  </TableCell>
                  <TableCell>
                    {post.status === 'published' ? (
                      <Badge className="bg-success-subtle text-success-foreground border border-success-border text-[10px] font-bold">
                        Publié
                      </Badge>
                    ) : (
                      <Badge className="bg-muted text-[#5C5953] border border-input text-[10px] font-bold">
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
                        title={
                          post.featured ? 'Retirer de la une' : 'Mettre à la une'
                        }
                        onClick={() => void handleToggleFeatured(post)}
                        className="h-7 w-7 text-muted-foreground hover:text-amber-500 cursor-pointer"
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
                        title={
                          post.status === 'published'
                            ? 'Passer en brouillon'
                            : 'Publier'
                        }
                        onClick={() => void handleToggleStatus(post)}
                        className="h-7 w-7 text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        {post.status === 'published' ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </Button>
                      <Button
                        nativeButton={false}
                        variant="ghost"
                        size="icon"
                        title="Ouvrir dans le Studio IA"
                        render={<Link href={`/admin/blog/studio/${post._id}`} />}
                        className="h-7 w-7 text-muted-foreground hover:text-[#FF5218]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title="Supprimer"
                        onClick={() => void handleDelete(post._id)}
                        className="h-7 w-7 text-muted-foreground hover:text-[#C93B10] cursor-pointer"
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

      <BlogAutomationModal
        open={automationOpen}
        onOpenChange={setAutomationOpen}
        courses={courses}
        onStartGeneration={handleStartAutomatedArticle}
      />
    </div>
  );
}
