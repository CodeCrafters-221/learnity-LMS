'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Eye,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  Radio,
  ShieldCheck,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  LiveAudioPlayer,
  startMicPcmCapture,
  type LiveAudioCaptureHandle,
} from '@/lib/live/audio-pipeline';
import {
  captureLearnityPageSnapshot,
  captureVideoFrameBase64,
} from '@/lib/live/site-vision';
import {
  LIVE_CONNECT_FALLBACK_TIMEOUT_MS,
  LIVE_MODELS,
  getFallbackReasonLabel,
  type LiveModelId,
  type LiveSessionContext,
  type LiveSessionGranted,
} from '@/lib/live/types';
import {
  LIVE_VISUAL_TOOL_DECLARATIONS,
  LIVE_VISUAL_TOOL_NAMES,
  LiveVisualGuardrail,
  validateFocusLessonSectionArgs,
  validateShowDiagramArgs,
  validateShowTableArgs,
  type LiveVisualToolCallPayload,
} from '@/lib/live/visual-tools';

export interface LiveSessionControls {
  toggleMic: () => void;
  endSession: () => void;
  switchLanguage?: (nextLanguage: 'fr' | 'en') => void;
  sendCodeContext: (params: {
    fileName: string;
    language: string;
    code: string;
    errorMessage?: string;
  }) => void;
}

export interface LiveSessionStatusSnapshot {
  micEnabled: boolean;
  hasMicStream: boolean;
  micLevel: number;
  aiSpeaking: boolean;
  remainingSec: number;
  connected: boolean;
  language: string;
  model: LiveModelId;
}

export interface LiveSessionPanelProps {
  session: LiveSessionGranted;
  context?: LiveSessionContext;
  variant?: 'default' | 'compact';
  onSessionReplace: (next: LiveSessionGranted) => void;
  onSessionEnd: (reason?: string) => void;
  onSwitchLanguage?: (nextLanguage: 'fr' | 'en') => Promise<void> | void;
  onVisualToolCall?: (payload: LiveVisualToolCallPayload) => {
    ok: boolean;
    message: string;
  };
  onToolCallCancellation?: (ids: string[]) => void;
  onBargeIn?: () => void;
  controlsRef?: React.MutableRefObject<LiveSessionControls | null>;
  onLiveStatusChange?: (status: LiveSessionStatusSnapshot | null) => void;
}

type ConnectionState = 'connecting' | 'connected' | 'local_preview' | 'error';
type HeartbeatState = 'ok' | 'syncing' | 'warn';
type VideoSourceMode = 'none' | 'screen' | 'camera';

interface LiveSessionHandle {
  close?: () => void;
  sendRealtimeInput?: (params: {
    audio?: { data: string; mimeType: string };
    video?: { data: string; mimeType: string };
    audioStreamEnd?: boolean;
  }) => void;
  sendClientContent?: (params: {
    turns?: Array<{ role: string; parts: Array<{ text: string }> }>;
    turnComplete?: boolean;
  }) => void;
  sendToolResponse?: (params: {
    functionResponses: Array<{
      id?: string;
      name: string;
      response: Record<string, unknown>;
    }>;
  }) => void;
}

function formatCountdown(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function LiveSessionPanel({
  session,
  context,
  variant = 'default',
  onSessionReplace,
  onSessionEnd,
  onSwitchLanguage,
  onVisualToolCall,
  onToolCallCancellation,
  onBargeIn,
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
  const [hasMicStream, setHasMicStream] = useState<boolean>(false);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [aiSpeaking, setAiSpeaking] = useState<boolean>(false);
  const [videoMode, setVideoMode] = useState<VideoSourceMode>('none');
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('Initialisation audio…');
  const [lastCoachTranscript, setLastCoachTranscript] = useState<string>('');

  const releasedRef = useRef<boolean>(false);
  const fallbackAttemptedRef = useRef<boolean>(false);
  const micMutedRef = useRef<boolean>(false);
  const contextRef = useRef<LiveSessionContext | undefined>(context);
  const onSessionReplaceRef = useRef(onSessionReplace);
  const onSessionEndRef = useRef(onSessionEnd);
  const onSwitchLanguageRef = useRef(onSwitchLanguage);
  const onVisualToolCallRef = useRef(onVisualToolCall);
  const onToolCallCancellationRef = useRef(onToolCallCancellation);
  const onBargeInRef = useRef(onBargeIn);
  const visualGuardrailRef = useRef<LiveVisualGuardrail>(new LiveVisualGuardrail());
  const micStreamRef = useRef<MediaStream | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const audioCaptureRef = useRef<LiveAudioCaptureHandle | null>(null);
  const audioPlayerRef = useRef<LiveAudioPlayer | null>(null);
  const liveClientSessionRef = useRef<LiveSessionHandle | null>(null);

  const isDuplex = session.model === LIVE_MODELS.DUPLEX;
  const fallbackNote = getFallbackReasonLabel(session.fallbackReason);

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
              ? 'Session Live expirée ou quota de 9 min/jour atteint.'
              : 'Session Live terminée.'
        );
      }
      onSessionEndRef.current(reason);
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
          onSessionReplaceRef.current(data);
          return;
        }
      } catch {
        // fall through to error state
      }

      setConnectionState('error');
      setStatusMessage('Impossible de basculer vers Gemini Live 1.');
    },
    [isDuplex, releaseOnServer, session.language, stopMediaAndSocket]
  );

  const handleEndSessionRef = useRef(handleEndSession);
  const triggerSilentFallbackRef = useRef(triggerSilentFallbackToLive1);

  useEffect(() => {
    contextRef.current = context;
    onSessionReplaceRef.current = onSessionReplace;
    onSessionEndRef.current = onSessionEnd;
    onSwitchLanguageRef.current = onSwitchLanguage;
    onVisualToolCallRef.current = onVisualToolCall;
    onToolCallCancellationRef.current = onToolCallCancellation;
    onBargeInRef.current = onBargeIn;
    handleEndSessionRef.current = handleEndSession;
    triggerSilentFallbackRef.current = triggerSilentFallbackToLive1;
  }, [
    context,
    handleEndSession,
    onBargeIn,
    onSessionEnd,
    onSessionReplace,
    onSwitchLanguage,
    onToolCallCancellation,
    onVisualToolCall,
    triggerSilentFallbackToLive1,
  ]);

  useEffect(() => {
    releasedRef.current = false;
    fallbackAttemptedRef.current = false;
    visualGuardrailRef.current.reset();
  }, [session.sessionId]);

  useEffect(() => {
    micMutedRef.current = !micEnabled;
  }, [micEnabled]);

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
        const timerId = window.setTimeout(() => {
          pendingUnmountRelease.__learnityLiveUnmountTimers?.delete(session.sessionId);
          void releaseOnServer('unmount', true);
        }, 150);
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

  // 4. Acquire microphone + wire real-time PCM 16kHz input & PCM 24kHz speaker playback
  useEffect(() => {
    let cancelled = false;

    const connectLive = async () => {
      setConnectionState('connecting');
      setMediaError(null);
      setStatusMessage(
        isDuplex ? 'Connexion à Gemini Live Duplex…' : 'Connexion à Gemini Live 1…'
      );

      // Unlock Web Audio playback context immediately
      const player = new LiveAudioPlayer({
        onSpeakingChange: (speaking) => {
          if (!cancelled) setAiSpeaking(speaking);
        },
      });
      audioPlayerRef.current = player;
      await player.unlock();

      // Step A: Request microphone audio permission
      let stream: MediaStream | null = null;
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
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
            return;
          }
          micStreamRef.current = stream;
          setHasMicStream(true);
          setMicEnabled(true);
        } catch (err) {
          if (cancelled) return;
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

      if (cancelled) return;

      // Step B: Connect via ephemeral token (never GEMINI_API_KEY)
      if (!session.ephemeralToken) {
        setConnectionState('local_preview');
        setStatusMessage(
          session.ephemeralTokenUnavailableReason ??
            'Aucun jeton éphémère Gemini Live : vérifiez GEMINI_API_KEY pour activer le son IA.'
        );
        // Still start local mic level meter so the user can verify their microphone works
        if (stream) {
          audioCaptureRef.current = await startMicPcmCapture({
            stream,
            isMuted: () => micMutedRef.current,
            onPcmChunk: () => {},
            onLevel: (lvl) => {
              if (!cancelled) setMicLevel(lvl);
            },
          });
        }
        return;
      }

      try {
        const { GoogleGenAI, Modality } = await import('@google/genai');
        if (cancelled) return;

        const ai = new GoogleGenAI({
          apiKey: session.ephemeralToken,
          httpOptions: { apiVersion: session.apiVersion },
        });

        let timeoutId: number | undefined;
        const connectPromise = ai.live.connect({
          model: session.upstreamModel || session.model,
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: LIVE_VISUAL_TOOL_DECLARATIONS }],
          },
          callbacks: {
            onopen: () => {
              if (!cancelled) {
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

              // 1. Handle tool call cancellations (e.g. triggered by barge-in interruption)
              const cancelledIds = msg.toolCallCancellation?.ids;
              if (cancelledIds && cancelledIds.length > 0) {
                onToolCallCancellationRef.current?.(cancelledIds);
              }

              // 2. Handle client-side Function Calling (focus_lesson_section, show_diagram, show_table)
              const functionCalls = msg.toolCall?.functionCalls;
              if (functionCalls && functionCalls.length > 0) {
                const responses: Array<{
                  id?: string;
                  name: string;
                  response: Record<string, unknown>;
                }> = [];

                for (const fc of functionCalls) {
                  const name = fc.name ?? '';
                  const callId = fc.id;
                  const rawArgs = fc.args as Record<string, unknown> | undefined;

                  if (name === LIVE_VISUAL_TOOL_NAMES.FOCUS_LESSON_SECTION) {
                    const validated = validateFocusLessonSectionArgs(rawArgs);
                    if (!validated.ok) {
                      responses.push({
                        id: callId,
                        name,
                        response: { ok: false, error: validated.error },
                      });
                      continue;
                    }
                    const dedupeKey = `${validated.value.sectionId}::${validated.value.highlightText ?? ''}`;
                    const guard = visualGuardrailRef.current.check(name, dedupeKey);
                    if (!guard.allowed) {
                      responses.push({
                        id: callId,
                        name,
                        response: {
                          ok: false,
                          throttled: true,
                          retryAfterMs: guard.retryAfterMs,
                          message: guard.reason,
                        },
                      });
                      continue;
                    }
                    const outcome = onVisualToolCallRef.current?.({
                      name,
                      id: callId,
                      args: validated.value,
                    }) ?? {
                      ok: false,
                      message: 'Pilotage de section indisponible sur cette vue.',
                    };
                    responses.push({ id: callId, name, response: outcome });
                    continue;
                  }

                  if (name === LIVE_VISUAL_TOOL_NAMES.SHOW_DIAGRAM) {
                    const validated = validateShowDiagramArgs(rawArgs);
                    if (!validated.ok) {
                      responses.push({
                        id: callId,
                        name,
                        response: { ok: false, error: validated.error },
                      });
                      continue;
                    }
                    const guard = visualGuardrailRef.current.check(name);
                    if (!guard.allowed) {
                      responses.push({
                        id: callId,
                        name,
                        response: {
                          ok: false,
                          throttled: true,
                          retryAfterMs: guard.retryAfterMs,
                          message: guard.reason,
                        },
                      });
                      continue;
                    }
                    const outcome = onVisualToolCallRef.current?.({
                      name,
                      id: callId,
                      args: validated.value,
                    }) ?? {
                      ok: false,
                      message: 'Tableau blanc indisponible sur cette vue.',
                    };
                    responses.push({ id: callId, name, response: outcome });
                    continue;
                  }

                  if (name === LIVE_VISUAL_TOOL_NAMES.SHOW_TABLE) {
                    const validated = validateShowTableArgs(rawArgs);
                    if (!validated.ok) {
                      responses.push({
                        id: callId,
                        name,
                        response: { ok: false, error: validated.error },
                      });
                      continue;
                    }
                    const guard = visualGuardrailRef.current.check(name);
                    if (!guard.allowed) {
                      responses.push({
                        id: callId,
                        name,
                        response: {
                          ok: false,
                          throttled: true,
                          retryAfterMs: guard.retryAfterMs,
                          message: guard.reason,
                        },
                      });
                      continue;
                    }
                    const outcome = onVisualToolCallRef.current?.({
                      name,
                      id: callId,
                      args: validated.value,
                    }) ?? {
                      ok: false,
                      message: 'Tableau blanc indisponible sur cette vue.',
                    };
                    responses.push({ id: callId, name, response: outcome });
                    continue;
                  }

                  responses.push({
                    id: callId,
                    name: name || 'unknown_tool',
                    response: { ok: false, error: `Outil non supporté: ${name}` },
                  });
                }

                if (responses.length > 0) {
                  liveClientSessionRef.current?.sendToolResponse?.({
                    functionResponses: responses,
                  });
                }
              }

              const serverContent = msg.serverContent;
              if (!serverContent) return;

              // Full-duplex barge-in: immediately stop AI speech and notify visual sync
              if (serverContent.interrupted) {
                audioPlayerRef.current?.interrupt();
                onBargeInRef.current?.();
              }

              // Play incoming PCM audio chunks from Gemini Live
              const parts = serverContent.modelTurn?.parts ?? [];
              for (const part of parts) {
                const inlineData = part.inlineData;
                if (
                  inlineData?.data &&
                  inlineData.mimeType?.toLowerCase().startsWith('audio/pcm')
                ) {
                  audioPlayerRef.current?.enqueuePcm(inlineData.data, inlineData.mimeType);
                }
              }

              // Display live coach subtitles when available
              const outText = serverContent.outputTranscription?.text?.trim();
              if (outText) {
                setLastCoachTranscript((prev) =>
                  `${prev} ${outText}`.trim().slice(-240)
                );
              }
            },
            onerror: () => {
              if (!cancelled && isDuplex) {
                void triggerSilentFallbackRef.current('duplex_connect_error');
              } else if (!cancelled) {
                setConnectionState('error');
                setStatusMessage(
                  'Erreur de connexion Gemini Live (vérifiez le modèle ou la clé API).'
                );
              }
            },
            onclose: () => {
              if (!cancelled && !releasedRef.current) {
                setStatusMessage('Connexion Live fermée.');
              }
            },
          },
        });

        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = window.setTimeout(() => {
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
          return;
        }

        liveClientSessionRef.current = liveSession;
        setConnectionState('connected');
        setStatusMessage(
          isDuplex
            ? 'Full-duplex actif : parlez librement ou partagez l’écran du site.'
            : 'Gemini Live 1 connecté : parlez ou partagez la page du site.'
        );

        // Send initial Learnity page context so the coach immediately knows what is on screen
        const pageSnapshot = captureLearnityPageSnapshot();
        if (pageSnapshot) {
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

        // Start streaming microphone PCM 16kHz chunks to Gemini Live
        if (stream) {
          audioCaptureRef.current = await startMicPcmCapture({
            stream,
            isMuted: () => micMutedRef.current,
            onPcmChunk: (base64Pcm16k, mimeType) => {
              liveClientSessionRef.current?.sendRealtimeInput?.({
                audio: { data: base64Pcm16k, mimeType },
              });
            },
            onLevel: (lvl) => {
              if (!cancelled) setMicLevel(lvl);
            },
          });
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
        setConnectionState('error');
        setStatusMessage('La connexion temps réel a échoué. Réessayez dans un instant.');
      }
    };

    void connectLive();

    return () => {
      cancelled = true;
    };
  }, [
    isDuplex,
    session.apiVersion,
    session.ephemeralToken,
    session.ephemeralTokenUnavailableReason,
    session.model,
    session.sessionId,
    session.upstreamModel,
  ]);

  // 5. Stream JPEG video frames every 1.5s whenever screen share or camera is active
  useEffect(() => {
    if (videoMode === 'none') return;
    const videoEl = videoPreviewRef.current;
    if (videoEl && videoStreamRef.current) {
      videoEl.srcObject = videoStreamRef.current;
      void videoEl.play().catch(() => {});
    }

    const interval = window.setInterval(() => {
      const el = videoPreviewRef.current;
      const liveSession = liveClientSessionRef.current;
      if (!el || !liveSession) return;
      const frameBase64 = captureVideoFrameBase64(el, { maxWidth: 768, quality: 0.65 });
      if (frameBase64) {
        liveSession.sendRealtimeInput?.({
          video: { data: frameBase64, mimeType: 'image/jpeg' },
        });
      }
    }, 1500);

    return () => window.clearInterval(interval);
  }, [videoMode]);

  const toggleMic = () => {
    const stream = micStreamRef.current;
    if (!stream) return;
    const next = !micEnabled;
    for (const track of stream.getAudioTracks()) {
      track.enabled = next;
    }
    setMicEnabled(next);
    if (!next) {
      liveClientSessionRef.current?.sendRealtimeInput?.({ audioStreamEnd: true });
    }
  };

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
      toggleMic: () => {
        const stream = micStreamRef.current;
        if (!stream) return;
        const next = !micMutedRef.current;
        // micMutedRef is true when muted; toggle it
        const nextEnabled = !next;
        for (const track of stream.getAudioTracks()) {
          track.enabled = nextEnabled;
        }
        setMicEnabled(nextEnabled);
        if (!nextEnabled) {
          liveClientSessionRef.current?.sendRealtimeInput?.({ audioStreamEnd: true });
        }
      },
      endSession: () => {
        void handleEndSession('user_ended');
      },
      switchLanguage: (nextLanguage: 'fr' | 'en') => {
        stopMediaAndSocket();
        void releaseOnServer('language_switch', false).then(() => {
          void onSwitchLanguageRef.current?.(nextLanguage);
        });
      },
      sendCodeContext,
    };
    return () => {
      controlsRef.current = null;
    };
  }, [controlsRef, handleEndSession, releaseOnServer, sendCodeContext, stopMediaAndSocket]);

  useEffect(() => {
    onLiveStatusChange?.({
      micEnabled,
      hasMicStream,
      micLevel,
      aiSpeaking,
      remainingSec,
      connected: connectionState === 'connected',
      language: session.language,
      model: session.model,
    });
  }, [
    micEnabled,
    hasMicStream,
    micLevel,
    aiSpeaking,
    remainingSec,
    connectionState,
    session.language,
    session.model,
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

  return (
    <div
      data-live-coach-panel="true"
      className={
        isCompact
          ? 'rounded-xl border border-[#2F2D28] bg-[#22201D] p-3 space-y-2.5 text-[#F5F2EC]'
          : 'rounded-2xl border border-border bg-card p-4 space-y-3 text-card-foreground'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex h-2.5 w-2.5 rounded-full shrink-0 ${
              connectionState === 'connected'
                ? 'bg-emerald-500 animate-pulse'
                : connectionState === 'local_preview'
                  ? 'bg-amber-400 animate-pulse'
                  : connectionState === 'error'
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
          {aiSpeaking && (
            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold bg-[#FF5218]/15 text-[#FF5218]">
              <Volume2 className="w-3 h-3 animate-pulse" />
              Coach parle
            </span>
          )}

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
            Micro
          </span>
          <div
            className={
              isCompact
                ? 'flex-1 h-1.5 rounded-full bg-[#161513] overflow-hidden'
                : 'flex-1 h-1.5 rounded-full bg-muted overflow-hidden'
            }
          >
            <div
              className="h-full bg-emerald-500 transition-all duration-75"
              style={{ width: `${Math.round(micLevel * 100)}%` }}
            />
          </div>
        </div>
      )}

      <p
        className={
          isCompact
            ? 'text-[11px] text-[#C8C3B9] leading-relaxed'
            : 'text-xs text-muted-foreground leading-relaxed'
        }
      >
        {statusMessage}
      </p>

      {lastCoachTranscript && (
        <div
          className={
            isCompact
              ? 'rounded-lg bg-[#161513] border border-[#2F2D28] px-2.5 py-2 text-[11px] text-[#FAF8F5]'
              : 'rounded-xl bg-muted/60 border border-border px-3 py-2 text-xs text-foreground'
          }
        >
          <span className="font-semibold text-[#FF5218] mr-1.5">Coach :</span>
          {lastCoachTranscript}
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
            {micEnabled ? (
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
