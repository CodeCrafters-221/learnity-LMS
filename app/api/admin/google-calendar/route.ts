import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { isAdminRole } from '@/lib/core/rbac';
import {
  buildGoogleOAuthUrl,
  exchangeGoogleOAuthCode,
  getGoogleCalendarStatus,
} from '@/lib/server/google-calendar';
import { getSessionUser } from '@/lib/server/session';
import { loadStoreAsync } from '@/lib/server/store';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getRedirectUri(req: NextRequest): string {
  return `${req.nextUrl.origin}/api/admin/google-calendar`;
}

export async function GET(req: NextRequest) {
  const store = await loadStoreAsync();
  const sessionUser = await getSessionUser(store);

  if (!sessionUser || !isAdminRole(sessionUser.role)) {
    return NextResponse.json(
      { error: 'Accès réservé aux administrateurs.' },
      { status: sessionUser ? 403 : 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const action = req.nextUrl.searchParams.get('action');
  const code = req.nextUrl.searchParams.get('code');
  const errorParam = req.nextUrl.searchParams.get('error');

  if (errorParam) {
    return new NextResponse(
      `<!doctype html><html lang="fr"><body style="font-family:system-ui;padding:32px;background:#FAF8F5;color:#141413">
        <h2>Connexion Google annulée</h2>
        <p>${escapeHtml(errorParam)}</p>
        <p><a href="/admin/renforcement">Retour à l'admin renforcement</a></p>
      </body></html>`,
      { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
    );
  }

  if (action === 'connect') {
    const status = getGoogleCalendarStatus();
    if (!status.hasClientCredentials) {
      return NextResponse.json(
        {
          error:
            'Ajoute d’abord GOOGLE_CALENDAR_CLIENT_ID et GOOGLE_CALENDAR_CLIENT_SECRET dans les variables d’environnement.',
          missingEnvVars: status.missingEnvVars,
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const state = crypto.randomBytes(16).toString('hex');
    const authUrl = buildGoogleOAuthUrl(getRedirectUri(req), state);
    const res = NextResponse.redirect(authUrl);
    res.headers.set('Cache-Control', 'no-store');
    res.cookies.set('learnity_gcal_oauth_state', state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 600,
      path: '/api/admin/google-calendar',
    });
    return res;
  }

  if (code) {
    const expectedState = req.cookies.get('learnity_gcal_oauth_state')?.value;
    const receivedState = req.nextUrl.searchParams.get('state');
    if (!expectedState || !receivedState || expectedState !== receivedState) {
      return new NextResponse(
        `<!doctype html><html lang="fr"><body style="font-family:system-ui;padding:32px;background:#FAF8F5;color:#141413">
          <h2>État OAuth invalide ou expiré</h2>
          <p>Relance la connexion depuis <a href="/admin/renforcement">/admin/renforcement</a>.</p>
        </body></html>`,
        { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
      );
    }

    try {
      const tokens = await exchangeGoogleOAuthCode(code, getRedirectUri(req));
      const tokenBlock = tokens.refreshToken
        ? `<pre style="background:#141413;color:#F5F2EC;padding:14px;border-radius:10px;overflow:auto">GOOGLE_CALENDAR_REFRESH_TOKEN=${escapeHtml(
            tokens.refreshToken
          )}</pre>
          <p>Copie cette ligne dans <code>.env.local</code> (et dans tes variables d'environnement de production), puis redémarre le serveur.</p>`
        : `<p>Aucun nouveau refresh token n'a été retourné. Révoque l'accès de l'app dans ton compte Google puis reconnecte-toi.</p>`;

      const res = new NextResponse(
        `<!doctype html><html lang="fr"><body style="font-family:system-ui;max-width:720px;margin:0 auto;padding:32px;background:#FAF8F5;color:#141413">
          <h2>Google Calendar connecté</h2>
          ${tokenBlock}
          <p style="margin-top:20px"><a href="/admin/renforcement" style="color:#FF5218;font-weight:700">← Retour à l'admin renforcement</a></p>
        </body></html>`,
        { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
      );
      res.cookies.delete('learnity_gcal_oauth_state');
      return res;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur inconnue.';
      return new NextResponse(
        `<!doctype html><html lang="fr"><body style="font-family:system-ui;padding:32px;background:#FAF8F5;color:#141413">
          <h2>Erreur OAuth Google</h2>
          <p>${escapeHtml(message)}</p>
          <p><a href="/admin/renforcement">Retour à l'admin renforcement</a></p>
        </body></html>`,
        { status: 500, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
      );
    }
  }

  const status = getGoogleCalendarStatus();
  return NextResponse.json(
    {
      ...status,
      redirectUri: getRedirectUri(req),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
