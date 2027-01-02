import { EndSensitivity, GoogleGenAI, Modality, StartSensitivity } from '@google/genai';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import { api } from '@/convex/_generated/api';
import {
  LIVE_HEARTBEAT_INTERVAL_SEC,
  LIVE_MODELS,
  LIVE_QUEUE_POLL_INTERVAL_SEC,
  LIVE_VOICES,
  type FallbackReason,
  type LiveAdminConfig,
  type LiveAdminStats,
  type LiveCoachingMode,
  type LiveDailyQuotaSummary,
  type LiveModelId,
  type LiveSessionContext,
  type LiveSessionGranted,
  type LiveSessionQueued,
  type LiveQueueStatusResponse,
  type LiveHeartbeatResponse,
  type LiveTierQuotasSec,
  type LiveVoiceName,
} from './types';
import {
  getInMemoryLiveScheduler,
  readSchedulerConfigFromEnv,
  setInMemoryLiveConfigOverride,
  type DuplexLeaseRecord,
} from './scheduler';
import { LIVE_ILLUSTRATOR_FUNCTION_DECLARATIONS } from './illustrator-tools';

export type QuotaExceededError = {
  status: 'quota_exceeded';
  code: 'LIVE_DAILY_QUOTA_EXCEEDED';
  reason: string;
  dailyQuota: LiveDailyQuotaSummary;
  upgradeAvailable?: boolean;
};

export type LiveServiceError = {
  status: 'service_error';
  httpStatus: 401 | 503;
  code:
    | 'LIVE_AUTH_REQUIRED'
    | 'LIVE_BACKEND_UNAVAILABLE'
    | 'LIVE_TOKEN_MINT_FAILED'
    | 'AI_KILL_SWITCH'
    | 'GLOBAL_DAILY_BUDGET_EXCEEDED'
    | 'LIVE_CONCURRENCY_LIMIT';
  error: string;
  retryable: boolean;
  retryAfterSeconds?: number;
};

export class LiveBackendError extends Error {
  public readonly httpStatus: 401 | 503;
  public readonly code: LiveServiceError['code'];
  public readonly retryable: boolean;
  public readonly retryAfterSeconds?: number;

  constructor(params: Omit<LiveServiceError, 'status'>) {
    super(params.error);
    this.name = 'LiveBackendError';
    this.httpStatus = params.httpStatus;
    this.code = params.code;
    this.retryable = params.retryable;
    this.retryAfterSeconds = params.retryAfterSeconds;
  }

  public toServiceError(): LiveServiceError {
    return {
      status: 'service_error',
      httpStatus: this.httpStatus,
      code: this.code,
      error: this.message,
      retryable: this.retryable,
      ...(this.retryAfterSeconds !== undefined
        ? { retryAfterSeconds: this.retryAfterSeconds }
        : {}),
    };
  }
}

function isConvexAuthFailure(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /UNAUTHENTICATED|Authentification requise|not authenticated|unauthorized|invalid jwt|expired token/i.test(
    msg
  );
}

function toConvexServiceError(operation: string, err: unknown): LiveServiceError {
  const detail = err instanceof Error ? err.message : String(err ?? '');
  if (isConvexAuthFailure(err)) {
    console.warn(`[live] Convex auth missing/expired during ${operation}:`, detail);
    return {
      status: 'service_error',
      httpStatus: 401,
      code: 'LIVE_AUTH_REQUIRED',
      error: "Authentification requise : votre session a expiré, veuillez vous reconnecter.",
      retryable: false,
    };
  }

  console.error(`[live] Convex ${operation} failed (no in-memory fallback in prod):`, detail);
  return {
    status: 'service_error',
    httpStatus: 503,
    code: 'LIVE_BACKEND_UNAVAILABLE',
    error:
      'Service Coach Live temporairement indisponible. Veuillez réessayer dans quelques secondes.',
    retryable: true,
    retryAfterSeconds: 5,
  };
}

async function getAuthenticatedConvexServer(operation: string): Promise<
  | { ok: true; server: NonNullable<ReturnType<typeof getConvexAuthNextServer>> }
  | { ok: false; error: LiveServiceError }
> {
  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    console.error(`[live] Convex client unavailable during ${operation}`);
    return {
      ok: false,
      error: {
        status: 'service_error',
        httpStatus: 503,
        code: 'LIVE_BACKEND_UNAVAILABLE',
        error: 'Service Coach Live temporairement indisponible.',
        retryable: true,
        retryAfterSeconds: 5,
      },
    };
  }

  const token = await convexServer.getToken().catch(() => undefined);
  if (!token) {
    return {
      ok: false,
      error: {
        status: 'service_error',
        httpStatus: 401,
        code: 'LIVE_AUTH_REQUIRED',
        error: "Authentification requise : votre session Convex n'est pas active.",
        retryable: false,
      },
    };
  }

  return { ok: true, server: convexServer };
}

function sanitizeUpstreamGeminiError(err: unknown, apiKey?: string | null): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Erreur inconnue');
  let cleaned = raw.replace(/\s+/g, ' ').trim();
  if (apiKey && apiKey.length >= 8) {
    cleaned = cleaned.split(apiKey).join('[REDACTED]');
  }
  return cleaned.slice(0, 240);
}

function getConfiguredGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY' || key.length < 10) {
    return null;
  }
  return key;
}

function sanitizeVoiceName(raw: unknown): LiveVoiceName | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return (LIVE_VOICES as readonly string[]).includes(trimmed)
    ? (trimmed as LiveVoiceName)
    : undefined;
}

export function getDefaultLiveAdminConfig(): LiveAdminConfig {
  const envCfg = readSchedulerConfigFromEnv();
  return {
    duplexEnabled: true,
    maxConcurrentSessions: envCfg.maxConcurrentSessions,
    dailyQuotaSec: envCfg.dailyQuotaSec,
    maxDurationSec: envCfg.maxDurationSec,
    duplexUpstreamModel:
      process.env.GEMINI_LIVE_DUPLEX_MODEL?.trim() || LIVE_MODELS.DUPLEX,
    standardUpstreamModel:
      process.env.GEMINI_LIVE_STANDARD_MODEL?.trim() || LIVE_MODELS.STANDARD,
    duplexVoiceName: sanitizeVoiceName(process.env.GEMINI_LIVE_DUPLEX_VOICE) ?? 'Aoede',
    standardVoiceName: sanitizeVoiceName(process.env.GEMINI_LIVE_STANDARD_VOICE) ?? 'Aoede',
  };
}

export function sanitizeLiveAdminConfig(
  input: Partial<LiveAdminConfig>
): LiveAdminConfig {
  const defaults = getDefaultLiveAdminConfig();
  const maxConcurrentSessions =
    typeof input.maxConcurrentSessions === 'number' &&
    Number.isFinite(input.maxConcurrentSessions)
      ? Math.max(1, Math.min(100, Math.floor(input.maxConcurrentSessions)))
      : defaults.maxConcurrentSessions;

  const dailyQuotaSec =
    typeof input.dailyQuotaSec === 'number' && Number.isFinite(input.dailyQuotaSec)
      ? Math.max(60, Math.min(86400, Math.floor(input.dailyQuotaSec)))
      : defaults.dailyQuotaSec;

  const maxDurationSec =
    typeof input.maxDurationSec === 'number' && Number.isFinite(input.maxDurationSec)
      ? Math.max(60, Math.min(3600, Math.floor(input.maxDurationSec)))
      : defaults.maxDurationSec;

  const duplexUpstreamModel =
    typeof input.duplexUpstreamModel === 'string' && input.duplexUpstreamModel.trim()
      ? input.duplexUpstreamModel.trim().slice(0, 100)
      : defaults.duplexUpstreamModel;

  const standardUpstreamModel =
    typeof input.standardUpstreamModel === 'string' && input.standardUpstreamModel.trim()
      ? input.standardUpstreamModel.trim().slice(0, 100)
      : defaults.standardUpstreamModel;

  const duplexVoiceName =
    sanitizeVoiceName(input.duplexVoiceName) ?? defaults.duplexVoiceName;
  const standardVoiceName =
    sanitizeVoiceName(input.standardVoiceName) ?? defaults.standardVoiceName;

  return {
    duplexEnabled:
      typeof input.duplexEnabled === 'boolean'
        ? input.duplexEnabled
        : defaults.duplexEnabled,
    maxConcurrentSessions,
    dailyQuotaSec,
    maxDurationSec,
    duplexUpstreamModel,
    standardUpstreamModel,
    duplexVoiceName,
    standardVoiceName,
    ...(typeof input.updatedAt === 'number' ? { updatedAt: input.updatedAt } : {}),
    ...(typeof input.updatedBy === 'string' ? { updatedBy: input.updatedBy } : {}),
  };
}

export async function getEffectiveLiveConfig(): Promise<LiveAdminConfig> {
  if (isConvexAuthConfigured()) {
    const auth = await getAuthenticatedConvexServer('getLiveConfig');
    if (!auth.ok) {
      throw new LiveBackendError({
        httpStatus: auth.error.httpStatus,
        code: auth.error.code,
        error: auth.error.error,
        retryable: auth.error.retryable,
        retryAfterSeconds: auth.error.retryAfterSeconds,
      });
    }
    try {
      const remote = await auth.server.fetchAuthQuery(
        api.liveScheduler.getLiveConfig,
        {}
      );
      if (remote) {
        return sanitizeLiveAdminConfig(remote);
      }
      return getDefaultLiveAdminConfig();
    } catch (err) {
      const svcErr = toConvexServiceError('getLiveConfig', err);
      throw new LiveBackendError({
        httpStatus: svcErr.httpStatus,
        code: svcErr.code,
        error: svcErr.error,
        retryable: svcErr.retryable,
        retryAfterSeconds: svcErr.retryAfterSeconds,
      });
    }
  }

  const store = await loadStoreAsync();
  const effective = sanitizeLiveAdminConfig(store.liveConfig ?? {});
  setInMemoryLiveConfigOverride({
    maxConcurrentSessions: effective.maxConcurrentSessions,
    dailyQuotaSec: effective.dailyQuotaSec,
    maxDurationSec: effective.maxDurationSec,
  });
  return effective;
}

export async function getPublicLiveConfig(): Promise<{
  duplexEnabled: boolean;
  maxDurationSec: number;
}> {
  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    if (!convexServer) {
      throw new LiveBackendError({
        httpStatus: 503,
        code: 'LIVE_BACKEND_UNAVAILABLE',
        error: 'Service Coach Live temporairement indisponible.',
        retryable: true,
        retryAfterSeconds: 5,
      });
    }
    try {
      const remote = await convexServer.fetchAuthQuery(
        api.liveScheduler.getPublicLiveConfig,
        {}
      );
      if (remote) {
        return {
          duplexEnabled: remote.duplexEnabled,
          maxDurationSec: remote.maxDurationSec,
        };
      }
      const defaults = getDefaultLiveAdminConfig();
      return {
        duplexEnabled: defaults.duplexEnabled,
        maxDurationSec: defaults.maxDurationSec,
      };
    } catch (err) {
      const svcErr = toConvexServiceError('getPublicLiveConfig', err);
      throw new LiveBackendError({
        httpStatus: svcErr.httpStatus,
        code: svcErr.code,
        error: svcErr.error,
        retryable: svcErr.retryable,
        retryAfterSeconds: svcErr.retryAfterSeconds,
      });
    }
  }

  const effective = await getEffectiveLiveConfig();
  return {
    duplexEnabled: effective.duplexEnabled,
    maxDurationSec: effective.maxDurationSec,
  };
}

function clampTierAudioSec(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(14_400, Math.round(value)));
}

export async function saveLiveAdminConfig(
  patch: Partial<LiveAdminConfig>,
  actorName: string,
  tierQuotasSec?: Partial<LiveTierQuotasSec>
): Promise<LiveAdminConfig> {
  const current = await getEffectiveLiveConfig();
  const next = sanitizeLiveAdminConfig({
    ...current,
    ...patch,
    updatedAt: Date.now(),
    updatedBy: actorName,
  });

  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    if (convexServer) {
      try {
        await convexServer.fetchAuthMutation(api.liveScheduler.updateLiveConfig, {
          duplexEnabled: next.duplexEnabled,
          maxConcurrentSessions: next.maxConcurrentSessions,
          dailyQuotaSec: next.dailyQuotaSec,
          maxDurationSec: next.maxDurationSec,
          duplexUpstreamModel: next.duplexUpstreamModel,
          standardUpstreamModel: next.standardUpstreamModel,
          duplexVoiceName: next.duplexVoiceName,
          standardVoiceName: next.standardVoiceName,
        });
      } catch (err) {
        console.warn(
          '[live] Convex updateLiveConfig unavailable, persisting in local store:',
          err instanceof Error ? err.message : err
        );
      }

      if (tierQuotasSec) {
        try {
          const currentAiQuotas = await convexServer.fetchAuthQuery(
            api.aiQuotas.getAdminConfig,
            {}
          );
          if (currentAiQuotas?.config) {
            const cfg = currentAiQuotas.config;
            await convexServer.fetchAuthMutation(api.aiQuotas.updateAdminConfig, {
              tiers: {
                free: {
                  ...cfg.tiers.free,
                  liveAudioSecPerDay: clampTierAudioSec(
                    tierQuotasSec.free,
                    cfg.tiers.free.liveAudioSecPerDay
                  ),
                },
                premium: {
                  ...cfg.tiers.premium,
                  liveAudioSecPerDay: clampTierAudioSec(
                    tierQuotasSec.premium,
                    cfg.tiers.premium.liveAudioSecPerDay
                  ),
                },
                instructor: {
                  ...cfg.tiers.instructor,
                  liveAudioSecPerDay: clampTierAudioSec(
                    tierQuotasSec.instructor,
                    cfg.tiers.instructor.liveAudioSecPerDay
                  ),
                },
                admin: {
                  ...cfg.tiers.admin,
                  liveAudioSecPerDay: clampTierAudioSec(
                    tierQuotasSec.admin,
                    cfg.tiers.admin.liveAudioSecPerDay
                  ),
                },
              },
              aiKillSwitch: cfg.aiKillSwitch,
              globalDailyBudgetMicroUsd: cfg.globalDailyBudgetMicroUsd,
            });
          }
        } catch (err) {
          console.warn(
            '[live] Convex aiQuotas liveAudioSecPerDay sync failed:',
            err instanceof Error ? err.message : err
          );
        }
      }
    }
  }

  const store = await loadStoreAsync();
  store.liveConfig = next;
  await saveStoreAsync(store);

  setInMemoryLiveConfigOverride({
    maxConcurrentSessions: next.maxConcurrentSessions,
    dailyQuotaSec: next.dailyQuotaSec,
    maxDurationSec: next.maxDurationSec,
  });

  return next;
}

export async function getLiveAdminRuntimeStats(): Promise<LiveAdminStats> {
  const cfg = await getEffectiveLiveConfig();
  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    if (convexServer) {
      try {
        const remote = await convexServer.fetchAuthQuery(
          api.liveScheduler.getLiveRuntimeStats,
          {}
        );
        if (remote) {
          return {
            activeDuplexLeases: remote.activeDuplexLeases,
            activeLive1Sessions: remote.activeLive1Sessions ?? 0,
            queueLength: remote.queueLength,
            maxConcurrentSessions: cfg.maxConcurrentSessions,
            aiKillSwitch: remote.aiKillSwitch,
            quotasManagedByTier: true,
            tierQuotasSec: remote.tierQuotasSec,
          };
        }
      } catch {
        // fall through
      }
    }
  }
  const localStats = getInMemoryLiveScheduler().getStats();
  return {
    activeDuplexLeases: localStats.activeLeases,
    activeLive1Sessions: localStats.activeLive1Sessions,
    queueLength: localStats.queueLength,
    maxConcurrentSessions: cfg.maxConcurrentSessions,
    quotasManagedByTier: false,
  };
}

export type LiveRuntimeConfigOverride = {
  upstreamModel?: string;
  voiceName?: string;
};

function resolveUpstreamLiveModel(
  model: LiveModelId,
  cfg?: LiveAdminConfig,
  runtimeOverride?: LiveRuntimeConfigOverride
): string {
  const overrideModel = runtimeOverride?.upstreamModel?.trim();
  if (overrideModel) return overrideModel;
  if (model === LIVE_MODELS.DUPLEX) {
    return (
      cfg?.duplexUpstreamModel ||
      process.env.GEMINI_LIVE_DUPLEX_MODEL?.trim() ||
      LIVE_MODELS.DUPLEX
    );
  }
  return (
    cfg?.standardUpstreamModel ||
    process.env.GEMINI_LIVE_STANDARD_MODEL?.trim() ||
    LIVE_MODELS.STANDARD
  );
}

function resolveVoiceName(
  model: LiveModelId,
  cfg?: LiveAdminConfig,
  runtimeOverride?: LiveRuntimeConfigOverride
): LiveVoiceName {
  const overrideVoice = sanitizeVoiceName(runtimeOverride?.voiceName);
  if (overrideVoice) return overrideVoice;
  const fromCfg =
    model === LIVE_MODELS.DUPLEX
      ? sanitizeVoiceName(cfg?.duplexVoiceName)
      : sanitizeVoiceName(cfg?.standardVoiceName);
  return fromCfg ?? 'Aoede';
}

function buildLiveSystemInstruction(
  model: LiveModelId,
  language: string,
  context?: LiveSessionContext,
  coachingMode: LiveCoachingMode = 'socratic'
): string {
  const langLabel = language.startsWith('en') ? 'English' : 'French';
  const surfaceHint =
    context?.surface === 'lab'
      ? `The learner is coding in the Learnity interactive practice lab${context.title ? ` (${context.title})` : ''}.`
      : context?.surface === 'prepa'
        ? `The learner is preparing for an exam${context.title ? ` (${context.title})` : ''}.`
        : `The learner is using the Learnity AI Tutor${context?.title ? ` on "${context.title}"` : ''}.`;

  const modeHint =
    coachingMode === 'direct'
      ? 'Coaching style: Direct & clear explanations. Give concise, well-structured explanations with concrete examples and short next actions.'
      : coachingMode === 'oral_exam'
        ? 'Coaching style: Active oral exam trainer. Ask one focused question at a time, wait for the learner to answer, evaluate their reasoning kindly, and correct misconceptions.'
        : 'Coaching style: Socratic guide. Never spoil the full answer immediately; give progressive hints, ask short guiding questions, and validate each step with the learner.';

  const visionNote =
    'You receive the visible text of the current Learnity LMS page and may receive live screen-share, code snapshots, or camera frames. Actively refer to what you see on the site (lesson content, code editor, errors, UI) when coaching the learner.';

  const duplexNote =
    model === LIVE_MODELS.DUPLEX
      ? 'You are running in full-duplex voice mode: keep spoken turns short (2-4 sentences), natural, and immediately adapt when interrupted.'
      : 'Speak clearly and concisely (2-4 sentences per turn unless asked for more detail) in live voice mode.';

  const illustratorNote =
    'Visual illustrator tools (5 simple tools — strict orientation & choreography rules): When referencing any visible lesson block, section, or Lab area, call focus_element(anchorId, label, excerpt?, cuePhrase?) — pass `excerpt` to highlight an exact passage in yellow, or omit `excerpt` to frame the whole block. For Monaco code lines, call highlight_code_lines(startLine, endLine, label, filePath?, severity?, cuePhrase?). Always verbally orient the learner by naming the section, block title, or code line aloud (e.g. "Regarde dans la section X..." or "Ligne 12 de App.tsx...") and always pass a clear French `label`. Use open_sketch_card (step_trace, sketch_flow, or code_spotlight) and advance_sketch_step ONLY for concrete examples, step-by-step traces, or mental-model diagrams outside the page text; briefly announce aloud before opening the bottom sketch pad. Call clear_focus when moving to a new topic. Choreography rules: (1) Emit ONE visual tool call per spoken point — never batch multiple gestures at the start of a turn. (2) Populate cuePhrase with 2-4 exact words you are about to speak right as the visual should land. (3) If a tool response returns { ok: false, reason, visibleAnchors } or file_not_open, briefly adapt or target one of the returned visibleAnchors instead of claiming something is highlighted when it is not.';

  return `You are Learnity Live Coach. Always respond in ${langLabel}. ${surfaceHint} ${modeHint} ${visionNote} ${duplexNote} ${illustratorNote}`;
}

/**
 * Mints a short-lived, single-use, model-locked Gemini ephemeral auth token on the server.
 * GEMINI_API_KEY is NEVER sent to the client.
 */
export async function mintLiveEphemeralToken(params: {
  model: LiveModelId;
  maxDurationSec: number;
  language: string;
  context?: LiveSessionContext;
  config?: LiveAdminConfig;
  runtimeOverride?: LiveRuntimeConfigOverride;
  coachingMode?: LiveCoachingMode;
}): Promise<{
  token: string | null;
  upstreamModel: string;
  voiceName: LiveVoiceName;
  unavailableReason?: string;
}> {
  const upstreamModel = resolveUpstreamLiveModel(
    params.model,
    params.config,
    params.runtimeOverride
  );
  const voiceName = resolveVoiceName(
    params.model,
    params.config,
    params.runtimeOverride
  );
  const apiKey = getConfiguredGeminiApiKey();
  if (!apiKey) {
    return {
      token: null,
      upstreamModel,
      voiceName,
      unavailableReason:
        'GEMINI_API_KEY non configurée sur le serveur (aucun son IA ne peut être généré tant que la clé n’est pas définie).',
    };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: 'v1alpha' },
    });

    const nowMs = Date.now();
    // Note: expireTime stays aligned with maxDurationSec (already capped by remaining daily quota).
    // Shortening expireTime below maxDurationSec requires client-side sessionResumption + a
    // heartbeat-verified token renewal flow; kept aligned here to avoid breaking active sessions.
    const expireTime = new Date(nowMs + params.maxDurationSec * 1000).toISOString();
    const newSessionExpireTime = new Date(nowMs + 60_000).toISOString();

    // Omitting `lockAdditionalFields` (undefined) omits `fieldMask` in @google/genai@2.32.0,
    // locking ALL LiveConnectConfig fields to `liveConnectConstraints.config` server-side so
    // clients cannot inject extra tools (e.g. googleSearch) or override generation settings.
    const authToken = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model: upstreamModel,
          config: {
            responseModalities: [Modality.AUDIO],
            temperature: 0.6,
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName,
                },
              },
            },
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
            tools: [
              {
                functionDeclarations: LIVE_ILLUSTRATOR_FUNCTION_DECLARATIONS,
              },
            ],
            systemInstruction: buildLiveSystemInstruction(
              params.model,
              params.language,
              params.context,
              params.coachingMode
            ),
          },
        },
      },
    });

    if (!authToken?.name) {
      console.error('[live] Gemini ephemeral auth token response was empty', {
        model: upstreamModel,
        voiceName,
      });
      return {
        token: null,
        upstreamModel,
        voiceName,
        unavailableReason: `Jeton éphémère Gemini Live vide pour le modèle "${upstreamModel}".`,
      };
    }

    return { token: authToken.name, upstreamModel, voiceName };
  } catch (err) {
    const detail = sanitizeUpstreamGeminiError(err, apiKey);
    console.error('[live] Failed to mint Gemini ephemeral auth token:', {
      model: upstreamModel,
      voiceName,
      error: detail,
    });
    return {
      token: null,
      upstreamModel,
      voiceName,
      unavailableReason: `Le modèle "${upstreamModel}" a été rejeté ou est indisponible (${detail}). Vérifiez GEMINI_API_KEY et GEMINI_LIVE_STANDARD_MODEL / GEMINI_LIVE_DUPLEX_MODEL.`,
    };
  }
}

export async function testLiveModelConnection(
  target: 'standard' | 'duplex'
): Promise<{
  ok: boolean;
  target: 'standard' | 'duplex';
  model: string;
  voiceName: LiveVoiceName;
  latencyMs: number;
  error?: string;
}> {
  const cfg = await getEffectiveLiveConfig();
  const startedAt = Date.now();
  const res = await mintLiveEphemeralToken({
    model: target === 'duplex' ? LIVE_MODELS.DUPLEX : LIVE_MODELS.STANDARD,
    maxDurationSec: 60,
    language: target === 'duplex' ? 'en' : 'fr',
    config: cfg,
  });
  if (!res.token) {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    return {
      ok: false,
      target,
      model: res.upstreamModel,
      voiceName: res.voiceName,
      latencyMs,
      error: res.unavailableReason ?? 'Échec de génération du jeton éphémère.',
    };
  }

  // Verify the configured upstream model actually exists in Gemini API (authTokens.create can
  // mint a token syntactically even for an invalid/placeholder model name that fails at WS connect).
  const apiKey = getConfiguredGeminiApiKey();
  if (apiKey) {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { apiVersion: 'v1alpha' },
      });
      await ai.models.get({ model: res.upstreamModel });
    } catch (err) {
      const detail = sanitizeUpstreamGeminiError(err, apiKey);
      console.error('[live] test_connection model validation failed:', {
        target,
        model: res.upstreamModel,
        error: detail,
      });
      const latencyMs = Math.max(1, Date.now() - startedAt);
      return {
        ok: false,
        target,
        model: res.upstreamModel,
        voiceName: res.voiceName,
        latencyMs,
        error: `Jeton généré mais le modèle "${res.upstreamModel}" est rejeté par l'API Gemini (${detail}). Configurez un identifiant de modèle Gemini Live valide.`,
      };
    }
  }

  const latencyMs = Math.max(1, Date.now() - startedAt);
  return {
    ok: true,
    target,
    model: res.upstreamModel,
    voiceName: res.voiceName,
    latencyMs,
  };
}

export async function getLiveDailyQuota(userId: string): Promise<LiveDailyQuotaSummary> {
  if (isConvexAuthConfigured()) {
    const auth = await getAuthenticatedConvexServer('getMyDailyQuota');
    if (!auth.ok) {
      throw new LiveBackendError({
        httpStatus: auth.error.httpStatus,
        code: auth.error.code,
        error: auth.error.error,
        retryable: auth.error.retryable,
        retryAfterSeconds: auth.error.retryAfterSeconds,
      });
    }
    try {
      const res = await auth.server.fetchAuthQuery(api.liveScheduler.getMyDailyQuota, {});
      if (!res) {
        throw new LiveBackendError({
          httpStatus: 401,
          code: 'LIVE_AUTH_REQUIRED',
          error: "Authentification requise pour consulter le quota vocal Live.",
          retryable: false,
        });
      }
      return res;
    } catch (err) {
      if (err instanceof LiveBackendError) throw err;
      const svcErr = toConvexServiceError('getMyDailyQuota', err);
      throw new LiveBackendError({
        httpStatus: svcErr.httpStatus,
        code: svcErr.code,
        error: svcErr.error,
        retryable: svcErr.retryable,
        retryAfterSeconds: svcErr.retryAfterSeconds,
      });
    }
  }

  await getEffectiveLiveConfig();
  return getInMemoryLiveScheduler().getDailyQuota(userId);
}

function mapSchedulerRejectionToError(params: {
  code?: string;
  reason: string;
  dailyQuota: LiveDailyQuotaSummary;
  tier?: string;
}): QuotaExceededError | LiveServiceError {
  if (params.code === 'KILL_SWITCH') {
    return {
      status: 'service_error',
      httpStatus: 503,
      code: 'AI_KILL_SWITCH',
      error: params.reason,
      retryable: false,
      retryAfterSeconds: 300,
    };
  }
  if (params.code === 'GLOBAL_BUDGET_EXCEEDED') {
    return {
      status: 'service_error',
      httpStatus: 503,
      code: 'GLOBAL_DAILY_BUDGET_EXCEEDED',
      error: params.reason,
      retryable: false,
      retryAfterSeconds: 300,
    };
  }
  if (params.code === 'CONCURRENCY_LIMIT') {
    return {
      status: 'service_error',
      httpStatus: 503,
      code: 'LIVE_CONCURRENCY_LIMIT',
      error: params.reason,
      retryable: true,
      retryAfterSeconds: 10,
    };
  }
  return {
    status: 'quota_exceeded',
    code: 'LIVE_DAILY_QUOTA_EXCEEDED',
    reason: params.reason,
    dailyQuota: params.dailyQuota,
    ...(params.tier !== undefined ? { upgradeAvailable: params.tier === 'free' } : {}),
  };
}

export async function buildLive1GrantedResponse(params: {
  userId: string;
  language: string;
  fallbackReason: FallbackReason;
  context?: LiveSessionContext;
  coachingMode?: LiveCoachingMode;
}): Promise<LiveSessionGranted | QuotaExceededError | LiveServiceError> {
  let localCfg: LiveAdminConfig | undefined;
  let runtimeOverride: LiveRuntimeConfigOverride | undefined;
  let sessionId: string;
  let maxDurationSec: number;
  let sessionExpiresAt: number;
  let leaseExpiresAt: number;
  let dailyQuota: LiveDailyQuotaSummary;

  if (isConvexAuthConfigured()) {
    const auth = await getAuthenticatedConvexServer('startLive1Session');
    if (!auth.ok) return auth.error;

    try {
      const res = await auth.server.fetchAuthMutation(
        api.liveScheduler.startLive1Session,
        {
          language: params.language,
        }
      );
      if (!res.ok) {
        return mapSchedulerRejectionToError({
          code: 'code' in res ? (res.code as string | undefined) : undefined,
          reason: res.reason,
          dailyQuota: res.dailyQuota,
          tier: res.tier,
        });
      }
      sessionId = res.session.sessionId;
      maxDurationSec = res.session.maxDurationSec;
      sessionExpiresAt = res.session.sessionExpiresAt;
      leaseExpiresAt =
        ('leaseExpiresAt' in res.session && typeof res.session.leaseExpiresAt === 'number'
          ? res.session.leaseExpiresAt
          : undefined) ?? res.session.sessionExpiresAt;
      dailyQuota = res.dailyQuota;
      runtimeOverride =
        'runtimeConfig' in res
          ? (res.runtimeConfig as LiveRuntimeConfigOverride | undefined)
          : undefined;
    } catch (err) {
      return toConvexServiceError('startLive1Session', err);
    }
  } else {
    localCfg = await getEffectiveLiveConfig();
    const started = getInMemoryLiveScheduler().startLive1Session(
      params.userId,
      params.language
    );
    if (!started.ok) {
      return mapSchedulerRejectionToError({
        code: 'code' in started ? (started.code as string | undefined) : undefined,
        reason: started.reason,
        dailyQuota: started.dailyQuota,
      });
    }
    sessionId = started.session.sessionId;
    maxDurationSec = started.session.maxDurationSec;
    sessionExpiresAt = started.session.sessionExpiresAt;
    leaseExpiresAt =
      ('leaseExpiresAt' in started.session &&
      typeof started.session.leaseExpiresAt === 'number'
        ? started.session.leaseExpiresAt
        : undefined) ?? started.session.sessionExpiresAt;
    dailyQuota = started.dailyQuota;
  }

  const minted = await mintLiveEphemeralToken({
    model: LIVE_MODELS.STANDARD,
    maxDurationSec,
    language: params.language,
    context: params.context,
    config: localCfg,
    runtimeOverride,
    coachingMode: params.coachingMode,
  });

  if (!minted.token) {
    await releaseLiveSlot({ userId: params.userId, sessionId }).catch((releaseErr) => {
      console.warn(
        '[live] Failed to release Live 1 session after token mint failure:',
        releaseErr instanceof Error ? releaseErr.message : releaseErr
      );
    });
    return {
      status: 'service_error',
      httpStatus: 503,
      code: 'LIVE_TOKEN_MINT_FAILED',
      error:
        minted.unavailableReason ??
        "Impossible d'initialiser la session Gemini Live (jeton éphémère indisponible).",
      retryable: true,
      retryAfterSeconds: 5,
    };
  }

  return {
    status: 'granted',
    model: LIVE_MODELS.STANDARD,
    upstreamModel: minted.upstreamModel,
    sessionId,
    maxDurationSec,
    heartbeatIntervalSec: LIVE_HEARTBEAT_INTERVAL_SEC,
    leaseExpiresAt,
    sessionExpiresAt,
    fallbackReason: params.fallbackReason,
    language: params.language,
    coachingMode: params.coachingMode ?? 'socratic',
    voiceName: minted.voiceName,
    ephemeralToken: minted.token,
    apiVersion: 'v1alpha',
    dailyQuota,
  };
}

async function buildDuplexGrantedResponse(
  lease: DuplexLeaseRecord,
  dailyQuota: LiveDailyQuotaSummary,
  context?: LiveSessionContext,
  config?: LiveAdminConfig,
  options?: {
    coachingMode?: LiveCoachingMode;
    runtimeOverride?: LiveRuntimeConfigOverride;
  }
): Promise<LiveSessionGranted | LiveServiceError> {
  const remainingSec = Math.max(
    1,
    Math.min(
      lease.maxDurationSec,
      dailyQuota.remainingSec,
      Math.ceil((lease.sessionExpiresAt - Date.now()) / 1000)
    )
  );
  const minted = await mintLiveEphemeralToken({
    model: LIVE_MODELS.DUPLEX,
    maxDurationSec: remainingSec,
    language: lease.language,
    context,
    config,
    runtimeOverride: options?.runtimeOverride,
    coachingMode: options?.coachingMode,
  });

  if (!minted.token) {
    await releaseLiveSlot({ userId: lease.userId, sessionId: lease.sessionId }).catch(
      (releaseErr) => {
        console.warn(
          '[live] Failed to release Duplex lease after token mint failure:',
          releaseErr instanceof Error ? releaseErr.message : releaseErr
        );
      }
    );
    return {
      status: 'service_error',
      httpStatus: 503,
      code: 'LIVE_TOKEN_MINT_FAILED',
      error:
        minted.unavailableReason ??
        "Impossible d'initialiser la session Gemini Live Duplex (jeton éphémère indisponible).",
      retryable: true,
      retryAfterSeconds: 5,
    };
  }

  return {
    status: 'granted',
    model: LIVE_MODELS.DUPLEX,
    upstreamModel: minted.upstreamModel,
    sessionId: lease.sessionId,
    maxDurationSec: remainingSec,
    heartbeatIntervalSec: LIVE_HEARTBEAT_INTERVAL_SEC,
    leaseExpiresAt: lease.leaseExpiresAt,
    sessionExpiresAt: lease.sessionExpiresAt,
    fallbackReason: null,
    language: lease.language,
    coachingMode: options?.coachingMode ?? 'socratic',
    voiceName: minted.voiceName,
    ephemeralToken: minted.token,
    apiVersion: 'v1alpha',
    dailyQuota,
  };
}

function buildQueuedResponse(params: {
  queueId: string;
  position: number;
  queueLength: number;
  estimatedWaitSec: number;
  expiresAt: number;
}): LiveSessionQueued {
  return {
    status: 'queued',
    requestedModel: LIVE_MODELS.DUPLEX,
    queueId: params.queueId,
    position: params.position,
    queueLength: params.queueLength,
    estimatedWaitSec: params.estimatedWaitSec,
    canFallbackNow: true,
    pollIntervalSec: LIVE_QUEUE_POLL_INTERVAL_SEC,
    expiresAt: params.expiresAt,
  };
}

export async function acquireDuplexSlotOrQueue(params: {
  userId: string;
  language: string;
  context?: LiveSessionContext;
  coachingMode?: LiveCoachingMode;
}): Promise<
  LiveSessionGranted | LiveSessionQueued | QuotaExceededError | LiveServiceError
> {
  if (isConvexAuthConfigured()) {
    const auth = await getAuthenticatedConvexServer('requestDuplexSlot');
    if (!auth.ok) return auth.error;

    try {
      const result = await auth.server.fetchAuthMutation(
        api.liveScheduler.requestDuplexSlot,
        {
          language: params.language,
        }
      );

      if (result.status === 'quota_exceeded') {
        return mapSchedulerRejectionToError({
          code: 'code' in result ? (result.code as string | undefined) : undefined,
          reason: result.reason,
          dailyQuota: result.dailyQuota,
          tier: result.tier,
        });
      }

      if (result.status === 'granted') {
        const runtimeOverride =
          'runtimeConfig' in result
            ? (result.runtimeConfig as LiveRuntimeConfigOverride | undefined)
            : undefined;
        return buildDuplexGrantedResponse(
          result.lease,
          result.dailyQuota,
          params.context,
          undefined,
          {
            coachingMode: params.coachingMode,
            runtimeOverride,
          }
        );
      }

      return buildQueuedResponse({
        queueId: result.queueId,
        position: result.position,
        queueLength: result.queueLength,
        estimatedWaitSec: result.estimatedWaitSec,
        expiresAt: result.expiresAt,
      });
    } catch (err) {
      return toConvexServiceError('requestDuplexSlot', err);
    }
  }

  const cfg = await getEffectiveLiveConfig();
  const scheduler = getInMemoryLiveScheduler();
  const res = scheduler.requestSlot(params.userId, params.language);
  if (res.status === 'quota_exceeded') {
    return mapSchedulerRejectionToError({
      code: 'code' in res ? (res.code as string | undefined) : undefined,
      reason: res.reason,
      dailyQuota: res.dailyQuota,
    });
  }
  if (res.status === 'granted') {
    return buildDuplexGrantedResponse(res.lease, res.dailyQuota, params.context, cfg, {
      coachingMode: params.coachingMode,
    });
  }

  return buildQueuedResponse({
    queueId: res.entry.queueId,
    position: res.position,
    queueLength: res.queueLength,
    estimatedWaitSec: res.estimatedWaitSec,
    expiresAt: res.entry.expiresAt,
  });
}

export async function pollDuplexQueueStatus(params: {
  userId: string;
  queueId?: string;
  context?: LiveSessionContext;
  coachingMode?: LiveCoachingMode;
}): Promise<LiveQueueStatusResponse | LiveServiceError> {
  if (isConvexAuthConfigured()) {
    const auth = await getAuthenticatedConvexServer('pollQueueStatus');
    if (!auth.ok) return auth.error;

    try {
      const result = await auth.server.fetchAuthMutation(
        api.liveScheduler.pollQueueStatus,
        {
          queueId: params.queueId,
        }
      );

      if (result.status === 'granted') {
        const runtimeOverride =
          'runtimeConfig' in result
            ? (result.runtimeConfig as LiveRuntimeConfigOverride | undefined)
            : undefined;
        return buildDuplexGrantedResponse(
          result.lease,
          result.dailyQuota,
          params.context,
          undefined,
          {
            coachingMode: params.coachingMode,
            runtimeOverride,
          }
        );
      }
      if (result.status === 'queued') {
        return buildQueuedResponse({
          queueId: result.queueId,
          position: result.position,
          queueLength: result.queueLength,
          estimatedWaitSec: result.estimatedWaitSec,
          expiresAt: result.expiresAt,
        });
      }
      return { status: result.status, reason: result.reason };
    } catch (err) {
      return toConvexServiceError('pollQueueStatus', err);
    }
  }

  const cfg = await getEffectiveLiveConfig();
  const scheduler = getInMemoryLiveScheduler();
  const res = scheduler.pollQueue(params.userId, params.queueId);
  if (res.status === 'granted') {
    return buildDuplexGrantedResponse(res.lease, res.dailyQuota, params.context, cfg, {
      coachingMode: params.coachingMode,
    });
  }
  if (res.status === 'queued') {
    return buildQueuedResponse({
      queueId: res.entry.queueId,
      position: res.position,
      queueLength: res.queueLength,
      estimatedWaitSec: res.estimatedWaitSec,
      expiresAt: res.entry.expiresAt,
    });
  }
  return { status: res.status, reason: res.reason };
}

export async function sendDuplexHeartbeat(params: {
  userId: string;
  sessionId: string;
}): Promise<
  | { ok: true; payload: LiveHeartbeatResponse }
  | {
      ok: false;
      status: number;
      error: string;
      code?: string;
      retryable?: boolean;
      retryAfterSeconds?: number;
    }
> {
  const isLive1 = params.sessionId.startsWith('live1_');

  if (isLive1) {
    if (isConvexAuthConfigured()) {
      const auth = await getAuthenticatedConvexServer('heartbeatLive1Session');
      if (!auth.ok) {
        return {
          ok: false,
          status: auth.error.httpStatus,
          error: auth.error.error,
          code: auth.error.code,
          retryable: auth.error.retryable,
          retryAfterSeconds: auth.error.retryAfterSeconds,
        };
      }
      try {
        const result = await auth.server.fetchAuthMutation(
          api.liveScheduler.heartbeatLive1Session,
          {
            sessionId: params.sessionId,
          }
        );
        if (result.ok) {
          const leaseExpiresAt =
            ('leaseExpiresAt' in result && typeof result.leaseExpiresAt === 'number'
              ? result.leaseExpiresAt
              : undefined) ?? result.sessionExpiresAt;
          return {
            ok: true,
            payload: {
              ok: true,
              sessionId: params.sessionId,
              model: LIVE_MODELS.STANDARD,
              remainingSec: result.remainingSec,
              leaseExpiresAt,
              sessionExpiresAt: result.sessionExpiresAt,
              dailyQuota: result.dailyQuota,
            },
          };
        }
        return {
          ok: false,
          status: result.code === 'FORBIDDEN' ? 403 : 410,
          error: result.reason,
          code: result.code,
          retryable: false,
        };
      } catch (err) {
        const svcErr = toConvexServiceError('heartbeatLive1Session', err);
        return {
          ok: false,
          status: svcErr.httpStatus,
          error: svcErr.error,
          code: svcErr.code,
          retryable: svcErr.retryable,
          retryAfterSeconds: svcErr.retryAfterSeconds,
        };
      }
    }

    await getEffectiveLiveConfig();
    const res = getInMemoryLiveScheduler().heartbeatLive1(
      params.userId,
      params.sessionId
    );
    if (!res.ok) {
      return {
        ok: false,
        status: res.code === 'FORBIDDEN' ? 403 : 410,
        error: res.reason,
        code: res.code,
        retryable: false,
      };
    }
    const leaseExpiresAt =
      ('leaseExpiresAt' in res && typeof res.leaseExpiresAt === 'number'
        ? res.leaseExpiresAt
        : undefined) ?? res.sessionExpiresAt;
    return {
      ok: true,
      payload: {
        ok: true,
        sessionId: params.sessionId,
        model: LIVE_MODELS.STANDARD,
        remainingSec: res.remainingSec,
        leaseExpiresAt,
        sessionExpiresAt: res.sessionExpiresAt,
        dailyQuota: res.dailyQuota,
      },
    };
  }

  if (isConvexAuthConfigured()) {
    const auth = await getAuthenticatedConvexServer('heartbeatLease');
    if (!auth.ok) {
      return {
        ok: false,
        status: auth.error.httpStatus,
        error: auth.error.error,
        code: auth.error.code,
        retryable: auth.error.retryable,
        retryAfterSeconds: auth.error.retryAfterSeconds,
      };
    }
    try {
      const result = await auth.server.fetchAuthMutation(
        api.liveScheduler.heartbeatLease,
        {
          sessionId: params.sessionId,
        }
      );

      if (result.ok) {
        return {
          ok: true,
          payload: {
            ok: true,
            sessionId: result.lease.sessionId,
            model: LIVE_MODELS.DUPLEX,
            remainingSec: result.remainingSec,
            leaseExpiresAt: result.lease.leaseExpiresAt,
            sessionExpiresAt: result.lease.sessionExpiresAt,
            dailyQuota: result.dailyQuota,
          },
        };
      }

      return {
        ok: false,
        status: result.code === 'FORBIDDEN' ? 403 : 410,
        error: result.reason,
        code: result.code,
        retryable: false,
      };
    } catch (err) {
      const svcErr = toConvexServiceError('heartbeatLease', err);
      return {
        ok: false,
        status: svcErr.httpStatus,
        error: svcErr.error,
        code: svcErr.code,
        retryable: svcErr.retryable,
        retryAfterSeconds: svcErr.retryAfterSeconds,
      };
    }
  }

  await getEffectiveLiveConfig();
  const scheduler = getInMemoryLiveScheduler();
  const res = scheduler.heartbeat(params.userId, params.sessionId);
  if (!res.ok) {
    return {
      ok: false,
      status: res.code === 'FORBIDDEN' ? 403 : 410,
      error: res.reason,
      code: res.code,
      retryable: false,
    };
  }

  return {
    ok: true,
    payload: {
      ok: true,
      sessionId: res.lease.sessionId,
      model: LIVE_MODELS.DUPLEX,
      remainingSec: res.remainingSec,
      leaseExpiresAt: res.lease.leaseExpiresAt,
      sessionExpiresAt: res.lease.sessionExpiresAt,
      dailyQuota: res.dailyQuota,
    },
  };
}

export async function releaseLiveSlot(params: {
  userId: string;
  sessionId?: string;
  queueId?: string;
}): Promise<{
  released: boolean;
  dailyQuota?: LiveDailyQuotaSummary;
  httpStatus?: 401 | 503;
  error?: string;
  code?: string;
  retryable?: boolean;
}> {
  if (isConvexAuthConfigured()) {
    const auth = await getAuthenticatedConvexServer('releaseSlot');
    if (!auth.ok) {
      return {
        released: false,
        httpStatus: auth.error.httpStatus,
        error: auth.error.error,
        code: auth.error.code,
        retryable: auth.error.retryable,
      };
    }
    try {
      const result = await auth.server.fetchAuthMutation(
        api.liveScheduler.releaseSlot,
        {
          sessionId: params.sessionId,
          queueId: params.queueId,
        }
      );
      return { released: result.released, dailyQuota: result.dailyQuota };
    } catch (err) {
      const svcErr = toConvexServiceError('releaseSlot', err);
      return {
        released: false,
        httpStatus: svcErr.httpStatus,
        error: svcErr.error,
        code: svcErr.code,
        retryable: svcErr.retryable,
      };
    }
  }

  await getEffectiveLiveConfig();
  const scheduler = getInMemoryLiveScheduler();
  const res = scheduler.release(params.userId, {
    sessionId: params.sessionId,
    queueId: params.queueId,
  });
  return { released: res.released, dailyQuota: res.dailyQuota };
}
