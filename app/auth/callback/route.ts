import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  buildOAuthCallbackUrl,
  isGoogleOAuthConfigured,
} from '@/lib/core/auth-config';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import {
  escapeHtml,
  safeJsonForScript,
  verifySignedValue,
} from '@/lib/server/security';
import {
  setSessionCookie,
  upsertExternalAuthUser,
} from '@/lib/server/session';

const OAUTH_STATE_COOKIE = 'learnity_oauth_state';

function renderPopupCallbackHtml(messagePayload: Record<string, unknown>, messageText: string) {
  const serialized = safeJsonForScript(messagePayload);
  const safeText = escapeHtml(messageText);
  return `<!DOCTYPE html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <title>Connexion Google — Learnity</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #FAF8F5; color: #141413; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
      .card { background: #fff; border: 1px solid #E8E5DE; border-radius: 16px; padding: 24px 28px; max-width: 380px; text-align: center; }
    </style>
  </head>
  <body>
    <div class="card">
      <p>${safeText}</p>
    </div>
    <script>
      (function () {
        var payload = ${serialized};
        if (window.opener) {
          window.opener.postMessage(payload, window.location.origin);
          window.close();
        } else {
          window.location.href = '/tableau-de-bord';
        }
      })();
    </script>
  </body>
</html>`;
}

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state') ?? '';
  const oauthError = req.nextUrl.searchParams.get('error');

  if (oauthError) {
    const html = renderPopupCallbackHtml(
      { type: 'OAUTH_AUTH_ERROR', error: oauthError },
      'Authentification annulée. Cette fenêtre va se fermer.'
    );
    return new NextResponse(html, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  // 1. Direct Google OAuth 2.0 server-side token exchange with browser-bound CSRF state verification
  if (code && state.startsWith('google_direct_') && isGoogleOAuthConfigured()) {
    const cookieRaw = req.cookies.get(OAUTH_STATE_COOKIE)?.value;
    const expectedNonce = verifySignedValue(cookieRaw);
    const stateValid =
      expectedNonce !== null &&
      expectedNonce.length === state.length &&
      crypto.timingSafeEqual(Buffer.from(expectedNonce), Buffer.from(state));

    if (!stateValid) {
      const html = renderPopupCallbackHtml(
        { type: 'OAUTH_AUTH_ERROR', error: 'invalid_oauth_state' },
        'Session OAuth expirée ou invalide. Merci de réessayer.'
      );
      return new NextResponse(html, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }

    try {
      const redirectUri = buildOAuthCallbackUrl(
        process.env.APP_URL,
        req.nextUrl.origin
      );

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
          client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });

      const tokenData = (await tokenRes.json()) as {
        access_token?: string;
        error?: string;
      };

      if (!tokenRes.ok || !tokenData.access_token) {
        const html = renderPopupCallbackHtml(
          { type: 'OAUTH_AUTH_ERROR', error: tokenData.error || 'token_exchange_failed' },
          'Impossible de valider la connexion Google.'
        );
        return new NextResponse(html, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }

      const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const profile = (await userInfoRes.json()) as {
        sub?: string;
        email?: string;
        name?: string;
      };

      if (!profile.email) {
        const html = renderPopupCallbackHtml(
          { type: 'OAUTH_AUTH_ERROR', error: 'missing_email' },
          'Adresse e-mail Google introuvable.'
        );
        return new NextResponse(html, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }

      const store = await loadStoreAsync();
      const user = upsertExternalAuthUser(store, {
        email: profile.email,
        name: profile.name,
      });
      await saveStoreAsync(store);

      const html = renderPopupCallbackHtml(
        { type: 'OAUTH_AUTH_SUCCESS', email: user.email },
        'Connexion Google réussie. Redirection en cours...'
      );
      const res = new NextResponse(html, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
      res.cookies.delete(OAUTH_STATE_COOKIE);
      setSessionCookie(res, req, user.id);
      return res;
    } catch (err) {
      console.error('Google OAuth callback error:', err);
      const html = renderPopupCallbackHtml(
        { type: 'OAUTH_AUTH_ERROR', error: 'oauth_callback_failed' },
        'Erreur lors de la connexion Google.'
      );
      return new NextResponse(html, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }
  }

  const html = renderPopupCallbackHtml(
    { type: 'OAUTH_AUTH_ERROR', error: 'oauth_not_configured' },
    'La connexion Google OAuth n’est pas configurée sur ce serveur.'
  );
  return new NextResponse(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}
