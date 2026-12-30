'use client';

import { useEffect, type ReactNode } from 'react';
import { Bot, ChevronRight, PanelLeft, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface LabMissionModalProps {
  open: boolean;
  onClose: () => void;
  onOpenAiTutor: () => void;
  onDockToSidebar?: () => void;
  badgeLabel?: string;
  subtitle?: string;
  title: string;
  progressLabel?: string;
  progressDone?: boolean;
  leftContent: ReactNode;
  rightContent: ReactNode;
  primaryActionLabel?: string;
}

export function LabMissionModal({
  open,
  onClose,
  onOpenAiTutor,
  onDockToSidebar,
  badgeLabel = 'Mission',
  subtitle,
  title,
  progressLabel,
  progressDone = false,
  leftContent,
  rightContent,
  primaryActionLabel = 'Passer au code',
}: LabMissionModalProps) {
  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/75 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Consigne de la mission"
    >
      <div
        className="w-full max-w-4xl max-h-[86vh] rounded-2xl bg-[#181715] text-[#F5F2EC] border border-[#2E2C27] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="shrink-0 px-5 sm:px-6 py-4 border-b border-[#262522] bg-[#141413] flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full bg-[#FF5218]/15 border border-[#FF5218]/35 text-[#FF9B76] text-[10px] font-bold uppercase tracking-wider">
                {badgeLabel}
              </span>
              {subtitle && (
                <span className="text-xs text-[#9C968B] truncate">
                  {subtitle}
                </span>
              )}
              {progressLabel && (
                <span
                  className={`text-[11px] font-mono font-semibold ${
                    progressDone ? 'text-emerald-400' : 'text-[#C7C2B8]'
                  }`}
                >
                  · {progressLabel}
                </span>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#FAF8F5]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-[#22201D] border border-[#2F2D28] text-[#B8B3AA] hover:text-white hover:border-[#4A4740] inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            aria-label="Fermer la consigne"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto dark-scrollbar p-5 sm:p-6">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-6">
            <div className="md:col-span-3 space-y-4">{leftContent}</div>
            <div className="md:col-span-2 space-y-4">{rightContent}</div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="shrink-0 px-5 sm:px-6 py-3.5 border-t border-[#262522] bg-[#141413] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAiTutor();
              }}
              className="px-3 h-9 rounded-xl bg-[#22201D] border border-[#2F2D28] hover:border-[#4A4740] text-xs font-semibold text-[#D8D3C9] hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Bot className="w-3.5 h-3.5 text-[#FF9B76]" />
              Ouvrir le Tuteur IA
            </button>
            {onDockToSidebar && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDockToSidebar();
                }}
                className="px-3 h-9 rounded-xl bg-[#22201D] border border-[#2F2D28] hover:border-[#FF5218]/50 text-xs font-semibold text-[#D8D3C9] hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Garder les consignes affichées à côté de l'éditeur"
              >
                <PanelLeft className="w-3.5 h-3.5 text-[#FF5218]" />
                Épingler à côté du code
              </button>
            )}
          </div>
          <Button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
          >
            {primaryActionLabel}
            <ChevronRight className="w-3.5 h-3.5 ml-1" />
          </Button>
        </div>
      </div>
    </div>
  );
}
