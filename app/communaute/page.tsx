'use client';

import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import {
  Loader2,
  Lock,
  MessageSquare,
  Pin,
  PlusCircle,
  Send,
  ThumbsUp,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { LearnerShell } from '@/components/layout/LearnerShell';
import { useAppState } from '@/components/providers/AppProvider';
import { isAdminRole } from '@/lib/core/rbac';
import { canAccessUnchk } from '@/lib/core/unchk-access';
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';

type Category = 'Général' | 'Entraide' | 'Projet' | 'Bug' | 'Ressources';
const CATEGORIES: Category[] = ['Général', 'Entraide', 'Projet', 'Bug', 'Ressources'];

export default function CommunityPage() {
  const { state } = useAppState();
  const showUnchk = canAccessUnchk(state?.user);
  const [selectedCategory, setSelectedCategory] = useState<'Tous' | Category>('Tous');
  const [creatingPost, setCreatingPost] = useState(false);
  const [submittingPost, setSubmittingPost] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newCat, setNewCat] = useState<Category>('Entraide');

  const [activeDiscussionId, setActiveDiscussionId] = useState<Id<'discussions'> | null>(null);
  const [replyText, setReplyText] = useState('');
  const [submittingReply, setSubmittingReply] = useState(false);

  const me = useQuery(api.users.me);
  const isModerator = Boolean(me && isAdminRole(me.roleName));
  const currentUserId = me ? String(me._id) : null;

  const discussions = useQuery(api.community.listDiscussions, {
    category: selectedCategory === 'Tous' ? undefined : selectedCategory,
  });

  const activeThread = useQuery(
    api.community.getDiscussionWithReplies,
    activeDiscussionId ? { discussionId: activeDiscussionId } : 'skip'
  );

  const createDiscussion = useMutation(api.community.createDiscussion);
  const createReply = useMutation(api.community.createReply);
  const upvoteDiscussion = useMutation(api.community.upvoteDiscussion).withOptimisticUpdate(
    (store, args) => {
      if (!currentUserId) return;
      const togglePost = <T extends { _id: string; upvotesCount: number; upvotedUserIds: string[] }>(post: T): T => {
        if (post._id !== args.discussionId) return post;
        const hasUpvoted = post.upvotedUserIds.includes(currentUserId);
        return {
          ...post,
          upvotesCount: Math.max(0, post.upvotesCount + (hasUpvoted ? -1 : 1)),
          upvotedUserIds: hasUpvoted
            ? post.upvotedUserIds.filter((id) => id !== currentUserId)
            : [...post.upvotedUserIds, currentUserId],
        };
      };

      const listArgs = {
        category: selectedCategory === 'Tous' ? undefined : selectedCategory,
      };
      const posts = store.getQuery(api.community.listDiscussions, listArgs);
      if (posts) {
        store.setQuery(
          api.community.listDiscussions,
          listArgs,
          posts.map((post) => togglePost(post))
        );
      }

      const thread = store.getQuery(api.community.getDiscussionWithReplies, {
        discussionId: args.discussionId,
      });
      if (thread) {
        store.setQuery(
          api.community.getDiscussionWithReplies,
          { discussionId: args.discussionId },
          { ...thread, post: togglePost(thread.post) }
        );
      }
    }
  );
  const setDiscussionStatus = useMutation(api.community.setDiscussionStatus);
  const deleteDiscussion = useMutation(api.community.deleteDiscussion);
  const deleteReply = useMutation(api.community.deleteReply);

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;
    if (!state?.user && !me) {
      toast.error('Connecte-toi pour publier une discussion.');
      return;
    }

    setSubmittingPost(true);
    try {
      await createDiscussion({
        title: newTitle.trim(),
        content: newContent.trim(),
        category: newCat,
      });
      toast.success('Discussion publiée dans la communauté !');
      setNewTitle('');
      setNewContent('');
      setCreatingPost(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Publication impossible.');
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleUpvote = async (discussionId: Id<'discussions'>) => {
    if (!state?.user && !me) {
      toast.error('Connecte-toi pour voter.');
      return;
    }
    try {
      await upvoteDiscussion({ discussionId });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action impossible.');
    }
  };

  const handleCreateReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDiscussionId || !replyText.trim()) return;
    if (!state?.user && !me) {
      toast.error('Connecte-toi pour répondre.');
      return;
    }

    setSubmittingReply(true);
    try {
      await createReply({
        postId: activeDiscussionId,
        content: replyText.trim(),
      });
      setReplyText('');
      toast.success('Réponse publiée !');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Impossible d’envoyer la réponse.');
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleTogglePin = async (
    discussionId: Id<'discussions'>,
    currentStatus: 'published' | 'pinned' | 'locked'
  ) => {
    try {
      const nextStatus = currentStatus === 'pinned' ? 'published' : 'pinned';
      await setDiscussionStatus({ discussionId, status: nextStatus });
      toast.success(nextStatus === 'pinned' ? 'Discussion épinglée.' : 'Discussion désépinglée.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action impossible.');
    }
  };

  const handleToggleLock = async (
    discussionId: Id<'discussions'>,
    currentStatus: 'published' | 'pinned' | 'locked'
  ) => {
    try {
      const nextStatus = currentStatus === 'locked' ? 'published' : 'locked';
      await setDiscussionStatus({ discussionId, status: nextStatus });
      toast.success(
        nextStatus === 'locked' ? 'Discussion verrouillée.' : 'Discussion déverrouillée.'
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action impossible.');
    }
  };

  const handleDeleteDiscussion = async (discussionId: Id<'discussions'>) => {
    try {
      await deleteDiscussion({ discussionId });
      if (activeDiscussionId === discussionId) setActiveDiscussionId(null);
      toast.success('Discussion supprimée.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Suppression impossible.');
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

  const list = discussions ?? [];

  return (
    <LearnerShell>
      <div className="space-y-6 max-w-5xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#FFF4EE] px-3 py-1 text-xs font-bold text-[#FF5218]">
              <Users className="w-3.5 h-3.5" />
              <span>{showUnchk ? 'COMMUNAUTÉ LEARNITY & UNCHK' : 'COMMUNAUTÉ LEARNITY'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Espace d’Entraide &amp; Discussions
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Pose tes questions, partage tes projets et collabore avec la communauté étudiante.
            </p>
          </div>

          <Dialog open={creatingPost} onOpenChange={setCreatingPost}>
            <DialogTrigger
              render={
                <Button
                  type="button"
                  className="h-10 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
                />
              }
            >
              <PlusCircle className="w-4 h-4 mr-1.5" />
              Nouvelle discussion
            </DialogTrigger>
            <DialogContent className="sm:max-w-lg rounded-2xl border border-border bg-white p-6">
              <DialogHeader>
                <DialogTitle className="text-lg font-extrabold text-foreground">
                  Créer une discussion
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Partage une question ou un projet avec les autres apprenants.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreatePost} className="space-y-4 pt-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground">Catégorie</Label>
                  <Select
                    value={newCat}
                    onValueChange={(val) => {
                      if (val) setNewCat(val as Category);
                    }}
                  >
                    <SelectTrigger className="w-full !h-10 px-3 rounded-xl border-input bg-white text-sm">
                      <SelectValue>{newCat}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border bg-white">
                      {CATEGORIES.map((cat) => (
                        <SelectItem key={cat} value={cat} className="text-sm">
                          {cat}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground">Titre</Label>
                  <Input
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Ex. Comment configurer une route API avec Convex ?"
                    className="h-10 px-3 rounded-xl border-input bg-white text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-foreground">Contenu</Label>
                  <Textarea
                    required
                    rows={4}
                    value={newContent}
                    onChange={(e) => setNewContent(e.target.value)}
                    placeholder="Décris ta question ou ton projet en détail..."
                    className="w-full rounded-xl border border-input bg-white p-3 text-sm text-foreground resize-none"
                  />
                </div>
                <DialogFooter className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCreatingPost(false)}
                    className="rounded-xl border-input text-xs font-bold cursor-pointer"
                  >
                    Annuler
                  </Button>
                  <Button
                    type="submit"
                    disabled={submittingPost}
                    className="rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
                  >
                    {submittingPost && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                    Publier
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        {/* Categories Tabs */}
        <Tabs
          value={selectedCategory}
          onValueChange={(val) => setSelectedCategory(val as 'Tous' | Category)}
        >
          <TabsList className="inline-flex justify-start !h-10 sm:!h-9 items-center gap-1 p-1 rounded-xl bg-muted overflow-x-auto no-scrollbar max-w-full">
            {(['Tous', ...CATEGORIES] as const).map((cat) => (
              <TabsTrigger
                key={cat}
                value={cat}
                className="px-3 py-1.5 sm:py-1 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer whitespace-nowrap shrink-0"
              >
                {cat}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {/* Discussions List */}
        <div className="space-y-3">
          {discussions === undefined ? (
            <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
              <CardContent className="p-8 text-center text-xs text-muted-foreground">
                Chargement des discussions…
              </CardContent>
            </Card>
          ) : list.length === 0 ? (
            <Card className="rounded-2xl border border-border bg-white ring-0 py-0 shadow-none">
              <CardContent className="p-8 text-center space-y-2">
                <MessageSquare className="w-10 h-10 text-muted-foreground mx-auto opacity-50" />
                <p className="text-sm font-bold text-foreground">
                  Aucune discussion dans cette catégorie
                </p>
                <p className="text-xs text-muted-foreground">
                  Sois le premier à lancer une discussion !
                </p>
              </CardContent>
            </Card>
          ) : (
            list.map((post) => {
              const hasUpvoted =
                currentUserId !== null && post.upvotedUserIds.includes(currentUserId);
              const isOwner = currentUserId !== null && String(post.userId) === currentUserId;
              return (
                <Card
                  key={post._id}
                  className={`rounded-2xl border bg-white ring-0 py-0 shadow-none transition-colors ${
                    post.status === 'pinned'
                      ? 'border-[#F3D7B6] bg-[#FFFDF9]'
                      : 'border-border hover:border-input'
                  }`}
                >
                  <CardContent className="p-5 flex items-start justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => setActiveDiscussionId(post._id)}
                      className="space-y-2 min-w-0 text-left flex-1 cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {post.status === 'pinned' && (
                          <Badge className="bg-[#FFF4EE] text-[#D94312] border border-[#F9C6B3] text-[10px] font-bold px-2 py-0.5 h-auto inline-flex items-center gap-1">
                            <Pin className="w-3 h-3" />
                            Épinglée
                          </Badge>
                        )}
                        {post.status === 'locked' && (
                          <Badge className="bg-muted text-[#5C5953] border border-input text-[10px] font-bold px-2 py-0.5 h-auto inline-flex items-center gap-1">
                            <Lock className="w-3 h-3" />
                            Verrouillée
                          </Badge>
                        )}
                        <Badge className="bg-background text-[#3D3B37] border border-border text-[10px] font-bold px-2 py-0.5 h-auto">
                          {post.category}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          Par <strong className="text-foreground">{post.authorName}</strong> (
                          {post.authorRole})
                        </span>
                        <span className="text-xs text-muted-foreground">·</span>
                        <span className="text-xs text-muted-foreground">
                          {new Date(post.createdAt).toLocaleDateString('fr-FR')}
                        </span>
                      </div>

                      <h2 className="text-sm sm:text-base font-extrabold text-foreground hover:text-[#FF5218] transition-colors">
                        {post.title}
                      </h2>
                      <p className="text-xs sm:text-sm text-[#4D4A44] line-clamp-2 leading-relaxed">
                        {post.content}
                      </p>

                      <div className="flex items-center gap-4 pt-1 text-xs font-semibold text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <MessageSquare className="w-3.5 h-3.5" />
                          {post.repliesCount} réponse(s)
                        </span>
                        <span className="text-[#FF5218]">Ouvrir &amp; répondre →</span>
                      </div>
                    </button>

                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void handleUpvote(post._id)}
                        className={`h-9 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                          hasUpvoted
                            ? 'border-[#FF5218] bg-[#FFF4EE] text-[#D94312]'
                            : 'border-border bg-background hover:bg-white text-foreground'
                        }`}
                      >
                        <ThumbsUp
                          className={`w-3.5 h-3.5 ${
                            hasUpvoted ? 'text-[#FF5218] fill-[#FF5218]' : 'text-[#FF5218]'
                          }`}
                        />
                        <span>{post.upvotesCount}</span>
                      </Button>

                      {(isModerator || isOwner) && (
                        <div className="flex items-center gap-1">
                          {isModerator && (
                            <>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                title={post.status === 'pinned' ? 'Désépingler' : 'Épingler'}
                                onClick={() => void handleTogglePin(post._id, post.status)}
                                className="h-7 w-7 text-muted-foreground hover:text-[#FF5218] cursor-pointer"
                              >
                                <Pin className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                title={
                                  post.status === 'locked' ? 'Déverrouiller' : 'Verrouiller'
                                }
                                onClick={() => void handleToggleLock(post._id, post.status)}
                                className="h-7 w-7 text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                {post.status === 'locked' ? (
                                  <Unlock className="w-3.5 h-3.5" />
                                ) : (
                                  <Lock className="w-3.5 h-3.5" />
                                )}
                              </Button>
                            </>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title="Supprimer"
                            onClick={() => void handleDeleteDiscussion(post._id)}
                            className="h-7 w-7 text-muted-foreground hover:text-[#C93B10] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>

        {/* Discussion Detail & Replies Dialog */}
        <Dialog
          open={activeDiscussionId !== null}
          onOpenChange={(open) => {
            if (!open) {
              setActiveDiscussionId(null);
              setReplyText('');
            }
          }}
        >
          <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border border-border bg-white p-0 overflow-hidden">
            {!activeThread ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                Chargement de la discussion…
              </div>
            ) : (
              <>
                <DialogHeader className="p-6 pb-4 border-b border-border space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {activeThread.post.status === 'pinned' && (
                      <Badge className="bg-[#FFF4EE] text-[#D94312] border border-[#F9C6B3] text-[10px] font-bold">
                        Épinglée
                      </Badge>
                    )}
                    {activeThread.post.status === 'locked' && (
                      <Badge className="bg-muted text-[#5C5953] border border-input text-[10px] font-bold">
                        Verrouillée
                      </Badge>
                    )}
                    <Badge className="bg-background text-[#3D3B37] border border-border text-[10px] font-bold">
                      {activeThread.post.category}
                    </Badge>
                  </div>
                  <DialogTitle className="text-lg font-extrabold text-foreground">
                    {activeThread.post.title}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground">
                    Par <strong className="text-foreground">{activeThread.post.authorName}</strong> (
                    {activeThread.post.authorRole}) ·{' '}
                    {new Date(activeThread.post.createdAt).toLocaleDateString('fr-FR')}
                  </DialogDescription>
                </DialogHeader>

                <div className="flex-1 overflow-y-auto p-6 space-y-5">
                  <p className="text-sm text-[#3D3B37] whitespace-pre-wrap leading-relaxed">
                    {activeThread.post.content}
                  </p>

                  <div className="space-y-3 pt-2 border-t border-border">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                      {activeThread.replies.length} réponse(s)
                    </p>
                    {activeThread.replies.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Aucune réponse pour le moment. Lance l’entraide !
                      </p>
                    ) : (
                      activeThread.replies.map((reply) => {
                        const canDeleteReply =
                          isModerator ||
                          (currentUserId !== null && String(reply.userId) === currentUserId);
                        return (
                          <div
                            key={reply._id}
                            className="rounded-xl bg-background border border-border p-4 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs text-muted-foreground">
                                <strong className="text-foreground">{reply.authorName}</strong> (
                                {reply.authorRole}) ·{' '}
                                {new Date(reply.createdAt).toLocaleDateString('fr-FR')}
                              </span>
                              {canDeleteReply && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  title="Supprimer la réponse"
                                  onClick={() => void handleDeleteReply(reply._id)}
                                  className="h-6 w-6 text-muted-foreground hover:text-[#C93B10] cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </Button>
                              )}
                            </div>
                            <p className="text-sm text-[#3D3B37] whitespace-pre-wrap leading-relaxed">
                              {reply.content}
                            </p>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="p-4 border-t border-border bg-background">
                  {activeThread.post.status === 'locked' ? (
                    <p className="text-xs font-semibold text-muted-foreground text-center flex items-center justify-center gap-1.5">
                      <Lock className="w-3.5 h-3.5" />
                      Cette discussion est verrouillée. Les nouvelles réponses sont désactivées.
                    </p>
                  ) : (
                    <form onSubmit={handleCreateReply} className="flex gap-2">
                      <Input
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Écris ta réponse..."
                        className="h-10 bg-white border-input rounded-xl text-sm flex-1"
                        required
                      />
                      <Button
                        type="submit"
                        disabled={submittingReply || !replyText.trim()}
                        className="h-10 px-4 rounded-xl bg-[#141413] hover:bg-[#FF5218] text-white text-xs font-bold cursor-pointer shrink-0"
                      >
                        {submittingReply ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <>
                            <Send className="w-3.5 h-3.5 mr-1.5" />
                            Répondre
                          </>
                        )}
                      </Button>
                    </form>
                  )}
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </LearnerShell>
  );
}
