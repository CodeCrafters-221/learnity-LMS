'use client';

import { Code2, Maximize2, Mic, MicOff, PhoneOff, Volume2 } from 'lucide-react';
import type { LiveSessionStatusSnapshot } from '@/components/live-coach';

interface LabFloatingVoicePillProps {
  visible: boolean;
  status: LiveSessionStatusSnapshot | null;
  onToggleMic: () => void;
  onShareCode?: () => void;
  onExpand: () => void;
  onEndSession: () => void;
}

function formatTimer(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function LabFloatingVoicePill({
  visible,
  status,
  onToggleMic,
  onShareCode,
  onExpand,
  onEndSession,
}: LabFloatingVoicePillProps) {
  if (!visible) return null;

  const micEnabled = status?.micEnabled ?? true;
  const hasMicStream = status?.hasMicStream ?? false;
  const aiSpeaking = status?.aiSpeaking ?? false;
  const connected = status?.connected ?? false;

  return (
    <div
      className="fixed bottom-16 right-4 z-40 flex items-center gap-1.5 rounded-full bg-[#1F1E1B]/95 backdrop-blur-md border border-[#FF5218]/45 shadow-2xl px-3 py-1.5 text-[#FAF8F5]"
      role="region"
      aria-label="Contrôles rapides du Coach Vocal Live"
    >
      <span
        className={`w-2 h-2 rounded-full shrink-0 ${
          aiSpeaking
            ? 'bg-[#FF5218] animate-ping'
            : connected
              ? 'bg-emerald-400 animate-pulse'
              : 'bg-amber-400 animate-pulse'
        }`}
      />
      <button
        type="button"
        onClick={onExpand}
        className="text-xs font-semibold text-[#FAF8F5] hover:text-[#FF9B76] inline-flex items-center gap-1.5 cursor-pointer pr-1"
        title="Ouvrir le panneau Coach Vocal"
      >
        {aiSpeaking ? (
          <>
            <Volume2 className="w-3.5 h-3.5 text-[#FF5218] animate-pulse" />
            <span>Coach parle…</span>
          </>
        ) : (
          <span>Vocal actif</span>
        )}
        {status && (
          <span className="font-mono text-[10px] text-[#B8B3AA] tabular-nums">
            {formatTimer(status.remainingSec)}
          </span>
        )}
      </button>

      <div className="h-4 w-px bg-[#35332E]" />

      <button
        type="button"
        disabled={!hasMicStream}
        onClick={onToggleMic}
        className={`w-7 h-7 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 ${
          micEnabled
            ? 'bg-[#2A2824] text-emerald-400 hover:bg-[#36332E]'
            : 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
        }`}
        title={micEnabled ? 'Couper le micro' : 'Réactiver le micro'}
        aria-label={micEnabled ? 'Couper le micro' : 'Réactiver le micro'}
      >
        {micEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
      </button>

      {onShareCode && connected && (
        <button
          type="button"
          onClick={onShareCode}
          className="h-7 px-2 rounded-full bg-[#2A2824] hover:bg-[#36332E] text-[11px] font-semibold text-[#FF9B76] inline-flex items-center gap-1 transition-colors cursor-pointer"
          title="Envoyer mon code actuel au Coach Vocal"
        >
          <Code2 className="w-3 h-3" />
          <span className="hidden sm:inline">Montrer mon code</span>
        </button>
      )}

      <button
        type="button"
        onClick={onExpand}
        className="w-7 h-7 rounded-full bg-[#2A2824] hover:bg-[#36332E] text-[#D5D1C8] hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
        title="Agrandir le panneau Tuteur IA"
        aria-label="Agrandir le panneau Tuteur IA"
      >
        <Maximize2 className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={onEndSession}
        className="w-7 h-7 rounded-full bg-red-600 hover:bg-red-500 text-white inline-flex items-center justify-center transition-colors cursor-pointer"
        title="Terminer la session vocale"
        aria-label="Terminer la session vocale"
      >
        <PhoneOff className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
