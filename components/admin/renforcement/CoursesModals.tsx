'use client';

import type { ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { Clock, Video } from 'lucide-react';
import type { Course, CourseStatus, UeDirectoryItem } from '@/lib/core/types';
import { Button } from '@/components/ui/button';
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

const VideoSourceInput = dynamic(
  () => import('@/components/admin/VideoSourceInput').then((m) => m.VideoSourceInput),
  { ssr: false }
);

interface CoursesModalsProps {
  ues: UeDirectoryItem[];
  formatUeLabel: (ueCode: string) => string;
  renderUeOption: (ueCode: string) => ReactNode;

  addCourseOpen: boolean;
  setAddCourseOpen: (open: boolean) => void;
  newCourseUe: string;
  setNewCourseUe: (value: string) => void;
  newCourseTitle: string;
  setNewCourseTitle: (value: string) => void;
  newCourseSubtitle: string;
  setNewCourseSubtitle: (value: string) => void;
  newCourseSemester: string;
  setNewCourseSemester: (value: string) => void;
  newCourseLevel: 'Débutant' | 'Intermédiaire' | 'Avancé';
  setNewCourseLevel: (value: 'Débutant' | 'Intermédiaire' | 'Avancé') => void;
  newCourseStatus: CourseStatus;
  setNewCourseStatus: (value: CourseStatus) => void;
  newCourseLessonTitle: string;
  setNewCourseLessonTitle: (value: string) => void;
  newCourseVideoUrl: string;
  setNewCourseVideoUrl: (value: string) => void;
  newCourseVideoName: string;
  setNewCourseVideoName: (value: string) => void;
  newCourseDuration: string;
  setNewCourseDuration: (value: string) => void;
  newCourseSourceType: 'upload' | 'url';
  setNewCourseSourceType: (value: 'upload' | 'url') => void;
  onCreateRenforcementCourse: (e: React.FormEvent) => void;

  editCourse: Course | null;
  setEditCourse: (value: Course | null) => void;
  onUpdateRenforcementCourse: (e: React.FormEvent) => void;
}

export function CoursesModals({
  ues,
  formatUeLabel,
  renderUeOption,
  addCourseOpen,
  setAddCourseOpen,
  newCourseUe,
  setNewCourseUe,
  newCourseTitle,
  setNewCourseTitle,
  newCourseSubtitle,
  setNewCourseSubtitle,
  newCourseSemester,
  setNewCourseSemester,
  newCourseLevel,
  setNewCourseLevel,
  newCourseStatus,
  setNewCourseStatus,
  newCourseLessonTitle,
  setNewCourseLessonTitle,
  newCourseVideoUrl,
  setNewCourseVideoUrl,
  newCourseVideoName,
  setNewCourseVideoName,
  newCourseDuration,
  setNewCourseDuration,
  newCourseSourceType,
  setNewCourseSourceType,
  onCreateRenforcementCourse,
  editCourse,
  setEditCourse,
  onUpdateRenforcementCourse,
}: CoursesModalsProps) {
  return (
    <>
      {/* Add Reinforcement Course Dialog */}
      <Dialog open={addCourseOpen} onOpenChange={setAddCourseOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Nouveau cours de renforcement UNCHK
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Crée un contenu complet pour une unité d&apos;enseignement avec chapitres, vidéos et ressources.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onCreateRenforcementCourse} className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rc-ue" className="text-xs font-semibold text-foreground">
                  Code de l&apos;UE
                </Label>
                {ues.length > 0 ? (
                  <Select
                    value={newCourseUe}
                    onValueChange={(val) => {
                      if (val) {
                        setNewCourseUe(val);
                        const match = ues.find((u) => u.code === val);
                        if (match) {
                          setNewCourseSemester(match.semester);
                          if (!newCourseTitle) setNewCourseTitle(match.title);
                        }
                      }
                    }}
                  >
                    <SelectTrigger id="rc-ue" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                      <SelectValue className="truncate">{formatUeLabel(newCourseUe)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent
                      align="start"
                      alignItemWithTrigger={false}
                      className="w-auto min-w-72 max-w-[min(92vw,420px)] rounded-xl border-border bg-white"
                    >
                      {ues.map((u) => (
                        <SelectItem key={u.code} value={u.code} className="text-xs">
                          {renderUeOption(u.code)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="rc-ue"
                    required
                    value={newCourseUe}
                    onChange={(e) => setNewCourseUe(e.target.value.toUpperCase())}
                    placeholder="INF351"
                    className="h-10 px-3 rounded-xl border-input text-xs font-mono"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rc-sem" className="text-xs font-semibold text-foreground">
                  Semestre
                </Label>
                <Select
                  value={newCourseSemester}
                  onValueChange={(v) => v && setNewCourseSemester(v)}
                >
                  <SelectTrigger id="rc-sem" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                    <SelectValue>{newCourseSemester}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    {['S1', 'S2', 'S3', 'S4', 'S5'].map((s) => (
                      <SelectItem key={s} value={s} className="text-xs">
                        Semestre {s}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rc-title" className="text-xs font-semibold text-foreground">
                Intitulé du cours
              </Label>
              <Input
                id="rc-title"
                required
                value={newCourseTitle}
                onChange={(e) => setNewCourseTitle(e.target.value)}
                placeholder="Ex. Programmation web avancée"
                className="h-10 px-3 rounded-xl border-input text-sm font-bold"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rc-sub" className="text-xs font-semibold text-foreground">
                Sous-titre / Résumé
              </Label>
              <Input
                id="rc-sub"
                value={newCourseSubtitle}
                onChange={(e) => setNewCourseSubtitle(e.target.value)}
                placeholder="Ex. Architecture client-serveur, API REST Node.js/Express..."
                className="h-10 px-3 rounded-xl border-input text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rc-lvl" className="text-xs font-semibold text-foreground">
                  Niveau
                </Label>
                <Select
                  value={newCourseLevel}
                  onValueChange={(v) => {
                    if (v === 'Débutant' || v === 'Intermédiaire' || v === 'Avancé') {
                      setNewCourseLevel(v);
                    }
                  }}
                >
                  <SelectTrigger id="rc-lvl" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                    <SelectValue>{newCourseLevel}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    {['Débutant', 'Intermédiaire', 'Avancé'].map((lvl) => (
                      <SelectItem key={lvl} value={lvl} className="text-xs">
                        {lvl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rc-status" className="text-xs font-semibold text-foreground">
                  Statut initial
                </Label>
                <Select
                  value={newCourseStatus}
                  onValueChange={(v) => {
                    if (v === 'Publié' || v === 'Brouillon' || v === 'Archivé') {
                      setNewCourseStatus(v);
                    }
                  }}
                >
                  <SelectTrigger id="rc-status" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                    <SelectValue>{newCourseStatus}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    <SelectItem value="Publié" className="text-xs">Publié</SelectItem>
                    <SelectItem value="Brouillon" className="text-xs">Brouillon</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-border p-4 bg-background">
              <div className="space-y-1">
                <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <Video className="w-4 h-4 text-[#FF5218]" />
                  <span>Vidéo d&apos;introduction (optionnelle)</span>
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Téléverse un fichier vidéo ou colle un lien URL. La durée (heures / minutes) sera calculée et remplie automatiquement.
                </p>
              </div>

              <VideoSourceInput
                videoUrl={newCourseVideoUrl}
                fileName={newCourseVideoName}
                sourceType={newCourseSourceType}
                duration={newCourseDuration}
                previewTitle={newCourseTitle || 'Vidéo introductive'}
                onChange={(next) => {
                  setNewCourseVideoUrl(next.videoUrl);
                  setNewCourseVideoName(next.fileName);
                  setNewCourseSourceType(next.sourceType);
                  if (next.detectedDuration) {
                    setNewCourseDuration(next.detectedDuration);
                  }
                }}
                onDurationChange={(dur) => {
                  setNewCourseDuration(dur);
                }}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <Label htmlFor="rc-lesson-title" className="text-[11px] font-semibold text-foreground">
                    Titre de la première leçon
                  </Label>
                  <Input
                    id="rc-lesson-title"
                    value={newCourseLessonTitle}
                    onChange={(e) => setNewCourseLessonTitle(e.target.value)}
                    placeholder="Ex. Présentation générale du cours"
                    className="h-9 px-3 rounded-xl border-input bg-white text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="rc-dur" className="text-[11px] font-semibold text-foreground flex items-center justify-between">
                    <span>Durée de la vidéo</span>
                    <span className="text-[10px] text-[#1D9A56] font-normal flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Auto-remplie
                    </span>
                  </Label>
                  <Input
                    id="rc-dur"
                    value={newCourseDuration}
                    onChange={(e) => setNewCourseDuration(e.target.value)}
                    placeholder="12:00 ou 1:15:30"
                    className="h-9 px-3 rounded-xl border-input bg-white text-xs font-mono font-bold"
                  />
                </div>
              </div>
            </div>

            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddCourseOpen(false)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                className="rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold cursor-pointer"
              >
                Créer le cours de renforcement
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Reinforcement Course Dialog */}
      <Dialog open={Boolean(editCourse)} onOpenChange={(o) => !o && setEditCourse(null)}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Modifier paramètres du cours ({editCourse?.ueCode})
            </DialogTitle>
          </DialogHeader>
          {editCourse && (
            <form onSubmit={onUpdateRenforcementCourse} className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="ec-title" className="text-xs font-semibold text-foreground">
                  Titre du cours
                </Label>
                <Input
                  id="ec-title"
                  required
                  value={editCourse.title}
                  onChange={(e) => setEditCourse({ ...editCourse, title: e.target.value })}
                  className="h-10 px-3 rounded-xl border-input text-sm font-bold"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ec-sub" className="text-xs font-semibold text-foreground">
                  Sous-titre / Descriptif
                </Label>
                <Input
                  id="ec-sub"
                  value={editCourse.subtitle}
                  onChange={(e) => setEditCourse({ ...editCourse, subtitle: e.target.value })}
                  className="h-10 px-3 rounded-xl border-input text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ec-ue" className="text-xs font-semibold text-foreground">
                    Code UE
                  </Label>
                  <Input
                    id="ec-ue"
                    value={editCourse.ueCode ?? ''}
                    onChange={(e) => setEditCourse({ ...editCourse, ueCode: e.target.value.toUpperCase() })}
                    className="h-10 px-3 rounded-xl border-input text-xs font-mono font-bold uppercase"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ec-sem" className="text-xs font-semibold text-foreground">
                    Semestre
                  </Label>
                  <Select
                    value={editCourse.semester ?? 'S5'}
                    onValueChange={(v) => v && setEditCourse({ ...editCourse, semester: v })}
                  >
                    <SelectTrigger id="ec-sem" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                      <SelectValue>{editCourse.semester ?? 'S5'}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border bg-white">
                      {['S1', 'S2', 'S3', 'S4', 'S5'].map((s) => (
                        <SelectItem key={s} value={s} className="text-xs">
                          Semestre {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="ec-lvl" className="text-xs font-semibold text-foreground">
                    Niveau
                  </Label>
                  <Select
                    value={editCourse.level}
                    onValueChange={(v) => {
                      if (v === 'Débutant' || v === 'Intermédiaire' || v === 'Avancé') {
                        setEditCourse({ ...editCourse, level: v });
                      }
                    }}
                  >
                    <SelectTrigger id="ec-lvl" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                      <SelectValue>{editCourse.level}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border bg-white">
                      {['Débutant', 'Intermédiaire', 'Avancé'].map((lvl) => (
                        <SelectItem key={lvl} value={lvl} className="text-xs">
                          {lvl}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ec-status" className="text-xs font-semibold text-foreground">
                    Statut
                  </Label>
                  <Select
                    value={editCourse.status}
                    onValueChange={(v) => {
                      if (v === 'Publié' || v === 'Brouillon' || v === 'Archivé') {
                        setEditCourse({ ...editCourse, status: v });
                      }
                    }}
                  >
                    <SelectTrigger id="ec-status" className="w-full !h-10 px-3 rounded-xl border-input bg-white text-xs">
                      <SelectValue>{editCourse.status}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border bg-white">
                      <SelectItem value="Publié" className="text-xs">Publié</SelectItem>
                      <SelectItem value="Brouillon" className="text-xs">Brouillon</SelectItem>
                      <SelectItem value="Archivé" className="text-xs">Archivé</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditCourse(null)}
                  className="rounded-xl border-input text-xs font-bold cursor-pointer"
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
                >
                  Enregistrer
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
