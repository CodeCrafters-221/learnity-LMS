'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation } from 'convex/react';
import { toast } from 'sonner';
import {
  Check,
  Crop,
  ImagePlus,
  Link2,
  Loader2,
  Maximize2,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import type { ImageContentBlock } from '@/lib/core/lesson-blocks';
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

interface NormalizedRect {
  x: number; // 0..1 relative to rendered image
  y: number;
  w: number;
  h: number;
}

interface QueuedCrop {
  id: string;
  previewUrl: string;
  blob: Blob;
  mimeType: string;
  width: number;
  height: number;
  caption: string;
  alt: string;
  layout: 'full' | 'centered' | 'compact';
}

const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB source limit
const MAX_OUTPUT_DIMENSION = 1800; // px

function isValidImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('/') ||
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)
  );
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Impossible de lire l’image.'));
    reader.readAsDataURL(blob);
  });
}

async function uploadBlobToConvexStorage(
  uploadUrl: string,
  blob: Blob,
  mimeType: string
): Promise<Id<'_storage'>> {
  const res = await fetch(uploadUrl, {
    method: 'POST',
    headers: { 'Content-Type': mimeType || 'image/webp' },
    body: blob,
  });
  if (!res.ok) {
    throw new Error(`Erreur upload Convex (${res.status}).`);
  }
  const data = (await res.json()) as { storageId?: string };
  if (!data.storageId) {
    throw new Error('Réponse Convex Storage invalide.');
  }
  return data.storageId as Id<'_storage'>;
}

async function cropImageToBlob(
  img: HTMLImageElement,
  rect: NormalizedRect
): Promise<{ blob: Blob; mimeType: string; width: number; height: number }> {
  const srcX = Math.max(0, Math.round(rect.x * img.naturalWidth));
  const srcY = Math.max(0, Math.round(rect.y * img.naturalHeight));
  const srcW = Math.max(1, Math.min(img.naturalWidth - srcX, Math.round(rect.w * img.naturalWidth)));
  const srcH = Math.max(1, Math.min(img.naturalHeight - srcY, Math.round(rect.h * img.naturalHeight)));

  const scale = Math.min(1, MAX_OUTPUT_DIMENSION / Math.max(srcW, srcH));
  const outW = Math.max(1, Math.round(srcW * scale));
  const outH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas non disponible dans ce navigateur.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, outW, outH);

  const tryEncode = (type: string, quality?: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

  let mimeType = 'image/webp';
  let blob = await tryEncode('image/webp', 0.88);
  if (!blob) {
    mimeType = 'image/png';
    blob = await tryEncode('image/png');
  }
  if (!blob) {
    throw new Error('Impossible de générer l’image découpée.');
  }

  return { blob, mimeType, width: outW, height: outH };
}

interface ManualImageCropModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialBlock?: ImageContentBlock | null;
  onConfirm: (blocks: ImageContentBlock[]) => void;
}

export function ManualImageCropModal({
  open,
  onOpenChange,
  initialBlock = null,
  onConfirm,
}: ManualImageCropModalProps) {
  const isEditing = Boolean(initialBlock);
  const generateUploadUrl = useMutation(api.lessons.generateMediaUploadUrl);
  const recordStoredFile = useMutation(api.pdfImport.recordStoredFile);
  const resolveUploadedMediaUrl = useMutation(api.lessons.resolveUploadedMediaUrl);

  const [mode, setMode] = useState<'crop' | 'url'>('crop');
  const [sourceUrl, setSourceUrl] = useState<string>('');
  const [sourceFileName, setSourceFileName] = useState<string>('illustration.webp');
  const [imageReady, setImageReady] = useState(false);
  const [externalUrl, setExternalUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [alt, setAlt] = useState('');
  const [layout, setLayout] = useState<'full' | 'centered' | 'compact'>('full');
  const [cropRect, setCropRect] = useState<NormalizedRect | null>(null);
  const [queue, setQueue] = useState<QueuedCrop[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [fileDragging, setFileDragging] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragStateRef = useRef<
    | null
    | { kind: 'draw'; startX: number; startY: number }
    | { kind: 'move'; startX: number; startY: number; origin: NormalizedRect }
  >(null);

  // Reset state whenever dialog opens
  useEffect(() => {
    if (!open) return;
    if (initialBlock) {
      setCaption(initialBlock.caption ?? '');
      setAlt(initialBlock.alt ?? '');
      setLayout(initialBlock.layout ?? 'full');
      setExternalUrl(initialBlock.url.startsWith('data:') ? '' : initialBlock.url);
      setSourceUrl(initialBlock.url);
      setMode('crop');
    } else {
      setCaption('');
      setAlt('');
      setLayout('full');
      setExternalUrl('');
      setSourceUrl('');
      setMode('crop');
    }
    setCropRect(null);
    setQueue((prev) => {
      prev.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      return [];
    });
    setImageReady(false);
  }, [open, initialBlock]);

  // Cleanup preview object URLs on unmount
  useEffect(() => {
    return () => {
      queue.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadFile = useCallback((file: File | null | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Format non supporté. Choisis une image PNG, JPG ou WebP.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error('Image trop volumineuse (15 Mo max).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSourceUrl(String(reader.result ?? ''));
      setSourceFileName(file.name.replace(/\.[^.]+$/, '') || 'illustration');
      setCropRect(null);
      setImageReady(false);
      setMode('crop');
    };
    reader.readAsDataURL(file);
  }, []);

  // Support Ctrl+V screenshot paste while the modal is open
  useEffect(() => {
    if (!open) return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            loadFile(file);
            toast.success('Capture collée depuis le presse-papiers.');
            return;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [open, loadFile]);

  const getRelativePoint = (clientX: number, clientY: number) => {
    const img = imgRef.current;
    if (!img) return null;
    const bounds = img.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (clientY - bounds.top) / bounds.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imageReady) return;
    const pt = getRelativePoint(e.clientX, e.clientY);
    if (!pt) return;

    e.currentTarget.setPointerCapture(e.pointerId);

    // If clicking inside existing crop rect, drag to move it
    if (
      cropRect &&
      pt.x >= cropRect.x &&
      pt.x <= cropRect.x + cropRect.w &&
      pt.y >= cropRect.y &&
      pt.y <= cropRect.y + cropRect.h
    ) {
      dragStateRef.current = {
        kind: 'move',
        startX: pt.x,
        startY: pt.y,
        origin: cropRect,
      };
      return;
    }

    dragStateRef.current = { kind: 'draw', startX: pt.x, startY: pt.y };
    setCropRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const pt = getRelativePoint(e.clientX, e.clientY);
    if (!pt) return;

    if (drag.kind === 'draw') {
      const x = Math.min(drag.startX, pt.x);
      const y = Math.min(drag.startY, pt.y);
      const w = Math.abs(pt.x - drag.startX);
      const h = Math.abs(pt.y - drag.startY);
      setCropRect({ x, y, w, h });
    } else {
      const dx = pt.x - drag.startX;
      const dy = pt.y - drag.startY;
      const x = Math.max(0, Math.min(1 - drag.origin.w, drag.origin.x + dx));
      const y = Math.max(0, Math.min(1 - drag.origin.h, drag.origin.y + dy));
      setCropRect({ x, y, w: drag.origin.w, h: drag.origin.h });
    }
  };

  const handlePointerUp = () => {
    dragStateRef.current = null;
    setCropRect((prev) => {
      if (!prev) return null;
      if (prev.w < 0.02 || prev.h < 0.02) return null;
      return prev;
    });
  };

  const addCropToQueue = async () => {
    const img = imgRef.current;
    if (!img || !imageReady) return;
    const targetRect = cropRect ?? { x: 0, y: 0, w: 1, h: 1 };
    try {
      const result = await cropImageToBlob(img, targetRect);
      const previewUrl = URL.createObjectURL(result.blob);
      const nextCaption = caption.trim();
      const nextAlt = alt.trim() || nextCaption || 'Illustration de la leçon';
      setQueue((prev) => [
        ...prev,
        {
          id: `crop_${Date.now()}_${prev.length}`,
          previewUrl,
          blob: result.blob,
          mimeType: result.mimeType,
          width: result.width,
          height: result.height,
          caption: nextCaption,
          alt: nextAlt,
          layout,
        },
      ]);
      setCaption('');
      setAlt('');
      setCropRect(null);
      toast.success('Découpage ajouté. Tu peux découper une autre zone ou insérer.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erreur lors du découpage.');
    }
  };

  const uploadSingleCrop = async (item: {
    blob: Blob;
    mimeType: string;
    caption: string;
    alt: string;
    layout: 'full' | 'centered' | 'compact';
  }): Promise<ImageContentBlock> => {
    const ext = item.mimeType === 'image/png' ? 'png' : 'webp';
    const fileName = `${sourceFileName}-${Date.now()}.${ext}`;
    try {
      const uploadUrl = await generateUploadUrl();
      const storageId = await uploadBlobToConvexStorage(uploadUrl, item.blob, item.mimeType);
      try {
        await recordStoredFile({
          storageId,
          originalFileName: fileName,
          contentType: item.mimeType,
          sizeBytes: item.blob.size,
        });
      } catch {
        // Non-fatal metadata log
      }
      const resolvedUrl = await resolveUploadedMediaUrl({ storageId });
      if (resolvedUrl) {
        return {
          type: 'image',
          url: resolvedUrl,
          alt: item.alt || item.caption || 'Illustration de la leçon',
          ...(item.caption ? { caption: item.caption } : {}),
          layout: item.layout,
        };
      }
    } catch {
      // Fallback to data URL below if Convex Storage is unavailable
    }

    const fallbackDataUrl = await blobToDataUrl(item.blob);
    toast.warning('Stockage cloud indisponible : image intégrée localement.');
    return {
      type: 'image',
      url: fallbackDataUrl,
      alt: item.alt || item.caption || 'Illustration de la leçon',
      ...(item.caption ? { caption: item.caption } : {}),
      layout: item.layout,
    };
  };

  const handleConfirm = async () => {
    if (mode === 'url') {
      const trimmed = externalUrl.trim();
      if (!isValidImageUrl(trimmed)) {
        toast.error('URL d’image invalide (HTTP ou HTTPS requis).');
        return;
      }
      const nextCaption = caption.trim();
      onConfirm([
        {
          type: 'image',
          url: trimmed,
          alt: alt.trim() || nextCaption || 'Illustration de la leçon',
          ...(nextCaption ? { caption: nextCaption } : {}),
          layout,
        },
      ]);
      onOpenChange(false);
      return;
    }

    setSubmitting(true);
    try {
      const blocksToInsert: ImageContentBlock[] = [];

      // Editing an existing image without changing the crop/file: just update metadata
      if (isEditing && initialBlock && sourceUrl === initialBlock.url && !cropRect && queue.length === 0) {
        const nextCaption = caption.trim();
        onConfirm([
          {
            type: 'image',
            url: initialBlock.url,
            alt: alt.trim() || nextCaption || 'Illustration de la leçon',
            ...(nextCaption ? { caption: nextCaption } : {}),
            layout,
          },
        ]);
        onOpenChange(false);
        return;
      }

      if (queue.length > 0) {
        for (const item of queue) {
          blocksToInsert.push(await uploadSingleCrop(item));
        }
      } else if (imgRef.current && imageReady) {
        const targetRect = cropRect ?? { x: 0, y: 0, w: 1, h: 1 };
        const cropped = await cropImageToBlob(imgRef.current, targetRect);
        const nextCaption = caption.trim();
        blocksToInsert.push(
          await uploadSingleCrop({
            blob: cropped.blob,
            mimeType: cropped.mimeType,
            caption: nextCaption,
            alt: alt.trim() || nextCaption || 'Illustration de la leçon',
            layout,
          })
        );
      } else {
        toast.error('Importe ou colle une image avant de valider.');
        return;
      }

      onConfirm(blocksToInsert);
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Impossible d’enregistrer l’illustration.');
    } finally {
      setSubmitting(false);
    }
  };

  const cropPixelDims =
    cropRect && imgRef.current && imgRef.current.naturalWidth > 0
      ? {
          w: Math.round(cropRect.w * imgRef.current.naturalWidth),
          h: Math.round(cropRect.h * imgRef.current.naturalHeight),
        }
      : null;

  const canConfirm =
    mode === 'url'
      ? isValidImageUrl(externalUrl)
      : queue.length > 0 || (Boolean(sourceUrl) && imageReady);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border border-border bg-white p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-lg font-extrabold text-foreground flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-[#FFEFE8] text-[#FF5218] inline-flex items-center justify-center">
              <Crop className="w-4 h-4" />
            </span>
            <span>{isEditing ? 'Modifier / Recadrer l’illustration' : 'Ajouter une illustration (découpage manuel)'}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Importe une image, glisse un fichier ou colle une capture avec{' '}
            <kbd className="px-1.5 py-0.5 rounded bg-muted border border-input font-mono text-[10px]">
              Ctrl+V
            </kbd>{' '}
            puis trace le rectangle à découper. Aucune IA n’est utilisée.
          </DialogDescription>
        </DialogHeader>

        {/* Source mode tabs */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-muted w-fit">
          <button
            type="button"
            onClick={() => setMode('crop')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              mode === 'crop'
                ? 'bg-white text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Crop className="w-3.5 h-3.5" />
            <span>Importer &amp; découper</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('url')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              mode === 'url'
                ? 'bg-white text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>URL directe</span>
          </button>
        </div>

        {mode === 'url' ? (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="img-ext-url" className="text-xs font-semibold text-foreground">
                URL de l’image (HTTPS)
              </Label>
              <Input
                id="img-ext-url"
                type="url"
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="https://.../schema-architecture.png"
                className="h-9 px-3 rounded-xl border-input text-xs font-mono"
              />
            </div>
            {isValidImageUrl(externalUrl) && (
              <div className="rounded-xl border border-border bg-background p-3 flex items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={externalUrl.trim()}
                  alt={alt || caption || 'Aperçu'}
                  className="max-h-56 w-auto object-contain rounded-lg"
                />
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                loadFile(e.target.files?.[0]);
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
            />

            {!sourceUrl ? (
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setFileDragging(true);
                }}
                onDragLeave={() => setFileDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setFileDragging(false);
                  loadFile(e.dataTransfer.files?.[0]);
                }}
                className={`rounded-2xl border-2 border-dashed p-10 text-center transition-colors cursor-pointer ${
                  fileDragging
                    ? 'border-[#FF5218] bg-[#FFEFE8]'
                    : 'border-input bg-background hover:border-[#141413]'
                }`}
              >
                <div className="flex flex-col items-center gap-2.5">
                  <span className="w-12 h-12 rounded-2xl bg-white border border-border flex items-center justify-center">
                    <Upload className="w-5 h-5 text-[#FF5218]" />
                  </span>
                  <p className="text-sm font-bold text-foreground">
                    Clique, glisse une image ou colle une capture (Ctrl+V)
                  </p>
                  <p className="text-xs text-muted-foreground">
                    PNG, JPG, WebP · 15 Mo max · Tu pourras découper une ou plusieurs zones.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {/* Crop toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2">
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-muted-foreground">
                    <Crop className="w-3.5 h-3.5 text-[#FF5218]" />
                    {cropPixelDims ? (
                      <span className="text-foreground font-mono">
                        Zone : {cropPixelDims.w} × {cropPixelDims.h} px
                      </span>
                    ) : (
                      <span>Trace un rectangle sur l’image pour découper une zone</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => setCropRect({ x: 0, y: 0, w: 1, h: 1 })}
                      className="h-7 px-2.5 rounded-lg border-input bg-white text-[11px] font-semibold cursor-pointer gap-1"
                    >
                      <Maximize2 className="w-3 h-3" />
                      <span>Tout</span>
                    </Button>
                    {cropRect && (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => setCropRect(null)}
                        className="h-7 px-2.5 rounded-lg border-input bg-white text-[11px] font-semibold cursor-pointer gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Effacer</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-7 px-2.5 rounded-lg border-input bg-white text-[11px] font-semibold cursor-pointer gap-1"
                    >
                      <ImagePlus className="w-3 h-3" />
                      <span>Changer d’image</span>
                    </Button>
                  </div>
                </div>

                {/* Interactive Crop Stage */}
                <div className="rounded-xl border border-border bg-[#141413]/95 p-3 flex items-center justify-center overflow-hidden select-none">
                  <div
                    ref={stageRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="relative inline-block max-w-full cursor-crosshair touch-none"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      ref={imgRef}
                      src={sourceUrl}
                      alt="Source à découper"
                      crossOrigin="anonymous"
                      draggable={false}
                      onLoad={() => setImageReady(true)}
                      className="block max-h-[380px] max-w-full w-auto h-auto rounded-lg"
                    />

                    {/* Selection overlay */}
                    {cropRect && (
                      <div
                        className="absolute border-2 border-[#FF5218] shadow-[0_0_0_9999px_rgba(20,20,19,0.58)] cursor-move"
                        style={{
                          left: `${cropRect.x * 100}%`,
                          top: `${cropRect.y * 100}%`,
                          width: `${cropRect.w * 100}%`,
                          height: `${cropRect.h * 100}%`,
                        }}
                      >
                        <span className="absolute -top-1.5 -left-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#FF5218]" />
                        <span className="absolute -top-1.5 -right-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#FF5218]" />
                        <span className="absolute -bottom-1.5 -left-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#FF5218]" />
                        <span className="absolute -bottom-1.5 -right-1.5 w-3 h-3 rounded-full bg-white border-2 border-[#FF5218]" />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Metadata fields */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
          <div className="sm:col-span-5 space-y-1">
            <Label htmlFor="img-caption" className="text-xs font-semibold text-muted-foreground">
              Légende affichée (optionnel)
            </Label>
            <Input
              id="img-caption"
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Ex. Figure 1 — Schéma de la boucle d’événements"
              className="h-9 px-3 rounded-xl border-input text-xs"
            />
          </div>
          <div className="sm:col-span-4 space-y-1">
            <Label htmlFor="img-alt" className="text-xs font-semibold text-muted-foreground">
              Texte alternatif (accessibilité)
            </Label>
            <Input
              id="img-alt"
              type="text"
              value={alt}
              onChange={(e) => setAlt(e.target.value)}
              placeholder="Description courte de l’image"
              className="h-9 px-3 rounded-xl border-input text-xs"
            />
          </div>
          <div className="sm:col-span-3 space-y-1">
            <Label className="text-xs font-semibold text-muted-foreground">Largeur</Label>
            <div className="grid grid-cols-3 gap-1 p-0.5 h-9 rounded-xl border border-input bg-background">
              {([
                { id: 'full', label: 'Pleine' },
                { id: 'centered', label: 'Centré' },
                { id: 'compact', label: 'Petit' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLayout(opt.id)}
                  className={`rounded-lg text-[10px] font-bold cursor-pointer transition-colors ${
                    layout === opt.id
                      ? 'bg-[#141413] text-white'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Multi-crop queue button & preview strip (new illustration mode only) */}
        {!isEditing && mode === 'crop' && sourceUrl && imageReady && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-muted-foreground">
                Besoin de plusieurs illustrations depuis cette même capture ?
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void addCropToQueue()}
                className="h-8 px-3 rounded-xl border-[#FF5218]/40 bg-[#FFEFE8] text-[#D94312] hover:bg-[#FFE3D6] text-xs font-bold cursor-pointer gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter ce découpage à la série</span>
              </Button>
            </div>

            {queue.length > 0 && (
              <div className="rounded-xl border border-border bg-background p-3 space-y-2">
                <p className="text-[11px] font-bold text-foreground">
                  {queue.length} découpage{queue.length > 1 ? 's' : ''} prêt
                  {queue.length > 1 ? 's' : ''} à insérer :
                </p>
                <div className="flex flex-wrap gap-2.5">
                  {queue.map((item, idx) => (
                    <div
                      key={item.id}
                      className="relative rounded-xl border border-border bg-white p-1.5 w-32 space-y-1"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.previewUrl}
                        alt={item.alt}
                        className="w-full h-16 object-contain rounded-lg bg-background"
                      />
                      <p className="text-[10px] font-semibold text-foreground truncate px-0.5">
                        {item.caption || `Découpe ${idx + 1}`}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setQueue((prev) => {
                            URL.revokeObjectURL(item.previewUrl);
                            return prev.filter((q) => q.id !== item.id);
                          })
                        }
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#141413] text-white flex items-center justify-center hover:bg-[#D9383A] cursor-pointer"
                        aria-label="Retirer ce découpage"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="bg-transparent border-t-0 p-0 m-0 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
            className="rounded-xl border-input text-xs font-bold cursor-pointer gap-1"
          >
            <X className="w-3.5 h-3.5" />
            <span>Annuler</span>
          </Button>
          <Button
            type="button"
            disabled={!canConfirm || submitting}
            onClick={() => void handleConfirm()}
            className="rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold cursor-pointer gap-1.5"
          >
            {submitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Téléversement…</span>
              </>
            ) : (
              <>
                <Check className="w-3.5 h-3.5 text-[#FF5218]" />
                <span>
                  {isEditing
                    ? 'Appliquer les modifications'
                    : queue.length > 0
                      ? `Insérer ${queue.length} illustration${queue.length > 1 ? 's' : ''}`
                      : 'Insérer l’illustration'}
                </span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
