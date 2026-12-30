'use client';

import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import {
  Loader2,
  Lock,
  MessageSquare,
  Pin,
  Search,
  Send,
  ThumbsUp,
  Trash2,
  Unlock,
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
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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

type Category = 'Général' | 'Entraide' | 'Projet' | 'Bug' | 'Ressources';
const CATEGORIES: Category[] = ['Général', 'Entraide', 'Projet', 'Bug', 'Ressources'];

export function CommunityPanel() {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Tous' | Category>('Tous');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'pinned' | 'locked'>('all');
  const [activeId, setActiveId] = useState<Id<'discussions'> | null>(null);
  const [replyText, setReplyText] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);

  const discussions = useQuery(api.community.listDiscussions, {
    category: categoryFilter === 'Tous' ? undefined : categoryFilter,
  });
  const activeThread = useQuery(
    api.community.getDiscussionWithReplies,
    activeId ? { discussionId: activeId } : 'skip'
  );

  const setDiscussionStatus = useMutation(api.community.setDiscussionStatus);
  const deleteDiscussion = useMutation(api.community.deleteDiscussion);
  const createReply = useMutation(api.community.createReply);
  const deleteReply = useMutation(api.community.deleteReply);

  const list = discussions ?? [];
  const filtered = list.filter((d) => {
    if (statusFilter !== 'all' && d.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        d.title.toLowerCase().includes(q) ||
        d.content.toLowerCase().includes(q) ||
        d.authorName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const pinnedCount = list.filter((d) => d.status === 'pinned').length;
  const lockedCount = list.filter((d) => d.status === 'locked').length;
  const totalReplies = list.reduce((sum, d) => sum + d.repliesCount, 0);

  const handleStatus = async (
    discussionId: Id<'discussions'>,
    status: 'published' | 'pinned' | 'locked'
  ) => {
    try {
      await setDiscussionStatus({ discussionId, status });
      toast.success(
        status === 'pinned'
          ? 'Discussion épinglée.'
          : status === 'locked'
            ? 'Discussion verrouillée.'
            : 'Discussion rétablie en publiée.'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action impossible.');
    }
  };

  const handleDelete = async (discussionId: Id<'discussions'>) => {
    try {
      await deleteDiscussion({ discussionId });
      if (activeId === discussionId) setActiveId(null);
      toast.success('Discussion supprimée.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Suppression impossible.');
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeId || !replyText.trim()) return;
    setSubmittingReply(true);
    try {
      await createReply({ postId: activeId, content: replyText.trim() });
      setReplyText('');
      toast.success('Réponse modérateur publiée.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Impossible de répondre.');
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleDeleteReply = async (replyId: Id<'discussionReplies'>) => {
    try {
      await deleteReply({ replyId });
      toast.success('Réponse supprimée.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Suppression impossible.');
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Discussions
            </p>
            <p className="text-2xl font-extrabold text-foreground tabular-nums">{list.length}</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Épinglées
            </p>
            <p className="text-2xl font-extrabold text-[#FF5218] tabular-nums">{pinnedCount}</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Verrouillées
            </p>
            <p className="text-2xl font-extrabold text-foreground tabular-nums">{lockedCount}</p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
          <CardContent className="p-4 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Réponses totales
            </p>
            <p className="text-2xl font-extrabold text-foreground tabular-nums">{totalReplies}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par titre, contenu ou auteur..."
            className="h-9 pl-9 bg-white border-input rounded-xl text-xs"
          />
        </div>

        <Select
          value={categoryFilter}
          onValueChange={(val) => setCategoryFilter((val ?? 'Tous') as 'Tous' | Category)}
        >
          <SelectTrigger className="w-40 !h-9 bg-white border-input rounded-xl text-xs">
            <SelectValue>{categoryFilter}</SelectValue>
          </SelectTrigger>
          <SelectContent className="bg-white border-border rounded-xl">
            <SelectItem value="Tous" className="text-xs">
              Toutes catégories
            </SelectItem>
            {CATEGORIES.map((c) => (
              <SelectItem key={c} value={c} className="text-xs">
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={statusFilter}
          onValueChange={(val) =>
            setStatusFilter((val ?? 'all') as 'all' | 'published' | 'pinned' | 'locked')
          }
        >
          <SelectTrigger className="w-40 !h-9 bg-white border-input rounded-xl text-xs">
            <SelectValue>
              {statusFilter === 'all'
                ? 'Tous statuts'
                : statusFilter === 'pinned'
                  ? 'Épinglées'
                  : statusFilter === 'locked'
                    ? 'Verrouillées'
                    : 'Publiées'}
            </SelectValue>
          </SelectTrigger>
          <SelectContent className="bg-white border-border rounded-xl">
            <SelectItem value="all" className="text-xs">
              Tous statuts
            </SelectItem>
            <SelectItem value="published" className="text-xs">
              Publiées
            </SelectItem>
            <SelectItem value="pinned" className="text-xs">
              Épinglées
            </SelectItem>
            <SelectItem value="locked" className="text-xs">
              Verrouillées
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none overflow-hidden">
        {discussions === undefined ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            Chargement des discussions…
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            Aucune discussion trouvée pour ces filtres.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-background">
                <TableHead className="text-[11px] font-bold">Discussion</TableHead>
                <TableHead className="text-[11px] font-bold">Catégorie</TableHead>
                <TableHead className="text-[11px] font-bold">Auteur</TableHead>
                <TableHead className="text-[11px] font-bold text-center">Votes</TableHead>
                <TableHead className="text-[11px] font-bold text-center">Réponses</TableHead>
                <TableHead className="text-[11px] font-bold">Statut</TableHead>
                <TableHead className="text-[11px] font-bold text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((post) => (
                <TableRow key={post._id} className="hover:bg-background">
                  <TableCell className="max-w-xs">
                    <button
                      type="button"
                      onClick={() => setActiveId(post._id)}
                      className="text-left cursor-pointer"
                    >
                      <p className="text-xs font-bold text-foreground hover:text-[#FF5218] truncate">
                        {post.title}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">{post.content}</p>
                    </button>
                  </TableCell>
                  <TableCell>
                    <Badge className="bg-background text-[#3D3B37] border border-border text-[10px] font-bold">
                      {post.category}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-[#3D3B37]">
                    <div className="font-semibold">{post.authorName}</div>
                    <div className="text-[10px] text-muted-foreground">{post.authorRole}</div>
                  </TableCell>
                  <TableCell className="text-center text-xs font-bold tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <ThumbsUp className="w-3 h-3 text-[#FF5218]" />
                      {post.upvotesCount}
                    </span>
                  </TableCell>
                  <TableCell className="text-center text-xs font-bold tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="w-3 h-3 text-muted-foreground" />
                      {post.repliesCount}
                    </span>
                  </TableCell>
                  <TableCell>
                    {post.status === 'pinned' ? (
                      <Badge className="bg-[#FFF4EE] text-[#D94312] border border-[#F9C6B3] text-[10px] font-bold">
                        Épinglée
                      </Badge>
                    ) : post.status === 'locked' ? (
                      <Badge className="bg-muted text-[#5C5953] border border-input text-[10px] font-bold">
                        Verrouillée
                      </Badge>
                    ) : (
                      <Badge className="bg-success-subtle text-success-foreground border border-success-border text-[10px] font-bold">
                        Publiée
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title={post.status === 'pinned' ? 'Désépingler' : 'Épingler'}
                        onClick={() =>
                          void handleStatus(
                            post._id,
                            post.status === 'pinned' ? 'published' : 'pinned'
                          )
                        }
                        className="h-7 w-7 text-muted-foreground hover:text-[#FF5218] cursor-pointer"
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        title={post.status === 'locked' ? 'Déverrouiller' : 'Verrouiller'}
                        onClick={() =>
                          void handleStatus(
                            post._id,
                            post.status === 'locked' ? 'published' : 'locked'
                          )
                        }
                        className="h-7 w-7 text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        {post.status === 'locked' ? (
                          <Unlock className="w-3.5 h-3.5" />
                        ) : (
                          <Lock className="w-3.5 h-3.5" />
                        )}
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

      {/* Thread Moderation Dialog */}
      <Dialog
        open={activeId !== null}
        onOpenChange={(open) => {
          if (!open) {
            setActiveId(null);
            setReplyText('');
          }
        }}
      >
        <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border border-border bg-white p-0 overflow-hidden">
          {!activeThread ? (
            <div className="p-8 text-center text-xs text-muted-foreground">Chargement…</div>
          ) : (
            <>
              <DialogHeader className="p-6 pb-4 border-b border-border space-y-1.5">
                <DialogTitle className="text-lg font-extrabold text-foreground">
                  {activeThread.post.title}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Par {activeThread.post.authorName} ({activeThread.post.authorRole}) ·{' '}
                  {activeThread.post.category} ·{' '}
                  {new Date(activeThread.post.createdAt).toLocaleDateString('fr-FR')}
                </DialogDescription>
              </DialogHeader>

              <div className="flex-1 overflow-y-auto p-6 space-y-4">
                <p className="text-sm text-[#3D3B37] whitespace-pre-wrap leading-relaxed">
                  {activeThread.post.content}
                </p>

                <div className="space-y-2.5 pt-3 border-t border-border">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                    {activeThread.replies.length} réponse(s)
                  </p>
                  {activeThread.replies.map((reply) => (
                    <div
                      key={reply._id}
                      className="rounded-xl bg-background border border-border p-3.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground">
                          <strong className="text-foreground">{reply.authorName}</strong> (
                          {reply.authorRole})
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => void handleDeleteReply(reply._id)}
                          className="h-6 w-6 text-muted-foreground hover:text-[#C93B10] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                      <p className="text-xs text-[#3D3B37] whitespace-pre-wrap">{reply.content}</p>
                    </div>
                  ))}
                </div>
              </div>

              {activeThread.post.status !== 'locked' && (
                <form
                  onSubmit={handleReply}
                  className="p-4 border-t border-border bg-background flex gap-2"
                >
                  <Input
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Répondre en tant qu’administrateur..."
                    className="h-9 bg-white border-input rounded-xl text-xs flex-1"
                    required
                  />
                  <Button
                    type="submit"
                    disabled={submittingReply || !replyText.trim()}
                    className="h-9 px-4 rounded-xl bg-[#141413] hover:bg-[#FF5218] text-white text-xs font-bold cursor-pointer"
                  >
                    {submittingReply ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5 mr-1" />
                        Répondre
                      </>
                    )}
                  </Button>
                </form>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
