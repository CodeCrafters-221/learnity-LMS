'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  GitCompare,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import type { StudioCheckpoint } from '@/components/lab/studio-checkpoints';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function StepAudioPlayer({
  audioUrl,
  initialDurationSec,
  pauseAudioSignal,
}: {
  audioUrl: string;
  initialDurationSec?: number;
  pauseAudioSignal: number;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(initialDurationSec ?? 0);
  const [audioError, setAudioError] = useState(false);

  // Scrimba Pause-to-Edit: pause audio immediately when learner starts editing code
  useEffect(() => {
    if (pauseAudioSignal <= 0) return;
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
  }, [pauseAudioSignal]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || audioError) return;
    if (!el.paused) {
      el.pause();
      setPlaying(false);
    } else {
      void el
        .play()
        .then(() => setPlaying(true))
        .catch(() => {
          setPlaying(false);
          setAudioError(true);
        });
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    setCurrentTime(next);
    if (audioRef.current && Number.isFinite(next)) {
      audioRef.current.currentTime = next;
    }
  };

  return (
    <div className="inline-flex items-center gap-2 px-2.5 h-7 rounded-full bg-[#1F1E1B] border border-[#32302B] shrink-0">
      <audio
        ref={audioRef}
        src={audioUrl}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration)) {
            setDuration(e.currentTarget.duration);
          }
        }}
        onEnded={() => setPlaying(false)}
        onError={() => {
          setPlaying(false);
          setAudioError(true);
        }}
      />
      {audioError ? (
        <span className="text-[10px] text-[#8C877E]">Audio indisponible</span>
      ) : (
        <>
          <button
            type="button"
            onClick={togglePlay}
            className="w-5 h-5 rounded-full bg-[#FF5218] hover:bg-[#E0430F] text-white inline-flex items-center justify-center cursor-pointer"
            aria-label={playing ? 'Mettre en pause' : 'Écouter l’explication'}
          >
            {playing ? (
              <Pause className="w-2.5 h-2.5" />
            ) : (
              <Play className="w-2.5 h-2.5 ml-0.5" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={Math.min(currentTime, duration || 1)}
            onChange={handleSeek}
            aria-label="Progression audio"
            className="w-20 sm:w-28 accent-[#FF5218] cursor-pointer h-1"
          />
          <span className="text-[10px] font-mono tabular-nums text-[#B8B3AA]">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>
        </>
      )}
    </div>
  );
}

interface CheckpointTimelineProps {
  checkpoints: StudioCheckpoint[];
  activeIndex: number;
  isDirtyFromCheckpoint: boolean;
  compareEnabled: boolean;
  solutionUnlocked: boolean;
  changedLinesCount: number;
  pauseAudioSignal?: number;
  onSelectCheckpoint: (index: number) => void;
  onToggleCompare: () => void;
  onRestoreCheckpoint: () => void;
}

export function CheckpointTimeline({
  checkpoints,
  activeIndex,
  isDirtyFromCheckpoint,
  compareEnabled,
  solutionUnlocked,
  changedLinesCount,
  pauseAudioSignal = 0,
  onSelectCheckpoint,
  onToggleCompare,
  onRestoreCheckpoint,
}: CheckpointTimelineProps) {
  const active = checkpoints[activeIndex] ?? checkpoints[0];
  if (!active) return null;

  const canPrev = activeIndex > 0;
  const canNext = activeIndex < checkpoints.length - 1;
  const hasPreviousSnapshot = activeIndex > 0;

  return (
    <footer className="shrink-0 bg-[#141413] text-[#FAF8F5] border-t border-[#262522] px-4 py-2.5">
      <div className="max-w-[1600px] mx-auto flex flex-col gap-2">
        {/* Top row: Prev/Next + Step dots + Soft controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Navigation + Track */}
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={!canPrev}
                onClick={() => onSelectCheckpoint(activeIndex - 1)}
                className="w-7 h-7 rounded-lg bg-[#1F1E1B] border border-[#2F2D28] text-[#D5D1C8] hover:text-white hover:border-[#4A4740] disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Étape précédente"
                title="Étape précédente"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!canNext}
                onClick={() => onSelectCheckpoint(activeIndex + 1)}
                className="w-7 h-7 rounded-lg bg-[#1F1E1B] border border-[#2F2D28] text-[#D5D1C8] hover:text-white hover:border-[#4A4740] disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Étape suivante"
                title="Étape suivante"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
              {checkpoints.map((cp, index) => {
                const isActive = index === activeIndex;
                const isPast = index < activeIndex;
                const isLockedSolution = cp.kind === 'solution' && !solutionUnlocked;

                return (
                  <div key={cp.id} className="flex items-center gap-1.5 shrink-0">
                    {index > 0 && (
                      <span
                        className={`w-5 sm:w-8 h-[2px] rounded-full transition-colors ${
                          isPast || isActive ? 'bg-[#FF5218]' : 'bg-[#2E2C27]'
                        }`}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectCheckpoint(index)}
                      className={`group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all cursor-pointer border ${
                        isActive
                          ? 'bg-[#FF5218] text-white border-[#FF5218] shadow-xs'
                          : isPast
                            ? 'bg-[#262522] text-[#F5F2EC] border-[#3A3832] hover:border-[#FF5218]/60'
                            : 'bg-[#1C1B18] text-[#A6A199] border-[#2C2A25] hover:text-white hover:border-[#4A4740]'
                      }`}
                    >
                      {isLockedSolution ? (
                        <Lock className="w-2.5 h-2.5 opacity-80" />
                      ) : (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isActive
                              ? 'bg-white'
                              : isPast
                                ? 'bg-[#FF5218]'
                                : 'bg-[#5A564E]'
                          }`}
                        />
                      )}
                      <span>{cp.label}</span>
                      {cp.audioUrl && (
                        <Volume2 className="w-3 h-3 opacity-80" aria-label="Note vocale disponible" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right soft controls */}
          <div className="flex items-center gap-2 shrink-0">
            {hasPreviousSnapshot && (
              <button
                type="button"
                onClick={onToggleCompare}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                  compareEnabled
                    ? 'bg-[#FF5218]/18 border-[#FF5218]/60 text-[#FF9B76]'
                    : 'bg-[#1F1E1B] border-[#2F2D28] text-[#B8B3AA] hover:text-white hover:border-[#4A4740]'
                }`}
                title="Surligner les lignes modifiées par rapport à l’étape précédente"
              >
                <GitCompare className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Comparer</span>
                {compareEnabled && changedLinesCount > 0 && (
                  <span className="text-[10px] font-mono bg-[#FF5218]/30 px-1 rounded">
                    {changedLinesCount}
                  </span>
                )}
              </button>
            )}

            {isDirtyFromCheckpoint && (
              <button
                type="button"
                onClick={onRestoreCheckpoint}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 bg-[#262522] border border-[#3E3B34] text-[#F5F2EC] hover:border-[#FF5218] hover:text-white transition-colors cursor-pointer"
                title="Revenir au code de cette étape"
              >
                <RotateCcw className="w-3 h-3" />
                <span className="hidden sm:inline">Revenir à l’étape</span>
              </button>
            )}
          </div>
        </div>

        {/* Bottom row: Optional Compact Audio Player + Micro-explanation */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#C7C2B8]">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {active.audioUrl && (
              <StepAudioPlayer
                key={`${active.id}:${active.audioUrl}`}
                audioUrl={active.audioUrl}
                initialDurationSec={active.audioDurationSec}
                pauseAudioSignal={pauseAudioSignal}
              />
            )}

            <p className="truncate">
              <span className="font-semibold text-[#FF8A65] mr-1.5">
                {active.label} :
              </span>
              {active.note}
            </p>
          </div>

          {isDirtyFromCheckpoint && (
            <span className="shrink-0 text-[10px] font-mono uppercase tracking-wider text-[#FBBF24]">
              Modifié librement
            </span>
          )}
        </div>
      </div>
    </footer>
  );
}
