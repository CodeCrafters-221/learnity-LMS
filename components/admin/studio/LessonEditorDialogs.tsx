'use client';

import dynamic from 'next/dynamic';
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
const ResourceSourceInput = dynamic(
  () => import('@/components/admin/ResourceSourceInput').then((m) => m.ResourceSourceInput),
  { ssr: false }
);

interface LessonEditorDialogsProps {
  lessonTitle: string;
  currentTitle: string;
  duration: string;

  deleteConfirmOpen: boolean;
  setDeleteConfirmOpen: (open: boolean) => void;
  onConfirmDelete: () => Promise<void>;

  videoModalOpen: boolean;
  setVideoModalOpen: (open: boolean) => void;
  videoDraftUrl: string;
  setVideoDraftUrl: (v: string) => void;
  videoDraftSourceType: 'upload' | 'url';
  setVideoDraftSourceType: (v: 'upload' | 'url') => void;
  videoDraftName: string;
  setVideoDraftName: (v: string) => void;
  videoDraftDuration: string;
  setVideoDraftDuration: (v: string) => void;
  onApplyVideo: () => Promise<void>;

  resourceModalOpen: boolean;
  setResourceModalOpen: (open: boolean) => void;
  resTitle: string;
  setResTitle: (v: string) => void;
  resFileName: string;
  setResFileName: (v: string) => void;
  resFileUrl: string;
  setResFileUrl: (v: string) => void;
  setResStorageId: (v: string | undefined) => void;
  resSourceType: 'upload' | 'url';
  setResSourceType: (v: 'upload' | 'url') => void;
  resType: 'pdf' | 'zip' | 'code';
  setResType: (v: 'pdf' | 'zip' | 'code') => void;
  resSize: string;
  setResSize: (v: string) => void;
  onResourceSubmit: (e: React.FormEvent) => void;
}

export function LessonEditorDialogs({
  lessonTitle,
  currentTitle,
  duration,
  deleteConfirmOpen,
  setDeleteConfirmOpen,
  onConfirmDelete,
  videoModalOpen,
  setVideoModalOpen,
  videoDraftUrl,
  setVideoDraftUrl,
  videoDraftSourceType,
  setVideoDraftSourceType,
  videoDraftName,
  setVideoDraftName,
  videoDraftDuration,
  setVideoDraftDuration,
  onApplyVideo,
  resourceModalOpen,
  setResourceModalOpen,
  resTitle,
  setResTitle,
  resFileName,
  setResFileName,
  resFileUrl,
  setResFileUrl,
  setResStorageId,
  resSourceType,
  setResSourceType,
  resType,
  setResType,
  resSize,
  setResSize,
  onResourceSubmit,
}: LessonEditorDialogsProps) {
  return (
    <>
      <Dialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Supprimer cette leçon ?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              « {lessonTitle} » sera retirée du chapitre.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteConfirmOpen(false)}
              className="rounded-xl border-input text-xs font-bold cursor-pointer"
            >
              Annuler
            </Button>
            <Button
              type="button"
              onClick={() => void onConfirmDelete()}
              className="rounded-xl bg-[#D9383A] hover:bg-[#b82b2d] text-white text-xs font-bold cursor-pointer"
            >
              Supprimer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={videoModalOpen} onOpenChange={setVideoModalOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Configurer la vidéo de la leçon
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Importe un fichier vidéo (MP4, WebM, MOV) ou colle un lien URL (MP4, YouTube, Vimeo, Loom).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <VideoSourceInput
              videoUrl={videoDraftUrl}
              fileName={videoDraftName}
              sourceType={videoDraftSourceType}
              duration={videoDraftDuration || duration}
              previewTitle={currentTitle || 'Aperçu de la leçon'}
              onChange={(next) => {
                setVideoDraftUrl(next.videoUrl);
                setVideoDraftSourceType(next.sourceType);
                if (next.fileName) setVideoDraftName(next.fileName);
                if (next.detectedDuration) setVideoDraftDuration(next.detectedDuration);
              }}
              onDurationChange={(dur) => setVideoDraftDuration(dur)}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="vid-name" className="text-xs font-semibold text-foreground">
                  Libellé du fichier
                </Label>
                <Input
                  id="vid-name"
                  type="text"
                  value={videoDraftName}
                  onChange={(e) => setVideoDraftName(e.target.value)}
                  placeholder="video-lecon.mp4"
                  className="h-9 px-3 rounded-xl border-input text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vid-dur" className="text-xs font-semibold text-foreground">
                  Durée affichée
                </Label>
                <Input
                  id="vid-dur"
                  type="text"
                  value={videoDraftDuration}
                  onChange={(e) => setVideoDraftDuration(e.target.value)}
                  placeholder="14:30"
                  className="h-9 px-3 rounded-xl border-input text-xs font-mono"
                />
              </div>
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setVideoModalOpen(false)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="button"
                onClick={() => void onApplyVideo()}
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Appliquer et enregistrer
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={resourceModalOpen} onOpenChange={setResourceModalOpen}>
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-extrabold text-foreground">
              Ajouter un support (PDF, archive .zip ou code source)
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Importe un fichier ou colle un lien URL pour cette leçon.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onResourceSubmit} className="space-y-4">
            <ResourceSourceInput
              fileUrl={resFileUrl}
              fileName={resFileName}
              sourceType={resSourceType}
              onChange={(next) => {
                setResFileUrl(next.fileUrl);
                setResStorageId(next.storageId);
                setResSourceType(next.sourceType);
                if (next.fileName) setResFileName(next.fileName);
                setResType(next.type);
                if (next.sizeLabel) setResSize(next.sizeLabel);
                if (next.suggestedTitle && !resTitle.trim()) {
                  setResTitle(next.suggestedTitle);
                }
              }}
            />
            <div className="space-y-1.5">
              <Label htmlFor="res-title" className="text-xs font-semibold text-foreground">
                Titre affiché
              </Label>
              <Input
                id="res-title"
                type="text"
                required
                value={resTitle}
                onChange={(e) => setResTitle(e.target.value)}
                placeholder="Ex. Fiche mémo Hooks React"
                className="h-9 px-3 rounded-xl border-input text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="res-file" className="text-xs font-semibold text-foreground">
                Nom du fichier
              </Label>
              <Input
                id="res-file"
                type="text"
                required
                value={resFileName}
                onChange={(e) => setResFileName(e.target.value)}
                placeholder="fiche-hooks-react.pdf"
                className="h-9 px-3 rounded-xl border-input text-xs font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="res-type" className="text-xs font-semibold text-foreground">
                  Format
                </Label>
                <Select
                  value={resType}
                  onValueChange={(v) => {
                    if (v === 'pdf' || v === 'zip' || v === 'code') setResType(v);
                  }}
                >
                  <SelectTrigger id="res-type" className="w-full !h-9 px-3 rounded-xl border-input bg-white text-xs">
                    <SelectValue>
                      {resType === 'pdf' ? 'PDF' : resType === 'zip' ? 'ZIP (archive)' : 'Code source'}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border bg-white">
                    <SelectItem value="pdf" className="text-xs">PDF</SelectItem>
                    <SelectItem value="zip" className="text-xs">ZIP (archive)</SelectItem>
                    <SelectItem value="code" className="text-xs">Code source</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="res-size" className="text-xs font-semibold text-foreground">
                  Taille
                </Label>
                <Input
                  id="res-size"
                  type="text"
                  value={resSize}
                  onChange={(e) => setResSize(e.target.value)}
                  placeholder="420 Ko"
                  className="h-9 px-3 rounded-xl border-input text-xs font-mono"
                />
              </div>
            </div>
            <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setResourceModalOpen(false)}
                className="rounded-xl border-input text-xs font-bold cursor-pointer"
              >
                Annuler
              </Button>
              <Button
                type="submit"
                className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer"
              >
                Ajouter le support
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
