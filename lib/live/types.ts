export const LIVE_MODELS = {
  DUPLEX: 'gemini-live-duplex-1',
  STANDARD: 'gemini-live-1',
} as const;

export type LiveModelId = (typeof LIVE_MODELS)[keyof typeof LIVE_MODELS];

export type FallbackReason =
  | 'opt_in_disabled'
  | 'unsupported_language'
  | 'user_requested_fallback'
  | 'duplex_connect_timeout'
  | 'duplex_connect_error'
  | 'slot_unavailable'
  | null;

export const DEFAULT_DUPLEX_MAX_CONCURRENT_SESSIONS = 1;
export const DEFAULT_LIVE_DAILY_QUOTA_SEC = 540; // 9 minutes per day
export const DEFAULT_DUPLEX_MAX_DURATION_SEC = 540; // capped by 9-min daily quota
export const DEFAULT_LIVE1_MAX_DURATION_SEC = 540; // capped by 9-min daily quota
export const LIVE_HEARTBEAT_INTERVAL_SEC = 30;
export const LIVE_HEARTBEAT_GRACE_SEC = 75;
export const LIVE_QUEUE_ENTRY_TTL_SEC = 45;
export const LIVE_QUEUE_POLL_INTERVAL_SEC = 3;
export const LIVE_CONNECT_FALLBACK_TIMEOUT_MS = 7_000;

export const LIVE_VOICES = ['Aoede', 'Puck', 'Charon', 'Kore', 'Fenrir'] as const;
export type LiveVoiceName = (typeof LIVE_VOICES)[number];

export type LiveCoachingMode = 'socratic' | 'direct' | 'oral_exam';

export interface LiveTranscriptEntry {
  id: string;
  role: 'user' | 'coach';
  text: string;
  timestamp: number;
}

export interface LiveSessionContext {
  surface: 'tutor' | 'lab' | 'prepa';
  courseId?: string;
  lessonId?: string;
  exerciseSlug?: string;
  title?: string;
}

export interface RequestLiveSessionPayload {
  optInDuplex: boolean;
  language: string;
  forceFallback?: boolean;
  fallbackReason?: Exclude<FallbackReason, null>;
  coachingMode?: LiveCoachingMode;
  context?: LiveSessionContext;
}

export interface LiveDailyQuotaSummary {
  dateKey: string;
  limitSec: number;
  usedSec: number;
  remainingSec: number;
}

export interface LiveAdminConfig {
  duplexEnabled: boolean;
  maxConcurrentSessions: number;
  dailyQuotaSec: number;
  maxDurationSec: number;
  duplexUpstreamModel: string;
  standardUpstreamModel: string;
  duplexVoiceName?: string;
  standardVoiceName?: string;
  updatedAt?: number;
  updatedBy?: string;
}

export interface LiveTierQuotasSec {
  free: number;
  premium: number;
  instructor: number;
  admin: number;
}

export interface LiveAdminStats {
  activeDuplexLeases: number;
  activeLive1Sessions: number;
  queueLength: number;
  maxConcurrentSessions: number;
  aiKillSwitch?: boolean;
  quotasManagedByTier?: boolean;
  tierQuotasSec?: LiveTierQuotasSec;
}

export interface LiveSessionGranted {
  status: 'granted';
  model: LiveModelId;
  upstreamModel: string;
  sessionId: string;
  maxDurationSec: number;
  heartbeatIntervalSec: number;
  leaseExpiresAt: number;
  sessionExpiresAt: number;
  fallbackReason: FallbackReason;
  language: string;
  coachingMode?: LiveCoachingMode;
  voiceName?: string;
  ephemeralToken: string | null;
  apiVersion: 'v1alpha';
  ephemeralTokenUnavailableReason?: string;
  dailyQuota: LiveDailyQuotaSummary;
}

export interface LiveSessionQueued {
  status: 'queued';
  requestedModel: typeof LIVE_MODELS.DUPLEX;
  queueId: string;
  position: number;
  queueLength: number;
  estimatedWaitSec: number;
  canFallbackNow: boolean;
  pollIntervalSec: number;
  expiresAt: number;
}

export type LiveSessionResponse = LiveSessionGranted | LiveSessionQueued;

export type LiveQueueStatusResponse =
  | LiveSessionGranted
  | LiveSessionQueued
  | {
      status: 'expired' | 'not_found';
      reason: string;
    };

export interface LiveHeartbeatPayload {
  sessionId: string;
}

export interface LiveHeartbeatResponse {
  ok: true;
  sessionId: string;
  model: LiveModelId;
  remainingSec: number;
  leaseExpiresAt: number;
  sessionExpiresAt: number;
  dailyQuota: LiveDailyQuotaSummary;
}

export interface LiveReleasePayload {
  sessionId?: string;
  queueId?: string;
  reason?: string;
}

export interface LiveReleaseResponse {
  released: boolean;
  promotedUserId?: string | null;
}

/**
 * Normalizes a BCP-47 language tag (e.g. "en-US" -> "en-us", "fr" -> "fr").
 */
export function normalizeLiveLanguage(language: string | undefined | null): string {
  const cleaned = (language ?? '').trim().toLowerCase().replace(/_/g, '-');
  if (!cleaned) return 'fr';
  return cleaned.slice(0, 16);
}

/**
 * `gemini-live-duplex-1` is currently optimized for English sessions.
 * Any non-English session automatically falls back to `gemini-live-1`.
 */
export function isDuplexLanguageSupported(language: string | undefined | null): boolean {
  const normalized = normalizeLiveLanguage(language);
  return normalized === 'en' || normalized.startsWith('en-');
}

export function getFallbackReasonLabel(reason: FallbackReason): string | null {
  switch (reason) {
    case 'opt_in_disabled':
      return 'Mode standard sélectionné (Duplex non activé).';
    case 'unsupported_language':
      return 'Gemini Live Duplex est optimisé pour l’anglais : bascule automatique vers Gemini Live 1.';
    case 'user_requested_fallback':
      return 'Démarrage immédiat choisi avec Gemini Live 1.';
    case 'duplex_connect_timeout':
      return 'Connexion Duplex trop lente (> 7s) : bascule silencieuse vers Gemini Live 1.';
    case 'duplex_connect_error':
      return 'Connexion Duplex indisponible : bascule automatique vers Gemini Live 1.';
    case 'slot_unavailable':
      return 'Aucun slot Duplex disponible : bascule vers Gemini Live 1.';
    default:
      return null;
  }
}
