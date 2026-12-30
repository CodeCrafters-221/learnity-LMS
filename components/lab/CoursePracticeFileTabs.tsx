'use client';

import { useState } from 'react';
import { Check, Plus, RotateCcw, Sparkles, Trash2, Wand2, X } from 'lucide-react';
import { toast } from 'sonner';
import type { CourseWorkspaceFile, WorkspaceFileLanguage } from '@/lib/core/lab-types';

export const COURSE_LANG_ACCENT: Record<WorkspaceFileLanguage, string> = {
  html: '#FF7A45',
  css: '#38BDF8',
  javascript: '#FBBF24',
  typescript: '#60A5FA',
  jsx: '#22D3EE',
  tsx: '#38BDF8',
  json: '#A78BFA',
};

interface CoursePracticeFileTabsProps {
  files: CourseWorkspaceFile[];
  activeFilePath: string;
  previewEntryPath: string;
  hasPreviousSnapshot: boolean;
  isNextjsRuntime: boolean;
  isReactRuntime: boolean;
  onSelectFile: (path: string) => void;
  onDeleteFile: (path: string) => void;
  onCreateFile: (name: string) => { ok: boolean; error?: string; createdPath?: string };
  onAskAiHint: () => void;
  onFormatCode?: () => void;
  onRestore: () => void;
}

export function CoursePracticeFileTabs({
  files,
  activeFilePath,
  previewEntryPath,
  hasPreviousSnapshot,
  isNextjsRuntime,
  isReactRuntime,
  onSelectFile,
  onDeleteFile,
  onCreateFile,
  onAskAiHint,
  onFormatCode,
  onRestore,
}: CoursePracticeFileTabsProps) {
  const [creatingFile, setCreatingFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');

  const handleCreateFileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFileName.trim()) {
      setCreatingFile(false);
      return;
    }
    const res = onCreateFile(newFileName);
    if (!res.ok) {
      toast.error(res.error ?? 'Impossible de créer ce fichier.');
      return;
    }
    setNewFileName('');
    setCreatingFile(false);
    toast.success(`Fichier ${res.createdPath} ajouté.`);
  };

  return (
    <div className="shrink-0 h-10 bg-[#1A1916] border-b border-[#262522] px-2 flex items-center justify-between gap-2">
      <div className="flex items-center gap-1 min-w-0">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {files.map((file) => {
            const isActive = file.path === activeFilePath;
            const canDelete = files.length > 1 && file.path !== previewEntryPath;
            return (
              <div
                key={file.path}
                className={`group h-7 rounded-lg inline-flex items-center shrink-0 transition-colors ${
                  isActive
                    ? 'bg-[#2A2824] text-white'
                    : 'text-[#9C968B] hover:text-white hover:bg-[#22201D]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectFile(file.path)}
                  className="h-full pl-2.5 pr-2 text-xs font-mono inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{
                      backgroundColor: COURSE_LANG_ACCENT[file.language] ?? '#9C968B',
                    }}
                  />
                  {file.path}
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => onDeleteFile(file.path)}
                    className="pr-1.5 opacity-0 group-hover:opacity-80 hover:opacity-100 text-[#9C968B] hover:text-red-400 cursor-pointer"
                    title={`Supprimer ${file.path}`}
                    aria-label={`Supprimer ${file.path}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {creatingFile ? (
          <form
            onSubmit={handleCreateFileSubmit}
            className="inline-flex items-center gap-1 ml-1 shrink-0"
          >
            <input
              autoFocus
              type="text"
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setNewFileName('');
                  setCreatingFile(false);
                }
              }}
              placeholder={
                isNextjsRuntime
                  ? 'app/apropos/page.tsx'
                  : isReactRuntime
                    ? 'Bouton.jsx'
                    : 'page.html'
              }
              className="h-7 w-36 px-2 rounded-lg bg-[#262522] border border-[#FF5218]/60 text-xs font-mono text-white focus:outline-none"
            />
            <button
              type="submit"
              className="w-7 h-7 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white inline-flex items-center justify-center cursor-pointer"
              title="Créer le fichier (Entrée)"
              aria-label="Créer le fichier"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setNewFileName('');
                setCreatingFile(false);
              }}
              className="w-7 h-7 rounded-lg bg-[#262522] text-[#9C968B] hover:text-white inline-flex items-center justify-center cursor-pointer"
              title="Annuler (Échap)"
              aria-label="Annuler"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setCreatingFile(true)}
            className="h-7 px-2 rounded-lg text-[#C7C2B8] hover:text-white hover:bg-[#262522] inline-flex items-center gap-1 text-[11px] font-semibold shrink-0 cursor-pointer"
            title="Créer un nouveau fichier"
            aria-label="Créer un nouveau fichier"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Fichier</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {onFormatCode && (
          <button
            type="button"
            onClick={onFormatCode}
            className="h-7 px-2 rounded-lg text-[11px] font-semibold text-[#C7C2B8] hover:text-white hover:bg-[#262522] inline-flex items-center gap-1 cursor-pointer transition-colors"
            title="Formater le fichier (Shift+Alt+F)"
          >
            <Wand2 className="w-3 h-3" />
            <span className="hidden md:inline">Formater</span>
          </button>
        )}
        <button
          type="button"
          onClick={onAskAiHint}
          className="h-7 px-2 rounded-lg text-[11px] font-semibold text-[#FF9B76] hover:bg-[#FF5218]/15 inline-flex items-center gap-1 cursor-pointer"
          title="Demander un indice IA"
        >
          <Sparkles className="w-3 h-3" />
          <span className="hidden sm:inline">Indice IA</span>
        </button>
        {hasPreviousSnapshot && (
          <button
            type="button"
            onClick={onRestore}
            className="w-7 h-7 rounded-lg text-[#9C968B] hover:text-white hover:bg-[#262522] inline-flex items-center justify-center cursor-pointer"
            title="Revenir à l’état précédent"
            aria-label="Revenir à l’état précédent"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
