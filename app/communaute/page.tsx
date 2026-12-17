'use client';

import { useState } from 'react';
import Link from 'next/link';
import { MessageSquare, PlusCircle, Sparkles, ThumbsUp, Users } from 'lucide-react';
import { toast } from 'sonner';
import { LearnerShell } from '@/components/layout/LearnerShell';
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

export default function CommunityPage() {
  const { state, setStateDirect } = useAppState();
  const [selectedCategory, setSelectedCategory] = useState<string>('Tous');
  const [creatingPost, setCreatingPost] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newCat, setNewCat] = useState<'Général' | 'Entraide' | 'Projet' | 'Bug' | 'Ressources'>('Entraide');

  const discussions = state?.discussions ?? [];
  const filtered = selectedCategory === 'Tous'
    ? discussions
    : discussions.filter((d) => d.category === selectedCategory);

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;

    const res = await fetch('/api/community/discussions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: newTitle,
        content: newContent,
        category: newCat,
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      toast.error(data?.error ?? 'Publication impossible.');
      return;
    }
    if (data.state) setStateDirect(data.state);
    toast.success('Discussion publiée dans la communauté !');
    setNewTitle('');
    setNewContent('');
    setCreatingPost(false);
  };

  const handleUpvote = async (discussionId: string) => {
    const res = await fetch('/api/community/upvote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ discussionId }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data.state) {
      setStateDirect(data.state);
    }
  };

  return (
    <LearnerShell>
      <div className="space-y-6 max-w-5xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#FFF4EE] px-3 py-1 text-xs font-bold text-[#FF5218]">
              <Users className="w-3.5 h-3.5" />
              <span>COMMUNAUTÉ LEARNITY &amp; UNCHK</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#141413]">
              Espace d’Entraide &amp; Discussions
            </h1>
            <p className="text-xs sm:text-sm text-[#6E6B65]">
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
            <DialogContent className="sm:max-w-lg rounded-2xl border border-[#E8E5DE] bg-white p-6">
              <DialogHeader>
                <DialogTitle className="text-lg font-extrabold text-[#141413]">
                  Créer une discussion
                </DialogTitle>
                <DialogDescription className="text-xs text-[#6E6B65]">
                  Partage une question ou un projet avec les autres apprenants.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreatePost} className="space-y-4 pt-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-[#141413]">Catégorie</Label>
                  <Select
                    value={newCat}
                    onValueChange={(val) => {
                      if (val) setNewCat(val as any);
                    }}
                  >
                    <SelectTrigger className="w-full !h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-sm">
                      <SelectValue>{newCat}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-[#E8E5DE] bg-white">
                      {['Général', 'Entraide', 'Projet', 'Bug', 'Ressources'].map((cat) => (
                        <SelectItem key={cat} value={cat} className="text-sm">
                          {cat}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-[#141413]">Titre</Label>
                  <Input
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Ex. Comment configurer une route API avec Convex ?"
                    className="h-10 px-3 rounded-xl border-[#D8D4CC] bg-white text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-[#141413]">Contenu</Label>
                  <textarea
                    required
                    rows={4}
                    value={newContent}
                    onChange={(e) => setNewContent(e.target.value)}
                    placeholder="Décris ta question ou ton projet en détail..."
                    className="w-full rounded-xl border border-[#D8D4CC] bg-white p-3 text-sm text-[#141413] resize-none focus:outline-none focus:border-[#141413]"
                  />
                </div>
                <DialogFooter className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setCreatingPost(false)}
                    className="rounded-xl border-[#D8D4CC] text-xs font-bold cursor-pointer"
                  >
                    Annuler
                  </Button>
                  <Button
                    type="submit"
                    className="rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
                  >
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
          onValueChange={setSelectedCategory}
        >
          <TabsList className="inline-flex !h-9 items-center gap-1 p-1 rounded-xl bg-[#EFECE6] overflow-x-auto max-w-full">
            {['Tous', 'Général', 'Entraide', 'Projet', 'Bug', 'Ressources'].map((cat) => (
              <TabsTrigger
                key={cat}
                value={cat}
                className="px-3 py-1 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer whitespace-nowrap"
              >
                {cat}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        {/* Discussions List */}
        <div className="space-y-3">
          {filtered.length === 0 ? (
            <Card className="rounded-2xl border border-[#E8E5DE] bg-white ring-0 py-0 shadow-none">
              <CardContent className="p-8 text-center space-y-2">
                <MessageSquare className="w-10 h-10 text-[#6E6B65] mx-auto opacity-50" />
                <p className="text-sm font-bold text-[#141413]">Aucune discussion dans cette catégorie</p>
                <p className="text-xs text-[#6E6B65]">Sois le premier à lancer une discussion !</p>
              </CardContent>
            </Card>
          ) : (
            filtered.map((post) => (
              <Card
                key={post.id}
                className="rounded-2xl border border-[#E8E5DE] bg-white ring-0 py-0 shadow-none hover:border-[#D8D4CC] transition-colors"
              >
                <CardContent className="p-5 flex items-start justify-between gap-4">
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className="bg-[#FAF8F5] text-[#3D3B37] border border-[#E8E5DE] text-[10px] font-bold px-2 py-0.5 h-auto">
                        {post.category}
                      </Badge>
                      <span className="text-xs text-[#6E6B65]">
                        Par <strong className="text-[#141413]">{post.authorName}</strong> ({post.authorRole})
                      </span>
                      <span className="text-xs text-[#6E6B65]">·</span>
                      <span className="text-xs text-[#6E6B65]">
                        {new Date(post.createdAt).toLocaleDateString('fr-FR')}
                      </span>
                    </div>

                    <h2 className="text-sm sm:text-base font-extrabold text-[#141413]">
                      {post.title}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#4D4A44] line-clamp-2 leading-relaxed">
                      {post.content}
                    </p>

                    <div className="flex items-center gap-4 pt-1 text-xs font-semibold text-[#6E6B65]">
                      <span className="flex items-center gap-1.5">
                        <MessageSquare className="w-3.5 h-3.5" />
                        {post.repliesCount} réponse(s)
                      </span>
                    </div>
                  </div>

                  <div className="shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void handleUpvote(post.id)}
                      className="h-9 px-3 rounded-xl border-[#E8E5DE] bg-[#FAF8F5] hover:bg-white text-xs font-bold text-[#141413] flex items-center gap-1.5 cursor-pointer"
                    >
                      <ThumbsUp className="w-3.5 h-3.5 text-[#FF5218]" />
                      <span>{post.upvotesCount}</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </div>
    </LearnerShell>
  );
}
