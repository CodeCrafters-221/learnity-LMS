import 'server-only';

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3';
const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

export interface GoogleCalendarStatus {
  configured: boolean;
  calendarId: string;
  hasClientCredentials: boolean;
  hasRefreshToken: boolean;
  missingEnvVars: string[];
}

export interface GoogleMeetEventInput {
  ueCode: string;
  ueTitle: string;
  title: string;
  startsAt: string;
  endsAt: string;
  timeZone?: string;
}

export interface GoogleMeetEventResult {
  eventId: string;
  meetUrl: string;
  htmlLink?: string;
}

function getEnvConfig() {
  const clientId = process.env.GOOGLE_CALENDAR_CLIENT_ID?.trim() ?? '';
  const clientSecret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim() ?? '';
  const refreshToken = process.env.GOOGLE_CALENDAR_REFRESH_TOKEN?.trim() ?? '';
  const calendarId = process.env.GOOGLE_CALENDAR_ID?.trim() || 'primary';
  return { clientId, clientSecret, refreshToken, calendarId };
}

export function getGoogleCalendarStatus(): GoogleCalendarStatus {
  const { clientId, clientSecret, refreshToken, calendarId } = getEnvConfig();
  const missingEnvVars: string[] = [];
  if (!clientId) missingEnvVars.push('GOOGLE_CALENDAR_CLIENT_ID');
  if (!clientSecret) missingEnvVars.push('GOOGLE_CALENDAR_CLIENT_SECRET');
  if (!refreshToken) missingEnvVars.push('GOOGLE_CALENDAR_REFRESH_TOKEN');

  return {
    configured: missingEnvVars.length === 0,
    calendarId,
    hasClientCredentials: Boolean(clientId && clientSecret),
    hasRefreshToken: Boolean(refreshToken),
    missingEnvVars,
  };
}

export function isGoogleCalendarConfigured(): boolean {
  return getGoogleCalendarStatus().configured;
}

export function buildGoogleOAuthUrl(redirectUri: string, state: string): string {
  const { clientId } = getEnvConfig();
  if (!clientId) {
    throw new Error('GOOGLE_CALENDAR_CLIENT_ID manquant.');
  }
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_CALENDAR_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export async function exchangeGoogleOAuthCode(
  code: string,
  redirectUri: string
): Promise<{ refreshToken: string | null; accessToken: string }> {
  const { clientId, clientSecret } = getEnvConfig();
  if (!clientId || !clientSecret) {
    throw new Error('GOOGLE_CALENDAR_CLIENT_ID ou GOOGLE_CALENDAR_CLIENT_SECRET manquant.');
  }
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Échec échange OAuth Google.');
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
  };
}

async function getAccessToken(): Promise<string> {
  const { clientId, clientSecret, refreshToken } = getEnvConfig();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('Google Calendar non configuré (variables d’environnement manquantes).');
  }
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(
      data.error_description || data.error || 'Impossible de renouveler le jeton Google OAuth.'
    );
  }
  return data.access_token;
}

interface GoogleEventResponse {
  id?: string;
  htmlLink?: string;
  hangoutLink?: string;
  conferenceData?: {
    entryPoints?: { entryPointType?: string; uri?: string }[];
  };
  error?: { message?: string };
}

function extractMeetUrl(event: GoogleEventResponse): string | null {
  if (event.hangoutLink) return event.hangoutLink;
  const videoEntry = event.conferenceData?.entryPoints?.find(
    (entry) => entry.entryPointType === 'video' && entry.uri
  );
  return videoEntry?.uri ?? null;
}

export async function createMeetEvent(
  input: GoogleMeetEventInput
): Promise<GoogleMeetEventResult> {
  const { calendarId } = getEnvConfig();
  const accessToken = await getAccessToken();
  const timeZone = input.timeZone ?? 'Africa/Dakar';
  const requestId = `learnity-${input.ueCode}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  const res = await fetch(
    `${GOOGLE_CALENDAR_API_BASE}/calendars/${encodeURIComponent(
      calendarId
    )}/events?conferenceDataVersion=1`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: `[${input.ueCode}] ${input.title}`,
        description: `Séance Google Meet Learnity\nUE : ${input.ueCode} · ${input.ueTitle}`,
        start: { dateTime: input.startsAt, timeZone },
        end: { dateTime: input.endsAt, timeZone },
        conferenceData: {
          createRequest: {
            requestId,
            conferenceSolutionKey: { type: 'hangoutsMeet' },
          },
        },
        extendedProperties: {
          private: {
            source: 'learnity-lms',
            ueCode: input.ueCode,
          },
        },
      }),
      cache: 'no-store',
    }
  );

  const data = (await res.json().catch(() => ({}))) as GoogleEventResponse;
  if (!res.ok || !data.id) {
    throw new Error(data.error?.message || `Erreur Google Calendar (${res.status}).`);
  }

  const meetUrl = extractMeetUrl(data);
  if (!meetUrl) {
    throw new Error(
      'Événement Google Calendar créé, mais aucun lien Google Meet n’a été généré.'
    );
  }

  return {
    eventId: data.id,
    meetUrl,
    htmlLink: data.htmlLink,
  };
}

export async function updateMeetEvent(
  eventId: string,
  input: Partial<GoogleMeetEventInput>
): Promise<{ htmlLink?: string; meetUrl?: string }> {
  const { calendarId } = getEnvConfig();
  const accessToken = await getAccessToken();
  const timeZone = input.timeZone ?? 'Africa/Dakar';

  const patch: Record<string, unknown> = {};
  if (input.title && input.ueCode) {
    patch.summary = `[${input.ueCode}] ${input.title}`;
  }
  if (input.ueCode && input.ueTitle) {
    patch.description = `Séance Google Meet Learnity\nUE : ${input.ueCode} · ${input.ueTitle}`;
  }
  if (input.startsAt) {
    patch.start = { dateTime: input.startsAt, timeZone };
  }
  if (input.endsAt) {
    patch.end = { dateTime: input.endsAt, timeZone };
  }

  if (Object.keys(patch).length === 0) return {};

  const res = await fetch(
    `${GOOGLE_CALENDAR_API_BASE}/calendars/${encodeURIComponent(
      calendarId
    )}/events/${encodeURIComponent(eventId)}?conferenceDataVersion=1`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(patch),
      cache: 'no-store',
    }
  );

  const data = (await res.json().catch(() => ({}))) as GoogleEventResponse;
  if (!res.ok) {
    throw new Error(data.error?.message || `Erreur mise à jour Google Calendar (${res.status}).`);
  }

  return {
    htmlLink: data.htmlLink,
    meetUrl: extractMeetUrl(data) ?? undefined,
  };
}

export async function deleteMeetEvent(eventId: string): Promise<void> {
  const { calendarId } = getEnvConfig();
  const accessToken = await getAccessToken();

  const res = await fetch(
    `${GOOGLE_CALENDAR_API_BASE}/calendars/${encodeURIComponent(
      calendarId
    )}/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      cache: 'no-store',
    }
  );

  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error(`Erreur suppression Google Calendar (${res.status}).`);
  }
}
