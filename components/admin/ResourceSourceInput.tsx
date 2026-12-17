'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, FileCode2, Link2, Loader2, Trash2, Upload } from 'lucide-react';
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
}

const RESOURCE_ACCEPT = [
  '.pdf',
  '.zip',
  'application/pdf',
  'application/zip',
  ...ALLOWED_CODE_EXTENSIONS,
].join(',');

function uploadResourceWithProgress(
  file: File,
  onProgress: (percent: number) => void
): Promise<{
  fileUrl: string;
  fileName: string;
  type: ResourceKind;
  sizeLabel: string;
}> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/admin/upload-resource');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}') as {
          fileUrl?: string;
          fileName?: string;
          type?: ResourceKind;
          sizeLabel?: string;
          error?: string;
        };
        if (xhr.status >= 200 && xhr.status < 300 && data.fileUrl) {
          onProgress(100);
          resolve({
            fileUrl: data.fileUrl,
            fileName: data.fileName ?? file.name,
            type: data.type ?? inferResourceType(file.name),
            sizeLabel: data.sizeLabel ?? '500 Ko',
          });
        } else {
          reject(new Error(data.error || 'Échec du téléversement du support.'));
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

export function ResourceSourceInput({
  fileUrl,
  fileName,
  sourceType,
  onChange,
}: {
  fileUrl: string;
  fileName: string;
  sourceType: 'upload' | 'url';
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

  const handleFileSelected = async (file: File | undefined | null) => {
    if (!file) return;
    setUploadError('');

    if (file.size > 50 * 1024 * 1024) {
      const msg = 'Le fichier dépasse la limite de 50 Mo.';
      setUploadError(msg);
      toast.error(msg);
      return;
    }

    setUploading(true);
    setUploadPercent(5);

    try {
      const uploaded = await uploadResourceWithProgress(file, setUploadPercent);
      onChange({
        fileUrl: uploaded.fileUrl,
        fileName: uploaded.fileName,
        type: uploaded.type,
        sizeLabel: uploaded.sizeLabel,
        suggestedTitle: inferTitleFromResourceName(uploaded.fileName),
        sourceType: 'upload',
      });
      toast.success('Support importé avec succès.');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Impossible d’importer ce support.';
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
                  ? `Importation en cours (${uploadPercent}%)…`
                  : 'Glisse un PDF, une archive .zip ou un fichier source ici'}
              </p>
              <p className="text-[11px] text-[#6E6B65]">
                PDF, ZIP, JS/TS/JSX/TSX, HTML/CSS, Python, SQL, Dart, JSON… · 50 Mo max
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

        <TabsContent value="url" className="mt-0 space-y-2">
          <div className="space-y-1.5">
            <Label htmlFor="res-url-input" className="text-xs font-semibold text-[#141413]">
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
              className="h-10 px-3 rounded-xl border-[#D8D4CC] text-xs font-mono"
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
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E8E5DE] bg-[#FAF8F5] px-3 py-2 text-xs">
          <span className="flex items-center gap-2 min-w-0">
            <FileCode2 className="w-3.5 h-3.5 text-[#FF5218] shrink-0" />
            <span className="font-mono truncate text-[#141413]">
              {fileName || trimmedUrl}
            </span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() =>
              onChange({
                fileUrl: '',
                fileName: '',
                type: 'pdf',
                sourceType: activeTab,
              })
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
