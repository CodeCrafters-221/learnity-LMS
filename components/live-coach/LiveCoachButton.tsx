'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  Clock,
  Copy,
  Crown,
  Globe,
  Headphones,
  Loader2,
  MessageSquareText,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { useConvexAuth, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import {
  parseAiQuotaErrorResponse,
  type MyAiQuotaStatus,
} from '@/lib/client/ai-quota-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { createPlaybackAudioContext } from '@/lib/live/audio-pipeline';
import {
  DEFAULT_LIVE_DAILY_QUOTA_SEC,
  isDuplexLanguageSupported,
  type LiveDailyQuotaSummary,
  type LiveQueueStatusResponse,
  type LiveSessionContext,
  type LiveSessionGranted,
  type LiveSessionQueued,
  type LiveSessionResponse,
  type LiveTranscriptEntry,
} from '@/lib/live/types';
import {
  LiveSessionPanel,
  formatTranscriptAsText,
  type LiveSessionControls,
  type LiveSessionStatusSnapshot,
} from './LiveSessionPanel';

export interface LiveCoachButtonProps {
  context?: LiveSessionContext;
  defaultLanguage?: 'fr' | 'en';
  variant?: 'default' | 'compact';
  className?: string;
  onSessionStateChange?: (active: boolean) => void;
  controlsRef?: React.MutableRefObject<LiveSessionControls | null>;
  onLiveStatusChange?: (status: LiveSessionStatusSnapshot | null) => void;
}

export function LiveCoachButton({
  context,
  defaultLanguage = 'fr',
  variant = 'default',
  className = '',
  onSessionStateChange,
  controlsRef,
  onLiveStatusChange,
}: LiveCoachButtonProps) {
  const [optInDuplex, setOptInDuplex] = useState<boolean>(false);
  const [language, setLanguage] = useState<'fr' | 'en'>(defaultLanguage);
  const [requesting, setRequesting] = useState<boolean>(false);
  const [activeSession, setActiveSession] = useState<LiveSessionGranted | null>(null);
  const [sessionHandoff, setSessionHandoff] = useState<{
    playbackAudioContext: AudioContext | null;
    initialMicStream: MediaStream | null;
    initialMicError: string | null;
    initialTranscript: LiveTranscriptEntry[];
  }>({
    playbackAudioContext: null,
    initialMicStream: null,
    initialMicError: null,
    initialTranscript: [],
  });
  const [queuedState, setQueuedState] = useState<LiveSessionQueued | null>(null);
  const [dailyQuota, setDailyQuota] = useState<LiveDailyQuotaSummary | null>(null);
  const [fallbackLiveConfig, setFallbackLiveConfig] = useState<{
    duplexEnabled: boolean;
    maxDurationSec: number;
  } | null>(null);
  const [retryCountdownSec, setRetryCountdownSec] = useState<number>(0);
  const [lastRecapTranscript, setLastRecapTranscript] = useState<LiveTranscriptEntry[]>([]);
  const [copiedRecap, setCopiedRecap] = useState<boolean>(false);

  const convexAuth = isConvexAuthConfigured();
  const { isAuthenticated: isConvexAuthenticated } = useConvexAuth();
  const liveAiQuota = useQuery(
    api.aiQuotas.getMyQuotaStatus,
    convexAuth && isConvexAuthenticated ? {} : 'skip'
  ) as MyAiQuotaStatus | null | undefined;
  const reactiveLiveConfig = useQuery(
    api.liveScheduler.getPublicLiveConfig,
    convexAuth ? {} : 'skip'
  );

  // Reactive Convex queue subscription while queued (instant promotion wakeup + accurate queue length)
  const reactiveQueueSnapshot = useQuery(
    api.liveScheduler.getMyLiveQueueSnapshot,
    queuedState && convexAuth && isConvexAuthenticated ? {} : 'skip'
  );

  useEffect(() => {
    if (retryCountdownSec <= 0) return;
    const timer = window.setInterval(() => {
      setRetryCountdownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryCountdownSec]);

  const queuedIdRef = useRef<string | null>(null);
  const claimingQueueRef = useRef<boolean>(false);
  const playbackAudioCtxRef = useRef<AudioContext | null>(null);
  const preAcquiredMicStreamRef = useRef<MediaStream | null>(null);
  const preAcquiredMicErrorRef = useRef<string | null>(null);
  const hasActiveSessionRef = useRef<boolean>(false);

  useEffect(() => {
    queuedIdRef.current = queuedState?.queueId ?? null;
  }, [queuedState?.queueId]);

  useEffect(() => {
    hasActiveSessionRef.current = Boolean(activeSession);
  }, [activeSession]);

  useEffect(() => {
    return () => {
      if (preAcquiredMicStreamRef.current) {
        preAcquiredMicStreamRef.current.getTracks().forEach((t) => t.stop());
        preAcquiredMicStreamRef.current = null;
      }
      if (!hasActiveSessionRef.current && playbackAudioCtxRef.current) {
        if (playbackAudioCtxRef.current.state !== 'closed') {
          void playbackAudioCtxRef.current.close().catch(() => {});
        }
        playbackAudioCtxRef.current = null;
      }
    };
  }, []);

  const isSessionActive = Boolean(activeSession || queuedState);
  useEffect(() => {
    onSessionStateChange?.(isSessionActive);
  }, [isSessionActive, onSessionStateChange]);

  const refreshDailyQuota = useCallback(async () => {
    try {
      const res = await fetch('/api/live/quota', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        dailyQuota?: LiveDailyQuotaSummary;
        liveConfig?: { duplexEnabled: boolean; maxDurationSec: number };
      } | null;
      if (data?.dailyQuota) {
        setDailyQuota(data.dailyQuota);
      }
      if (data?.liveConfig) {
        setFallbackLiveConfig(data.liveConfig);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const syncQuota = () => {
      fetch('/api/live/quota', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .then(
          (
            data: {
              dailyQuota?: LiveDailyQuotaSummary;
              liveConfig?: { duplexEnabled: boolean; maxDurationSec: number };
            } | null
          ) => {
            if (cancelled || !data) return;
            if (data.dailyQuota) setDailyQuota(data.dailyQuota);
            if (data.liveConfig) setFallbackLiveConfig(data.liveConfig);
          }
        )
        .catch(() => {
          // ignore
        });
    };

    syncQuota();
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        syncQuota();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, []);

  const isCompact = variant === 'compact';
  const languageSupportsDuplex = isDuplexLanguageSupported(language);
  const duplexAllowedByAdmin =
    reactiveLiveConfig?.duplexEnabled ?? fallbackLiveConfig?.duplexEnabled ?? true;
  const effectiveOptInDuplex = duplexAllowedByAdmin && optInDuplex;
  const effectiveLimitSec =
    liveAiQuota?.liveAudioLimitSec ??
    dailyQuota?.limitSec ??
    DEFAULT_LIVE_DAILY_QUOTA_SEC;
  const effectiveRemainingSec =
    liveAiQuota !== undefined && liveAiQuota !== null
      ? liveAiQuota.liveAudioRemainingSec
      : (dailyQuota?.remainingSec ?? DEFAULT_LIVE_DAILY_QUOTA_SEC);
  const effectiveMaxDurationSec =
    reactiveLiveConfig?.maxDurationSec ?? fallbackLiveConfig?.maxDurationSec;
  const quotaLimitMin = Math.round(effectiveLimitSec / 60);
  const maxSessionMin =
    typeof effectiveMaxDurationSec === 'number'
      ? Math.max(1, Math.round(effectiveMaxDurationSec / 60))
      : null;
  const quotaRemainingSec = effectiveRemainingSec;
  const isAiPaused = Boolean(liveAiQuota?.aiPaused || liveAiQuota?.aiKillSwitch);
  const isFreeTier = liveAiQuota?.tier === 'free';
  const isQuotaExhausted =
    liveAiQuota !== undefined && liveAiQuota !== null
      ? liveAiQuota.liveAudioRemainingSec <= 0
      : dailyQuota !== null && dailyQuota.remainingSec <= 0;

  const formatMinutesSec = (sec: number) => {
    const clamped = Math.max(0, Math.floor(sec));
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const leaveQueue = useCallback(async (useBeacon = false) => {
    const qid = queuedIdRef.current;
    if (!qid) return;
    queuedIdRef.current = null;
    setQueuedState(null);

    const payload = JSON.stringify({ queueId: qid, reason: 'queue_cancelled' });
    if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      navigator.sendBeacon(
        '/api/live/release',
        new Blob([payload], { type: 'application/json' })
      );
      return;
    }

    try {
      await fetch('/api/live/release', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      });
    } catch {
      // Server TTL will evict stale queue entry automatically
    }
  }, []);

  // Release queue entry if user closes tab while waiting
  useEffect(() => {
    if (!queuedState) return;
    const onUnload = () => {
      void leaveQueue(true);
    };
    window.addEventListener('pagehide', onUnload);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('pagehide', onUnload);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [leaveQueue, queuedState]);

  const activeQueueId = queuedState?.queueId ?? null;
  const usingConvexRealtimeQueue = Boolean(convexAuth && isConvexAuthenticated);
  const basePollIntervalSec = usingConvexRealtimeQueue
    ? Math.max(8, queuedState?.pollIntervalSec ?? 8)
    : Math.max(2, queuedState?.pollIntervalSec ?? 3);

  const contextSurface = context?.surface;
  const contextTitle = context?.title;

  const claimOrPollQueue = useCallback(
    async (queueId: string): Promise<LiveQueueStatusResponse | null> => {
      if (claimingQueueRef.current) return null;
      claimingQueueRef.current = true;
      try {
        const params = new URLSearchParams({ queueId });
        if (contextSurface) params.set('surface', contextSurface);
        if (contextTitle) params.set('title', contextTitle);

        const res = await fetch(`/api/live/queue-status?${params.toString()}`, {
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => null)) as LiveQueueStatusResponse | null;
        if (!res.ok || !data) return null;
        return data;
      } finally {
        claimingQueueRef.current = false;
      }
    },
    [contextSurface, contextTitle]
  );

  // Instant wakeup when Convex realtime detects promotion to an active Duplex lease
  useEffect(() => {
    if (!activeQueueId || !reactiveQueueSnapshot?.mySessionId) return;
    let cancelled = false;
    void claimOrPollQueue(activeQueueId).then((data) => {
      if (cancelled || !data || !queuedIdRef.current) return;
      if (data.status === 'granted') {
        queuedIdRef.current = null;
        setSessionHandoff({
          playbackAudioContext: playbackAudioCtxRef.current,
          initialMicStream: preAcquiredMicStreamRef.current,
          initialMicError: preAcquiredMicErrorRef.current,
          initialTranscript: [],
        });
        setQueuedState(null);
        setActiveSession(data);
        toast.success('Votre slot Gemini Live Duplex est prêt !');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeQueueId, claimOrPollQueue, reactiveQueueSnapshot?.mySessionId]);

  // Keepalive & fallback poll (slower when Convex reactive query is active)
  useEffect(() => {
    if (!activeQueueId) return;
    let cancelled = false;
    let timeoutId: number | null = null;
    let consecutiveErrors = 0;

    const scheduleNext = (delaySec: number) => {
      if (cancelled) return;
      const jitterFactor = 0.85 + Math.random() * 0.3;
      const delayMs = Math.max(1500, Math.round(delaySec * 1000 * jitterFactor));
      timeoutId = window.setTimeout(() => {
        void poll();
      }, delayMs);
    };

    const poll = async () => {
      if (cancelled || !queuedIdRef.current) return;
      try {
        const data = await claimOrPollQueue(activeQueueId);
        if (cancelled || !queuedIdRef.current) return;

        if (!data) {
          consecutiveErrors += 1;
          const backoffSec = Math.min(15, basePollIntervalSec * Math.pow(1.5, consecutiveErrors));
          scheduleNext(backoffSec);
          return;
        }

        consecutiveErrors = 0;
        if (data.status === 'granted') {
          queuedIdRef.current = null;
          setSessionHandoff({
            playbackAudioContext: playbackAudioCtxRef.current,
            initialMicStream: preAcquiredMicStreamRef.current,
            initialMicError: preAcquiredMicErrorRef.current,
            initialTranscript: [],
          });
          setQueuedState(null);
          setActiveSession(data);
          toast.success('Votre slot Gemini Live Duplex est prêt !');
        } else if (data.status === 'queued') {
          setQueuedState(data);
          scheduleNext(
            usingConvexRealtimeQueue
              ? Math.max(8, data.pollIntervalSec || basePollIntervalSec)
              : Math.max(2, data.pollIntervalSec || basePollIntervalSec)
          );
        } else {
          queuedIdRef.current = null;
          setQueuedState(null);
          toast.info(data.reason || 'Place en file d’attente expirée.');
        }
      } catch {
        consecutiveErrors += 1;
        const backoffSec = Math.min(15, basePollIntervalSec * Math.pow(1.5, consecutiveErrors));
        scheduleNext(backoffSec);
      }
    };

    scheduleNext(basePollIntervalSec);
    return () => {
      cancelled = true;
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [activeQueueId, basePollIntervalSec, claimOrPollQueue, usingConvexRealtimeQueue]);

  const requestSession = async (options?: { forceFallback?: boolean }) => {
    // 1. Synchronously create & unlock playback AudioContext inside the user click gesture
    //    BEFORE any await (Safari/iOS autoplay policy compliance).
    if (playbackAudioCtxRef.current && playbackAudioCtxRef.current.state !== 'closed') {
      void playbackAudioCtxRef.current.close().catch(() => {});
    }
    playbackAudioCtxRef.current = createPlaybackAudioContext();

    // 2. Request microphone permission BEFORE minting the 60s ephemeral token on the server
    //    so slow OS/browser permission prompts never expire newSessionExpireTime.
    if (preAcquiredMicStreamRef.current) {
      preAcquiredMicStreamRef.current.getTracks().forEach((t) => t.stop());
      preAcquiredMicStreamRef.current = null;
    }
    preAcquiredMicErrorRef.current = null;

    setRequesting(true);
    try {
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          preAcquiredMicStreamRef.current = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: false,
          });
        } catch (err) {
          const name = err instanceof DOMException ? err.name : '';
          if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
            preAcquiredMicErrorRef.current =
              'Permission micro refusée. Autorisez le microphone dans votre navigateur pour parler en direct.';
          } else if (name === 'NotFoundError') {
            preAcquiredMicErrorRef.current = 'Aucun microphone détecté sur cet appareil.';
          } else {
            preAcquiredMicErrorRef.current = 'Impossible d’accéder au microphone.';
          }
        }
      }

      const res = await fetch('/api/live/request-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          optInDuplex: options?.forceFallback ? false : effectiveOptInDuplex,
          forceFallback: options?.forceFallback === true,
          fallbackReason: options?.forceFallback ? 'user_requested_fallback' : undefined,
          language,
          context,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | (LiveSessionResponse & { error?: string; dailyQuota?: LiveDailyQuotaSummary })
        | null;

      if (data?.dailyQuota) {
        setDailyQuota(data.dailyQuota);
      }

      if (!res.ok || !data) {
        if (preAcquiredMicStreamRef.current) {
          preAcquiredMicStreamRef.current.getTracks().forEach((t) => t.stop());
          preAcquiredMicStreamRef.current = null;
        }
        if (playbackAudioCtxRef.current && playbackAudioCtxRef.current.state !== 'closed') {
          void playbackAudioCtxRef.current.close().catch(() => {});
          playbackAudioCtxRef.current = null;
        }
        const parsed = parseAiQuotaErrorResponse(
          res,
          data as unknown as Record<string, unknown> | null,
          'Impossible de démarrer le coach vocal Live.'
        );
        if (parsed.kind === 'rate_limit' && parsed.retryAfterSeconds) {
          setRetryCountdownSec(parsed.retryAfterSeconds);
        }
        toast.error(parsed.message);
        return;
      }

      if (data.status === 'queued') {
        // Release mic indicator while waiting in queue; permission is already granted
        if (preAcquiredMicStreamRef.current) {
          preAcquiredMicStreamRef.current.getTracks().forEach((t) => t.stop());
          preAcquiredMicStreamRef.current = null;
        }
        setQueuedState(data);
        setActiveSession(null);
        toast.info(`File d’attente Duplex : position #${data.position}.`);
      } else {
        queuedIdRef.current = null;
        setSessionHandoff({
          playbackAudioContext: playbackAudioCtxRef.current,
          initialMicStream: preAcquiredMicStreamRef.current,
          initialMicError: preAcquiredMicErrorRef.current,
          initialTranscript: [],
        });
        setQueuedState(null);
        setLastRecapTranscript([]);
        setActiveSession(data);
      }
    } catch {
      if (preAcquiredMicStreamRef.current) {
        preAcquiredMicStreamRef.current.getTracks().forEach((t) => t.stop());
        preAcquiredMicStreamRef.current = null;
      }
      if (playbackAudioCtxRef.current && playbackAudioCtxRef.current.state !== 'closed') {
        void playbackAudioCtxRef.current.close().catch(() => {});
        playbackAudioCtxRef.current = null;
      }
      toast.error('Erreur réseau lors du démarrage du coach Live.');
    } finally {
      setRequesting(false);
    }
  };

  const handleCopyRecap = async () => {
    if (lastRecapTranscript.length === 0) return;
    try {
      await navigator.clipboard.writeText(formatTranscriptAsText(lastRecapTranscript));
      setCopiedRecap(true);
      toast.success('Transcription de la session copiée.');
      window.setTimeout(() => setCopiedRecap(false), 2000);
    } catch {
      toast.error('Impossible de copier la transcription.');
    }
  };

  if (activeSession) {
    return (
      <div className={className}>
        <LiveSessionPanel
          key={activeSession.sessionId}
          session={activeSession}
          context={context}
          variant={variant}
          playbackAudioContext={sessionHandoff.playbackAudioContext}
          initialMicStream={sessionHandoff.initialMicStream}
          initialMicError={sessionHandoff.initialMicError}
          initialTranscript={sessionHandoff.initialTranscript}
          controlsRef={controlsRef}
          onLiveStatusChange={onLiveStatusChange}
          onSessionReplace={(next, currentTranscript, nextPlaybackCtx) => {
            playbackAudioCtxRef.current = nextPlaybackCtx ?? null;
            preAcquiredMicStreamRef.current = null;
            preAcquiredMicErrorRef.current = null;
            setSessionHandoff({
              playbackAudioContext: nextPlaybackCtx ?? null,
              initialMicStream: null,
              initialMicError: null,
              initialTranscript: currentTranscript ?? [],
            });
            setDailyQuota(next.dailyQuota);
            setActiveSession(next);
          }}
          onSessionQueued={(queued) => {
            playbackAudioCtxRef.current = null;
            preAcquiredMicStreamRef.current = null;
            preAcquiredMicErrorRef.current = null;
            setSessionHandoff({
              playbackAudioContext: null,
              initialMicStream: null,
              initialMicError: null,
              initialTranscript: [],
            });
            setActiveSession(null);
            setQueuedState(queued);
            toast.info(`File d’attente Duplex : position #${queued.position}.`);
          }}
          onSessionEnd={(_reason, finalTranscript) => {
            playbackAudioCtxRef.current = null;
            preAcquiredMicStreamRef.current = null;
            preAcquiredMicErrorRef.current = null;
            setSessionHandoff({
              playbackAudioContext: null,
              initialMicStream: null,
              initialMicError: null,
              initialTranscript: [],
            });
            setActiveSession(null);
            if (finalTranscript && finalTranscript.length > 0) {
              setLastRecapTranscript(finalTranscript);
            }
            void refreshDailyQuota();
          }}
        />
      </div>
    );
  }

  const displayedPosition =
    reactiveQueueSnapshot?.myQueuePosition ?? queuedState?.position ?? 1;
  const displayedQueueLength = Math.max(
    displayedPosition,
    reactiveQueueSnapshot?.queueLength ?? queuedState?.queueLength ?? displayedPosition
  );

  return (
    <div
      className={`${
        isCompact
          ? 'rounded-xl border border-[#2F2D28] bg-[#22201D] p-3 space-y-2.5 text-[#F5F2EC]'
          : 'rounded-2xl border border-border bg-card p-4 space-y-3 text-card-foreground'
      } ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Headphones className="w-4 h-4 text-[#FF5218]" />
          <span className="text-xs font-bold">Coach Vocal Live</span>
          <Badge
            variant="secondary"
            className={
              isCompact
                ? 'bg-[#2A2824] text-[#C8C3B9] border border-[#3B3832] text-[10px]'
                : 'text-[10px]'
            }
          >
            {effectiveOptInDuplex && languageSupportsDuplex ? 'Duplex (Opt-in)' : 'Gemini Live 1'}
          </Badge>
          <span
            className={`font-mono text-[10px] font-semibold tabular-nums px-1.5 py-0.5 rounded-md ${
              isQuotaExhausted
                ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                : isCompact
                  ? 'bg-[#161513] text-[#C8C3B9]'
                  : 'bg-muted text-muted-foreground'
            }`}
            title={
              maxSessionMin
                ? `Quota vocal quotidien : ${quotaLimitMin} min / jour · Max ${maxSessionMin} min / session`
                : `Quota vocal quotidien : ${quotaLimitMin} min / jour`
            }
          >
            {formatMinutesSec(quotaRemainingSec)} / {quotaLimitMin}:00
          </span>
        </div>

        {/* Language selector (EN required for Duplex) */}
        <div
          className={
            isCompact
              ? 'inline-flex items-center gap-1 rounded-lg bg-[#161513] border border-[#2F2D28] p-0.5'
              : 'inline-flex items-center gap-1 rounded-lg bg-muted border border-border p-0.5'
          }
        >
          <Globe className="w-3 h-3 mx-1 opacity-60" />
          {(['fr', 'en'] as const).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => setLanguage(lang)}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase transition-colors cursor-pointer ${
                language === lang
                  ? 'bg-[#FF5218] text-white'
                  : isCompact
                    ? 'text-[#9C968B] hover:text-white'
                    : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {lang}
            </button>
          ))}
        </div>
      </div>

      {/* Explicit opt-in switch for gemini-live-duplex-1 (hidden when disabled by admin) */}
      {duplexAllowedByAdmin && (
        <label className="flex items-start justify-between gap-3 cursor-pointer">
          <div className="space-y-0.5">
            <span className="text-xs font-semibold block">
              Activer Gemini Live Duplex (audio/vidéo temps réel)
            </span>
            <span
              className={
                isCompact
                  ? 'text-[11px] text-[#9C968B] block'
                  : 'text-[11px] text-muted-foreground block'
              }
            >
              Mode full-duplex expérimental (anglais recommandé, places limitées avec file d’attente).
            </span>
          </div>
          <Switch
            checked={optInDuplex}
            onCheckedChange={(checked) => setOptInDuplex(Boolean(checked))}
            aria-label="Activer le mode opt-in Gemini Live Duplex"
          />
        </label>
      )}

      {effectiveOptInDuplex && !languageSupportsDuplex && (
        <p
          className={
            isCompact
              ? 'text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5'
              : 'text-[11px] text-amber-800 dark:text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-2'
          }
        >
          Langue FR sélectionnée : bascule automatique vers <strong>gemini-live-1</strong>. Passez en <strong>EN</strong> pour utiliser <strong>gemini-live-duplex-1</strong>.
        </p>
      )}

      {/* Queue status view */}
      {queuedState ? (
        <div
          className={
            isCompact
              ? 'rounded-lg border border-[#FF5218]/35 bg-[#161513] p-2.5 space-y-2'
              : 'rounded-xl border border-[#FF5218]/35 bg-accent/50 p-3 space-y-2.5'
          }
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FF5218]" />
              <span>
                File d’attente Duplex : position{' '}
                <strong className="font-mono">
                  #{displayedPosition}/{displayedQueueLength}
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => void leaveQueue(false)}
              className="text-muted-foreground hover:text-foreground p-1 rounded-md cursor-pointer"
              aria-label="Quitter la file d’attente"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Clock className="w-3 h-3" />
            <span>
              Attente estimée : ~{Math.max(1, Math.ceil(queuedState.estimatedWaitSec / 60))} min
            </span>
          </div>

          {queuedState.canFallbackNow && (
            <Button
              type="button"
              size="sm"
              disabled={requesting}
              onClick={() => void requestSession({ forceFallback: true })}
              className="w-full h-8 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-semibold cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5 mr-1.5" />
              Démarrer tout de suite avec Gemini Live 1
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          <Button
            type="button"
            size="sm"
            disabled={requesting || isQuotaExhausted || isAiPaused || retryCountdownSec > 0}
            onClick={() => void requestSession()}
            className={
              isCompact
                ? 'w-full h-9 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-semibold cursor-pointer disabled:opacity-50'
                : 'h-9 px-4 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-semibold cursor-pointer disabled:opacity-50'
            }
          >
            {requesting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                Vérification d’un slot…
              </>
            ) : isAiPaused ? (
              <>Coach Live temporairement en pause</>
            ) : retryCountdownSec > 0 ? (
              <>
                <Clock className="w-3.5 h-3.5 mr-1.5" />
                Réessaye dans {retryCountdownSec} s
              </>
            ) : isQuotaExhausted ? (
              <>Quota Live épuisé ({quotaLimitMin} min/jour)</>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                {effectiveOptInDuplex && languageSupportsDuplex
                  ? 'Lancer Gemini Live Duplex'
                  : 'Démarrer le Coach Live'}
              </>
            )}
          </Button>
          {isQuotaExhausted && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span>
                Limite de {quotaLimitMin} min/jour atteinte. Revenez demain ou continuez avec le Tuteur IA texte.
              </span>
              {isFreeTier && (
                <Link
                  href="/abonnement"
                  className="inline-flex items-center gap-1 font-bold text-[#FF5218] hover:underline"
                >
                  <Crown className="w-3 h-3" />
                  Passer à Premium
                </Link>
              )}
            </div>
          )}
        </div>
      )}

      {/* Post-session transcript recap so learners never lose what the coach explained */}
      {lastRecapTranscript.length > 0 && (
        <div
          className={
            isCompact
              ? 'rounded-lg border border-[#2F2D28] bg-[#161513] p-2.5 space-y-2'
              : 'rounded-xl border border-border bg-muted/40 p-3 space-y-2'
          }
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold">
              <MessageSquareText className="w-3.5 h-3.5 text-[#FF5218]" />
              Dernière session ({lastRecapTranscript.length} échanges)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyRecap()}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#FF5218] hover:underline cursor-pointer"
              >
                {copiedRecap ? (
                  <>
                    <Check className="w-3 h-3" />
                    Copié
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    Copier
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setLastRecapTranscript([])}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label="Fermer le récapitulatif"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="max-h-28 overflow-y-auto space-y-1">
            {lastRecapTranscript.slice(-4).map((item) => (
              <p
                key={item.id}
                className={
                  isCompact
                    ? 'text-[11px] text-[#C8C3B9] leading-snug'
                    : 'text-xs text-muted-foreground leading-snug'
                }
              >
                <strong
                  className={
                    item.role === 'coach'
                      ? 'text-[#FF5218] mr-1'
                      : 'text-emerald-600 dark:text-emerald-400 mr-1'
                  }
                >
                  {item.role === 'coach' ? 'Coach :' : 'Vous :'}
                </strong>
                {item.text}
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
