'use client';

import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  FileText,
  HelpCircle,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { Course, Lesson } from '@/lib/core/types';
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

interface CourseStructureSidebarProps {
  course: Course;
  selectedLessonId: string;
  onSelectLesson: (lesson: Lesson) => void;
  onAddChapter: (title: string) => Promise<string | null>;
  onRenameChapter: (chapterId: string, title: string) => Promise<void>;
  onDeleteChapter: (chapterId: string) => Promise<void>;
  onReorderChapter: (chapterId: string, direction: 'up' | 'down') => Promise<void>;
  onQuickAddLesson: (chapterId: string, type: 'Vidéo' | 'Texte' | 'Quiz') => Promise<void>;
  onReorderLesson: (
    chapterId: string,
    lessonId: string,
    direction: 'up' | 'down'
  ) => Promise<void>;
}

export function CourseStructureSidebar({
  course,
  selectedLessonId,
  onSelectLesson,
  onAddChapter,
  onRenameChapter,
  onDeleteChapter,
  onReorderChapter,
  onQuickAddLesson,
  onReorderLesson,
}: CourseStructureSidebarProps) {
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [editingChapterTitle, setEditingChapterTitle] = useState('');
  const [deleteChapterTarget, setDeleteChapterTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const handleQuickAddChapter = async () => {
    setBusyKey('add-chapter');
    try {
      const defaultTitle = `Chapitre ${course.chapters.length + 1}`;
      const createdId = await onAddChapter(defaultTitle);
      if (createdId) {
        setEditingChapterId(createdId);
        setEditingChapterTitle(defaultTitle);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const commitRename = async () => {
    if (!editingChapterId) return;
    const trimmed = editingChapterTitle.trim();
    const targetId = editingChapterId;
    setEditingChapterId(null);
    if (!trimmed) return;
    await onRenameChapter(targetId, trimmed);
  };

  const handleQuickAdd = async (chapterId: string, type: 'Vidéo' | 'Texte' | 'Quiz') => {
    const key = `${chapterId}:${type}`;
    setBusyKey(key);
    try {
      await onQuickAddLesson(chapterId, type);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <>
      <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
        <CardContent className="p-4 space-y-5">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              PROGRAMME ({course.chapters.length} ch.)
            </p>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={busyKey === 'add-chapter'}
              onClick={handleQuickAddChapter}
              className="h-7 px-2.5 rounded-lg border-input text-[11px] font-bold text-foreground hover:bg-background gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Chapitre</span>
            </Button>
          </div>

          {course.chapters.length === 0 ? (
            <div className="rounded-xl border border-dashed border-input p-4 text-center space-y-2">
              <p className="text-xs text-muted-foreground">
                Aucun chapitre pour le moment.
              </p>
              <Button
                type="button"
                size="xs"
                onClick={handleQuickAddChapter}
                className="h-8 px-3 rounded-lg bg-[#141413] text-white text-xs font-bold cursor-pointer"
              >
                + Créer le premier chapitre
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {course.chapters.map((ch, chIdx) => {
                const isEditing = editingChapterId === ch.id;
                return (
                  <div key={ch.id} className="space-y-2">
                    {/* Chapter Header (inline rename + reorder + delete) */}
                    {isEditing ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void commitRename();
                        }}
                        className="flex items-center gap-1"
                      >
                        <Input
                          type="text"
                          autoFocus
                          value={editingChapterTitle}
                          onChange={(e) => setEditingChapterTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setEditingChapterId(null);
                          }}
                          className="h-7 px-2 rounded-lg border-[#141413] text-xs font-bold flex-1"
                        />
                        <Button
                          type="submit"
                          variant="ghost"
                          size="icon-xs"
                          aria-label="Valider le titre"
                          className="h-7 w-7 rounded-lg text-[#1D9A56] hover:bg-[#EAF7EF] cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => setEditingChapterId(null)}
                          aria-label="Annuler"
                          className="h-7 w-7 rounded-lg text-muted-foreground hover:bg-muted cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </Button>
                      </form>
                    ) : (
                      <div className="group flex items-center justify-between gap-1 text-xs font-extrabold text-foreground">
                        <button
                          type="button"
                          onDoubleClick={() => {
                            setEditingChapterId(ch.id);
                            setEditingChapterTitle(ch.title);
                          }}
                          title="Double-cliquer pour renommer"
                          className="text-left truncate flex-1 hover:text-[#FF5218] transition-colors cursor-pointer"
                        >
                          {String(ch.order).padStart(2, '0')} · {ch.title}
                        </button>
                        <div className="flex items-center gap-0.5 shrink-0 opacity-80 group-hover:opacity-100">
                          {course.chapters.length > 1 && (
                            <>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                disabled={chIdx === 0}
                                onClick={() => void onReorderChapter(ch.id, 'up')}
                                aria-label={`Monter ${ch.title}`}
                                className="h-6 w-6 rounded text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-xs"
                                disabled={chIdx === course.chapters.length - 1}
                                onClick={() => void onReorderChapter(ch.id, 'down')}
                                aria-label={`Descendre ${ch.title}`}
                                className="h-6 w-6 rounded text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </Button>
                            </>
                          )}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => {
                              setEditingChapterId(ch.id);
                              setEditingChapterTitle(ch.title);
                            }}
                            aria-label={`Renommer ${ch.title}`}
                            className="h-6 w-6 rounded text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => setDeleteChapterTarget({ id: ch.id, title: ch.title })}
                            aria-label={`Supprimer ${ch.title}`}
                            className="h-6 w-6 rounded text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Lessons list */}
                    <div className="space-y-1 pl-1">
                      {ch.lessons.map((l, lIdx) => {
                        const active = l.id === selectedLessonId;
                        return (
                          <div
                            key={l.id}
                            className={`group flex items-center gap-1 rounded-xl border transition-colors ${
                              active
                                ? 'bg-[#FFEFE8] border-[#FF5218]'
                                : 'bg-white border-transparent hover:bg-background'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onSelectLesson(l)}
                              className={`flex-1 min-w-0 px-2.5 py-2 text-left flex items-center justify-between gap-2 text-xs cursor-pointer ${
                                active ? 'font-bold text-foreground' : 'text-[#3D3B37]'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                                    l.type === 'Quiz'
                                      ? 'bg-[#EEF2FF] text-[#4338CA]'
                                      : l.type === 'Texte'
                                        ? 'bg-[#FEF3C7] text-[#B45309]'
                                        : 'bg-muted text-muted-foreground'
                                  }`}
                                >
                                  {l.type}
                                </span>
                                <span className="truncate">{l.title}</span>
                              </span>
                              {l.previewRank === 1 && (
                                <span className="text-[10px] font-bold text-[#1D9A56] shrink-0">
                                  Public
                                </span>
                              )}
                              {(l.previewRank === 2 || l.previewRank === 3) && (
                                <span className="text-[10px] font-bold text-[#1D9A56] shrink-0">
                                  Gratuit
                                </span>
                              )}
                            </button>

                            {ch.lessons.length > 1 && (
                              <div className="hidden group-hover:flex items-center pr-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={lIdx === 0}
                                  onClick={() => void onReorderLesson(ch.id, l.id, 'up')}
                                  aria-label={`Monter ${l.title}`}
                                  className="p-1 rounded text-muted-foreground hover:text-foreground disabled:opacity-25 cursor-pointer"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={lIdx === ch.lessons.length - 1}
                                  onClick={() => void onReorderLesson(ch.id, l.id, 'down')}
                                  aria-label={`Descendre ${l.title}`}
                                  className="p-1 rounded text-muted-foreground hover:text-foreground disabled:opacity-25 cursor-pointer"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {/* 1-click quick add lesson buttons */}
                      <div className="pt-1 flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busyKey === `${ch.id}:Vidéo`}
                          onClick={() => void handleQuickAdd(ch.id, 'Vidéo')}
                          className="flex-1 h-7 px-2 rounded-lg border border-dashed border-input hover:border-[#141413] hover:bg-white text-[11px] font-semibold text-muted-foreground hover:text-foreground flex items-center justify-center gap-1 transition-colors cursor-pointer"
                        >
                          <Play className="w-2.5 h-2.5" />
                          <span>+ Vidéo</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `${ch.id}:Texte`}
                          onClick={() => void handleQuickAdd(ch.id, 'Texte')}
                          className="flex-1 h-7 px-2 rounded-lg border border-dashed border-input hover:border-[#141413] hover:bg-white text-[11px] font-semibold text-muted-foreground hover:text-foreground flex items-center justify-center gap-1 transition-colors cursor-pointer"
                        >
                          <FileText className="w-2.5 h-2.5" />
                          <span>+ Texte</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `${ch.id}:Quiz`}
                          onClick={() => void handleQuickAdd(ch.id, 'Quiz')}
                          className="flex-1 h-7 px-2 rounded-lg border border-dashed border-input hover:border-[#141413] hover:bg-white text-[11px] font-semibold text-muted-foreground hover:text-foreground flex items-center justify-center gap-1 transition-colors cursor-pointer"
                        >
                          <HelpCircle className="w-2.5 h-2.5" />
                          <span>+ Quiz</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Delete Chapter Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteChapterTarget)}
        onOpenChange={(o) => !o && setDeleteChapterTarget(null)}
      >
        <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Supprimer ce chapitre ?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Le chapitre « {deleteChapterTarget?.title} » et toutes ses leçons seront retirés.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteChapterTarget(null)}
              className="rounded-xl border-input text-xs font-bold cursor-pointer"
            >
              Annuler
            </Button>
            <Button
              type="button"
              onClick={async () => {
                if (!deleteChapterTarget) return;
                await onDeleteChapter(deleteChapterTarget.id);
                setDeleteChapterTarget(null);
              }}
              className="rounded-xl bg-[#D9383A] hover:bg-[#b82b2d] text-white text-xs font-bold cursor-pointer"
            >
              Supprimer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
