import { GoogleGenAI, Modality } from '@google/genai';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import { api } from '@/convex/_generated/api';
import {
  LIVE_HEARTBEAT_INTERVAL_SEC,
  LIVE_MODELS,
  LIVE_QUEUE_POLL_INTERVAL_SEC,
  type FallbackReason,
  type LiveAdminConfig,
  type LiveAdminStats,
  type LiveDailyQuotaSummary,
  type LiveModelId,
  type LiveSessionContext,
  type LiveSessionGranted,
  type LiveSessionQueued,
  type LiveQueueStatusResponse,
  type LiveHeartbeatResponse,
} from './types';
import {
  getInMemoryLiveScheduler,
  readSchedulerConfigFromEnv,
  setInMemoryLiveConfigOverride,
  type DuplexLeaseRecord,
} from './scheduler';
import { LIVE_VISUAL_TOOL_DECLARATIONS } from './visual-tools';

export type QuotaExceededError = {
  status: 'quota_exceeded';
  code: 'LIVE_DAILY_QUOTA_EXCEEDED';
  reason: string;
  dailyQuota: LiveDailyQuotaSummary;
};

function getConfiguredGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY' || key.length < 10) {
    return null;
  }
  return key;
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

  const rawDuration =
    typeof input.maxDurationSec === 'number' && Number.isFinite(input.maxDurationSec)
      ? Math.max(60, Math.min(3600, Math.floor(input.maxDurationSec)))
      : defaults.maxDurationSec;
  const maxDurationSec = Math.min(rawDuration, dailyQuotaSec);

  const duplexUpstreamModel =
    typeof input.duplexUpstreamModel === 'string' && input.duplexUpstreamModel.trim()
      ? input.duplexUpstreamModel.trim().slice(0, 100)
      : defaults.duplexUpstreamModel;

  const standardUpstreamModel =
    typeof input.standardUpstreamModel === 'string' && input.standardUpstreamModel.trim()
      ? input.standardUpstreamModel.trim().slice(0, 100)
      : defaults.standardUpstreamModel;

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

export async function saveLiveAdminConfig(
  patch: Partial<LiveAdminConfig>,
  actorName: string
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
        });
      } catch (err) {
        console.warn(
          '[live] Convex updateLiveConfig unavailable, persisting in local store:',
          err instanceof Error ? err.message : err
        );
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
            queueLength: remote.queueLength,
            maxConcurrentSessions: cfg.maxConcurrentSessions,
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
    queueLength: localStats.queueLength,
    maxConcurrentSessions: cfg.maxConcurrentSessions,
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

function buildLiveSystemInstruction(
  model: LiveModelId,
  language: string,
  context?: LiveSessionContext
): string {
  const langLabel = language.startsWith('en') ? 'English' : 'French';
  const surfaceHint =
    context?.surface === 'lab'
      ? `The learner is coding in the Learnity interactive practice lab${context.title ? ` (${context.title})` : ''}. Guide them step by step without spoiling the full solution.`
      : context?.surface === 'prepa'
        ? `The learner is preparing for an exam${context.title ? ` (${context.title})` : ''}. Conduct an active oral coaching session.`
        : `The learner is using the Learnity AI Tutor${context?.title ? ` on "${context.title}"` : ''}. Keep answers concise, encouraging, and pedagogical.`;

  const visionNote =
    'You receive the visible text of the current Learnity LMS page, a map of [Sections disponibles] with their exact data-section-id values, and optionally live screen-share or camera frames. Actively refer to what you see on the site (lesson content, code editor, errors, UI) when coaching the learner.';

  const visualToolsNote =
    'You can visually guide the learner using three client tools: (1) focus_lesson_section(sectionId, highlightText?) to scroll smoothly to a section from [Sections disponibles] and highlight a short verbatim passage you are explaining; (2) show_diagram(title, mermaidCode) to draw a clean Mermaid diagram on the Whiteboard drawer; (3) show_table(title, headers, rows) to show a compact comparison table on the Whiteboard. Use these tools sparingly and naturally synced with your speech — never spam multiple visual actions in a row, and only reference sectionId values present on the page.';

  const duplexNote =
    model === LIVE_MODELS.DUPLEX
      ? 'You are running in full-duplex voice mode: stay concise, natural, and responsive to interruptions.'
      : 'Speak clearly and concisely in turn-based live voice mode.';

  return `You are Learnity Live Coach. Respond in ${langLabel}. ${surfaceHint} ${visionNote} ${visualToolsNote} ${duplexNote}`;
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
}): Promise<{ token: string | null; upstreamModel: string; unavailableReason?: string }> {
  const upstreamModel = resolveUpstreamLiveModel(params.model, params.config);
  const apiKey = getConfiguredGeminiApiKey();
  if (!apiKey) {
    return {
      token: null,
      upstreamModel,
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
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: buildLiveSystemInstruction(
              params.model,
              params.language,
              params.context
            ),
            tools: [{ functionDeclarations: LIVE_VISUAL_TOOL_DECLARATIONS }],
          },
        },
        lockAdditionalFields: [],
      },
    });

    if (!authToken?.name) {
      return {
        token: null,
        upstreamModel,
        unavailableReason: 'Jeton éphémère Gemini Live vide.',
      };
    }

    return { token: authToken.name, upstreamModel };
  } catch (err) {
    console.warn(
      '[live] Failed to mint Gemini ephemeral auth token:',
      err instanceof Error ? err.message : err
    );
    return {
      token: null,
      upstreamModel,
      unavailableReason: `Impossible de créer un jeton éphémère pour "${upstreamModel}" (vérifiez GEMINI_API_KEY ou définissez GEMINI_LIVE_STANDARD_MODEL / GEMINI_LIVE_DUPLEX_MODEL).`,
    };
  }
}

export async function getLiveDailyQuota(userId: string): Promise<LiveDailyQuotaSummary> {
  const cfg = await getEffectiveLiveConfig();
  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    if (convexServer) {
      try {
        const res = await convexServer.fetchAuthQuery(api.liveScheduler.getMyDailyQuota, {
          dailyQuotaSec: cfg.dailyQuotaSec,
        });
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
            maxDurationSec: cfg.maxDurationSec,
            dailyQuotaSec: cfg.dailyQuotaSec,
          }
        );
        if (!res.ok) {
          return {
            status: 'quota_exceeded',
            code: 'LIVE_DAILY_QUOTA_EXCEEDED',
            reason: res.reason,
            dailyQuota: res.dailyQuota,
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
  config?: LiveAdminConfig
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
}): Promise<LiveSessionGranted | LiveSessionQueued | QuotaExceededError> {
  const cfg = await getEffectiveLiveConfig();

  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    if (convexServer) {
      try {
        const result = await convexServer.fetchAuthMutation(
          api.liveScheduler.requestDuplexSlot,
          {
            language: params.language,
            maxConcurrentSessions: cfg.maxConcurrentSessions,
            maxDurationSec: cfg.maxDurationSec,
            dailyQuotaSec: cfg.dailyQuotaSec,
          }
        );

        if (result.status === 'quota_exceeded') {
          return {
            status: 'quota_exceeded',
            code: 'LIVE_DAILY_QUOTA_EXCEEDED',
            reason: result.reason,
            dailyQuota: result.dailyQuota,
          };
        }

        if (result.status === 'granted') {
          return buildDuplexGrantedResponse(
            result.lease,
            result.dailyQuota,
            params.context,
            cfg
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
    return buildDuplexGrantedResponse(res.lease, res.dailyQuota, params.context, cfg);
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
}): Promise<LiveQueueStatusResponse> {
  const cfg = await getEffectiveLiveConfig();

  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    if (convexServer) {
      try {
        const result = await convexServer.fetchAuthMutation(
          api.liveScheduler.pollQueueStatus,
          {
            queueId: params.queueId,
            maxConcurrentSessions: cfg.maxConcurrentSessions,
            maxDurationSec: cfg.maxDurationSec,
            dailyQuotaSec: cfg.dailyQuotaSec,
          }
        );

        if (result.status === 'granted') {
          return buildDuplexGrantedResponse(
            result.lease,
            result.dailyQuota,
            params.context,
            cfg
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
    return buildDuplexGrantedResponse(res.lease, res.dailyQuota, params.context, cfg);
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
              dailyQuotaSec: cfg.dailyQuotaSec,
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
            maxConcurrentSessions: cfg.maxConcurrentSessions,
            maxDurationSec: cfg.maxDurationSec,
            dailyQuotaSec: cfg.dailyQuotaSec,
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
            maxConcurrentSessions: cfg.maxConcurrentSessions,
            maxDurationSec: cfg.maxDurationSec,
            dailyQuotaSec: cfg.dailyQuotaSec,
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
