'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MoreVertical,
  Play,
  Save,
  UploadCloud,
} from 'lucide-react';
import {
  LabLayoutSwitcher,
  type LabLayoutPreset,
} from '@/components/lab/LabLayoutSwitcher';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { LabDifficulty } from '@/lib/core/lab-types';

interface PracticeStudioHeaderProps {
  mode: 'exercise' | 'challenge' | 'project';
  backHref: string;
  backLabel: string;
  title: string;
  difficulty: LabDifficulty;
  xpReward: number;
  courseHref?: string;
  courseTitle?: string;
  isAlreadyPassed: boolean;
  layoutPreset: LabLayoutPreset;
  onLayoutPresetChange: (preset: LabLayoutPreset) => void;
  guideModalOpen: boolean;
  onOpenGuideModal: () => void;
  drawerOpen: boolean;
  voiceActive?: boolean;
  onToggleAiPanel: () => void;
  passedCount: number;
  totalTests: number;
  hasUnsavedChanges: boolean;
  saving: boolean;
  saveFeedback?: 'idle' | 'saved' | 'error';
  running: boolean;
  publishing: boolean;
  isPublishedToPortfolio: boolean;
  onOpenInCodeSandbox: () => void;
  onSaveDraft: () => void;
  onPublishProject: () => void;
  onRun: () => void;
  onValidate: () => void;
}

export function PracticeStudioHeader({
  mode,
  backHref,
  backLabel,
  title,
  difficulty,
  xpReward,
  courseHref,
  courseTitle,
  isAlreadyPassed,
  layoutPreset,
  onLayoutPresetChange,
  guideModalOpen,
  onOpenGuideModal,
  drawerOpen,
  voiceActive = false,
  onToggleAiPanel,
  passedCount,
  totalTests,
  hasUnsavedChanges,
  saving,
  saveFeedback = 'idle',
  running,
  publishing,
  isPublishedToPortfolio,
  onOpenInCodeSandbox,
  onSaveDraft,
  onPublishProject,
  onRun,
  onValidate,
}: PracticeStudioHeaderProps) {
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  return (
    <header className="shrink-0 h-[52px] bg-[#141413] border-b border-[#262522] px-3 sm:px-4 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <Link
          href={backHref}
          className="w-8 h-8 rounded-lg bg-[#1F1E1B] border border-[#2F2D28] text-[#C7C2B8] hover:text-white hover:border-[#4A4740] inline-flex items-center justify-center shrink-0 transition-colors"
          title={backLabel}
          aria-label={backLabel}
        >
          <ArrowLeft className="w-4 h-4" />
        </Link>

        <div className="min-w-0 flex items-center gap-2">
          <h1 className="text-sm font-bold text-[#FAF8F5] truncate">{title}</h1>
          <Badge className="hidden md:inline-flex bg-[#242320] text-[#C7C2B8] border border-[#35332E] text-[10px] font-semibold">
            {difficulty}
          </Badge>
          <Badge className="hidden lg:inline-flex bg-[#FF5218]/15 text-[#FF8A65] border border-[#FF5218]/30 text-[10px] font-semibold">
            +{xpReward} XP
          </Badge>
          {courseHref && courseTitle && (
            <Link
              href={courseHref}
              className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#1F1E1B] border border-[#2F2D28] text-[10px] font-semibold text-[#C7C2B8] hover:text-white hover:border-[#FF5218]/50 transition-colors max-w-[200px] truncate"
              title={`Voir le cours : ${courseTitle}`}
            >
              <BookOpen className="w-3 h-3 text-[#FF5218] shrink-0" />
              <span className="truncate">{courseTitle}</span>
            </Link>
          )}
          {isAlreadyPassed && (
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Validé
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <LabLayoutSwitcher value={layoutPreset} onChange={onLayoutPresetChange} />

        <button
          type="button"
          onClick={onOpenGuideModal}
          className={`px-2.5 h-8 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
            guideModalOpen
              ? 'bg-[#2B2925] text-white border-[#FF5218]/60'
              : 'bg-[#1F1E1B] text-[#C7C2B8] border-[#2F2D28] hover:text-white'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Consigne</span>
          {totalTests > 0 && (
            <span className="text-[10px] font-mono text-[#9C968B]">
              {passedCount}/{totalTests}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleAiPanel}
          className={`px-2.5 h-8 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
            drawerOpen || voiceActive
              ? 'bg-[#FF5218]/20 text-[#FF9B76] border-[#FF5218]/50'
              : 'bg-[#1F1E1B] text-[#C7C2B8] border-[#2F2D28] hover:text-white'
          }`}
          title={voiceActive ? 'Coach Vocal Live actif — ouvrir le panneau' : 'Ouvrir le Tuteur IA'}
        >
          <Bot className="w-3.5 h-3.5" />
          {voiceActive && (
            <span
              className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"
              aria-label="Mode vocal actif"
            />
          )}
          <span className="hidden xl:inline">
            {voiceActive && !drawerOpen ? 'Vocal actif' : 'Tuteur IA'}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenInCodeSandbox}
          className="hidden md:inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-[11px] font-semibold bg-[#1F1E1B] border border-[#2F2D28] text-[#C7C2B8] hover:text-white hover:border-[#4A4740] transition-colors cursor-pointer"
          title="Ouvrir cet exercice dans CodeSandbox"
        >
          <ExternalLink className="w-3 h-3" />
          <span>CodeSandbox</span>
        </button>

        <button
          type="button"
          onClick={onSaveDraft}
          disabled={saving}
          aria-busy={saving}
          aria-live="polite"
          className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-[11px] font-medium border transition-all duration-150 active:scale-[0.97] cursor-pointer disabled:cursor-wait ${
            saving
              ? 'bg-[#242320] text-white border-[#3D3B35]'
              : saveFeedback === 'saved'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : saveFeedback === 'error'
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                  : hasUnsavedChanges
                    ? 'bg-[#1F1E1B] text-[#FDE68A] border-[#FBBF24]/40 hover:bg-[#2A2823] hover:border-[#FBBF24]/70'
                    : 'bg-transparent text-[#B8B3AA] border-transparent hover:text-white hover:bg-[#1F1E1B] hover:border-[#2F2D28]'
          }`}
          title="Sauvegarder le brouillon (Ctrl+S)"
        >
          {saving ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF8A65]" />
              <span>Sauvegarde…</span>
            </>
          ) : saveFeedback === 'saved' ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span>Enregistré</span>
            </>
          ) : saveFeedback === 'error' ? (
            <>
              <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
              <span>Échec</span>
            </>
          ) : (
            <>
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  hasUnsavedChanges ? 'bg-[#FBBF24]' : 'bg-emerald-400'
                }`}
              />
              <Save className="w-3 h-3" />
              <span>{hasUnsavedChanges ? 'Non sauvé' : 'Sauvé'}</span>
            </>
          )}
        </button>

        {mode === 'project' && (
          <Button
            type="button"
            onClick={onPublishProject}
            disabled={publishing}
            className={`hidden md:inline-flex h-8 px-3 rounded-lg text-xs font-semibold border transition-colors ${
              isAlreadyPassed && !isPublishedToPortfolio
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
                : 'bg-[#262522] hover:bg-[#32302B] text-[#FAF8F5] border-[#3B3932]'
            }`}
          >
            <UploadCloud className="w-3.5 h-3.5 mr-1.5" />
            {isPublishedToPortfolio ? 'Mettre à jour' : 'Publier'}
          </Button>
        )}

        <Button
          type="button"
          onClick={onRun}
          disabled={running}
          className="h-8 px-3 rounded-lg bg-[#262522] hover:bg-[#35332E] text-white border border-[#3D3B35] text-xs font-semibold"
          title="Exécuter (Ctrl+Entrée)"
        >
          {running ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />
          ) : (
            <Play className="w-3.5 h-3.5 mr-1.5 fill-current" />
          )}
          Lancer
        </Button>
        <Button
          type="button"
          onClick={onValidate}
          disabled={running}
          className="h-9 sm:h-8 px-3 sm:px-3.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
          title="Valider avec les tests (Ctrl+Maj+Entrée)"
        >
          <Check className="w-3.5 h-3.5 mr-1" />
          Valider
        </Button>

        <div className="relative md:hidden">
          <button
            type="button"
            onClick={() => setMobileMoreOpen((v) => !v)}
            aria-label="Plus d'actions"
            aria-expanded={mobileMoreOpen}
            className="w-9 h-9 rounded-lg bg-[#1F1E1B] border border-[#2F2D28] text-[#C7C2B8] hover:text-white inline-flex items-center justify-center cursor-pointer"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
          {mobileMoreOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setMobileMoreOpen(false)}
                aria-hidden="true"
              />
              <div className="absolute right-0 top-11 z-50 w-52 rounded-xl bg-[#1F1E1B] border border-[#35332E] shadow-xl p-1.5 space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    onSaveDraft();
                  }}
                  disabled={saving}
                  className="w-full px-3 py-2.5 rounded-lg text-left text-xs font-semibold text-[#FAF8F5] hover:bg-[#2B2925] flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF8A65]" />
                  ) : saveFeedback === 'saved' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : saveFeedback === 'error' ? (
                    <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
                  ) : (
                    <Save className="w-3.5 h-3.5 text-[#FF5218]" />
                  )}
                  <span>
                    {saving
                      ? 'Sauvegarde…'
                      : saveFeedback === 'saved'
                        ? 'Brouillon enregistré'
                        : saveFeedback === 'error'
                          ? 'Échec de la sauvegarde'
                          : hasUnsavedChanges
                            ? 'Sauvegarder le brouillon'
                            : 'Brouillon sauvé'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    onOpenInCodeSandbox();
                  }}
                  className="w-full px-3 py-2.5 rounded-lg text-left text-xs font-semibold text-[#FAF8F5] hover:bg-[#2B2925] flex items-center gap-2 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#C7C2B8]" />
                  <span>Ouvrir dans CodeSandbox</span>
                </button>
                {mode === 'project' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      onPublishProject();
                    }}
                    disabled={publishing}
                    className="w-full px-3 py-2.5 rounded-lg text-left text-xs font-semibold text-[#FAF8F5] hover:bg-[#2B2925] flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <UploadCloud className="w-3.5 h-3.5 text-[#FF5218]" />
                    <span>
                      {isPublishedToPortfolio
                        ? 'Mettre à jour le portfolio'
                        : 'Publier au portfolio'}
                    </span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
