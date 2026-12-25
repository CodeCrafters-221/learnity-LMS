'use client';

import { useRef, useState } from 'react';
import { ExternalLink, Pause, Play, Video } from 'lucide-react';
import { parseVideoSource } from '@/lib/core/video';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';

const PROVIDER_LABELS: Record<'youtube' | 'vimeo' | 'loom' | 'google_drive', string> = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  loom: 'Loom',
  google_drive: 'Google Drive',
};

export function VideoPlayer({
  videoUrl,
  title,
  fallbackHeadline,
  duration = '12:00',
  isCompleted = false,
  compact = false,
  initialTimeSec,
  onProgressTime,
  onEnded,
}: {
  videoUrl?: string | null;
  title: string;
  fallbackHeadline?: string;
  duration?: string;
  isCompleted?: boolean;
  compact?: boolean;
  initialTimeSec?: number;
  onProgressTime?: (seconds: number) => void;
  onEnded?: () => void;
}) {
  const [playing, setPlaying] = useState(false);
  const [quality, setQuality] = useState<'360p' | '720p' | '1080p'>('360p');
  const [videoLoadError, setVideoLoadError] = useState(false);
  const lastReportedSecRef = useRef(0);
  const restoredInitialTimeRef = useRef(false);

  const parsed = parseVideoSource(videoUrl);

  if (parsed?.kind === 'embed') {
    return (
      <Card className="rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 overflow-hidden shadow-sm">
        <div className="aspect-video w-full bg-black">
          <iframe
            key={parsed.embedUrl}
            src={parsed.embedUrl}
            title={title}
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        </div>
        <div className="px-4 py-2.5 bg-[#1B1A18] flex items-center justify-between gap-3 text-xs text-[#A6A199]">
          <span className="inline-flex items-center gap-1.5 font-medium truncate">
            <Video className="w-3.5 h-3.5 text-[#FF5218] shrink-0" />
            <span className="truncate">
              {PROVIDER_LABELS[parsed.provider]} · {title}
            </span>
          </span>
          <span className="font-mono tabular-nums shrink-0">{duration}</span>
        </div>
      </Card>
    );
  }

  if (parsed?.kind === 'video') {
    const isExternal = /^https?:\/\//i.test(parsed.originalUrl);

    return (
      <Card className="rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 overflow-hidden shadow-sm">
        {videoLoadError ? (
          <div className="aspect-video w-full bg-[#141413] flex flex-col items-center justify-center p-6 text-center space-y-3">
            <Video className="w-8 h-8 text-[#FF5218]" />
            <p className="text-sm font-bold text-white">
              Impossible de lire ce flux vidéo directement dans le navigateur
            </p>
            <p className="text-xs text-[#A6A199] max-w-md">
              Vérifie que l&apos;URL pointe vers un fichier MP4/WebM accessible ou téléverse la vidéo directement depuis le studio.
            </p>
            {isExternal && (
              <a
                href={parsed.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
              >
                <span>Ouvrir le lien vidéo</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        ) : (
          <div className="aspect-video w-full bg-black">
            <video
              key={parsed.src}
              src={parsed.src}
              controls
              playsInline
              preload="metadata"
              onLoadedMetadata={(e) => {
                const el = e.currentTarget;
                if (
                  !restoredInitialTimeRef.current &&
                  initialTimeSec &&
                  initialTimeSec > 2 &&
                  Number.isFinite(el.duration) &&
                  initialTimeSec < el.duration - 5
                ) {
                  restoredInitialTimeRef.current = true;
                  el.currentTime = initialTimeSec;
                }
              }}
              onTimeUpdate={(e) => {
                if (!onProgressTime) return;
                const sec = Math.floor(e.currentTarget.currentTime);
                if (Math.abs(sec - lastReportedSecRef.current) >= 5) {
                  lastReportedSecRef.current = sec;
                  onProgressTime(sec);
                }
              }}
              onEnded={() => {
                onEnded?.();
              }}
              onError={() => setVideoLoadError(true)}
              className="w-full h-full object-contain bg-black"
            />
          </div>
        )}
        <div className="px-4 py-2.5 bg-[#1B1A18] flex items-center justify-between gap-3 text-xs text-[#A6A199]">
          <span className="inline-flex items-center gap-1.5 font-medium truncate">
            <Video className="w-3.5 h-3.5 text-[#FF5218] shrink-0" />
            <span className="truncate">{title}</span>
          </span>
          <span className="font-mono tabular-nums shrink-0">{duration}</span>
        </div>
      </Card>
    );
  }

  return (
    <Card className="rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 overflow-hidden shadow-sm">
      <div
        className={`relative ${
          compact ? 'h-44' : 'h-56 sm:h-[340px]'
        } flex flex-col items-center justify-center p-6 select-none`}
      >
        <span className="font-mono text-3xl sm:text-5xl font-bold text-[#2D2C28] tracking-tight mb-4 text-center">
          {fallbackHeadline ?? title}
        </span>
        <Button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          aria-label={playing ? 'Mettre en pause' : 'Lire la vidéo'}
          className="w-14 h-14 rounded-full bg-[#FF5218] hover:bg-[#E0430F] text-white flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
        >
          {playing ? (
            <Pause className="w-6 h-6 fill-current" />
          ) : (
            <Play className="w-6 h-6 fill-current ml-0.5" />
          )}
        </Button>
        {playing && (
          <p className="text-xs text-[#A6A199] mt-3">
            Lecture HLS adaptative ({quality}) · {title}
          </p>
        )}
      </div>

      <div className="px-4 py-3 bg-[#1B1A18] flex items-center gap-3 text-xs font-mono text-[#A6A199]">
        <span className="tabular-nums">
          {isCompleted ? duration : playing ? '01:24' : '00:00'}
        </span>
        <Progress
          value={isCompleted ? 100 : playing ? 35 : 0}
          className="flex-1"
          trackClassName="h-1 bg-[#35332F]"
          indicatorClassName="bg-[#FF5218]"
        />
        <span className="tabular-nums">{duration}</span>
        <Button
          type="button"
          size="xs"
          onClick={() =>
            setQuality((q) =>
              q === '360p' ? '720p' : q === '720p' ? '1080p' : '360p'
            )
          }
          className="px-2 h-6 rounded bg-[#2A2926] hover:bg-[#35332F] text-white text-[11px] font-bold cursor-pointer"
        >
          {quality}
        </Button>
      </div>
    </Card>
  );
}
