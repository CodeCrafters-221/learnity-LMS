import { GoogleGenAI, Modality } from '@google/genai';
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

export type QuotaExceededError = {
  status: 'quota_exceeded';
  code: 'LIVE_DAILY_QUOTA_EXCEEDED';
  reason: string;
  dailyQuota: LiveDailyQuotaSummary;
  upgradeAvailable?: boolean;
};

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
    const convexServer = getConvexAuthNextServer();
    if (convexServer) {
      try {
        const remote = await convexServer.fetchAuthQuery(
          api.liveScheduler.getLiveConfig,
          {}
        );
        if (remote) {
          const sanitized = sanitizeLiveAdminConfig(remote);
          setInMemoryLiveConfigOverride({
            maxConcurrentSessions: sanitized.maxConcurrentSessions,
            dailyQuotaSec: sanitized.dailyQuotaSec,
            maxDurationSec: sanitized.maxDurationSec,
          });
          return sanitized;
        }
      } catch {
        // fall through to local store / env defaults
      }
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

function resolveUpstreamLiveModel(
  model: LiveModelId,
  cfg?: LiveAdminConfig
): string {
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
  cfg?: LiveAdminConfig
): LiveVoiceName {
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

  return `You are Learnity Live Coach. Always respond in ${langLabel}. ${surfaceHint} ${modeHint} ${visionNote} ${duplexNote}`;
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
  coachingMode?: LiveCoachingMode;
}): Promise<{
  token: string | null;
  upstreamModel: string;
  voiceName: LiveVoiceName;
  unavailableReason?: string;
}> {
  const upstreamModel = resolveUpstreamLiveModel(params.model, params.config);
  const voiceName = resolveVoiceName(params.model, params.config);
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
    const expireTime = new Date(nowMs + params.maxDurationSec * 1000).toISOString();
    const newSessionExpireTime = new Date(nowMs + 60_000).toISOString();

    const authToken = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model: upstreamModel,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName,
                },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: buildLiveSystemInstruction(
              params.model,
              params.language,
              params.context,
              params.coachingMode
            ),
          },
        },
        lockAdditionalFields: [],
      },
    });

    if (!authToken?.name) {
      return {
        token: null,
        upstreamModel,
        voiceName,
        unavailableReason: 'Jeton éphémère Gemini Live vide.',
      };
    }

    return { token: authToken.name, upstreamModel, voiceName };
  } catch (err) {
    console.warn(
      '[live] Failed to mint Gemini ephemeral auth token:',
      err instanceof Error ? err.message : err
    );
    return {
      token: null,
      upstreamModel,
      voiceName,
      unavailableReason: `Impossible de créer un jeton éphémère pour "${upstreamModel}" (vérifiez GEMINI_API_KEY ou définissez GEMINI_LIVE_STANDARD_MODEL / GEMINI_LIVE_DUPLEX_MODEL).`,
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
  const latencyMs = Math.max(1, Date.now() - startedAt);
  if (!res.token) {
    return {
      ok: false,
      target,
      model: res.upstreamModel,
      voiceName: res.voiceName,
      latencyMs,
      error: res.unavailableReason ?? 'Échec de génération du jeton éphémère.',
    };
  }
  return {
    ok: true,
    target,
    model: res.upstreamModel,
    voiceName: res.voiceName,
    latencyMs,
  };
}

export async function getLiveDailyQuota(userId: string): Promise<LiveDailyQuotaSummary> {
  const cfg = await getEffectiveLiveConfig();
  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    if (convexServer) {
      try {
        const res = await convexServer.fetchAuthQuery(api.liveScheduler.getMyDailyQuota, {});
        if (res) return res;
      } catch {
        // fall through to in-memory
      }
    }
  }
  return getInMemoryLiveScheduler().getDailyQuota(userId);
}

export async function buildLive1GrantedResponse(params: {
  userId: string;
  language: string;
  fallbackReason: FallbackReason;
  context?: LiveSessionContext;
  coachingMode?: LiveCoachingMode;
}): Promise<LiveSessionGranted | QuotaExceededError> {
  const cfg = await getEffectiveLiveConfig();
  let sessionId: string | null = null;
  let maxDurationSec = cfg.maxDurationSec;
  let sessionExpiresAt = Date.now() + cfg.maxDurationSec * 1000;
  let dailyQuota: LiveDailyQuotaSummary | null = null;

  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    if (convexServer) {
      try {
        const res = await convexServer.fetchAuthMutation(
          api.liveScheduler.startLive1Session,
          {
            language: params.language,
          }
        );
        if (!res.ok) {
          return {
            status: 'quota_exceeded',
            code: 'LIVE_DAILY_QUOTA_EXCEEDED',
            reason: res.reason,
            dailyQuota: res.dailyQuota,
            upgradeAvailable: res.tier === 'free',
          };
        }
        sessionId = res.session.sessionId;
        maxDurationSec = res.session.maxDurationSec;
        sessionExpiresAt = res.session.sessionExpiresAt;
        dailyQuota = res.dailyQuota;
      } catch (err) {
        console.warn(
          '[live] Convex startLive1Session unavailable, falling back to in-memory:',
          err instanceof Error ? err.message : err
        );
      }
    }
  }

  if (!sessionId || !dailyQuota) {
    const started = getInMemoryLiveScheduler().startLive1Session(
      params.userId,
      params.language
    );
    if (!started.ok) {
      return {
        status: 'quota_exceeded',
        code: 'LIVE_DAILY_QUOTA_EXCEEDED',
        reason: started.reason,
        dailyQuota: started.dailyQuota,
      };
    }
    sessionId = started.session.sessionId;
    maxDurationSec = started.session.maxDurationSec;
    sessionExpiresAt = started.session.sessionExpiresAt;
    dailyQuota = started.dailyQuota;
  }

  const minted = await mintLiveEphemeralToken({
    model: LIVE_MODELS.STANDARD,
    maxDurationSec,
    language: params.language,
    context: params.context,
    config: cfg,
    coachingMode: params.coachingMode,
  });

  return {
    status: 'granted',
    model: LIVE_MODELS.STANDARD,
    upstreamModel: minted.upstreamModel,
    sessionId,
    maxDurationSec,
    heartbeatIntervalSec: LIVE_HEARTBEAT_INTERVAL_SEC,
    leaseExpiresAt: sessionExpiresAt,
    sessionExpiresAt,
    fallbackReason: params.fallbackReason,
    language: params.language,
    coachingMode: params.coachingMode ?? 'socratic',
    voiceName: minted.voiceName,
    ephemeralToken: minted.token,
    apiVersion: 'v1alpha',
    dailyQuota,
    ...(minted.unavailableReason
      ? { ephemeralTokenUnavailableReason: minted.unavailableReason }
      : {}),
  };
}

async function buildDuplexGrantedResponse(
  lease: DuplexLeaseRecord,
  dailyQuota: LiveDailyQuotaSummary,
  context?: LiveSessionContext,
  config?: LiveAdminConfig,
  options?: { coachingMode?: LiveCoachingMode }
): Promise<LiveSessionGranted> {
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
    coachingMode: options?.coachingMode,
  });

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
    ...(minted.unavailableReason
      ? { ephemeralTokenUnavailableReason: minted.unavailableReason }
      : {}),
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
}): Promise<LiveSessionGranted | LiveSessionQueued | QuotaExceededError> {
  const cfg = await getEffectiveLiveConfig();
  const speechOptions = {
    coachingMode: params.coachingMode,
  };

  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    if (convexServer) {
      try {
        const result = await convexServer.fetchAuthMutation(
          api.liveScheduler.requestDuplexSlot,
          {
            language: params.language,
          }
        );

        if (result.status === 'quota_exceeded') {
          return {
            status: 'quota_exceeded',
            code: 'LIVE_DAILY_QUOTA_EXCEEDED',
            reason: result.reason,
            dailyQuota: result.dailyQuota,
            upgradeAvailable: result.tier === 'free',
          };
        }

        if (result.status === 'granted') {
          return buildDuplexGrantedResponse(
            result.lease,
            result.dailyQuota,
            params.context,
            cfg,
            speechOptions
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
        console.warn(
          '[live] Convex requestDuplexSlot unavailable, falling back to in-memory scheduler:',
          err instanceof Error ? err.message : err
        );
      }
    }
  }

  const scheduler = getInMemoryLiveScheduler();
  const res = scheduler.requestSlot(params.userId, params.language);
  if (res.status === 'quota_exceeded') {
    return {
      status: 'quota_exceeded',
      code: 'LIVE_DAILY_QUOTA_EXCEEDED',
      reason: res.reason,
      dailyQuota: res.dailyQuota,
    };
  }
  if (res.status === 'granted') {
    return buildDuplexGrantedResponse(
      res.lease,
      res.dailyQuota,
      params.context,
      cfg,
      speechOptions
    );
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
}): Promise<LiveQueueStatusResponse> {
  const cfg = await getEffectiveLiveConfig();
  const speechOptions = {
    coachingMode: params.coachingMode,
  };

  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    if (convexServer) {
      try {
        const result = await convexServer.fetchAuthMutation(
          api.liveScheduler.pollQueueStatus,
          {
            queueId: params.queueId,
          }
        );

        if (result.status === 'granted') {
          return buildDuplexGrantedResponse(
            result.lease,
            result.dailyQuota,
            params.context,
            cfg,
            speechOptions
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
        console.warn(
          '[live] Convex pollQueueStatus unavailable, falling back to in-memory scheduler:',
          err instanceof Error ? err.message : err
        );
      }
    }
  }

  const scheduler = getInMemoryLiveScheduler();
  const res = scheduler.pollQueue(params.userId, params.queueId);
  if (res.status === 'granted') {
    return buildDuplexGrantedResponse(
      res.lease,
      res.dailyQuota,
      params.context,
      cfg,
      speechOptions
    );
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
  | { ok: false; status: number; error: string }
> {
  const cfg = await getEffectiveLiveConfig();
  const isLive1 = params.sessionId.startsWith('live1_');

  if (isLive1) {
    if (isConvexAuthConfigured()) {
      const convexServer = getConvexAuthNextServer();
      if (convexServer) {
        try {
          const result = await convexServer.fetchAuthMutation(
            api.liveScheduler.heartbeatLive1Session,
            {
              sessionId: params.sessionId,
            }
          );
          if (result.ok) {
            return {
              ok: true,
              payload: {
                ok: true,
                sessionId: params.sessionId,
                model: LIVE_MODELS.STANDARD,
                remainingSec: result.remainingSec,
                leaseExpiresAt: result.sessionExpiresAt,
                sessionExpiresAt: result.sessionExpiresAt,
                dailyQuota: result.dailyQuota,
              },
            };
          }
          return {
            ok: false,
            status: result.code === 'FORBIDDEN' ? 403 : 410,
            error: result.reason,
          };
        } catch (err) {
          console.warn(
            '[live] Convex heartbeatLive1Session unavailable, falling back to in-memory:',
            err instanceof Error ? err.message : err
          );
        }
      }
    }

    const res = getInMemoryLiveScheduler().heartbeatLive1(
      params.userId,
      params.sessionId
    );
    if (!res.ok) {
      return {
        ok: false,
        status: res.code === 'FORBIDDEN' ? 403 : 410,
        error: res.reason,
      };
    }
    return {
      ok: true,
      payload: {
        ok: true,
        sessionId: params.sessionId,
        model: LIVE_MODELS.STANDARD,
        remainingSec: res.remainingSec,
        leaseExpiresAt: res.sessionExpiresAt,
        sessionExpiresAt: res.sessionExpiresAt,
        dailyQuota: res.dailyQuota,
      },
    };
  }

  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    if (convexServer) {
      try {
        const result = await convexServer.fetchAuthMutation(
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
        };
      } catch (err) {
        console.warn(
          '[live] Convex heartbeatLease unavailable, falling back to in-memory scheduler:',
          err instanceof Error ? err.message : err
        );
      }
    }
  }

  const scheduler = getInMemoryLiveScheduler();
  const res = scheduler.heartbeat(params.userId, params.sessionId);
  if (!res.ok) {
    return {
      ok: false,
      status: res.code === 'FORBIDDEN' ? 403 : 410,
      error: res.reason,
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
}): Promise<{ released: boolean; dailyQuota?: LiveDailyQuotaSummary }> {
  const cfg = await getEffectiveLiveConfig();

  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    if (convexServer) {
      try {
        const result = await convexServer.fetchAuthMutation(
          api.liveScheduler.releaseSlot,
          {
            sessionId: params.sessionId,
            queueId: params.queueId,
          }
        );
        return { released: result.released, dailyQuota: result.dailyQuota };
      } catch (err) {
        console.warn(
          '[live] Convex releaseSlot unavailable, falling back to in-memory scheduler:',
          err instanceof Error ? err.message : err
        );
      }
    }
  }

  const scheduler = getInMemoryLiveScheduler();
  const res = scheduler.release(params.userId, {
    sessionId: params.sessionId,
    queueId: params.queueId,
  });
  return { released: res.released, dailyQuota: res.dailyQuota };
}
