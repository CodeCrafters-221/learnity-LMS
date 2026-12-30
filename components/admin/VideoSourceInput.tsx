'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  CheckCircle2,
  Clock,
  Link2,
  Loader2,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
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
  storageId?: Id<'_storage'>;
  detectedDuration?: string;
}

// ─── helpers ──────────────────────────────────────────────────────────────────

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
        try { URL.revokeObjectURL(objectUrl); } catch { /* ignore */ }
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
    video.onerror = () => { cleanup(); resolve(undefined); };
    setTimeout(() => { tryExtract(); cleanup(); resolve(undefined); }, 3500);

    video.src = objectUrl;
  });
}

/** Upload a file directly to a Convex signed upload URL and return the storageId. */
async function uploadToConvex(
  uploadUrl: string,
  file: File,
  onProgress: (pct: number) => void,
): Promise<Id<'_storage'>> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) {
        onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}') as { storageId?: string };
        if (xhr.status >= 200 && xhr.status < 300 && data.storageId) {
          onProgress(100);
          resolve(data.storageId as Id<'_storage'>);
        } else {
          reject(new Error('Réponse Convex Storage invalide.'));
        }
      } catch {
        reject(new Error('Réponse Convex Storage invalide.'));
      }
    };

    xhr.onerror = () => reject(new Error('Erreur réseau pendant le téléversement.'));

    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.send(file);
  });
}

// ─── constants ────────────────────────────────────────────────────────────────

/** Files ≤ this go to Convex Storage. Larger ones must use Cloudinary or URL. */
const CONVEX_MAX_BYTES = 100 * 1024 * 1024; // 100 MB

// ─── component ────────────────────────────────────────────────────────────────

export function VideoSourceInput({
  videoUrl,
  fileName,
  sourceType,
  duration = '12:00',
  lessonId,
  onChange,
  onDurationChange,
  showPreview = true,
  previewTitle = 'Aperçu vidéo',
}: {
  videoUrl: string;
  fileName: string;
  sourceType: 'upload' | 'url';
  duration?: string;
  /** Pass the Convex lessonId to auto-save the storageId after upload. */
  lessonId?: Id<'lessons'>;
  onChange: (next: VideoSourceValue) => void;
  onDurationChange?: (duration: string) => void;
  showPreview?: boolean;
  previewTitle?: string;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<'convex' | 'cloudinary' | 'url'>(
    sourceType === 'upload' ? 'convex' : 'url',
  );
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [cloudinaryUrl, setCloudinaryUrl] = useState('');

  const generateUploadUrl = useMutation(api.lessons.generateMediaUploadUrl);
  const confirmVideoUpload = useMutation(api.lessons.confirmVideoUpload);

  const trimmedUrl = videoUrl.trim();
  const isUrlValid = Boolean(trimmedUrl && validateVideoUrl(trimmedUrl));
  const parsed = parseVideoSource(trimmedUrl);

  // ── Convex Storage upload (≤ 100 MB) ──────────────────────────────────────

  const handleConvexFileSelected = async (file: File | undefined | null) => {
    if (!file) return;
    setUploadError('');

    if (file.size > CONVEX_MAX_BYTES) {
      setUploadError(
        'La vidéo dépasse 100 Mo. Utilise Cloudinary pour les fichiers volumineux.',
      );
      toast.error('Vidéo trop volumineuse pour Convex Storage (> 100 Mo).');
      return;
    }

    setUploading(true);
    setUploadPercent(3);

    try {
      const [detectedDuration, uploadUrl] = await Promise.all([
        readLocalVideoDuration(file),
        generateUploadUrl(),
      ]);

      const storageId = await uploadToConvex(uploadUrl, file, setUploadPercent);

      // Persist storageId directly if we have a lessonId
      if (lessonId) {
        await confirmVideoUpload({
          lessonId,
          storageId,
          fileName: file.name,
          detectedDuration,
        });
      }

      if (detectedDuration) {
        onDurationChange?.(detectedDuration);
      }

      onChange({
        videoUrl: '',            // URL will be resolved server-side from storageId
        fileName: file.name,
        sourceType: 'upload',
        storageId,
        detectedDuration,
      });

      toast.success(
        detectedDuration
          ? `Vidéo téléversée. Durée détectée : ${detectedDuration}.`
          : 'Vidéo téléversée dans Convex Storage.',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Impossible de téléverser la vidéo.';
      setUploadError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // ── Cloudinary URL confirmation ────────────────────────────────────────────

  const handleCloudinaryConfirm = () => {
    const url = cloudinaryUrl.trim();
    if (!url) return;
    if (!validateVideoUrl(url)) {
      toast.error('URL Cloudinary invalide.');
      return;
    }
    onChange({
      videoUrl: url,
      fileName: inferLabelFromVideoUrl(url),
      sourceType: 'url',
    });
    toast.success('Vidéo Cloudinary enregistrée.');
  };

  // ── Tab label helper ───────────────────────────────────────────────────────

  const tabClass =
    'rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs gap-1.5 cursor-pointer';

  return (
    <div className="space-y-3">
      <Tabs
        value={activeTab}
        onValueChange={(v) => {
          if (v === 'convex' || v === 'cloudinary' || v === 'url') setActiveTab(v);
        }}
        className="w-full gap-3"
      >
        <TabsList className="grid grid-cols-3 w-full !h-9 p-1 rounded-xl bg-muted">
          <TabsTrigger value="convex" className={tabClass}>
            <Upload className="w-3.5 h-3.5" />
            <span>Fichier (≤ 100 Mo)</span>
          </TabsTrigger>
          <TabsTrigger value="cloudinary" className={tabClass}>
            <Video className="w-3.5 h-3.5" />
            <span>Cloudinary</span>
          </TabsTrigger>
          <TabsTrigger value="url" className={tabClass}>
            <Link2 className="w-3.5 h-3.5" />
            <span>YouTube / URL</span>
          </TabsTrigger>
        </TabsList>

        {/* ── Convex Storage ── */}
        <TabsContent value="convex" className="mt-0 space-y-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime,video/ogg,.mp4,.webm,.mov,.m4v,.ogv"
            className="hidden"
            onChange={(e) => void handleConvexFileSelected(e.target.files?.[0])}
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
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!uploading) void handleConvexFileSelected(e.dataTransfer.files?.[0]);
            }}
            className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors cursor-pointer ${
              dragging
                ? 'border-[#FF5218] bg-[#FFEFE8]'
                : 'border-input bg-background hover:border-[#141413]'
            }`}
          >
            <div className="flex flex-col items-center gap-2">
              <span className="w-10 h-10 rounded-xl bg-white border border-border flex items-center justify-center">
                {uploading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#FF5218]" />
                ) : (
                  <Upload className="w-4 h-4 text-[#FF5218]" />
                )}
              </span>
              <p className="text-xs font-bold text-foreground">
                {uploading
                  ? `Téléversement Convex Storage (${uploadPercent}%)…`
                  : 'Glisse une vidéo ici ou clique pour parcourir'}
              </p>
              <p className="text-[11px] text-muted-foreground">
                MP4, WebM, MOV ou OGG · 100 Mo max · stocké dans Convex
              </p>
            </div>
          </div>

          {uploading && (
            <Progress
              value={uploadPercent}
              className="w-full"
              trackClassName="h-1.5 bg-secondary"
              indicatorClassName="bg-[#FF5218]"
            />
          )}

          {uploadError && (
            <p className="text-xs font-semibold text-[#D9383A]">{uploadError}</p>
          )}
        </TabsContent>

        {/* ── Cloudinary ── */}
        <TabsContent value="cloudinary" className="mt-0 space-y-3">
          <div className="rounded-xl border border-border bg-background p-4 space-y-3">
            <p className="text-xs font-bold text-foreground">
              Vidéos volumineuses via Cloudinary
            </p>
            <ol className="text-[11px] text-muted-foreground space-y-1 list-decimal list-inside">
              <li>
                Connecte-toi sur{' '}
                <a
                  href="https://cloudinary.com/console/media_library"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline text-[#FF5218]"
                >
                  cloudinary.com
                </a>
              </li>
              <li>Upload ta vidéo dans <strong>Media Library</strong></li>
              <li>Copie l&apos;URL de livraison (<code>.mp4</code>) et colle-la ci-dessous</li>
            </ol>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">
                URL Cloudinary de la vidéo
              </Label>
              <Input
                type="url"
                value={cloudinaryUrl}
                onChange={(e) => setCloudinaryUrl(e.target.value)}
                placeholder="https://res.cloudinary.com/votre-cloud/video/upload/v1234/lecon.mp4"
                className="h-10 px-3 rounded-xl border-input text-xs font-mono"
              />
            </div>
            <Button
              type="button"
              onClick={handleCloudinaryConfirm}
              disabled={!cloudinaryUrl.trim()}
              className="h-9 px-4 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
            >
              Enregistrer l&apos;URL Cloudinary
            </Button>
          </div>
        </TabsContent>

        {/* ── YouTube / URL externe ── */}
        <TabsContent value="url" className="mt-0 space-y-2.5">
          <div className="space-y-1.5">
            <Label htmlFor="vid-url-input" className="text-xs font-semibold text-foreground">
              URL de la vidéo (YouTube, Vimeo, Loom ou MP4/WebM direct)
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
              className="h-10 px-3 rounded-xl border-input text-xs font-mono"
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

      {/* ── Résumé vidéo enregistrée ── */}
      {trimmedUrl && isUrlValid && (
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs">
            <span className="flex items-center gap-2 min-w-0">
              <Video className="w-3.5 h-3.5 text-[#FF5218] shrink-0" />
              <span className="font-mono truncate text-foreground max-w-xs">
                {fileName || inferLabelFromVideoUrl(trimmedUrl)}
              </span>
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {duration && (
                <span className="inline-flex items-center gap-1 font-mono font-bold text-[11px] bg-white border border-border px-2 py-0.5 rounded-lg text-foreground shadow-2xs">
                  <Clock className="w-3 h-3 text-[#FF5218]" />
                  <span>{duration}</span>
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() =>
                  onChange({ videoUrl: '', fileName: '', sourceType: activeTab === 'url' ? 'url' : 'upload' })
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
