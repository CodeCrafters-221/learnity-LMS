'use client';

import {
  ChevronUp,
  Layers,
  Mic,
  MicOff,
  PhoneOff,
} from 'lucide-react';
import type { LiveSessionStatusSnapshot } from './LiveSessionPanel';

export interface LiveCoachMiniBarProps {
  visible: boolean;
  status: LiveSessionStatusSnapshot | null;
  whiteboardCount?: number;
  bottomOffsetClassName?: string;
  onToggleMic: () => void;
  onToggleLanguage: () => void;
  onOpenWhiteboard?: () => void;
  onExpand: () => void;
  onEndSession: () => void;
}

function formatTimer(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Compact floating mini-bar displayed once a Live Coach session is active on
 * mobile (or when collapsed), freeing up the lesson screen while keeping
 * audio wave, timer, mic, language, whiteboard, expand, and stop at thumb reach.
 */
export function LiveCoachMiniBar({
  visible,
  status,
  whiteboardCount = 0,
  bottomOffsetClassName = 'bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-5',
  onToggleMic,
  onToggleLanguage,
  onOpenWhiteboard,
  onExpand,
  onEndSession,
}: LiveCoachMiniBarProps) {
  if (!visible) return null;

  const micEnabled = status?.micEnabled ?? true;
  const hasMicStream = status?.hasMicStream ?? false;
  const aiSpeaking = status?.aiSpeaking ?? false;
  const micLevel = status?.micLevel ?? 0;
  const remainingSec = status?.remainingSec ?? 0;
  const language = (status?.language ?? 'fr').slice(0, 2).toUpperCase();
  const connected = status?.connected ?? false;

  // Dynamic heights for the 4-bar Learnity audio wave
  const energy = aiSpeaking ? 0.85 : Math.min(1, micLevel * 1.4);
  const barHeights = [
    Math.max(4, Math.round(6 + energy * 10)),
    Math.max(6, Math.round(10 + energy * 12)),
    Math.max(5, Math.round(8 + energy * 14)),
    Math.max(4, Math.round(6 + energy * 9)),
  ];

  return (
    <div
      data-live-coach-panel="true"
      role="region"
      aria-label="Barre compacte du Coach Vocal Live"
      className={`fixed inset-x-3 sm:inset-x-auto sm:right-4 z-40 ${bottomOffsetClassName} flex items-center justify-between gap-2 rounded-2xl bg-[#141413]/95 backdrop-blur-md border border-[#FF5218]/45 shadow-2xl px-3 py-2 text-[#FAF8F5]`}
    >
      {/* Audio wave + status + timer */}
      <button
        type="button"
        onClick={onExpand}
        className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left"
        title="Afficher le panneau complet du Coach Vocal"
      >
        <div
          className="flex items-center gap-0.5 h-5 w-5 justify-center shrink-0"
          aria-hidden="true"
        >
          {barHeights.map((h, i) => (
            <span
              key={i}
              className={`w-[3px] rounded-full transition-all duration-150 ${
                aiSpeaking
                  ? 'bg-[#FF5218] animate-pulse'
                  : connected
                    ? 'bg-emerald-400'
                    : 'bg-amber-400'
              }`}
              style={{ height: `${h}px` }}
            />
          ))}
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold truncate">
              {aiSpeaking ? 'Coach parle' : connected ? 'Coach Live' : 'Connexion…'}
            </span>
            <span
              className={`font-mono text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                remainingSec <= 60
                  ? 'bg-red-500/25 text-red-300'
                  : 'bg-[#262522] text-[#EFECE6]'
              }`}
            >
              {formatTimer(remainingSec)}
            </span>
          </div>
        </div>
      </button>

      {/* Controls: Mic, Language, Whiteboard, Expand, Stop */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          disabled={!hasMicStream}
          onClick={onToggleMic}
          className={`w-8 h-8 rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 ${
            micEnabled
              ? 'bg-[#262522] text-emerald-400 hover:bg-[#34322E]'
              : 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
          }`}
          title={micEnabled ? 'Couper le micro' : 'Réactiver le micro'}
          aria-label={micEnabled ? 'Couper le micro' : 'Réactiver le micro'}
        >
          {micEnabled ? (
            <Mic className="w-3.5 h-3.5" />
          ) : (
            <MicOff className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleLanguage}
          className="h-8 px-2 rounded-xl bg-[#262522] hover:bg-[#34322E] text-[10px] font-extrabold uppercase tracking-wider text-[#FAF8F5] border border-[#383530] cursor-pointer"
          title="Changer la langue (FR / EN)"
          aria-label={`Langue actuelle ${language}, cliquer pour basculer`}
        >
          {language}
        </button>

        {whiteboardCount > 0 && onOpenWhiteboard && (
          <button
            type="button"
            onClick={onOpenWhiteboard}
            className="h-8 px-2 rounded-xl bg-[#FF5218]/20 hover:bg-[#FF5218]/30 text-[#FF9B76] border border-[#FF5218]/40 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
            title="Ouvrir le Tableau blanc"
          >
            <Layers className="w-3.5 h-3.5" />
            <span className="font-mono">{whiteboardCount}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onExpand}
          className="w-8 h-8 rounded-xl bg-[#262522] hover:bg-[#34322E] text-[#D5D1C8] hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
          title="Déplier le panneau Coach Vocal"
          aria-label="Déplier le panneau Coach Vocal"
        >
          <ChevronUp className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onEndSession}
          className="w-8 h-8 rounded-xl bg-red-600 hover:bg-red-500 text-white inline-flex items-center justify-center transition-colors cursor-pointer"
          title="Terminer la session Live"
          aria-label="Terminer la session Live"
        >
          <PhoneOff className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
