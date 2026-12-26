'use client';

import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Code2,
  Lightbulb,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  Wand2,
} from 'lucide-react';
import { GhostTextarea } from '@/components/admin/blog/GhostTextarea';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type {
  BlogSectionAiAction,
  BlogSectionDraft,
} from '@/lib/core/blog-ai-stream';

interface BlogSectionCardProps {
  index: number;
  total: number;
  section: BlogSectionDraft;
  isStreaming: boolean;
  streamingAction: BlogSectionAiAction | null;
  canRestore: boolean;
  ghostEnabled: boolean;
  globalBusy: boolean;
  onChange: (next: BlogSectionDraft) => void;
  onRunAiAction: (action: BlogSectionAiAction, customInstruction?: string) => void;
  onStopStream: () => void;
  onRestoreSnapshot: () => void;
  onRequestAutocomplete: (
    textBeforeCursor: string,
    signal: AbortSignal
  ) => Promise<string>;
  onMove: (direction: 'up' | 'down') => void;
  onRemove: () => void;
}

const STREAM_LABELS: Record<BlogSectionAiAction, string> = {
  continue: 'Suite en cours…',
  expand: 'Développement en cours…',
  rewrite: 'Reformulation en cours…',
  add_code: 'Génération du code…',
  add_callout: 'Rédaction de l’encadré…',
  custom: 'IA au travail…',
};

export function BlogSectionCard({
  index,
  total,
  section,
  isStreaming,
  streamingAction,
  canRestore,
  ghostEnabled,
  globalBusy,
  onChange,
  onRunAiAction,
  onStopStream,
  onRestoreSnapshot,
  onRequestAutocomplete,
  onMove,
  onRemove,
}: BlogSectionCardProps) {
  const [showCode, setShowCode] = useState(Boolean(section.code?.trim()));
  const [showCallout, setShowCallout] = useState(Boolean(section.calloutBody?.trim()));
  const [customOpen, setCustomOpen] = useState(false);
  const [customPrompt, setCustomPrompt] = useState('');

  const actionsDisabled = globalBusy && !isStreaming;
  const codeVisible = showCode || Boolean(section.code?.trim());
  const calloutVisible = showCallout || Boolean(section.calloutBody?.trim());

  const handleSubmitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customPrompt.trim();
    if (!cleaned) return;
    onRunAiAction('custom', cleaned);
    setCustomPrompt('');
    setCustomOpen(false);
  };

  return (
    <div
      className={`rounded-2xl border p-4 sm:p-5 space-y-3.5 transition-colors ${
        isStreaming
          ? 'bg-[#FFFBF8] border-[#FFBFA6] ring-1 ring-[#FF5218]/20'
          : 'bg-[#FAF8F5] border-[#E8E5DE]'
      }`}
    >
      {/* Header row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex h-6 px-2 items-center rounded-md bg-white border border-[#E2DFD7] text-[10px] font-extrabold text-[#5C5953] tabular-nums shrink-0">
            Section {index + 1}
          </span>
          {isStreaming && streamingAction && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#FF5218] truncate">
              <Loader2 className="w-3 h-3 animate-spin shrink-0" />
              {STREAM_LABELS[streamingAction]}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {canRestore && !isStreaming && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onRestoreSnapshot}
              title="Annuler la dernière modification IA sur cette section"
              className="h-7 px-2 rounded-lg text-[11px] font-bold text-[#5C5953] hover:text-[#141413] hover:bg-white cursor-pointer"
            >
              <RotateCcw className="w-3 h-3 mr-1" />
              Restaurer
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={index === 0 || isStreaming}
            onClick={() => onMove('up')}
            title="Monter"
            className="h-7 w-7 rounded-lg text-[#6E6B65] hover:bg-white cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={index === total - 1 || isStreaming}
            onClick={() => onMove('down')}
            title="Descendre"
            className="h-7 w-7 rounded-lg text-[#6E6B65] hover:bg-white cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </Button>
          {total > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={isStreaming}
              onClick={onRemove}
              title="Supprimer cette section"
              className="h-7 w-7 rounded-lg text-[#6E6B65] hover:text-[#C93B10] hover:bg-white cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* Section heading */}
      <Input
        value={section.heading ?? ''}
        disabled={isStreaming}
        onChange={(e) => onChange({ ...section, heading: e.target.value })}
        placeholder="Titre de la section (ex. 1. Comprendre le problème)"
        className="h-9 bg-white border-[#D8D4CC] rounded-xl text-sm font-bold text-[#141413]"
      />

      {/* Body editor with inline Ghost-text */}
      <GhostTextarea
        value={section.body}
        onChange={(next) => onChange({ ...section, body: next })}
        onRequestSuggestion={onRequestAutocomplete}
        ghostEnabled={ghostEnabled && !globalBusy}
        disabled={isStreaming}
        rows={4}
        placeholder="Rédige ton paragraphe… Fais une pause pour obtenir une suggestion IA (Tab pour accepter)."
      />

      {/* Per-section AI Action Bar */}
      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        {isStreaming ? (
          <Button
            type="button"
            size="sm"
            onClick={onStopStream}
            className="h-7 px-3 rounded-lg bg-[#141413] hover:bg-[#2A2926] text-white text-[11px] font-bold cursor-pointer"
          >
            <Square className="w-3 h-3 mr-1.5 fill-current" />
            Stop
          </Button>
        ) : (
          <>
            <button
              type="button"
              disabled={actionsDisabled}
              onClick={() => onRunAiAction('continue')}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-white border border-[#E2DFD7] hover:border-[#FF5218] hover:text-[#FF5218] text-[11px] font-bold text-[#3D3B37] transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-[#FF5218]" />
              Continuer
            </button>
            <button
              type="button"
              disabled={actionsDisabled || !section.body.trim()}
              onClick={() => onRunAiAction('expand')}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-white border border-[#E2DFD7] hover:border-[#141413] text-[11px] font-semibold text-[#3D3B37] transition-colors disabled:opacity-50 cursor-pointer"
            >
              Développer
            </button>
            <button
              type="button"
              disabled={actionsDisabled || !section.body.trim()}
              onClick={() => onRunAiAction('rewrite')}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-white border border-[#E2DFD7] hover:border-[#141413] text-[11px] font-semibold text-[#3D3B37] transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Wand2 className="w-3 h-3" />
              Ton Learnity
            </button>
            <button
              type="button"
              disabled={actionsDisabled}
              onClick={() => {
                setShowCode(true);
                onRunAiAction('add_code');
              }}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-white border border-[#E2DFD7] hover:border-[#141413] text-[11px] font-semibold text-[#3D3B37] transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Code2 className="w-3 h-3" />
              + Code IA
            </button>
            <button
              type="button"
              disabled={actionsDisabled}
              onClick={() => {
                setShowCallout(true);
                onRunAiAction('add_callout');
              }}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-white border border-[#E2DFD7] hover:border-[#141413] text-[11px] font-semibold text-[#3D3B37] transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Lightbulb className="w-3 h-3" />
              + Méthode IA
            </button>
            <button
              type="button"
              disabled={actionsDisabled}
              onClick={() => setCustomOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg bg-[#F1EFEA] hover:bg-[#E7E2D8] text-[11px] font-semibold text-[#5C5953] transition-colors disabled:opacity-50 cursor-pointer"
            >
              Demander…
            </button>
          </>
        )}
      </div>

      {/* Inline Custom AI Prompt */}
      {customOpen && !isStreaming && (
        <form onSubmit={handleSubmitCustom} className="flex items-center gap-2 pt-1">
          <Input
            autoFocus
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            placeholder="Ex. Ajoute un exemple concret avec un paiement Wave en FCFA…"
            className="h-8 bg-white border-[#D8D4CC] rounded-lg text-xs"
          />
          <Button
            type="submit"
            size="sm"
            disabled={!customPrompt.trim()}
            className="h-8 px-3 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold shrink-0 cursor-pointer"
          >
            <Send className="w-3 h-3 mr-1" />
            Lancer
          </Button>
        </form>
      )}

      {/* Optional Code Block Editor */}
      {codeVisible && (
        <div className="rounded-xl bg-white border border-[#E2DFD7] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Code2 className="w-3.5 h-3.5 text-[#FF5218]" />
              <span className="text-[11px] font-bold text-[#3D3B37]">Extrait de code</span>
              <Input
                value={section.codeLanguage ?? 'JAVASCRIPT'}
                disabled={isStreaming}
                onChange={(e) =>
                  onChange({ ...section, codeLanguage: e.target.value.toUpperCase() })
                }
                placeholder="JS / TSX"
                className="h-6 w-28 px-2 text-[10px] font-mono uppercase rounded-md border-[#D8D4CC]"
              />
            </div>
            {!isStreaming && (
              <button
                type="button"
                onClick={() => {
                  setShowCode(false);
                  onChange({ ...section, code: undefined, codeLanguage: undefined });
                }}
                className="text-[10px] font-semibold text-[#8E8A83] hover:text-[#C93B10] cursor-pointer"
              >
                Retirer
              </button>
            )}
          </div>
          <Textarea
            rows={4}
            disabled={isStreaming}
            value={section.code ?? ''}
            onChange={(e) => onChange({ ...section, code: e.target.value })}
            placeholder="Colle ou génère un exemple de code…"
            className="bg-[#141413] text-[#F5F3EE] border-[#2A2926] rounded-lg text-xs font-mono leading-relaxed"
          />
        </div>
      )}

      {/* Optional Callout / Méthode Editor */}
      {calloutVisible && (
        <div className="rounded-xl bg-[#F1EFEA] border border-[#E2DFD7] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <Lightbulb className="w-3.5 h-3.5 text-[#FF5218] shrink-0" />
              <Input
                value={section.calloutTitle ?? 'MÉTHODE LEARNITY'}
                disabled={isStreaming}
                onChange={(e) => onChange({ ...section, calloutTitle: e.target.value })}
                placeholder="MÉTHODE LEARNITY"
                className="h-6 max-w-[200px] px-2 text-[10px] font-bold uppercase tracking-wider bg-white border-[#D8D4CC] rounded-md"
              />
            </div>
            {!isStreaming && (
              <button
                type="button"
                onClick={() => {
                  setShowCallout(false);
                  onChange({ ...section, calloutTitle: undefined, calloutBody: undefined });
                }}
                className="text-[10px] font-semibold text-[#8E8A83] hover:text-[#C93B10] cursor-pointer"
              >
                Retirer
              </button>
            )}
          </div>
          <Textarea
            rows={2}
            disabled={isStreaming}
            value={section.calloutBody ?? ''}
            onChange={(e) => onChange({ ...section, calloutBody: e.target.value })}
            placeholder="Conseil clé, astuce ou piège à éviter…"
            className="bg-white border-[#D8D4CC] rounded-lg text-xs leading-relaxed"
          />
        </div>
      )}
    </div>
  );
}
