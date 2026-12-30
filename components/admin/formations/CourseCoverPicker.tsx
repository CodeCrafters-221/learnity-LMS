'use client';

import React, { useRef, useState } from 'react';
import { useMutation } from 'convex/react';
import {
  Check,
  ImagePlus,
  Link2,
  Loader2,
  Palette,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import type { Course } from '@/lib/core/types';
import {
  CourseArtwork,
  isDarkHexColor,
  normalizeHexColor,
} from '@/components/shared/CourseArtwork';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export interface CourseCoverValue {
  accentVariant: Course['accentVariant'];
  iconText: string;
  coverColor?: string | null;
  coverImageUrl?: string | null;
  coverImageStorageId?: string | null;
}

interface CourseCoverPickerProps {
  value: CourseCoverValue;
  onChange: (next: CourseCoverValue) => void;
  technologyBadge?: string;
  courseTitle?: string;
  showPreview?: boolean;
}

type CoverMode = 'preset' | 'color' | 'image';

const BRAND_PRESETS: {
  variant: Course['accentVariant'];
  label: string;
  bgHex: string;
  iconHex: string;
}[] = [
  { variant: 'orange', label: 'Orange', bgHex: '#FF5218', iconHex: '#141413' },
  { variant: 'dark', label: 'Noir', bgHex: '#141413', iconHex: '#FF5218' },
  { variant: 'yellow', label: 'Jaune', bgHex: '#FCE068', iconHex: '#141413' },
  { variant: 'cream', label: 'Crème', bgHex: '#EFECE6', iconHex: '#141413' },
  { variant: 'peach', label: 'Pêche', bgHex: '#FCE4DB', iconHex: '#141413' },
];

const CUSTOM_SWATCHES: { hex: string; label: string }[] = [
  { hex: '#2563EB', label: 'Bleu royal' },
  { hex: '#0EA5E9', label: 'Bleu ciel' },
  { hex: '#7C3AED', label: 'Violet' },
  { hex: '#0D9488', label: 'Turquoise' },
  { hex: '#16A34A', label: 'Émeraude' },
  { hex: '#E11D48', label: 'Framboise' },
  { hex: '#D97706', label: 'Ambre' },
  { hex: '#1E293B', label: 'Ardoise' },
  { hex: '#312E81', label: 'Indigo nuit' },
  { hex: '#C7D2FE', label: 'Lavande' },
];

const QUICK_ICONS = ['</>', '{ }', 'JS', 'TS', 'PY', 'AI', 'Aa', '▢'];

const MAX_SOURCE_BYTES = 15 * 1024 * 1024; // 15 MB
const MAX_COVER_WIDTH = 1200;
const MAX_COVER_HEIGHT = 720;

function isValidImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    /^https?:\/\//i.test(trimmed) ||
    (trimmed.startsWith('/') && !trimmed.startsWith('//')) ||
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)
  );
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Impossible de décoder cette image.'));
    };
    img.src = objectUrl;
  });
}

async function compressCoverImage(
  file: File,
  maxWidth = MAX_COVER_WIDTH,
  maxHeight = MAX_COVER_HEIGHT,
  quality = 0.86
): Promise<{ blob: Blob; mimeType: string; dataUrl: string }> {
  const img = await loadImageElement(file);
  const scale = Math.min(1, maxWidth / img.naturalWidth, maxHeight / img.naturalHeight);
  const outW = Math.max(1, Math.round(img.naturalWidth * scale));
  const outH = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas indisponible dans ce navigateur.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, outW, outH);

  const encode = (type: string, q?: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, q));

  let mimeType = 'image/webp';
  let blob = await encode('image/webp', quality);
  if (!blob) {
    mimeType = 'image/jpeg';
    blob = await encode('image/jpeg', quality);
  }
  if (!blob) {
    throw new Error('Impossible de compresser l’image de couverture.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Lecture de l’image impossible.'));
    reader.readAsDataURL(blob!);
  });

  return { blob, mimeType, dataUrl };
}

export function CourseCoverPicker({
  value,
  onChange,
  technologyBadge = 'HTML/CSS',
  courseTitle = 'Aperçu de la couverture',
  showPreview = true,
}: CourseCoverPickerProps) {
  const generateUploadUrl = useMutation(api.lessons.generateMediaUploadUrl);
  const recordStoredFile = useMutation(api.pdfImport.recordStoredFile);
  const resolveUploadedMediaUrl = useMutation(api.lessons.resolveUploadedMediaUrl);

  const initialMode: CoverMode = value.coverImageUrl
    ? 'image'
    : value.coverColor
      ? 'color'
      : 'preset';

  const [mode, setMode] = useState<CoverMode>(initialMode);
  const [hexDraft, setHexDraft] = useState<string>(value.coverColor || '#2563EB');
  const [urlDraft, setUrlDraft] = useState<string>(
    value.coverImageUrl && !value.coverImageUrl.startsWith('data:')
      ? value.coverImageUrl
      : ''
  );
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const hasCustomOverride = Boolean(value.coverImageUrl || value.coverColor);

  const handleSelectMode = (nextMode: CoverMode) => {
    setMode(nextMode);
    if (nextMode === 'preset' && (value.coverColor || value.coverImageUrl)) {
      onChange({
        ...value,
        coverColor: null,
        coverImageUrl: null,
        coverImageStorageId: null,
      });
    } else if (nextMode === 'color' && !value.coverColor) {
      const normalized = normalizeHexColor(hexDraft) ?? '#2563EB';
      setHexDraft(normalized);
      onChange({
        ...value,
        coverColor: normalized,
        coverImageUrl: null,
        coverImageStorageId: null,
      });
    }
  };

  const handleResetDefault = () => {
    setMode('preset');
    setUrlDraft('');
    onChange({
      ...value,
      coverColor: null,
      coverImageUrl: null,
      coverImageStorageId: null,
    });
  };

  const handlePickPreset = (variant: Course['accentVariant']) => {
    setMode('preset');
    onChange({
      ...value,
      accentVariant: variant,
      coverColor: null,
      coverImageUrl: null,
      coverImageStorageId: null,
    });
  };

  const handlePickCustomColor = (rawHex: string) => {
    setHexDraft(rawHex);
    const normalized = normalizeHexColor(rawHex);
    if (normalized) {
      setMode('color');
      onChange({
        ...value,
        coverColor: normalized,
        coverImageUrl: null,
        coverImageStorageId: null,
      });
    }
  };

  const handleUploadFile = async (file: File | null | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Choisis une image valide (PNG, JPG, WebP ou GIF).');
      return;
    }
    if (file.size > MAX_SOURCE_BYTES) {
      toast.error('Image trop lourde (15 Mo maximum).');
      return;
    }

    setUploading(true);
    try {
      const compressed = await compressCoverImage(file);
      const ext = compressed.mimeType === 'image/webp' ? 'webp' : 'jpg';
      const cleanBase =
        file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-') || 'course-cover';
      const fileName = `${cleanBase}-${Date.now()}.${ext}`;

      try {
        const uploadUrl = await generateUploadUrl();
        const res = await fetch(uploadUrl, {
          method: 'POST',
          headers: { 'Content-Type': compressed.mimeType },
          body: compressed.blob,
        });
        if (!res.ok) {
          throw new Error(`Upload HTTP ${res.status}`);
        }
        const payload = (await res.json()) as { storageId?: string };
        if (payload.storageId) {
          const storageId = payload.storageId as Id<'_storage'>;
          try {
            await recordStoredFile({
              storageId,
              originalFileName: fileName,
              contentType: compressed.mimeType,
              sizeBytes: compressed.blob.size,
            });
          } catch {
            // non-fatal audit metadata
          }
          const resolvedUrl = await resolveUploadedMediaUrl({ storageId });
          if (resolvedUrl) {
            setMode('image');
            setUrlDraft('');
            onChange({
              ...value,
              coverColor: null,
              coverImageUrl: resolvedUrl,
              coverImageStorageId: storageId,
            });
            toast.success('Image de couverture importée.');
            return;
          }
        }
      } catch {
        // Fallback to compact data URL below when Convex Storage is offline
      }

      // Ensure local fallback stays lightweight (< 450 KB)
      let fallbackDataUrl = compressed.dataUrl;
      if (fallbackDataUrl.length > 450_000) {
        const smaller = await compressCoverImage(file, 880, 520, 0.76);
        fallbackDataUrl = smaller.dataUrl;
      }

      setMode('image');
      setUrlDraft('');
      onChange({
        ...value,
        coverColor: null,
        coverImageUrl: fallbackDataUrl,
        coverImageStorageId: null,
      });
      toast.success('Image de couverture prête.');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Impossible de charger cette image.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleApplyExternalUrl = (raw: string) => {
    setUrlDraft(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      onChange({
        ...value,
        coverImageUrl: null,
        coverImageStorageId: null,
      });
      return;
    }
    if (isValidImageUrl(trimmed)) {
      setMode('image');
      onChange({
        ...value,
        coverColor: null,
        coverImageUrl: trimmed,
        coverImageStorageId: null,
      });
    }
  };

  const activeHex = normalizeHexColor(value.coverColor) ?? normalizeHexColor(hexDraft) ?? '#2563EB';

  return (
    <div className="space-y-4">
      {/* Header + Optional badge + Reset */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="block text-xs font-bold text-foreground dark:text-[#EFEAE2] leading-snug">
            Fond de la carte
            <span className="font-medium text-muted-foreground dark:text-[#A69F95]"> (arrière-plan)</span>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasCustomOverride ? (
            <button
              type="button"
              onClick={handleResetDefault}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground dark:text-[#A69F95] hover:text-foreground dark:hover:text-[#EFEAE2] whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Réinitialiser</span>
            </button>
          ) : (
            <span className="px-2 py-0.5 rounded-full bg-muted dark:bg-[#383430] text-muted-foreground dark:text-[#BDB6AC] text-[10px] font-semibold whitespace-nowrap">
              Optionnel
            </span>
          )}
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-muted dark:bg-[#1D1B19] border border-border dark:border-[#3D3934]">
        <button
          type="button"
          onClick={() => handleSelectMode('preset')}
          className={`h-8 px-1.5 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] active:scale-[0.98] cursor-pointer ${
            mode === 'preset'
              ? 'bg-white text-foreground dark:bg-[#3D3833] dark:text-[#FAF7F2] shadow-xs ring-1 ring-black/5 dark:ring-white/10'
              : 'text-muted-foreground dark:text-[#A69F95] hover:text-foreground dark:hover:text-[#EFEAE2]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-[#FF5218] shrink-0" />
          <span>Thèmes</span>
        </button>
        <button
          type="button"
          onClick={() => handleSelectMode('color')}
          className={`h-8 px-1.5 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] active:scale-[0.98] cursor-pointer ${
            mode === 'color'
              ? 'bg-white text-foreground dark:bg-[#3D3833] dark:text-[#FAF7F2] shadow-xs ring-1 ring-black/5 dark:ring-white/10'
              : 'text-muted-foreground dark:text-[#A69F95] hover:text-foreground dark:hover:text-[#EFEAE2]'
          }`}
        >
          <Palette className="w-3.5 h-3.5 text-[#FF5218] shrink-0" />
          <span>Couleur</span>
        </button>
        <button
          type="button"
          onClick={() => handleSelectMode('image')}
          className={`h-8 px-1.5 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] active:scale-[0.98] cursor-pointer ${
            mode === 'image'
              ? 'bg-white text-foreground dark:bg-[#3D3833] dark:text-[#FAF7F2] shadow-xs ring-1 ring-black/5 dark:ring-white/10'
              : 'text-muted-foreground dark:text-[#A69F95] hover:text-foreground dark:hover:text-[#EFEAE2]'
          }`}
        >
          <ImagePlus className="w-3.5 h-3.5 text-[#FF5218] shrink-0" />
          <span>Image</span>
        </button>
      </div>

      {/* Mode 1: Learnity Brand Presets */}
      {mode === 'preset' && (
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
          {BRAND_PRESETS.map((preset) => {
            const selected =
              !value.coverColor &&
              !value.coverImageUrl &&
              value.accentVariant === preset.variant;
            return (
              <button
                key={preset.variant}
                type="button"
                aria-pressed={selected}
                onClick={() => handlePickPreset(preset.variant)}
                className={`group min-w-0 rounded-xl p-1.5 sm:p-2 border text-center space-y-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] active:scale-[0.97] cursor-pointer ${
                  selected
                    ? 'border-[#141413] bg-white ring-2 ring-[#141413]/15 dark:border-[#EFEAE2] dark:bg-[#36322E] dark:ring-1 dark:ring-[#EFEAE2]/25'
                    : 'border-border bg-background hover:border-[#CFCAC0] dark:border-[#3D3934] dark:bg-[#24211E] dark:hover:border-[#5E5850]'
                }`}
              >
                <span
                  className={`w-full h-10 rounded-lg flex items-center justify-center font-mono text-xs font-extrabold border relative ${
                    preset.variant === 'dark'
                      ? 'border-black/15 dark:border-white/20'
                      : 'border-black/10'
                  }`}
                  style={{
                    backgroundColor: preset.bgHex,
                    color: preset.iconHex,
                  }}
                >
                  <span className="truncate px-1">{value.iconText || '</>'}</span>
                  {selected && (
                    <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#141413] text-white dark:bg-[#EFEAE2] dark:text-[#141413] ring-2 ring-white dark:ring-[#36322E] flex items-center justify-center shadow-xs">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  )}
                </span>
                <span
                  className={`block text-[11px] leading-tight truncate ${
                    selected
                      ? 'font-extrabold text-foreground dark:text-[#FAF7F2]'
                      : 'font-semibold text-[#57534E] dark:text-[#C5BEB3]'
                  }`}
                >
                  {preset.label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Mode 2: Custom Hex Color */}
      {mode === 'color' && (
        <div className="space-y-3 rounded-xl bg-background dark:bg-[#24211E] border border-border dark:border-[#3D3934] p-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <label
              className="relative w-10 h-10 rounded-xl border border-input overflow-hidden shrink-0 cursor-pointer shadow-xs"
              style={{ backgroundColor: activeHex }}
              title="Ouvrir le sélecteur de couleur"
            >
              <input
                type="color"
                value={activeHex}
                onChange={(e) => handlePickCustomColor(e.target.value)}
                aria-label="Choisir une couleur de fond"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </label>

            <div className="flex-1 min-w-[140px]">
              <Input
                type="text"
                value={hexDraft}
                onChange={(e) => handlePickCustomColor(e.target.value)}
                placeholder="#2563EB"
                maxLength={7}
                aria-label="Code couleur hexadécimal"
                className="h-10 px-3 rounded-xl border-input dark:border-[#4C4741] bg-white dark:bg-[#2E2A26] font-mono text-xs uppercase"
              />
            </div>

            <span className="text-[11px] text-muted-foreground">
              Contraste icône :{' '}
              <strong className="text-foreground">
                {isDarkHexColor(activeHex) ? 'Blanc auto' : 'Noir auto'}
              </strong>
            </span>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-muted-foreground">Nuances suggérées</p>
            <div className="flex flex-wrap gap-2">
              {CUSTOM_SWATCHES.map((sw) => {
                const active = normalizeHexColor(value.coverColor) === sw.hex;
                const dark = isDarkHexColor(sw.hex);
                return (
                  <button
                    key={sw.hex}
                    type="button"
                    title={`${sw.label} (${sw.hex})`}
                    onClick={() => handlePickCustomColor(sw.hex)}
                    className={`w-7 h-7 rounded-lg border transition-transform hover:scale-105 flex items-center justify-center cursor-pointer ${
                      active
                        ? 'ring-2 ring-[#141413] ring-offset-1 border-black/30'
                        : 'border-black/10'
                    }`}
                    style={{ backgroundColor: sw.hex }}
                  >
                    {active && (
                      <Check
                        className={`w-3.5 h-3.5 ${dark ? 'text-white' : 'text-foreground'}`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mode 3: Cover Image (Upload or URL) */}
      {mode === 'image' && (
        <div className="space-y-3 rounded-xl bg-background dark:bg-[#24211E] border border-border dark:border-[#3D3934] p-3.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              void handleUploadFile(e.target.files?.[0]);
              if (fileInputRef.current) fileInputRef.current.value = '';
            }}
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
              void handleUploadFile(e.dataTransfer.files?.[0]);
            }}
            className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors cursor-pointer ${
              dragging
                ? 'border-[#FF5218] bg-[#FFEFE8] dark:bg-[#FF5218]/15'
                : 'border-input dark:border-[#4C4741] bg-white dark:bg-[#2E2A26] hover:border-[#141413] dark:hover:border-[#EFEAE2]'
            }`}
          >
            <div className="flex flex-col items-center gap-1.5">
              {uploading ? (
                <>
                  <Loader2 className="w-5 h-5 text-[#FF5218] animate-spin" />
                  <p className="text-xs font-bold text-foreground">
                    Optimisation et import de l’image…
                  </p>
                </>
              ) : (
                <>
                  <Upload className="w-5 h-5 text-[#FF5218]" />
                  <p className="text-xs font-bold text-foreground">
                    {value.coverImageUrl
                      ? 'Remplacer l’image depuis ton ordinateur'
                      : 'Clique ou glisse une image ici'}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    PNG, JPG, WebP · Redimensionnée automatiquement au format carte
                  </p>
                </>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-[11px] font-semibold text-muted-foreground inline-flex items-center gap-1">
              <Link2 className="w-3 h-3" />
              <span>Ou coller une URL d’image directe</span>
            </Label>
            <div className="flex items-center gap-2">
              <Input
                type="url"
                value={urlDraft}
                onChange={(e) => handleApplyExternalUrl(e.target.value)}
                placeholder="https://.../couverture-html-css.webp"
                className="h-9 px-3 rounded-xl border-input bg-white text-xs font-mono"
              />
              {value.coverImageUrl && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setUrlDraft('');
                    onChange({
                      ...value,
                      coverImageUrl: null,
                      coverImageStorageId: null,
                    });
                  }}
                  className="h-9 px-3 rounded-xl border-danger-border bg-card text-danger-foreground hover:bg-danger-subtle text-xs font-bold shrink-0 cursor-pointer gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Retirer</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Symbol / Icon Text control (shown when using color or preset background) */}
      {mode !== 'image' && (
        <div className="space-y-2.5 pt-1 border-t border-border dark:border-[#3D3934]">
          <div className="flex items-center justify-between gap-3 pt-2">
            <Label
              htmlFor="cover-icon-text"
              className="text-xs font-semibold text-[#57534E] dark:text-[#BDB6AC]"
            >
              Symbole affiché
            </Label>
            <Input
              id="cover-icon-text"
              type="text"
              maxLength={8}
              value={value.iconText}
              onChange={(e) =>
                onChange({
                  ...value,
                  iconText: e.target.value,
                })
              }
              placeholder="</>"
              className="w-24 h-8 px-2.5 rounded-lg border-input dark:border-[#4C4741] bg-white dark:bg-[#24211E] font-mono text-xs font-bold text-center text-foreground dark:text-[#EFEAE2]"
            />
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
            {QUICK_ICONS.map((sym) => {
              const active = value.iconText === sym;
              return (
                <button
                  key={sym}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange({ ...value, iconText: sym })}
                  className={`h-8 rounded-lg font-mono text-[11px] font-bold border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] active:scale-[0.96] cursor-pointer ${
                    active
                      ? 'bg-[#141413] text-white border-[#141413] dark:bg-[#EFEAE2] dark:text-[#1A1817] dark:border-[#EFEAE2] shadow-xs'
                      : 'bg-white text-[#57534E] border-border hover:border-[#141413] dark:bg-[#24211E] dark:text-[#C5BEB3] dark:border-[#3D3934] dark:hover:border-[#6E675E] dark:hover:text-[#FAF7F2]'
                  }`}
                >
                  {sym}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Live Preview */}
      {showPreview && (
        <div className="space-y-1.5 pt-1">
          <p className="text-[11px] font-semibold text-muted-foreground">
            Aperçu en direct de l’en-tête de carte
          </p>
          <div className="rounded-2xl border border-border bg-white overflow-hidden max-w-sm shadow-2xs">
            <CourseArtwork
              variant={value.accentVariant}
              iconText={value.iconText || '</>'}
              coverColor={value.coverColor ?? undefined}
              coverImageUrl={value.coverImageUrl ?? undefined}
              alt={courseTitle}
              bottomBadge={technologyBadge.toUpperCase()}
              heightClass="h-32"
            />
            <div className="px-4 py-3 bg-background border-t border-border">
              <p className="text-xs font-extrabold text-foreground truncate">
                {courseTitle || 'Titre de la formation'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
