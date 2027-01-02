'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  Eye,
  Hand,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  Radio,
  RefreshCw,
  ShieldCheck,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  LiveAudioPlayer,
  createPlaybackAudioContext,
  startMicPcmCapture,
  type LiveAudioCaptureHandle,
} from '@/lib/live/audio-pipeline';
import {
  LIVE_ILLUSTRATOR_FUNCTION_DECLARATIONS,
  parseIllustratorToolCall,
} from '@/lib/live/illustrator-tools';
import {
  flushTurnCompleteGestures,
  getIllustratorBusSnapshot,
  notifyPlaybackClockStateChange,
  publishLiveVoiceState,
  purgeScheduledGestures,
  pushOutputTranscriptChunk,
  recordTargetValidationStatus,
  registerLiveVoiceActions,
  registerPlaybackClock,
  resetTurnTranscript,
  scheduleToolCall,
  setInlinePanelVisible,
} from '@/lib/live/illustrator-bus';
import { validateIllustratorToolTarget } from '@/lib/live/target-validator';
import {
  captureLearnityAnchorMap,
  captureLearnityPageSnapshot,
  createAdaptiveVideoFrameCapturer,
} from '@/lib/live/site-vision';
import {
  LIVE_CONNECT_FALLBACK_TIMEOUT_MS,
  LIVE_MODELS,
  getFallbackReasonLabel,
  type LiveSessionContext,
  type LiveSessionGranted,
  type LiveSessionQueued,
  type LiveSessionResponse,
  type LiveTranscriptEntry,
} from '@/lib/live/types';

export interface LiveSessionControls {
  toggleMic: () => void;
  endSession: () => void;
  sendCodeContext: (params: {
    fileName: string;
    language: string;
    code: string;
    errorMessage?: string;
  }) => void;
}

export type LiveSessionPhase =
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'error';

export interface LiveSessionStatusSnapshot {
  micEnabled: boolean;
  hasMicStream: boolean;
  aiSpeaking: boolean;
  remainingSec: number;
  connected: boolean;
  phase: LiveSessionPhase;
  pttMode: boolean;
  mediaError: string | null;
}

export interface LiveSessionPanelProps {
  session: LiveSessionGranted;
  context?: LiveSessionContext;
  variant?: 'default' | 'compact';
  playbackAudioContext?: AudioContext | null;
  initialMicStream?: MediaStream | null;
  initialMicError?: string | null;
  initialTranscript?: LiveTranscriptEntry[];
  onSessionReplace: (
    next: LiveSessionGranted,
    transcript?: LiveTranscriptEntry[],
    playbackCtx?: AudioContext | null
  ) => void;
  onSessionQueued?: (queued: LiveSessionQueued) => void;
  onSessionEnd: (reason?: string, transcript?: LiveTranscriptEntry[]) => void;
  onRequestCodeContext?: () => void;
  controlsRef?: React.MutableRefObject<LiveSessionControls | null>;
  onLiveStatusChange?: (status: LiveSessionStatusSnapshot | null) => void;
}

type ConnectionState =
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'local_preview'
  | 'error';
type HeartbeatState = 'ok' | 'syncing' | 'warn';
type VideoSourceMode = 'none' | 'screen' | 'camera';

interface LiveSessionHandle {
  close?: () => void;
  sendRealtimeInput?: (params: {
    audio?: { data: string; mimeType: string };
    video?: { data: string; mimeType: string };
    text?: string;
    audioStreamEnd?: boolean;
  }) => void;
  sendClientContent?: (params: {
    turns?: Array<{ role: string; parts: Array<{ text: string }> }>;
    turnComplete?: boolean;
  }) => void;
  sendToolResponse?: (params: {
    functionResponses: Array<{
      id?: string;
      name?: string;
      response: Record<string, unknown>;
      scheduling?: unknown;
    }>;
  }) => void;
}

function formatCountdown(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const GEMINI_CONTROL_TOKEN_RE = /<ctrl\d+>|<\/?(?:noise|silence|inaudible|eos|bos)>/gi;

function sanitizeLiveTranscriptChunk(raw: string): {
  clean: string;
  controlTokenCount: number;
} {
  const matches = raw.match(GEMINI_CONTROL_TOKEN_RE);
  const controlTokenCount = matches ? matches.length : 0;
  const clean = raw
    .replace(GEMINI_CONTROL_TOKEN_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { clean, controlTokenCount };
}

export function formatTranscriptAsText(entries: LiveTranscriptEntry[]): string {
  return entries
    .map((entry) => {
      const label = entry.role === 'user' ? 'Apprenant' : 'Coach Live IA';
      const time = new Date(entry.timestamp).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      });
      return `[${time}] ${label} : ${entry.text}`;
    })
    .join('\n');
}

export function LiveSessionPanel({
  session,
  context,
  variant = 'default',
  playbackAudioContext,
  initialMicStream,
  initialMicError,
  initialTranscript,
  onSessionReplace,
  onSessionQueued,
  onSessionEnd,
  onRequestCodeContext,
  controlsRef,
  onLiveStatusChange,
}: LiveSessionPanelProps) {
  const [remainingSec, setRemainingSec] = useState<number>(() =>
    Math.max(
      0,
      Math.min(
        session.maxDurationSec,
        Math.ceil((session.sessionExpiresAt - Date.now()) / 1000)
      )
    )
  );
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [heartbeatState, setHeartbeatState] = useState<HeartbeatState>('ok');
  const [lastHeartbeatTime, setLastHeartbeatTime] = useState<string>('');
  const [micEnabled, setMicEnabled] = useState<boolean>(true);
  const [pttMode, setPttMode] = useState<boolean>(false);
  const [pttActive, setPttActive] = useState<boolean>(false);
  const [speakerMuted, setSpeakerMuted] = useState<boolean>(false);
  const [audioSuspended, setAudioSuspended] = useState<boolean>(false);
  const [hasMicStream, setHasMicStream] = useState<boolean>(false);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [aiSpeaking, setAiSpeaking] = useState<boolean>(false);
  const [aiThinking, setAiThinking] = useState<boolean>(false);
  const [videoMode, setVideoMode] = useState<VideoSourceMode>('none');
  const supportsScreenShare = useSyncExternalStore(
    () => () => {},
    () =>
      typeof navigator !== 'undefined' &&
      typeof navigator.mediaDevices?.getDisplayMedia === 'function',
    () => false
  );
  const [mediaError, setMediaError] = useState<string | null>(initialMicError ?? null);
  const [statusMessage, setStatusMessage] = useState<string>('Initialisation audio…');
  const [reconnecting, setReconnecting] = useState<boolean>(false);
  const [transcript, setTranscript] = useState<LiveTranscriptEntry[]>(
    () => initialTranscript ?? []
  );
  const [showTranscript, setShowTranscript] = useState<boolean>(true);
  const [copiedTranscript, setCopiedTranscript] = useState<boolean>(false);

  const releasedRef = useRef<boolean>(false);
  const fallbackAttemptedRef = useRef<boolean>(false);
  const autoReconnectAttemptedRef = useRef<boolean>(false);
  const micMutedRef = useRef<boolean>(false);
  const pttModeRef = useRef<boolean>(false);
  const pttActiveRef = useRef<boolean>(false);
  const aiSpeakingRef = useRef<boolean>(false);
  const remainingSecRef = useRef<number>(remainingSec);
  const transcriptRef = useRef<LiveTranscriptEntry[]>(initialTranscript ?? []);
  const usageMetadataRef = useRef<unknown>(null);
  const turnBoundaryRef = useRef<boolean>(false);
  const ctrlCollapseCountRef = useRef<number>(0);
  const ctrlRecoveriesRef = useRef<number>(0);
  const contextRef = useRef<LiveSessionContext | undefined>(context);
  const playbackAudioContextRef = useRef<AudioContext | null | undefined>(playbackAudioContext);
  const initialMicStreamRef = useRef<MediaStream | null | undefined>(initialMicStream);
  const initialMicErrorRef = useRef<string | null | undefined>(initialMicError);
  const onSessionReplaceRef = useRef(onSessionReplace);
  const onSessionQueuedRef = useRef(onSessionQueued);
  const onSessionEndRef = useRef(onSessionEnd);
  const micStreamRef = useRef<MediaStream | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const panelContainerRef = useRef<HTMLDivElement | null>(null);
  const transcriptScrollRef = useRef<HTMLDivElement | null>(null);
  const audioCaptureRef = useRef<LiveAudioCaptureHandle | null>(null);
  const audioPlayerRef = useRef<LiveAudioPlayer | null>(null);
  const liveClientSessionRef = useRef<LiveSessionHandle | null>(null);

  useEffect(() => {
    aiSpeakingRef.current = aiSpeaking;
  }, [aiSpeaking]);

  const isDuplex = session.model === LIVE_MODELS.DUPLEX;
  const fallbackNote = getFallbackReasonLabel(session.fallbackReason);

  const appendTranscriptFragment = useCallback(
    (role: 'user' | 'coach', fragment: string) => {
      const cleaned = fragment.trim();
      if (!cleaned) return;
      setTranscript((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.role === role && !turnBoundaryRef.current) {
          const needsSpace =
            last.text.length > 0 &&
            !/[\s(\['’]$/.test(last.text) &&
            !/^[.,!?;:)\]]/.test(cleaned);
          const mergedText = `${last.text}${needsSpace ? ' ' : ''}${cleaned}`.trim();
          const next = [...prev.slice(0, -1), { ...last, text: mergedText }];
          transcriptRef.current = next;
          return next;
        }
        turnBoundaryRef.current = false;
        const entry: LiveTranscriptEntry = {
          id: `${role}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          role,
          text: cleaned,
          timestamp: Date.now(),
        };
        const next = [...prev, entry].slice(-80);
        transcriptRef.current = next;
        return next;
      });
    },
    []
  );

  useEffect(() => {
    if (showTranscript && transcriptScrollRef.current) {
      transcriptScrollRef.current.scrollTop = transcriptScrollRef.current.scrollHeight;
    }
  }, [transcript, showTranscript]);

  const stopVideoStream = useCallback(() => {
    if (videoStreamRef.current) {
      for (const track of videoStreamRef.current.getTracks()) {
        track.stop();
      }
      videoStreamRef.current = null;
    }
    if (videoPreviewRef.current) {
      videoPreviewRef.current.srcObject = null;
    }
    setVideoMode('none');
  }, []);

  const stopMediaAndSocket = useCallback(() => {
    if (audioCaptureRef.current) {
      audioCaptureRef.current.stop();
      audioCaptureRef.current = null;
    }
    if (audioPlayerRef.current) {
      audioPlayerRef.current.close();
      audioPlayerRef.current = null;
    }
    if (liveClientSessionRef.current) {
      try {
        liveClientSessionRef.current.close?.();
      } catch {
        // ignore close errors
      }
      liveClientSessionRef.current = null;
    }
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }
    if (videoStreamRef.current) {
      for (const track of videoStreamRef.current.getTracks()) {
        track.stop();
      }
      videoStreamRef.current = null;
    }
    if (videoPreviewRef.current) {
      videoPreviewRef.current.srcObject = null;
    }
    setHasMicStream(false);
    setMicLevel(0);
    setAiSpeaking(false);
    setAiThinking(false);
    setAudioSuspended(false);
    setVideoMode('none');
  }, []);

  const releaseOnServer = useCallback(
    async (reason: string, useBeacon = false) => {
      if (releasedRef.current) return;
      releasedRef.current = true;

      const payload = JSON.stringify({
        sessionId: session.sessionId,
        reason,
      });

      if (
        useBeacon &&
        typeof navigator !== 'undefined' &&
        typeof navigator.sendBeacon === 'function'
      ) {
        const blob = new Blob([payload], { type: 'application/json' });
        navigator.sendBeacon('/api/live/release', blob);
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
        // Server-side TTL/heartbeat will still reclaim the slot automatically.
      }
    },
    [session.sessionId]
  );

  const handleEndSession = useCallback(
    async (reason = 'user_ended', silent = false) => {
      stopMediaAndSocket();
      await releaseOnServer(reason, false);
      if (!silent) {
        toast.info(
          reason === 'max_duration_reached'
            ? 'Temps maximum atteint : session Live terminée automatiquement.'
            : reason === 'lease_expired'
              ? 'Session Live expirée ou quota quotidien atteint.'
              : 'Session Live terminée.'
        );
      }
      onSessionEndRef.current(reason, transcriptRef.current);
    },
    [releaseOnServer, stopMediaAndSocket]
  );

  const triggerSilentFallbackToLive1 = useCallback(
    async (reason: 'duplex_connect_timeout' | 'duplex_connect_error') => {
      if (fallbackAttemptedRef.current || !isDuplex) return;
      fallbackAttemptedRef.current = true;

      stopMediaAndSocket();
      await releaseOnServer(reason, false);

      try {
        const res = await fetch('/api/live/request-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            optInDuplex: false,
            forceFallback: true,
            fallbackReason: reason,
            language: session.language,
            context: contextRef.current,
          }),
        });
        const data = (await res.json().catch(() => null)) as LiveSessionGranted | null;
        if (res.ok && data && data.status === 'granted') {
          onSessionReplaceRef.current(data, transcriptRef.current);
          return;
        }
      } catch {
        // fall through to error state
      }

      setConnectionState('error');
      setStatusMessage('Impossible de basculer vers Gemini Live 1.');
    },
    [
      isDuplex,
      releaseOnServer,
      session.language,
      stopMediaAndSocket,
    ]
  );

  const handleReconnect = useCallback(async () => {
    if (reconnecting) return;
    // Synchronously unlock a fresh playback AudioContext if triggered by a user click
    const freshCtx = createPlaybackAudioContext();
    setReconnecting(true);
    setConnectionState('connecting');
    setStatusMessage('Reconnexion au Coach Live en cours…');

    // Do NOT release the valid server lease before reconnecting:
    // POST /api/live/request-session is idempotent for active Duplex leases (C4).
    stopMediaAndSocket();

    try {
      const res = await fetch('/api/live/request-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          optInDuplex: isDuplex,
          forceFallback: !isDuplex,
          language: session.language,
          context: contextRef.current,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | (LiveSessionResponse & { error?: string })
        | null;

      if (res.ok && data && data.status === 'granted') {
        playbackAudioContextRef.current = freshCtx;
        onSessionReplaceRef.current(data, transcriptRef.current, freshCtx);
        return;
      }
      if (res.ok && data && data.status === 'queued') {
        if (freshCtx && freshCtx.state !== 'closed') {
          void freshCtx.close().catch(() => {});
        }
        releasedRef.current = true;
        if (onSessionQueuedRef.current) {
          onSessionQueuedRef.current(data);
          return;
        }
        setConnectionState('disconnected');
        setStatusMessage(
          `Slot Duplex occupé : vous êtes en file d’attente (position #${data.position}).`
        );
        return;
      }

      if (freshCtx && freshCtx.state !== 'closed') {
        void freshCtx.close().catch(() => {});
      }
      setConnectionState('error');
      setStatusMessage(
        data?.error ??
          'Reconnexion refusée (quota atteint ou slot indisponible). Relancez une session.'
      );
    } catch {
      if (freshCtx && freshCtx.state !== 'closed') {
        void freshCtx.close().catch(() => {});
      }
      setConnectionState('disconnected');
      setStatusMessage('Erreur réseau lors de la reconnexion. Réessayez.');
    } finally {
      setReconnecting(false);
    }
  }, [
    isDuplex,
    reconnecting,
    session.language,
    stopMediaAndSocket,
  ]);

  const handleEndSessionRef = useRef(handleEndSession);
  const triggerSilentFallbackRef = useRef(triggerSilentFallbackToLive1);
  const handleReconnectRef = useRef(handleReconnect);

  useEffect(() => {
    contextRef.current = context;
    onSessionReplaceRef.current = onSessionReplace;
    onSessionQueuedRef.current = onSessionQueued;
    onSessionEndRef.current = onSessionEnd;
    handleEndSessionRef.current = handleEndSession;
    triggerSilentFallbackRef.current = triggerSilentFallbackToLive1;
    handleReconnectRef.current = handleReconnect;
  }, [
    context,
    handleEndSession,
    handleReconnect,
    onSessionEnd,
    onSessionQueued,
    onSessionReplace,
    triggerSilentFallbackToLive1,
  ]);

  useEffect(() => {
    remainingSecRef.current = remainingSec;
  }, [remainingSec]);

  useEffect(() => {
    releasedRef.current = false;
    fallbackAttemptedRef.current = false;
    autoReconnectAttemptedRef.current = false;
    ctrlCollapseCountRef.current = 0;
    ctrlRecoveriesRef.current = 0;
  }, [session.sessionId]);

  // Synchronize effective mute state (normal mic toggle OR Push-to-Talk)
  const syncEffectiveMicState = useCallback(
    (nextMicEnabled: boolean, nextPttMode: boolean, nextPttActive: boolean) => {
      const effectiveOpen = nextPttMode ? nextPttActive : nextMicEnabled;
      micMutedRef.current = !effectiveOpen;
      pttModeRef.current = nextPttMode;
      pttActiveRef.current = nextPttActive;
      const stream = micStreamRef.current;
      if (stream) {
        for (const track of stream.getAudioTracks()) {
          track.enabled = effectiveOpen;
        }
      }
    },
    []
  );

  useEffect(() => {
    syncEffectiveMicState(micEnabled, pttMode, pttActive);
  }, [micEnabled, pttMode, pttActive, syncEffectiveMicState]);

  // Spacebar Push-to-Talk shortcut (ignored when focus is inside inputs/editors)
  useEffect(() => {
    if (!pttMode || !hasMicStream) return;

    const isEditableElement = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (target.isContentEditable) return true;
      if (target.closest('.monaco-editor')) return true;
      return false;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || isEditableElement(event.target)) {
        return;
      }
      event.preventDefault();
      if (!pttActiveRef.current) {
        syncEffectiveMicState(micEnabled, true, true);
        setPttActive(true);
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || !pttActiveRef.current) return;
      event.preventDefault();
      syncEffectiveMicState(micEnabled, true, false);
      setPttActive(false);
      setAiThinking(true);
      liveClientSessionRef.current?.sendRealtimeInput?.({ audioStreamEnd: true });
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [hasMicStream, micEnabled, pttMode, syncEffectiveMicState]);

  // 1. Page unload / tab close & real unmount protection via navigator.sendBeacon
  useEffect(() => {
    const pendingUnmountRelease = window as unknown as {
      __learnityLiveUnmountTimers?: Map<string, number>;
    };
    if (!pendingUnmountRelease.__learnityLiveUnmountTimers) {
      pendingUnmountRelease.__learnityLiveUnmountTimers = new Map();
    }
    const existingTimer = pendingUnmountRelease.__learnityLiveUnmountTimers.get(
      session.sessionId
    );
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      pendingUnmountRelease.__learnityLiveUnmountTimers.delete(session.sessionId);
    }

    const onPageHide = () => {
      stopMediaAndSocket();
      void releaseOnServer('pagehide', true);
    };

    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
      stopMediaAndSocket();
      if (!releasedRef.current) {
        // 0ms macrotask cancels synchronously on React StrictMode remount while avoiding
        // the 150ms race window with rapid re-open / requestDuplexSlot idempotency (M2).
        const timerId = window.setTimeout(() => {
          pendingUnmountRelease.__learnityLiveUnmountTimers?.delete(session.sessionId);
          void releaseOnServer('unmount', true);
        }, 0);
        pendingUnmountRelease.__learnityLiveUnmountTimers?.set(session.sessionId, timerId);
      }
    };
  }, [releaseOnServer, session.sessionId, stopMediaAndSocket]);

  // 2. Strict countdown timer with automatic cutoff at maxDurationSec
  useEffect(() => {
    const interval = window.setInterval(() => {
      const next = Math.max(0, Math.ceil((session.sessionExpiresAt - Date.now()) / 1000));
      setRemainingSec(next);
      if (next <= 0) {
        window.clearInterval(interval);
        void handleEndSessionRef.current('max_duration_reached');
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [session.sessionExpiresAt]);

  // 3. Periodic heartbeat every heartbeatIntervalSec (30s)
  useEffect(() => {
    const intervalMs = Math.max(10, session.heartbeatIntervalSec) * 1000;
    const sendPing = async () => {
      if (releasedRef.current) return;
      setHeartbeatState('syncing');
      try {
        const res = await fetch('/api/live/heartbeat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: session.sessionId }),
        });
        if (!res.ok) {
          if (res.status === 410 || res.status === 403) {
            setHeartbeatState('warn');
            void handleEndSessionRef.current('lease_expired');
            return;
          }
          setHeartbeatState('warn');
          return;
        }
        const data = (await res.json().catch(() => null)) as {
          remainingSec?: number;
        } | null;
        if (typeof data?.remainingSec === 'number') {
          setRemainingSec((prev) => Math.min(prev, data.remainingSec!));
        }
        setHeartbeatState('ok');
        setLastHeartbeatTime(
          new Date().toLocaleTimeString('fr-FR', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
      } catch {
        setHeartbeatState('warn');
      }
    };

    const timer = window.setInterval(() => {
      void sendPing();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [session.heartbeatIntervalSec, session.sessionId]);

  // 4. Acquire microphone + wire real-time PCM 16kHz input (AudioWorklet) & PCM 24kHz speaker playback
  useEffect(() => {
    let cancelled = false;
    const abortController = new AbortController();
    const unregisterClock = registerPlaybackClock(
      () => audioPlayerRef.current?.getPlaybackClock() ?? null
    );

    const connectLive = async () => {
      setConnectionState('connecting');
      setMediaError(initialMicErrorRef.current ?? null);
      setStatusMessage(
        isDuplex ? 'Connexion à Gemini Live Duplex…' : 'Connexion à Gemini Live 1…'
      );

      // Close any prior playback AudioContext before attaching a new one (M2)
      if (audioPlayerRef.current) {
        audioPlayerRef.current.close();
        audioPlayerRef.current = null;
      }

      // Reuse the playback AudioContext unlocked synchronously in the user click gesture (C1)
      const sharedPlaybackCtx = playbackAudioContextRef.current ?? null;
      playbackAudioContextRef.current = null;
      const player = new LiveAudioPlayer({
        audioContext: sharedPlaybackCtx,
        onSpeakingChange: (speaking) => {
          if (!cancelled) {
            setAiSpeaking(speaking);
            if (speaking) setAiThinking(false);
          }
        },
        onSuspendedChange: (suspended) => {
          if (!cancelled) setAudioSuspended(suspended);
          if (!suspended) {
            notifyPlaybackClockStateChange();
          }
        },
        onInterrupt: (interruptedEpoch) => {
          purgeScheduledGestures({ isBargeIn: true, turnEpoch: interruptedEpoch });
        },
        onTurnAudioFinished: (completedEpoch) => {
          flushTurnCompleteGestures(completedEpoch);
        },
      });
      player.setMuted(speakerMuted);
      audioPlayerRef.current = player;
      await player.unlock();
      if (cancelled) {
        player.close();
        if (audioPlayerRef.current === player) audioPlayerRef.current = null;
        return;
      }

      // Step A: Adopt pre-acquired mic stream from click gesture (M3) or request getUserMedia
      let stream: MediaStream | null = null;
      const preAcquired = initialMicStreamRef.current;
      initialMicStreamRef.current = null;
      const preAcquiredErr = initialMicErrorRef.current;
      initialMicErrorRef.current = null;

      if (preAcquired && preAcquired.getAudioTracks().some((t) => t.readyState === 'live')) {
        stream = preAcquired;
        micStreamRef.current = stream;
        setHasMicStream(true);
        setMicEnabled(true);
      } else if (preAcquiredErr) {
        setMediaError(preAcquiredErr);
        setMicEnabled(false);
      } else if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
            video: false,
          });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            player.close();
            if (audioPlayerRef.current === player) audioPlayerRef.current = null;
            return;
          }
          micStreamRef.current = stream;
          setHasMicStream(true);
          setMicEnabled(true);
        } catch (err) {
          if (cancelled) {
            player.close();
            if (audioPlayerRef.current === player) audioPlayerRef.current = null;
            return;
          }
          const name = err instanceof DOMException ? err.name : '';
          if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
            setMediaError(
              'Permission micro refusée. Autorisez le microphone dans votre navigateur pour parler en direct.'
            );
          } else if (name === 'NotFoundError') {
            setMediaError('Aucun microphone détecté sur cet appareil.');
          } else {
            setMediaError('Impossible d’accéder au microphone.');
          }
          setMicEnabled(false);
        }
      }

      // Y5: Detect silent OS/Bluetooth microphone disconnection
      if (stream) {
        for (const audioTrack of stream.getAudioTracks()) {
          audioTrack.onended = () => {
            if (cancelled || releasedRef.current) return;
            setHasMicStream(false);
            setMicEnabled(false);
            setMicLevel(0);
            setMediaError(
              'Microphone déconnecté (casque ou appareil débranché). Vérifiez votre micro puis reconnectez.'
            );
            toast.error('Microphone déconnecté.');
          };
        }
      }

      if (cancelled) {
        stream?.getTracks().forEach((t) => t.stop());
        player.close();
        if (audioPlayerRef.current === player) audioPlayerRef.current = null;
        return;
      }

      // Step B: Connect via ephemeral token (never GEMINI_API_KEY; M1: never burn quota in fake preview)
      if (!session.ephemeralToken) {
        stream?.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
        player.close();
        if (audioPlayerRef.current === player) audioPlayerRef.current = null;
        setConnectionState('error');
        setStatusMessage(
          session.ephemeralTokenUnavailableReason ??
            'Aucun jeton éphémère Gemini Live disponible. Réessayez plus tard.'
        );
        return;
      }

      try {
        const {
          EndSensitivity,
          FunctionResponseScheduling,
          GoogleGenAI,
          Modality,
          StartSensitivity,
        } = await import('@google/genai');
        if (cancelled) {
          stream?.getTracks().forEach((t) => t.stop());
          player.close();
          if (audioPlayerRef.current === player) audioPlayerRef.current = null;
          return;
        }

        const ai = new GoogleGenAI({
          apiKey: session.ephemeralToken,
          httpOptions: { apiVersion: session.apiVersion },
        });

        let timeoutId: number | undefined;
        let timedOut = false;
        const connectPromise = ai.live.connect({
          model: session.upstreamModel || session.model,
          config: {
            responseModalities: [Modality.AUDIO],
            temperature: 0.6,
            ...(session.voiceName
              ? {
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: {
                        voiceName: session.voiceName,
                      },
                    },
                  },
                }
              : {}),
            realtimeInputConfig: {
              automaticActivityDetection: {
                startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_LOW,
                endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
                prefixPaddingMs: 120,
                silenceDurationMs: 700,
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            contextWindowCompression: {
              slidingWindow: {},
            },
            tools: [{ functionDeclarations: LIVE_ILLUSTRATOR_FUNCTION_DECLARATIONS }],
          },
          callbacks: {
            onopen: () => {
              if (!cancelled) {
                autoReconnectAttemptedRef.current = false;
                setConnectionState('connected');
                setStatusMessage(
                  isDuplex
                    ? 'Full-duplex actif : parlez librement ou partagez l’écran du site.'
                    : 'Gemini Live 1 connecté : parlez ou partagez la page du site.'
                );
              }
            },
            onmessage: (msg) => {
              if (cancelled) return;

              // Track usageMetadata without dropping messages that have no serverContent (#5)
              if (msg.usageMetadata) {
                usageMetadataRef.current = msg.usageMetadata;
              }

              // Handle Gemini Live goAway signal with graceful reconnect (#5)
              if (msg.goAway) {
                setStatusMessage(
                  'Rotation serveur Gemini détectée — reconnexion transparente…'
                );
                if (
                  !releasedRef.current &&
                  remainingSecRef.current > 15 &&
                  !autoReconnectAttemptedRef.current
                ) {
                  autoReconnectAttemptedRef.current = true;
                  void handleReconnectRef.current();
                }
              }

              const serverContent = msg.serverContent;

              // Full-duplex barge-in: process interruption BEFORE toolCall so stale
              // gestures from the interrupted turn are purged and never scheduled.
              const wasInterrupted = Boolean(serverContent?.interrupted);
              if (wasInterrupted) {
                audioPlayerRef.current?.interrupt();
                resetTurnTranscript(audioPlayerRef.current?.getTurnEpoch());
                setAiThinking(false);
                turnBoundaryRef.current = true;
              }

              // Purge cancelled gestures on barge-in / toolCallCancellation (J2/J3)
              const cancelledIds = msg.toolCallCancellation?.ids;
              if (cancelledIds && cancelledIds.length > 0) {
                purgeScheduledGestures(cancelledIds);
              }

              // Handle NON_BLOCKING Illustrator tool calls with closed-loop target validation
              const functionCalls = msg.toolCall?.functionCalls;
              if (functionCalls && functionCalls.length > 0) {
                const currentTurnEpoch = audioPlayerRef.current?.getTurnEpoch();
                const busSnap = getIllustratorBusSnapshot();
                const activeCodeFile =
                  busSnap.monacoHighlight && !busSnap.monacoHighlight.fileMismatch
                    ? (busSnap.monacoHighlight.filePath ?? null)
                    : null;

                const functionResponses = functionCalls.map((call) => {
                  if (wasInterrupted) {
                    return {
                      id: call.id,
                      name: call.name,
                      response: { output: { ok: false, error: 'interrupted' } },
                      scheduling: FunctionResponseScheduling.SILENT,
                    };
                  }
                  const parsed = parseIllustratorToolCall(call.name, call.args);
                  if (!parsed) {
                    return {
                      id: call.id,
                      name: call.name,
                      response: { output: { ok: false, error: 'invalid_tool_args' } },
                      scheduling: FunctionResponseScheduling.SILENT,
                    };
                  }

                  const validation = validateIllustratorToolTarget(parsed, {
                    activeCodeFile,
                  });
                  recordTargetValidationStatus(
                    validation.ok
                      ? (validation.resolved ?? 'ok')
                      : (validation.reason ?? 'error')
                  );

                  if (!validation.ok) {
                    // Skip broken anchor gestures; allow file_not_open to surface mismatch pill
                    if (validation.reason !== 'anchor_not_found') {
                      scheduleToolCall({
                        id: call.id,
                        name: call.name,
                        args: call.args,
                        turnEpoch: currentTurnEpoch,
                      });
                    }
                    return {
                      id: call.id,
                      name: call.name,
                      response: {
                        output: {
                          ok: false,
                          ...(validation.reason ? { reason: validation.reason } : {}),
                          ...(validation.visibleAnchors
                            ? { visibleAnchors: validation.visibleAnchors }
                            : {}),
                          ...(validation.activeFile
                            ? { activeFile: validation.activeFile }
                            : {}),
                        },
                      },
                      scheduling: FunctionResponseScheduling.WHEN_IDLE,
                    };
                  }

                  scheduleToolCall({
                    id: call.id,
                    name: call.name,
                    args: call.args,
                    turnEpoch: currentTurnEpoch,
                  });
                  return {
                    id: call.id,
                    name: call.name,
                    response: {
                      output: {
                        ok: true,
                        ...(validation.resolved ? { resolved: validation.resolved } : {}),
                        ...(validation.activeFile ? { activeFile: validation.activeFile } : {}),
                      },
                    },
                    scheduling: FunctionResponseScheduling.SILENT,
                  };
                });
                liveClientSessionRef.current?.sendToolResponse?.({ functionResponses });
              }

              if (!serverContent) return;

              // Play incoming PCM audio chunks from Gemini Live
              const parts = serverContent.modelTurn?.parts ?? [];
              for (const part of parts) {
                const inlineData = part.inlineData;
                if (
                  inlineData?.data &&
                  inlineData.mimeType?.toLowerCase().startsWith('audio/pcm')
                ) {
                  setAiThinking(false);
                  audioPlayerRef.current?.enqueuePcm(inlineData.data, inlineData.mimeType);
                }
              }

              // Capture bidirectional live transcripts (learner + coach),
              // stripping leaked Gemini native-audio control tokens (e.g. <ctrl46>).
              const rawInText = serverContent.inputTranscription?.text;
              if (rawInText) {
                const { clean: inText } = sanitizeLiveTranscriptChunk(rawInText);
                if (inText) {
                  appendTranscriptFragment('user', inText);
                  if (!aiSpeakingRef.current) {
                    setAiThinking(true);
                  }
                }
              }

              const rawOutText = serverContent.outputTranscription?.text;
              if (rawOutText) {
                const { clean: outText, controlTokenCount } =
                  sanitizeLiveTranscriptChunk(rawOutText);
                if (outText) {
                  ctrlCollapseCountRef.current = 0;
                  appendTranscriptFragment('coach', outText);
                  pushOutputTranscriptChunk(outText, audioPlayerRef.current?.getTurnEpoch());
                } else if (controlTokenCount > 0) {
                  ctrlCollapseCountRef.current += controlTokenCount;
                  // Detect Gemini native-audio <ctrl46> token-collapse loop and recover cleanly
                  if (ctrlCollapseCountRef.current >= 6) {
                    ctrlCollapseCountRef.current = 0;
                    ctrlRecoveriesRef.current += 1;
                    console.warn(
                      '[live] Detected Gemini <ctrl> token collapse loop; resetting turn/session'
                    );
                    if (
                      ctrlRecoveriesRef.current >= 2 &&
                      !releasedRef.current &&
                      remainingSecRef.current > 15 &&
                      !autoReconnectAttemptedRef.current
                    ) {
                      autoReconnectAttemptedRef.current = true;
                      setStatusMessage('Flux vocal instable détecté — reconnexion automatique…');
                      void handleReconnectRef.current();
                      return;
                    }
                  }
                }
              }

              if (serverContent.turnComplete) {
                ctrlCollapseCountRef.current = 0;
                setAiThinking(false);
                turnBoundaryRef.current = true;
                const completedEpoch = audioPlayerRef.current?.getTurnEpoch();
                flushTurnCompleteGestures(completedEpoch);
                audioPlayerRef.current?.markTurnComplete();
              }
            },
            onerror: () => {
              if (!cancelled && isDuplex) {
                void triggerSilentFallbackRef.current('duplex_connect_error');
              } else if (!cancelled) {
                setAiThinking(false);
                setConnectionState('error');
                setStatusMessage(
                  'Erreur de connexion Gemini Live (vérifiez le modèle ou réessayez).'
                );
              }
            },
            onclose: () => {
              if (cancelled || releasedRef.current) return;
              liveClientSessionRef.current = null;
              audioPlayerRef.current?.interrupt();
              setAiSpeaking(false);
              setAiThinking(false);

              if (remainingSecRef.current > 15 && !autoReconnectAttemptedRef.current) {
                autoReconnectAttemptedRef.current = true;
                setConnectionState('connecting');
                setStatusMessage('Connexion interrompue — tentative de reconnexion…');
                void handleReconnectRef.current();
                return;
              }

              setConnectionState('disconnected');
              setStatusMessage(
                'Connexion Live interrompue. Cliquez sur Reconnecter pour reprendre.'
              );
            },
          },
        });

        // M2: Ensure any late-resolving WebSocket after timeout or unmount is closed cleanly
        void connectPromise
          .then((lateSession) => {
            if (cancelled || timedOut) {
              try {
                (lateSession as LiveSessionHandle).close?.();
              } catch {
                // ignore
              }
            }
          })
          .catch(() => {});

        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = window.setTimeout(() => {
            timedOut = true;
            reject(new Error('CONNECT_TIMEOUT'));
          }, LIVE_CONNECT_FALLBACK_TIMEOUT_MS);
        });

        const liveSession = (await Promise.race([
          connectPromise,
          timeoutPromise,
        ])) as LiveSessionHandle;
        if (timeoutId !== undefined) window.clearTimeout(timeoutId);

        if (cancelled) {
          liveSession.close?.();
          stream?.getTracks().forEach((t) => t.stop());
          player.close();
          if (audioPlayerRef.current === player) audioPlayerRef.current = null;
          return;
        }

        liveClientSessionRef.current = liveSession;
        setConnectionState('connected');
        setStatusMessage(
          isDuplex
            ? 'Full-duplex actif : parlez librement ou partagez l’écran du site.'
            : 'Gemini Live 1 connecté : parlez ou partagez la page du site.'
        );

        // Send initial Learnity page context (P1-8: resume smoothly without re-greeting on reconnect)
        const pageSnapshot = captureLearnityPageSnapshot();
        const priorTranscript = transcriptRef.current;
        if (priorTranscript.length > 0) {
          const recentSummary = priorTranscript
            .slice(-4)
            .map((entry) => {
              const speaker = entry.role === 'user' ? 'Apprenant' : 'Coach';
              const snippet =
                entry.text.length > 220 ? `${entry.text.slice(0, 219)}…` : entry.text;
              return `- ${speaker} : ${snippet}`;
            })
            .join('\n');
          const reconnectPrompt = [
            '[Reconnexion de la session Live — reprise sans re-saluer]',
            `Derniers échanges :\n${recentSummary}`,
            pageSnapshot ? `[Contexte actuel de la page Learnity LMS]\n${pageSnapshot}` : '',
            "Continue la conversation naturellement sans resaluer l'apprenant.",
          ]
            .filter(Boolean)
            .join('\n\n');
          liveSession.sendClientContent?.({
            turns: [
              {
                role: 'user',
                parts: [{ text: reconnectPrompt }],
              },
            ],
            turnComplete: false,
          });
        } else if (pageSnapshot) {
          setAiThinking(true);
          liveSession.sendClientContent?.({
            turns: [
              {
                role: 'user',
                parts: [
                  {
                    text: `[Contexte actuel de la page Learnity LMS]\n${pageSnapshot}\n\nSalue brièvement l'apprenant à l'oral et confirme que tu vois bien cette page.`,
                  },
                ],
              },
            ],
            turnComplete: true,
          });
        }

        // Start streaming microphone PCM 16kHz chunks to Gemini Live via AudioWorklet
        if (stream) {
          const capture = await startMicPcmCapture({
            stream,
            signal: abortController.signal,
            isMuted: () => micMutedRef.current,
            shouldSuppressEcho: () => aiSpeakingRef.current && !pttModeRef.current,
            onPcmChunk: (base64Pcm16k, mimeType) => {
              liveClientSessionRef.current?.sendRealtimeInput?.({
                audio: { data: base64Pcm16k, mimeType },
              });
            },
            onLevel: (lvl) => {
              if (!cancelled) setMicLevel(lvl);
            },
          });
          if (cancelled) {
            capture.stop();
            return;
          }
          audioCaptureRef.current = capture;
        }
      } catch (err) {
        if (cancelled) return;
        const isTimeout = err instanceof Error && err.message === 'CONNECT_TIMEOUT';
        if (isDuplex) {
          void triggerSilentFallbackRef.current(
            isTimeout ? 'duplex_connect_timeout' : 'duplex_connect_error'
          );
          return;
        }
        setAiThinking(false);
        setConnectionState('error');
        setStatusMessage('La connexion temps réel a échoué. Cliquez sur Reconnecter.');
      }
    };

    void connectLive();

    return () => {
      cancelled = true;
      abortController.abort();
      unregisterClock();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    appendTranscriptFragment,
    isDuplex,
    session.apiVersion,
    session.ephemeralToken,
    session.ephemeralTokenUnavailableReason,
    session.model,
    session.sessionId,
    session.upstreamModel,
    session.voiceName,
  ]);

  // 5. Stream adaptive JPEG video frames every 1.5s whenever screen share or camera is active
  useEffect(() => {
    if (videoMode === 'none') return;
    const videoEl = videoPreviewRef.current;
    if (videoEl && videoStreamRef.current) {
      videoEl.srcObject = videoStreamRef.current;
      void videoEl.play().catch(() => {});
    }

    const capturer = createAdaptiveVideoFrameCapturer({
      maxWidth: 768,
      quality: 0.65,
      minDiffThreshold: 4.5,
      forceRefreshMs: 12_000,
    });

    const interval = window.setInterval(() => {
      const el = videoPreviewRef.current;
      const liveSession = liveClientSessionRef.current;
      if (!el || !liveSession) return;
      const frameBase64 = capturer.captureIfChanged(el);
      if (frameBase64) {
        liveSession.sendRealtimeInput?.({
          video: { data: frameBase64, mimeType: 'image/jpeg' },
        });
      }
    }, 1500);

    return () => {
      window.clearInterval(interval);
      capturer.reset();
    };
  }, [videoMode]);

  // 6. Push debounced (1100ms) viewport anchor map & user text selection ONLY when AI is NOT speaking.
  //    Sending realtimeInput.text mid-speech causes Gemini Live to self-interrupt.
  useEffect(() => {
    if (connectionState !== 'connected') return;
    let timerId: number | null = null;
    let lastSentSnapshot = '';
    let pendingPush = false;

    const flushContextIfQuiet = () => {
      const liveSession = liveClientSessionRef.current;
      if (!liveSession) return;
      if (aiSpeakingRef.current) {
        pendingPush = true;
        return;
      }
      pendingPush = false;
      const anchorMap = captureLearnityAnchorMap();
      if (!anchorMap || anchorMap === lastSentSnapshot) return;
      lastSentSnapshot = anchorMap;
      liveSession.sendRealtimeInput?.({
        text: `[Mise à jour viewport Learnity]\n${anchorMap}`,
      });
    };

    const scheduleContextPush = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        timerId = null;
        flushContextIfQuiet();
      }, 1100);
    };

    const retryInterval = window.setInterval(() => {
      if (pendingPush && !aiSpeakingRef.current) {
        flushContextIfQuiet();
      }
    }, 600);

    // P1-7: capture: true catches internal overflow-y-auto scroll containers (AiTutorWorkspace, Lab drawer)
    window.addEventListener('scroll', scheduleContextPush, { capture: true, passive: true });
    document.addEventListener('selectionchange', scheduleContextPush);

    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      window.clearInterval(retryInterval);
      window.removeEventListener('scroll', scheduleContextPush, { capture: true });
      document.removeEventListener('selectionchange', scheduleContextPush);
    };
  }, [connectionState]);

  const toggleMic = useCallback(() => {
    const stream = micStreamRef.current;
    if (!stream) return;
    if (pttModeRef.current) {
      // Exit PTT mode and toggle directly
      setPttMode(false);
      setPttActive(false);
      syncEffectiveMicState(true, false, false);
      setMicEnabled(true);
      return;
    }
    const nextEnabled = micMutedRef.current;
    syncEffectiveMicState(nextEnabled, false, false);
    setMicEnabled(nextEnabled);
    if (!nextEnabled) {
      liveClientSessionRef.current?.sendRealtimeInput?.({ audioStreamEnd: true });
    }
  }, [syncEffectiveMicState]);

  const toggleSpeakerMute = () => {
    const next = !speakerMuted;
    setSpeakerMuted(next);
    audioPlayerRef.current?.setMuted(next);
  };

  const togglePttMode = () => {
    const nextPtt = !pttMode;
    setPttMode(nextPtt);
    setPttActive(false);
    syncEffectiveMicState(micEnabled, nextPtt, false);
    if (nextPtt) {
      liveClientSessionRef.current?.sendRealtimeInput?.({ audioStreamEnd: true });
      toast.info('Push-to-Talk activé : maintenez Espace ou le bouton pour parler.');
    }
  };

  const startPttHold = useCallback(() => {
    if (!hasMicStream || !pttModeRef.current) return;
    syncEffectiveMicState(micEnabled, true, true);
    setPttActive(true);
  }, [hasMicStream, micEnabled, syncEffectiveMicState]);

  const stopPttHold = useCallback(() => {
    if (!pttActiveRef.current) return;
    syncEffectiveMicState(micEnabled, true, false);
    setPttActive(false);
    setAiThinking(true);
    liveClientSessionRef.current?.sendRealtimeInput?.({ audioStreamEnd: true });
  }, [micEnabled, syncEffectiveMicState]);

  const toggleScreenShare = async () => {
    if (videoMode === 'screen') {
      stopVideoStream();
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      setMediaError('Le partage d’écran n’est pas supporté par ce navigateur.');
      return;
    }

    stopVideoStream();
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 2 },
        audio: false,
      });
      const track = displayStream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          stopVideoStream();
        };
      }
      videoStreamRef.current = displayStream;
      setVideoMode('screen');
      setMediaError(null);
      toast.success('Partage du site activé : le Coach Live voit votre écran.');
    } catch {
      setMediaError('Partage d’écran annulé ou refusé.');
    }
  };

  const toggleCamera = async () => {
    if (videoMode === 'camera') {
      stopVideoStream();
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMediaError('Caméra non supportée par ce navigateur.');
      return;
    }

    stopVideoStream();
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
      videoStreamRef.current = camStream;
      setVideoMode('camera');
      setMediaError(null);
    } catch {
      setMediaError('Permission caméra refusée ou caméra indisponible.');
    }
  };

  const handleAnalyzeCurrentPage = () => {
    const liveSession = liveClientSessionRef.current;
    if (!liveSession) {
      toast.error('Connectez d’abord le Coach Live avec une clé Gemini valide.');
      return;
    }
    void audioPlayerRef.current?.unlock();
    // M4: Stop any currently playing coach audio before triggering a new turn
    audioPlayerRef.current?.interrupt();
    setAiThinking(true);
    const snapshot = captureLearnityPageSnapshot();
    liveSession.sendClientContent?.({
      turns: [
        {
          role: 'user',
          parts: [
            {
              text: `[Mise à jour de la page Learnity LMS visible à l'écran]\n${snapshot}\n\nExplique brièvement à l'oral ce que je vois sur cette page et comment tu peux m'aider.`,
            },
          ],
        },
      ],
      turnComplete: true,
    });
    toast.info('Contexte de la page envoyé au Coach Live.');
  };

  const handleCopyTranscript = async () => {
    if (transcript.length === 0) return;
    try {
      await navigator.clipboard.writeText(formatTranscriptAsText(transcript));
      setCopiedTranscript(true);
      toast.success('Transcription copiée dans le presse-papiers.');
      window.setTimeout(() => setCopiedTranscript(false), 2000);
    } catch {
      toast.error('Impossible de copier la transcription.');
    }
  };

  const sendCodeContext = useCallback(
    (params: {
      fileName: string;
      language: string;
      code: string;
      errorMessage?: string;
    }) => {
      const liveSession = liveClientSessionRef.current;
      if (!liveSession) {
        toast.error('Connectez d’abord le Coach Live pour partager votre code.');
        return;
      }
      void audioPlayerRef.current?.unlock();
      // M4: Stop any currently playing coach audio before triggering a new turn
      audioPlayerRef.current?.interrupt();
      setAiThinking(true);
      const snippet = params.code.slice(0, 4500);
      const errBlock = params.errorMessage
        ? `\n\nDernière erreur console :\n${params.errorMessage}`
        : '';
      liveSession.sendClientContent?.({
        turns: [
          {
            role: 'user',
            parts: [
              {
                text: `[Code actuel de l'apprenant — ${params.fileName} (${params.language})]\n\`\`\`${params.language}\n${snippet}\n\`\`\`${errBlock}\n\nAnalyse brièvement mon code à l'oral et guide-moi sans donner toute la solution d'un coup.`,
              },
            ],
          },
        ],
        turnComplete: true,
      });
      toast.success(`Code de ${params.fileName} envoyé au Coach Vocal.`);
    },
    []
  );

  useEffect(() => {
    if (!controlsRef) return;
    controlsRef.current = {
      toggleMic,
      endSession: () => {
        void handleEndSession('user_ended');
      },
      sendCodeContext,
    };
    return () => {
      controlsRef.current = null;
    };
  }, [controlsRef, handleEndSession, sendCodeContext, toggleMic]);

  // P0-2: Share current Lab code from unified dock when in Lab surface or explicit callback provided
  const handleDockShareCode = useCallback(() => {
    if (onRequestCodeContext) {
      onRequestCodeContext();
      return;
    }
    const monacoLinesEl =
      typeof document !== 'undefined'
        ? document.querySelector<HTMLElement>('.monaco-editor .view-lines')
        : null;
    const extractedCode = monacoLinesEl?.innerText?.trim() ?? '';
    if (extractedCode) {
      sendCodeContext({
        fileName: contextRef.current?.exerciseSlug || contextRef.current?.title || 'editeur',
        language: 'text',
        code: extractedCode,
      });
      return;
    }
    handleAnalyzeCurrentPage();
  }, [onRequestCodeContext, sendCodeContext]);

  const hasCodeSurface = Boolean(onRequestCodeContext) || context?.surface === 'lab';

  useEffect(() => {
    const unregister = registerLiveVoiceActions({
      toggleMic,
      startPttHold,
      stopPttHold,
      unlockAudio: () => {
        void audioPlayerRef.current?.unlock().then((running) => {
          if (running) setAudioSuspended(false);
        });
      },
      endSession: () => {
        void handleEndSession('user_ended');
      },
      sendRealtimeText: (text: string) => {
        liveClientSessionRef.current?.sendRealtimeInput?.({ text });
      },
      ...(hasCodeSurface ? { shareCode: handleDockShareCode } : {}),
    });
    return unregister;
  }, [
    handleDockShareCode,
    handleEndSession,
    hasCodeSurface,
    startPttHold,
    stopPttHold,
    toggleMic,
  ]);

  // P1-5: Report inline panel visibility so LiveIllustratorDock hides its redundant pill when visible
  useEffect(() => {
    const el = panelContainerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInlinePanelVisible(false);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setInlinePanelVisible(entry.isIntersecting);
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      setInlinePanelVisible(false);
    };
  }, []);

  const effectiveMicOpen = pttMode ? pttActive : micEnabled;
  const phase: LiveSessionPhase =
    connectionState === 'error' || connectionState === 'disconnected'
      ? 'error'
      : connectionState === 'connecting'
        ? 'connecting'
        : aiSpeaking
          ? 'speaking'
          : aiThinking
            ? 'thinking'
            : 'listening';

  const hasCoachTranscript = transcript.some((entry) => entry.role === 'coach');

  useEffect(() => {
    publishLiveVoiceState({
      active: true,
      phase,
      // Let pushOutputTranscriptChunk drive paced subtitles once coach speech begins
      ...(!hasCoachTranscript ? { subtitle: statusMessage } : {}),
      micOpen: effectiveMicOpen,
      pttMode,
      remainingSec,
      audioSuspended,
      mediaError,
    });
  }, [
    phase,
    hasCoachTranscript,
    statusMessage,
    effectiveMicOpen,
    pttMode,
    remainingSec,
    audioSuspended,
    mediaError,
  ]);

  useEffect(() => {
    return () => {
      publishLiveVoiceState({
        active: false,
        phase: 'idle',
        subtitle: '',
        micOpen: false,
        pttMode: false,
        remainingSec: null,
        audioSuspended: false,
        mediaError: null,
      });
    };
  }, []);

  useEffect(() => {
    onLiveStatusChange?.({
      micEnabled: effectiveMicOpen,
      hasMicStream,
      aiSpeaking,
      remainingSec,
      connected: connectionState === 'connected',
      phase,
      pttMode,
      mediaError,
    });
  }, [
    effectiveMicOpen,
    hasMicStream,
    aiSpeaking,
    remainingSec,
    connectionState,
    phase,
    pttMode,
    mediaError,
    onLiveStatusChange,
  ]);

  useEffect(() => {
    return () => {
      onLiveStatusChange?.(null);
    };
  }, [onLiveStatusChange]);

  const progressPct = Math.min(
    100,
    Math.max(0, Math.round((remainingSec / Math.max(1, session.maxDurationSec)) * 100))
  );
  const isCompact = variant === 'compact';
  const showReconnectAction =
    connectionState === 'disconnected' || connectionState === 'error';

  return (
    <div
      ref={panelContainerRef}
      data-live-coach-panel="true"
      className={
        isCompact
          ? 'rounded-xl border border-[#2F2D28] bg-[#22201D] p-3 space-y-2.5 text-[#F5F2EC]'
          : 'rounded-2xl border border-border bg-card p-4 space-y-3 text-card-foreground'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span
            className={`inline-flex h-2.5 w-2.5 rounded-full shrink-0 ${
              connectionState === 'connected'
                ? 'bg-emerald-500 animate-pulse'
                : connectionState === 'local_preview'
                  ? 'bg-amber-400 animate-pulse'
                  : connectionState === 'error' || connectionState === 'disconnected'
                    ? 'bg-red-500'
                    : 'bg-[#FF5218] animate-pulse'
            }`}
          />
          <Badge
            variant="secondary"
            className={
              isDuplex
                ? 'bg-[#FF5218]/15 text-[#FF5218] border border-[#FF5218]/30 font-mono text-[11px]'
                : isCompact
                  ? 'bg-[#2E2B26] text-[#E6E1D7] border border-[#3B3832] font-mono text-[11px]'
                  : 'bg-secondary text-secondary-foreground font-mono text-[11px]'
            }
          >
            <Radio className="w-3 h-3 mr-1" />
            {session.model}
          </Badge>
          <span
            className={
              isCompact
                ? 'text-[10px] uppercase tracking-wider text-[#9C968B] font-semibold'
                : 'text-[10px] uppercase tracking-wider text-muted-foreground font-semibold'
            }
          >
            {session.language.toUpperCase()}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {aiSpeaking ? (
            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold bg-[#FF5218]/15 text-[#FF5218]">
              <Volume2 className="w-3 h-3 animate-pulse" />
              Coach parle
            </span>
          ) : aiThinking && connectionState === 'connected' ? (
            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-300">
              <Loader2 className="w-3 h-3 animate-spin" />
              Réflexion…
            </span>
          ) : null}

          <span
            title={
              lastHeartbeatTime
                ? `Dernier heartbeat à ${lastHeartbeatTime}`
                : `Heartbeat toutes les ${session.heartbeatIntervalSec}s`
            }
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              heartbeatState === 'ok'
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : heartbeatState === 'syncing'
                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'bg-red-500/15 text-red-600 dark:text-red-400'
            }`}
          >
            <Activity className="w-3 h-3" />
            {heartbeatState === 'ok'
              ? 'HB OK'
              : heartbeatState === 'syncing'
                ? 'HB…'
                : 'HB !'}
          </span>

          <span
            className={`font-mono text-xs font-bold tabular-nums px-2 py-0.5 rounded-lg ${
              remainingSec <= 60
                ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                : isCompact
                  ? 'bg-[#161513] text-[#FAF8F5]'
                  : 'bg-muted text-foreground'
            }`}
          >
            {formatCountdown(remainingSec)}
          </span>
        </div>
      </div>

      {/* Timer progress bar */}
      <div
        className={
          isCompact
            ? 'h-1.5 w-full rounded-full bg-[#161513] overflow-hidden'
            : 'h-1.5 w-full rounded-full bg-muted overflow-hidden'
        }
      >
        <div
          className={`h-full transition-all duration-1000 ${
            remainingSec <= 60 ? 'bg-red-500' : 'bg-[#FF5218]'
          }`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Live microphone input level meter */}
      {hasMicStream && (
        <div className="flex items-center gap-2">
          <span
            className={
              isCompact ? 'text-[10px] text-[#9C968B]' : 'text-[10px] text-muted-foreground'
            }
          >
            {pttMode ? (pttActive ? 'Parole…' : 'PTT') : 'Micro'}
          </span>
          <div
            className={
              isCompact
                ? 'flex-1 h-1.5 rounded-full bg-[#161513] overflow-hidden'
                : 'flex-1 h-1.5 rounded-full bg-muted overflow-hidden'
            }
          >
            <div
              className={`h-full transition-all duration-75 ${
                effectiveMicOpen ? 'bg-emerald-500' : 'bg-muted-foreground/30'
              }`}
              style={{ width: `${Math.round(micLevel * 100)}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <p
          className={
            isCompact
              ? 'text-[11px] text-[#C8C3B9] leading-relaxed'
              : 'text-xs text-muted-foreground leading-relaxed'
          }
        >
          {statusMessage}
        </p>

        {showReconnectAction && (
          <Button
            type="button"
            size="sm"
            disabled={reconnecting}
            onClick={() => void handleReconnect()}
            className="h-7 px-2.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-[11px] font-semibold cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3 h-3 mr-1 ${reconnecting ? 'animate-spin' : ''}`} />
            Reconnecter
          </Button>
        )}
      </div>

      {/* Bidirectional Live Transcript */}
      {transcript.length > 0 && (
        <div
          className={
            isCompact
              ? 'rounded-lg bg-[#161513] border border-[#2F2D28] overflow-hidden'
              : 'rounded-xl bg-muted/50 border border-border overflow-hidden'
          }
        >
          <div
            className={
              isCompact
                ? 'flex items-center justify-between px-2.5 py-1.5 border-b border-[#2F2D28]'
                : 'flex items-center justify-between px-3 py-1.5 border-b border-border'
            }
          >
            <button
              type="button"
              onClick={() => setShowTranscript((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <MessageSquareText className="w-3 h-3 text-[#FF5218]" />
              Transcription en direct ({transcript.length})
            </button>
            <button
              type="button"
              onClick={() => void handleCopyTranscript()}
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
              title="Copier toute la transcription"
            >
              {copiedTranscript ? (
                <>
                  <Check className="w-3 h-3 text-emerald-500" />
                  Copié
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  Copier
                </>
              )}
            </button>
          </div>

          {showTranscript && (
            <div
              ref={transcriptScrollRef}
              className="max-h-36 overflow-y-auto px-2.5 py-2 space-y-1.5"
            >
              {transcript.map((item) => (
                <div
                  key={item.id}
                  className={
                    isCompact
                      ? 'text-[11px] leading-relaxed text-[#FAF8F5]'
                      : 'text-xs leading-relaxed text-foreground'
                  }
                >
                  <span
                    className={
                      item.role === 'coach'
                        ? 'font-semibold text-[#FF5218] mr-1.5'
                        : 'font-semibold text-emerald-600 dark:text-emerald-400 mr-1.5'
                    }
                  >
                    {item.role === 'coach' ? 'Coach :' : 'Vous :'}
                  </span>
                  <span>{item.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {audioSuspended && (
        <div
          className={
            isCompact
              ? 'rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-2 text-[11px] text-amber-200 flex items-center justify-between gap-2'
              : 'rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2'
          }
        >
          <span className="inline-flex items-center gap-1.5">
            <VolumeX className="w-3.5 h-3.5 shrink-0" />
            Son bloqué par le navigateur.
          </span>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              void audioPlayerRef.current?.unlock().then((running) => {
                if (running) setAudioSuspended(false);
              });
            }}
            className="h-7 px-2.5 rounded-lg bg-[#FF5218] hover:bg-[#E0430F] text-white text-[11px] font-semibold cursor-pointer shrink-0"
          >
            <Volume2 className="w-3 h-3 mr-1" />
            Activer le son
          </Button>
        </div>
      )}

      {fallbackNote && (
        <div
          className={
            isCompact
              ? 'rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200 flex items-start gap-1.5'
              : 'rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2'
          }
        >
          <ShieldCheck className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>{fallbackNote}</span>
        </div>
      )}

      {mediaError && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span>{mediaError}</span>
        </div>
      )}

      {videoMode !== 'none' && (
        <div className="space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#FF5218]">
            {videoMode === 'screen'
              ? 'Écran du site partagé en direct avec le Coach'
              : 'Caméra partagée en direct avec le Coach'}
          </span>
          <video
            ref={videoPreviewRef}
            autoPlay
            muted
            playsInline
            className="w-full max-h-40 rounded-xl object-contain bg-black/85 border border-border"
          />
        </div>
      )}

      {/* Push-to-Talk hold button */}
      {pttMode && hasMicStream && (
        <button
          type="button"
          onMouseDown={startPttHold}
          onMouseUp={stopPttHold}
          onMouseLeave={stopPttHold}
          onTouchStart={(e) => {
            e.preventDefault();
            startPttHold();
          }}
          onTouchEnd={stopPttHold}
          className={`w-full h-9 rounded-xl text-xs font-bold transition-colors select-none cursor-pointer flex items-center justify-center gap-2 ${
            pttActive
              ? 'bg-emerald-600 text-white shadow-inner'
              : isCompact
                ? 'bg-[#2A2824] border border-[#3B3832] text-[#FAF8F5] hover:bg-[#36332E]'
                : 'bg-muted border border-border text-foreground hover:bg-accent'
          }`}
        >
          <Mic className={`w-3.5 h-3.5 ${pttActive ? 'animate-pulse' : ''}`} />
          {pttActive
            ? 'Parlez maintenant (relâchez pour envoyer)…'
            : 'Maintenir pour parler (ou barre Espace)'}
        </button>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={toggleMic}
            disabled={!hasMicStream}
            className={
              isCompact
                ? 'h-8 px-2.5 rounded-lg bg-[#2A2824] border-[#3B3832] text-[#FAF8F5] hover:bg-[#36332E] text-xs cursor-pointer'
                : 'h-8 px-2.5 rounded-lg text-xs cursor-pointer'
            }
          >
            {effectiveMicOpen ? (
              <>
                <Mic className="w-3.5 h-3.5 mr-1 text-emerald-500" />
                Micro
              </>
            ) : (
              <>
                <MicOff className="w-3.5 h-3.5 mr-1 text-red-500" />
                Muet
              </>
            )}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={togglePttMode}
            disabled={!hasMicStream}
            title="Mode Push-to-Talk (maintenir Espace pour parler)"
            className={
              pttMode
                ? 'h-8 px-2.5 rounded-lg border-[#FF5218]/60 bg-[#FF5218]/15 text-[#FF5218] text-xs cursor-pointer'
                : isCompact
                  ? 'h-8 px-2.5 rounded-lg bg-[#2A2824] border-[#3B3832] text-[#FAF8F5] hover:bg-[#36332E] text-xs cursor-pointer'
                  : 'h-8 px-2.5 rounded-lg text-xs cursor-pointer'
            }
          >
            <Hand className="w-3.5 h-3.5 mr-1" />
            PTT
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={toggleSpeakerMute}
            title={speakerMuted ? 'Réactiver le son du coach' : 'Couper le son du coach'}
            className={
              isCompact
                ? 'h-8 px-2 rounded-lg bg-[#2A2824] border-[#3B3832] text-[#FAF8F5] hover:bg-[#36332E] text-xs cursor-pointer'
                : 'h-8 px-2 rounded-lg text-xs cursor-pointer'
            }
          >
            {speakerMuted ? (
              <VolumeX className="w-3.5 h-3.5 text-red-500" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
          </Button>

          {supportsScreenShare && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void toggleScreenShare()}
              className={
                isCompact
                  ? 'h-8 px-2.5 rounded-lg bg-[#2A2824] border-[#3B3832] text-[#FAF8F5] hover:bg-[#36332E] text-xs cursor-pointer'
                  : 'h-8 px-2.5 rounded-lg text-xs cursor-pointer'
              }
            >
              {videoMode === 'screen' ? (
                <>
                  <MonitorOff className="w-3.5 h-3.5 mr-1 text-[#FF5218]" />
                  Arrêter écran
                </>
              ) : (
                <>
                  <Monitor className="w-3.5 h-3.5 mr-1" />
                  Partager le site
                </>
              )}
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void toggleCamera()}
            className={
              isCompact
                ? 'h-8 px-2.5 rounded-lg bg-[#2A2824] border-[#3B3832] text-[#FAF8F5] hover:bg-[#36332E] text-xs cursor-pointer'
                : 'h-8 px-2.5 rounded-lg text-xs cursor-pointer'
            }
          >
            {videoMode === 'camera' ? (
              <>
                <VideoOff className="w-3.5 h-3.5 mr-1 text-[#FF5218]" />
                Caméra OFF
              </>
            ) : (
              <>
                <Video className="w-3.5 h-3.5 mr-1" />
                Caméra
              </>
            )}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleAnalyzeCurrentPage}
            disabled={connectionState !== 'connected'}
            className={
              isCompact
                ? 'h-8 px-2.5 rounded-lg bg-[#2A2824] border-[#3B3832] text-[#FAF8F5] hover:bg-[#36332E] text-xs cursor-pointer disabled:opacity-50'
                : 'h-8 px-2.5 rounded-lg text-xs cursor-pointer disabled:opacity-50'
            }
          >
            <Eye className="w-3.5 h-3.5 mr-1" />
            Lire cette page
          </Button>
        </div>

        <Button
          type="button"
          size="sm"
          variant="destructive"
          onClick={() => void handleEndSession('user_ended')}
          className="h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer"
        >
          <PhoneOff className="w-3.5 h-3.5 mr-1.5" />
          Terminer
        </Button>
      </div>
    </div>
  );
}
