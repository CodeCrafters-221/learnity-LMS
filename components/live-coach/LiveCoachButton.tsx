'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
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
  Volume2,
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
import {
  DEFAULT_LIVE_DAILY_QUOTA_SEC,
  LIVE_VOICES,
  isDuplexLanguageSupported,
  type LiveCoachingMode,
  type LiveDailyQuotaSummary,
  type LiveQueueStatusResponse,
  type LiveSessionContext,
  type LiveSessionGranted,
  type LiveSessionQueued,
  type LiveSessionResponse,
  type LiveTranscriptEntry,
  type LiveVoiceName,
} from '@/lib/live/types';
import {
  LiveSessionPanel,
  formatTranscriptAsText,
  type LiveSessionControls,
  type LiveSessionStatusSnapshot,
} from './LiveSessionPanel';

const LIVE_PREFS_STORAGE_KEY = 'learnity_live_coach_prefs_v1';
const LIVE_PREFS_EVENT = 'learnity-live-prefs-change';

function subscribeLivePrefs(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => callback();
  window.addEventListener('storage', handler);
  window.addEventListener(LIVE_PREFS_EVENT, handler);
  return () => {
    window.removeEventListener('storage', handler);
    window.removeEventListener(LIVE_PREFS_EVENT, handler);
  };
}

function getLivePrefsRawSnapshot(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(LIVE_PREFS_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function getLivePrefsServerSnapshot(): string {
  return '';
}

function parseSavedLivePrefs(raw: string): {
  coachingMode?: LiveCoachingMode;
  voiceName?: LiveVoiceName;
} {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as {
      coachingMode?: string;
      voiceName?: string;
    };
    const coachingMode: LiveCoachingMode | undefined =
      parsed.coachingMode === 'socratic' ||
      parsed.coachingMode === 'direct' ||
      parsed.coachingMode === 'oral_exam'
        ? parsed.coachingMode
        : undefined;
    const voiceName: LiveVoiceName | undefined =
      typeof parsed.voiceName === 'string' &&
      (LIVE_VOICES as readonly string[]).includes(parsed.voiceName)
        ? (parsed.voiceName as LiveVoiceName)
        : undefined;
    return { coachingMode, voiceName };
  } catch {
    return {};
  }
}

const COACHING_MODES: Array<{
  id: LiveCoachingMode;
  label: string;
  hint: string;
}> = [
  { id: 'socratic', label: 'Socratique', hint: 'Indices progressifs' },
  { id: 'direct', label: 'Direct', hint: 'Explications claires' },
  { id: 'oral_exam', label: 'Oral', hint: 'Questions d’examen' },
];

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
  const rawSavedPrefs = useSyncExternalStore(
    subscribeLivePrefs,
    getLivePrefsRawSnapshot,
    getLivePrefsServerSnapshot
  );
  const savedPrefs = parseSavedLivePrefs(rawSavedPrefs);
  const defaultCoachingMode: LiveCoachingMode =
    context?.surface === 'prepa' ? 'oral_exam' : 'socratic';
  const coachingMode: LiveCoachingMode = savedPrefs.coachingMode ?? defaultCoachingMode;
  const voiceName: LiveVoiceName = savedPrefs.voiceName ?? 'Aoede';
  const [requesting, setRequesting] = useState<boolean>(false);
  const [activeSession, setActiveSession] = useState<LiveSessionGranted | null>(null);
  const [queuedState, setQueuedState] = useState<LiveSessionQueued | null>(null);
  const [dailyQuota, setDailyQuota] = useState<LiveDailyQuotaSummary | null>(null);
  const [retryCountdownSec, setRetryCountdownSec] = useState<number>(0);
  const [lastRecapTranscript, setLastRecapTranscript] = useState<LiveTranscriptEntry[]>([]);
  const [copiedRecap, setCopiedRecap] = useState<boolean>(false);

  const persistPrefs = useCallback(
    (nextMode: LiveCoachingMode, nextVoice: LiveVoiceName) => {
      try {
        window.localStorage.setItem(
          LIVE_PREFS_STORAGE_KEY,
          JSON.stringify({ coachingMode: nextMode, voiceName: nextVoice })
        );
        window.dispatchEvent(new Event(LIVE_PREFS_EVENT));
      } catch {
        // ignore
      }
    },
    []
  );

  const convexAuth = isConvexAuthConfigured();
  const { isAuthenticated: isConvexAuthenticated } = useConvexAuth();
  const liveAiQuota = useQuery(
    api.aiQuotas.getMyQuotaStatus,
    convexAuth && isConvexAuthenticated ? {} : 'skip'
  ) as MyAiQuotaStatus | null | undefined;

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
  useEffect(() => {
    queuedIdRef.current = queuedState?.queueId ?? null;
  }, [queuedState?.queueId]);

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
      } | null;
      if (data?.dailyQuota) {
        setDailyQuota(data.dailyQuota);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/live/quota', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { dailyQuota?: LiveDailyQuotaSummary } | null) => {
        if (!cancelled && data?.dailyQuota) {
          setDailyQuota(data.dailyQuota);
        }
      })
      .catch(() => {
        // ignore
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const isCompact = variant === 'compact';
  const languageSupportsDuplex = isDuplexLanguageSupported(language);
  const effectiveLimitSec =
    liveAiQuota?.liveAudioLimitSec ??
    dailyQuota?.limitSec ??
    DEFAULT_LIVE_DAILY_QUOTA_SEC;
  const effectiveRemainingSec =
    liveAiQuota !== undefined && liveAiQuota !== null
      ? liveAiQuota.liveAudioRemainingSec
      : (dailyQuota?.remainingSec ?? DEFAULT_LIVE_DAILY_QUOTA_SEC);
  const quotaLimitMin = Math.round(effectiveLimitSec / 60);
  const quotaRemainingSec = effectiveRemainingSec;
  const isAiPaused = Boolean(liveAiQuota?.aiPaused || liveAiQuota?.aiKillSwitch);
  const isFreeTier = liveAiQuota?.tier === 'free';
  const isQuotaExhausted =
    (liveAiQuota !== undefined && liveAiQuota !== null && liveAiQuota.liveAudioRemainingSec <= 0) ||
    (dailyQuota !== null && dailyQuota.remainingSec <= 0);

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
      const params = new URLSearchParams({ queueId });
      if (contextSurface) params.set('surface', contextSurface);
      if (contextTitle) params.set('title', contextTitle);
      params.set('coachingMode', coachingMode);
      params.set('voiceName', voiceName);

      const res = await fetch(`/api/live/queue-status?${params.toString()}`, {
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as LiveQueueStatusResponse | null;
      if (!res.ok || !data) return null;
      return data;
    },
    [coachingMode, contextSurface, contextTitle, voiceName]
  );

  // Instant wakeup when Convex realtime detects promotion to an active Duplex lease
  useEffect(() => {
    if (!activeQueueId || !reactiveQueueSnapshot?.mySessionId) return;
    let cancelled = false;
    void claimOrPollQueue(activeQueueId).then((data) => {
      if (cancelled || !data) return;
      if (data.status === 'granted') {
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
      if (cancelled) return;
      try {
        const data = await claimOrPollQueue(activeQueueId);
        if (cancelled) return;

        if (!data) {
          consecutiveErrors += 1;
          const backoffSec = Math.min(15, basePollIntervalSec * Math.pow(1.5, consecutiveErrors));
          scheduleNext(backoffSec);
          return;
        }

        consecutiveErrors = 0;
        if (data.status === 'granted') {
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
    setRequesting(true);
    try {
      const res = await fetch('/api/live/request-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          optInDuplex: options?.forceFallback ? false : optInDuplex,
          forceFallback: options?.forceFallback === true,
          fallbackReason: options?.forceFallback ? 'user_requested_fallback' : undefined,
          language,
          coachingMode,
          voiceName,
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
        setQueuedState(data);
        setActiveSession(null);
        toast.info(`File d’attente Duplex : position #${data.position}.`);
      } else {
        setQueuedState(null);
        setLastRecapTranscript([]);
        setActiveSession(data);
      }
    } catch {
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
          controlsRef={controlsRef}
          onLiveStatusChange={onLiveStatusChange}
          onSessionReplace={(next) => {
            setDailyQuota(next.dailyQuota);
            setActiveSession(next);
          }}
          onSessionEnd={(_reason, finalTranscript) => {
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
            {optInDuplex && languageSupportsDuplex ? 'Duplex (Opt-in)' : 'Gemini Live 1'}
          </Badge>
          <span
            className={`font-mono text-[10px] font-semibold tabular-nums px-1.5 py-0.5 rounded-md ${
              isQuotaExhausted
                ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                : isCompact
                  ? 'bg-[#161513] text-[#C8C3B9]'
                  : 'bg-muted text-muted-foreground'
            }`}
            title={`Quota vocal quotidien : ${quotaLimitMin} min / jour`}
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

      {/* Coaching style & voice selector */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className={
            isCompact
              ? 'inline-flex items-center gap-1 rounded-lg bg-[#161513] border border-[#2F2D28] p-0.5'
              : 'inline-flex items-center gap-1 rounded-lg bg-muted border border-border p-0.5'
          }
          role="group"
          aria-label="Style de coaching vocal"
        >
          {COACHING_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              title={m.hint}
              onClick={() => {
                persistPrefs(m.id, voiceName);
              }}
              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                coachingMode === m.id
                  ? 'bg-[#FF5218] text-white'
                  : isCompact
                    ? 'text-[#9C968B] hover:text-white'
                    : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-1.5 text-[10px] font-semibold">
          <Volume2 className="w-3 h-3 opacity-70" />
          <span className="sr-only">Voix du coach</span>
          <select
            value={voiceName}
            onChange={(e) => {
              const nextVoice = e.target.value as LiveVoiceName;
              persistPrefs(coachingMode, nextVoice);
            }}
            className={
              isCompact
                ? 'h-6 rounded-md bg-[#161513] border border-[#2F2D28] px-1.5 text-[10px] font-semibold text-[#FAF8F5] cursor-pointer'
                : 'h-6 rounded-md bg-muted border border-border px-1.5 text-[10px] font-semibold text-foreground cursor-pointer'
            }
          >
            {LIVE_VOICES.map((v) => (
              <option key={v} value={v}>
                Voix {v}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Explicit opt-in switch for gemini-live-duplex-1 */}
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

      {optInDuplex && !languageSupportsDuplex && (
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
                {optInDuplex && languageSupportsDuplex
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
