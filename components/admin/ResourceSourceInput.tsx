'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, FileCode2, Link2, Loader2, Trash2, Upload } from 'lucide-react';
import { useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import {
  ALLOWED_CODE_EXTENSIONS,
  inferResourceType,
  inferTitleFromResourceName,
  type ResourceKind,
  validateResourceUrl,
} from '@/lib/core/resource';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export interface ResourceSourceValue {
  fileUrl: string;
  fileName: string;
  type: ResourceKind;
  sizeLabel?: string;
  suggestedTitle?: string;
  sourceType: 'upload' | 'url';
  storageId?: Id<'_storage'>;
}

const RESOURCE_ACCEPT = [
  '.pdf',
  '.zip',
  'application/pdf',
  'application/zip',
  ...ALLOWED_CODE_EXTENSIONS,
].join(',');

const MAX_RESOURCE_BYTES = 50 * 1024 * 1024; // 50 MB

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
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
        reject(new Error('Réponse serveur invalide lors du téléversement.'));
      }
    };

    xhr.onerror = () => reject(new Error('Erreur réseau pendant le téléversement.'));

    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.send(file);
  });
}

export function ResourceSourceInput({
  fileUrl,
  fileName,
  sourceType,
  lessonId,
  resourceId,
  onChange,
}: {
  fileUrl: string;
  fileName: string;
  sourceType: 'upload' | 'url';
  /** Convex lessonId — required to auto-persist storageId after upload. */
  lessonId?: Id<'lessons'>;
  /** The temporary resource id (uuid) used to match the resource in the lesson. */
  resourceId?: string;
  onChange: (next: ResourceSourceValue) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<'upload' | 'url'>(sourceType);
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [dragging, setDragging] = useState(false);

  const trimmedUrl = fileUrl.trim();
  const isUrlValid = Boolean(trimmedUrl && validateResourceUrl(trimmedUrl));

  const generateUploadUrl = useMutation(api.lessons.generateMediaUploadUrl);
  const resolveUploadedMediaUrl = useMutation(api.lessons.resolveUploadedMediaUrl);
  const confirmResourceUpload = useMutation(api.lessons.confirmResourceUpload);
  const recordStoredFile = useMutation(api.pdfImport.recordStoredFile);

  const handleFileSelected = async (file: File | undefined | null) => {
    if (!file) return;
    setUploadError('');

    if (file.size > MAX_RESOURCE_BYTES) {
      const msg = 'Le fichier dépasse la limite de 50 Mo.';
      setUploadError(msg);
      toast.error(msg);
      return;
    }

    setUploading(true);
    setUploadPercent(5);

    try {
      // Step 1 — get a short-lived Convex upload URL
      const uploadUrl = await generateUploadUrl();

      // Step 2 — POST the file directly to Convex Storage
      const storageId = await uploadToConvex(uploadUrl, file, setUploadPercent);

      // Step 2b — persist original filename in storedFiles metadata
      try {
        await recordStoredFile({
          storageId,
          originalFileName: file.name,
          contentType: file.type || undefined,
          sizeBytes: file.size,
        });
      } catch {
        // Non-fatal: lesson resource still keeps file.name
      }

      // Step 3 — persist the storageId in the lesson document if we have refs
      if (lessonId && resourceId) {
        await confirmResourceUpload({ lessonId, resourceId, storageId });
      }

      // Step 4 — resolve the Convex Storage URL so fileUrl and storageId stay in sync
      let resolvedUrl = '';
      try {
        resolvedUrl = (await resolveUploadedMediaUrl({ storageId })) ?? '';
      } catch {
        // Non-fatal: listCoursesForState also resolves storageId dynamically
      }

      const sizeLabel = formatSize(file.size);
      onChange({
        fileUrl: resolvedUrl,
        fileName: file.name,
        type: inferResourceType(file.name),
        sizeLabel,
        suggestedTitle: inferTitleFromResourceName(file.name),
        sourceType: 'upload',
        storageId,
      });
      toast.success('Support importé dans Convex Storage.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Impossible d'importer ce support.";
      setUploadError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-3">
      <Tabs
        value={activeTab}
        onValueChange={(v) => {
          if (v === 'upload' || v === 'url') setActiveTab(v);
        }}
        className="w-full gap-3"
      >
        <TabsList className="grid grid-cols-2 w-full !h-9 p-1 rounded-xl bg-muted">
          <TabsTrigger
            value="upload"
            className="rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importer un fichier</span>
          </TabsTrigger>
          <TabsTrigger
            value="url"
            className="rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs gap-1.5 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Lien URL (optionnel)</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="upload" className="mt-0 space-y-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept={RESOURCE_ACCEPT}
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
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!uploading) void handleFileSelected(e.dataTransfer.files?.[0]);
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
                  ? `Importation Convex Storage (${uploadPercent}%)…`
                  : 'Glisse un PDF, une archive .zip ou un fichier source ici'}
              </p>
              <p className="text-[11px] text-muted-foreground">
                PDF, ZIP, JS/TS/JSX/TSX, HTML/CSS, Python, SQL, Dart, JSON… · 50 Mo max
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

        <TabsContent value="url" className="mt-0 space-y-2">
          <div className="space-y-1.5">
            <Label htmlFor="res-url-input" className="text-xs font-semibold text-foreground">
              URL directe du document, archive .zip ou code source
            </Label>
            <Input
              id="res-url-input"
              type="url"
              value={fileUrl}
              onChange={(e) => {
                const nextUrl = e.target.value;
                const cleanPath = nextUrl.split('?')[0].split('#')[0];
                const lastPart = cleanPath.split('/').filter(Boolean).pop() ?? '';
                onChange({
                  fileUrl: nextUrl,
                  fileName: lastPart || fileName,
                  type: nextUrl.trim() ? inferResourceType(nextUrl) : 'pdf',
                  suggestedTitle: lastPart ? inferTitleFromResourceName(lastPart) : undefined,
                  sourceType: 'url',
                });
              }}
              placeholder="https://.../fiche-cours.pdf ou https://.../starter.zip"
              className="h-10 px-3 rounded-xl border-input text-xs font-mono"
            />
          </div>

          {trimmedUrl && (
            <div className="text-[11px] flex items-center gap-1.5">
              {isUrlValid ? (
                <span className="inline-flex items-center gap-1 text-[#1D9A56] font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Lien valide prêt au téléchargement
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
        <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs">
          <span className="flex items-center gap-2 min-w-0">
            <FileCode2 className="w-3.5 h-3.5 text-[#FF5218] shrink-0" />
            <span className="font-mono truncate text-foreground">
              {fileName || trimmedUrl}
            </span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() =>
              onChange({ fileUrl: '', fileName: '', type: 'pdf', sourceType: activeTab })
            }
            className="h-6 px-2 text-[#D9383A] hover:bg-[#FEECEE] text-[11px] font-bold cursor-pointer shrink-0 gap-1"
          >
            <Trash2 className="w-3 h-3" />
            <span>Retirer</span>
          </Button>
        </div>
      )}
    </div>
  );
}
