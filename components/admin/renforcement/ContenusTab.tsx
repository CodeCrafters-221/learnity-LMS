'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Edit, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { Course, Flashcard, UeDirectoryItem } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

const PdfCourseImportModal = dynamic(
  () => import('@/components/admin/PdfCourseImportModal').then((m) => m.PdfCourseImportModal),
  { ssr: false }
);

export interface ContenusTabProps {
  renforcementCourses: Course[];
  ues: UeDirectoryItem[];
  flashcards: Flashcard[];
  onOpenNewCourse: () => void;
  onToggleCourseStatus: (courseId: string) => Promise<void> | void;
  onOpenAiFlashcardsModal: (courseId?: string, ueCode?: string) => void;
  onOpenAddFlashcard: (ueCode?: string) => void;
  onEditCourse: (course: Course) => void;
  onDeleteCourse: (courseId: string, title: string) => Promise<void> | void;
}

export function ContenusTab({
  renforcementCourses,
  ues,
  flashcards,
  onOpenNewCourse,
  onToggleCourseStatus,
  onOpenAiFlashcardsModal,
  onOpenAddFlashcard,
  onEditCourse,
  onDeleteCourse,
}: ContenusTabProps) {
  return (
    <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
      <CardContent className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-foreground">
              Contenus de renforcement par UE ({renforcementCourses.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              Cours complets UNCHK avec vidéos, chapitres, exercices corrigés et quiz d&apos;évaluation.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <PdfCourseImportModal
              kind="reinforcement"
              ueOptions={ues}
              triggerLabel="Importer un PDF"
              triggerClassName="px-3.5 h-9 rounded-xl border-[#141413] bg-white hover:bg-background text-foreground text-xs font-bold gap-1.5 cursor-pointer"
            />
            <Button
              type="button"
              onClick={onOpenNewCourse}
              className="px-3.5 h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-1.5 cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nouveau cours de renforcement</span>
            </Button>
          </div>
        </div>

        {renforcementCourses.length === 0 ? (
          <div className="p-8 text-center rounded-xl border border-dashed border-input bg-background space-y-2">
            <p className="text-sm font-bold text-foreground">
              Aucun cours de renforcement configuré
            </p>
            <p className="text-xs text-muted-foreground">
              Crée un premier cours pour une UE du référentiel pour y ajouter des chapitres et des vidéos.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {renforcementCourses.map((rc) => {
              const ueFcCount = flashcards.filter((fc) => fc.ueCode === rc.ueCode).length;
              return (
                <div
                  key={rc.id}
                  className="py-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0 max-w-xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#FFF4EE] text-[#FF5218] border border-[#F3D7B6]">
                        {rc.ueCode}
                      </span>
                      <Badge variant="outline" className="text-[10px] font-bold text-muted-foreground">
                        {rc.semester} · {rc.level}
                      </Badge>
                      <Badge variant="outline" className="text-[10px] font-bold text-muted-foreground">
                        {rc.technology}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => void onToggleCourseStatus(rc.id)}
                        title="Cliquer pour changer le statut"
                        className="cursor-pointer"
                      >
                        <Badge
                          variant="secondary"
                          className={`px-2 py-0.5 rounded text-[10px] font-bold h-auto transition-colors ${
                            rc.status === 'Publié'
                              ? 'bg-[#EAF7EF] text-[#1D9A56] hover:bg-[#D4EFE0]'
                              : 'bg-muted text-muted-foreground hover:bg-secondary'
                          }`}
                        >
                          {rc.status}
                        </Badge>
                      </button>
                    </div>
                    <h3 className="text-sm font-extrabold text-foreground">{rc.title}</h3>
                    <p className="text-xs text-muted-foreground line-clamp-1">{rc.subtitle}</p>
                    <p className="text-[11px] text-[#8C887E]">
                      {rc.chapters.length} chapitres · {rc.lessonCount} leçons · {rc.quizCount}{' '}
                      quiz · {ueFcCount} flashcard{ueFcCount > 1 ? 's' : ''} · Durée totale :{' '}
                      {rc.totalDuration}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto max-w-full">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => onOpenAiFlashcardsModal(rc.id, rc.ueCode)}
                      className="px-2.5 h-8 rounded-lg border-[#F3D7B6] bg-[#FFF4EE] text-xs font-bold text-[#FF5218] hover:bg-[#FFE8DC] cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 mr-1" />
                      Générer IA
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => onOpenAddFlashcard(rc.ueCode)}
                      className="px-2.5 h-8 rounded-lg border-input text-xs font-bold text-foreground hover:border-[#FF5218] hover:text-[#FF5218] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" />
                      Flashcard ({ueFcCount})
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => onEditCourse({ ...rc })}
                      className="px-2.5 h-8 rounded-lg border-input text-xs font-bold text-foreground hover:border-[#141413] cursor-pointer"
                    >
                      <Edit className="w-3.5 h-3.5 mr-1" />
                      Paramètres
                    </Button>
                    <Button
                      nativeButton={false}
                      size="xs"
                      render={
                        <Link
                          href={`/admin/cours/${rc.id}`}
                          className="px-3 h-8 rounded-lg bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                        />
                      }
                    >
                      Éditer chapitres &amp; PDF
                    </Button>
                    <Link
                      href={`/renforcement/ue/${rc.ueCode}`}
                      target="_blank"
                      className="text-xs font-bold text-[#D94312] hover:underline px-1"
                    >
                      Voir ↗
                    </Link>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => void onDeleteCourse(rc.id, rc.title)}
                      aria-label={`Supprimer ${rc.title}`}
                      className="h-8 w-8 rounded-lg text-[#D9383A] hover:bg-[#FEECEE] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
