import type { LiveSession } from '@/lib/core/types';

export type LiveSessionPhase = 'replay' | 'live' | 'upcoming' | 'awaiting_replay';

const DEFAULT_TIMEZONE = 'Africa/Dakar';

/**
 * Formats an ISO timestamp into a short French date label (e.g. "Mer. 25 nov.").
 */
export function formatSessionDateLabel(iso: string, timeZone = DEFAULT_TIMEZONE): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const raw = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone,
  }).format(date);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

/**
 * Formats an ISO timestamp into a short GMT time label (e.g. "20:00 GMT").
 */
export function formatSessionTimeLabel(iso: string, timeZone = DEFAULT_TIMEZONE): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const time = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).format(date);
  return `${time} GMT`;
}

/**
 * Computes the live phase of a session using its structured timestamps when available.
 */
export function computeSessionPhase(
  session: LiveSession,
  nowMs: number = Date.now()
): LiveSessionPhase {
  if (session.status === 'replay' || Boolean(session.replayUrl)) {
    return 'replay';
  }
  if (!session.startsAt) {
    return 'upcoming';
  }
  const startMs = Date.parse(session.startsAt);
  if (Number.isNaN(startMs)) {
    return 'upcoming';
  }
  const durationMs = Math.max(15, session.durationMinutes ?? 60) * 60_000;
  const parsedEndMs = session.endsAt ? Date.parse(session.endsAt) : NaN;
  const endMs = Number.isNaN(parsedEndMs) ? startMs + durationMs : parsedEndMs;

  if (nowMs >= startMs && nowMs <= endMs) {
    return 'live';
  }
  if (nowMs > endMs) {
    return 'awaiting_replay';
  }
  return 'upcoming';
}

function toGoogleCalendarTimestamp(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Builds a pre-filled "Add to Google Calendar" link for students when startsAt is set.
 */
export function buildGoogleCalendarAddUrl(session: LiveSession): string | null {
  if (!session.startsAt) return null;
  const startMs = Date.parse(session.startsAt);
  if (Number.isNaN(startMs)) return null;
  const durationMs = Math.max(15, session.durationMinutes ?? 60) * 60_000;
  const endIso = session.endsAt ?? new Date(startMs + durationMs).toISOString();

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `[${session.ueCode}] ${session.title}`,
    dates: `${toGoogleCalendarTimestamp(session.startsAt)}/${toGoogleCalendarTimestamp(endIso)}`,
    details: `Séance live Learnity (${session.ueCode} · ${session.ueTitle})\nLien Google Meet : ${session.meetUrl}`,
    location: session.meetUrl,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Extracts YYYY-MM-DD and HH:MM strings in Africa/Dakar from an ISO timestamp for form inputs.
 */
export function splitIsoToFormInputs(
  iso: string | undefined,
  timeZone = DEFAULT_TIMEZONE
): { date: string; time: string } {
  if (!iso) return { date: '', time: '20:00' };
  const dateObj = new Date(iso);
  if (Number.isNaN(dateObj.getTime())) return { date: '', time: '20:00' };

  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
  }).formatToParts(dateObj);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${hour}:${get('minute')}`,
  };
}
