'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Clock, Link2, Loader2, Trash2, Upload, Video } from 'lucide-react';
import {
  formatVideoDuration,
  inferLabelFromVideoUrl,
  parseVideoSource,
  validateVideoUrl,
} from '@/lib/core/video';
import { VideoPlayer } from '@/components/shared/VideoPlayer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export interface VideoSourceValue {
  videoUrl: string;
  fileName: string;
  sourceType: 'upload' | 'url';
  detectedDuration?: string;
}

function readLocalVideoDuration(file: File): Promise<string | undefined> {
  return new Promise((resolve) => {
    let resolved = false;
    let objectUrl = '';
    try {
      objectUrl = URL.createObjectURL(file);
    } catch {
      resolve(undefined);
      return;
    }
    const video = document.createElement('video');
    video.preload = 'metadata';

    const cleanup = () => {
      if (!resolved) {
        resolved = true;
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {}
      }
    };

    const tryExtract = () => {
      if (!resolved && Number.isFinite(video.duration) && video.duration > 0) {
        const formatted = formatVideoDuration(video.duration);
        cleanup();
        resolve(formatted || undefined);
      }
    };

    video.onloadedmetadata = tryExtract;
    video.ondurationchange = tryExtract;
    video.onloadeddata = tryExtract;
    video.oncanplay = tryExtract;

    video.onerror = () => {
      cleanup();
      resolve(undefined);
    };

    setTimeout(() => {
      tryExtract();
      cleanup();
      resolve(undefined);
    }, 3500);

    video.src = objectUrl;
  });
}

function uploadVideoWithProgress(
  file: File,
  onProgress: (percent: number) => void
): Promise<{ videoUrl: string; fileName: string; sizeBytes: number }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/admin/upload-video');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}') as {
          videoUrl?: string;
          fileName?: string;
          sizeBytes?: number;
          error?: string;
        };
        if (xhr.status >= 200 && xhr.status < 300 && data.videoUrl) {
          onProgress(100);
          resolve({
            videoUrl: data.videoUrl,
            fileName: data.fileName ?? file.name,
            sizeBytes: data.sizeBytes ?? file.size,
          });
        } else {
          reject(new Error(data.error || 'Échec du téléversement vidéo.'));
        }
      } catch {
        reject(new Error('Réponse serveur invalide lors du téléversement.'));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Erreur réseau pendant le téléversement.'));
    };

    const formData = new FormData();
    formData.append('file', file);
    xhr.send(formData);
  });
}

export function VideoSourceInput({
  videoUrl,
  fileName,
  sourceType,
  duration = '12:00',
  onChange,
  onDurationChange,
  showPreview = true,
  previewTitle = 'Aperçu vidéo',
}: {
  videoUrl: string;
  fileName: string;
  sourceType: 'upload' | 'url';
  duration?: string;
  onChange: (next: VideoSourceValue) => void;
  onDurationChange?: (duration: string) => void;
  showPreview?: boolean;
  previewTitle?: string;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<'upload' | 'url'>(sourceType);
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [dragging, setDragging] = useState(false);

  const trimmedUrl = videoUrl.trim();
  const isUrlValid = Boolean(trimmedUrl && validateVideoUrl(trimmedUrl));
  const parsed = parseVideoSource(trimmedUrl);

  const handleFileSelected = async (file: File | undefined | null) => {
    if (!file) return;
    setUploadError('');

    if (file.size > 100 * 1024 * 1024) {
      const msg = 'La vidéo dépasse la limite de 100 Mo.';
      setUploadError(msg);
      toast.error(msg);
      return;
    }

    setUploading(true);
    setUploadPercent(5);

    try {
      const [detectedDuration, uploaded] = await Promise.all([
        readLocalVideoDuration(file),
        uploadVideoWithProgress(file, setUploadPercent),
      ]);

      if (detectedDuration) {
        onDurationChange?.(detectedDuration);
      }

      onChange({
        videoUrl: uploaded.videoUrl,
        fileName: uploaded.fileName,
        sourceType: 'upload',
        detectedDuration,
      });

      if (detectedDuration) {
        toast.success(`Vidéo téléversée. Durée (${detectedDuration}) renseignée automatiquement.`);
      } else {
        toast.success('Vidéo téléversée avec succès.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Impossible de téléverser la vidéo.';
      setUploadError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="space-y-3">
      <Tabs
        value={activeTab}
        onValueChange={(v) => {
          if (v === 'upload' || v === 'url') {
            setActiveTab(v);
          }
        }}
        className="w-full gap-3"
      >
        <TabsList className="grid grid-cols-2 w-full !h-9 p-1 rounded-xl bg-[#EFECE6]">
          <TabsTrigger
            value="upload"
            className="rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importer un fichier</span>
          </TabsTrigger>
          <TabsTrigger
            value="url"
            className="rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs gap-1.5 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Lien URL</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="upload" className="mt-0 space-y-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime,video/ogg,.mp4,.webm,.mov,.m4v,.ogv"
            className="hidden"
            onChange={(e) => void handleFileSelected(e.target.files?.[0])}
          />

          <div
            role="button"
            tabIndex={0}
            onClick={() => !uploading && fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !uploading) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!uploading) {
                void handleFileSelected(e.dataTransfer.files?.[0]);
              }
            }}
            className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors cursor-pointer ${
              dragging
                ? 'border-[#FF5218] bg-[#FFEFE8]'
                : 'border-[#D8D4CC] bg-[#FAF8F5] hover:border-[#141413]'
            }`}
          >
            <div className="flex flex-col items-center gap-2">
              <span className="w-10 h-10 rounded-xl bg-white border border-[#E8E5DE] flex items-center justify-center text-[#141413]">
                {uploading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#FF5218]" />
                ) : (
                  <Upload className="w-4 h-4 text-[#FF5218]" />
                )}
              </span>
              <p className="text-xs font-bold text-[#141413]">
                {uploading
                  ? `Téléversement en cours (${uploadPercent}%)…`
                  : 'Glisse une vidéo ici ou clique pour parcourir'}
              </p>
              <p className="text-[11px] text-[#6E6B65]">
                MP4, WebM, MOV ou OGG · 100 Mo max
              </p>
            </div>
          </div>

          {uploading && (
            <Progress
              value={uploadPercent}
              className="w-full"
              trackClassName="h-1.5 bg-[#E8E5DE]"
              indicatorClassName="bg-[#FF5218]"
            />
          )}

          {uploadError && (
            <p className="text-xs font-semibold text-[#D9383A]">{uploadError}</p>
          )}
        </TabsContent>

        <TabsContent value="url" className="mt-0 space-y-2.5">
          <div className="space-y-1.5">
            <Label htmlFor="vid-url-input" className="text-xs font-semibold text-[#141413]">
              URL de la vidéo (MP4/WebM, YouTube, Vimeo ou Loom)
            </Label>
            <Input
              id="vid-url-input"
              type="url"
              value={videoUrl}
              onChange={(e) => {
                const nextUrl = e.target.value;
                onChange({
                  videoUrl: nextUrl,
                  fileName: nextUrl.trim() ? inferLabelFromVideoUrl(nextUrl) : '',
                  sourceType: 'url',
                });
              }}
              placeholder="https://www.youtube.com/watch?v=... ou https://.../video.mp4"
              className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
            />
          </div>

          {trimmedUrl && (
            <div className="text-[11px] flex items-center gap-1.5">
              {isUrlValid && parsed ? (
                <span className="inline-flex items-center gap-1 text-[#1D9A56] font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {parsed.kind === 'embed'
                    ? `Lecteur ${parsed.provider.toUpperCase()} détecté`
                    : 'Flux vidéo direct détecté'}
                </span>
              ) : (
                <span className="text-[#D9383A] font-semibold">
                  URL invalide — utilise un lien HTTP ou HTTPS valide.
                </span>
              )}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {trimmedUrl && isUrlValid && (
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] px-3 py-2 text-xs">
            <span className="flex items-center gap-2 min-w-0">
              <Video className="w-3.5 h-3.5 text-[#FF5218] shrink-0" />
              <span className="font-mono truncate text-[#141413] max-w-xs">
                {fileName || inferLabelFromVideoUrl(trimmedUrl)}
              </span>
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {duration && (
                <span className="inline-flex items-center gap-1 font-mono font-bold text-[11px] bg-white border border-[#E8E5DE] px-2 py-0.5 rounded-lg text-[#141413] shadow-2xs">
                  <Clock className="w-3 h-3 text-[#FF5218]" />
                  <span>{duration}</span>
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() =>
                  onChange({
                    videoUrl: '',
                    fileName: '',
                    sourceType: activeTab,
                  })
                }
                className="h-6 px-2 text-[#D9383A] hover:bg-[#FEECEE] text-[11px] font-bold cursor-pointer shrink-0 gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>Retirer</span>
              </Button>
            </div>
          </div>

          {showPreview && (
            <VideoPlayer
              videoUrl={trimmedUrl}
              title={previewTitle}
              duration={duration}
              compact
            />
          )}
        </div>
      )}
    </div>
  );
}
