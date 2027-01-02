'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Clock,
  Crown,
  Globe,
  Headphones,
  Loader2,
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
import {
  DEFAULT_LIVE_DAILY_QUOTA_SEC,
  isDuplexLanguageSupported,
  type LiveDailyQuotaSummary,
  type LiveQueueStatusResponse,
  type LiveSessionContext,
  type LiveSessionGranted,
  type LiveSessionQueued,
  type LiveSessionResponse,
} from '@/lib/live/types';
import {
  LiveSessionPanel,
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
  const [queuedState, setQueuedState] = useState<LiveSessionQueued | null>(null);
  const [dailyQuota, setDailyQuota] = useState<LiveDailyQuotaSummary | null>(null);
  const [retryCountdownSec, setRetryCountdownSec] = useState<number>(0);

  const convexAuth = isConvexAuthConfigured();
  const { isAuthenticated: isConvexAuthenticated } = useConvexAuth();
  const liveAiQuota = useQuery(
    api.aiQuotas.getMyQuotaStatus,
    convexAuth && isConvexAuthenticated ? {} : 'skip'
  ) as MyAiQuotaStatus | null | undefined;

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

  // Poll queue status until promoted or cancelled (recursive setTimeout with jitter + backoff;
  // depends on primitives so queue position updates do not tear down/recreate the timer).
  const activeQueueId = queuedState?.queueId ?? null;
  const basePollIntervalSec = Math.max(2, queuedState?.pollIntervalSec ?? 3);

  useEffect(() => {
    if (!activeQueueId) return;
    let cancelled = false;
    let timeoutId: number | null = null;
    let consecutiveErrors = 0;

    const scheduleNext = (delaySec: number) => {
      if (cancelled) return;
      // Add +/-15% jitter so queued clients do not stampede /api/live/queue-status in lockstep
      const jitterFactor = 0.85 + Math.random() * 0.3;
      const delayMs = Math.max(1500, Math.round(delaySec * 1000 * jitterFactor));
      timeoutId = window.setTimeout(() => {
        void poll();
      }, delayMs);
    };

    const poll = async () => {
      if (cancelled) return;
      try {
        const params = new URLSearchParams({ queueId: activeQueueId });
        if (context?.surface) params.set('surface', context.surface);
        if (context?.title) params.set('title', context.title);

        const res = await fetch(`/api/live/queue-status?${params.toString()}`, {
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => null)) as LiveQueueStatusResponse | null;
        if (cancelled) return;

        if (!res.ok || !data) {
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
          scheduleNext(Math.max(2, data.pollIntervalSec || basePollIntervalSec));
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
  }, [activeQueueId, basePollIntervalSec, context?.surface, context?.title]);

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
        setActiveSession(data);
      }
    } catch {
      toast.error('Erreur réseau lors du démarrage du coach Live.');
    } finally {
      setRequesting(false);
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
          onSessionEnd={() => {
            setActiveSession(null);
            void refreshDailyQuota();
          }}
        />
      </div>
    );
  }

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
                  #{queuedState.position}/{queuedState.queueLength}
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
    </div>
  );
}
