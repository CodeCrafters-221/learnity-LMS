'use client';

import { Cloud, FileText, Loader2, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import type { StoredPdfEntry } from '../pdf-import-helpers';

interface StoredPdfsPanelProps {
  loading: boolean;
  storedPdfs: StoredPdfEntry[];
  analyzingUrl: string | null;
  onAnalyzeStoredPdf: (entry: StoredPdfEntry) => void;
}

export function StoredPdfsPanel({
  loading,
  storedPdfs,
  analyzingUrl,
  onAnalyzeStoredPdf,
}: StoredPdfsPanelProps) {
  return (
    <Card className="rounded-2xl border border-border bg-white shadow-none ring-0 py-0">
      <CardContent className="p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-extrabold text-foreground">
            Relancer l&apos;IA depuis un PDF déjà enregistré
          </h2>
          <p className="text-xs text-muted-foreground">
            Sélectionne un PDF déjà présent dans tes cours (Convex `_storage`) pour
            analyser son sommaire et régénérer ou enrichir des chapitres sans le ré-uploader.
          </p>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-dashed border-input bg-background p-10 text-center space-y-2">
            <Loader2 className="w-8 h-8 text-[#B5B0A6] mx-auto animate-spin" />
            <p className="text-sm font-bold text-foreground">Synchronisation avec Convex…</p>
          </div>
        ) : storedPdfs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-input bg-background p-10 text-center space-y-2">
            <Cloud className="w-8 h-8 text-[#B5B0A6] mx-auto" />
            <p className="text-sm font-bold text-foreground">
              Aucun PDF enregistré pour le moment
            </p>
            <p className="text-xs text-muted-foreground">
              Importe d&apos;abord un PDF dans l&apos;onglet « Import IA (nouveau PDF) » : il
              sera sauvegardé dans Convex et apparaîtra automatiquement ici.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {storedPdfs.map((entry) => {
              const busy = analyzingUrl === entry.fileUrl;
              return (
                <div
                  key={entry.fileUrl}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-4"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-xl bg-white border border-border flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5 text-[#FF5218]" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-foreground truncate">
                          {entry.fileName}
                        </p>
                        {entry.isConvex && (
                          <Badge className="bg-[#EAF7EF] text-[#15803D] border border-[#BBF7D0] text-[10px] font-bold gap-1">
                            <Cloud className="w-3 h-3" />
                            Convex
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground truncate">
                        {entry.size} · Associé à « {entry.courseTitle} »
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={entry.fileUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 h-9 rounded-xl border border-input bg-white hover:bg-background text-xs font-bold text-foreground inline-flex items-center"
                    >
                      Ouvrir
                    </a>
                    <Button
                      type="button"
                      disabled={Boolean(analyzingUrl)}
                      onClick={() => onAnalyzeStoredPdf(entry)}
                      className="h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold gap-1.5 cursor-pointer"
                    >
                      {busy ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Analyse…
                        </>
                      ) : (
                        <>
                          <RefreshCw className="w-3.5 h-3.5" />
                          Relancer l&apos;IA
                        </>
                      )}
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
