import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { signValue } from '@/lib/server/security';
import {
  buildOAuthCallbackUrl,
  isGoogleOAuthConfigured,
  resolveAuthProviderMode,
} from '@/lib/core/auth-config';

export const OAUTH_STATE_COOKIE = 'learnity_oauth_state';

export async function GET(req: NextRequest) {
  const mode = resolveAuthProviderMode();
  const callbackUrl = buildOAuthCallbackUrl(
    process.env.APP_URL,
    req.nextUrl.origin
  );

  if (mode === 'google_oauth' && isGoogleOAuthConfigured()) {
    const nonce = `google_direct_${crypto.randomBytes(16).toString('hex')}`;
    const signedState = signValue(nonce);
    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      redirect_uri: callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'offline',
      prompt: 'select_account',
      state: nonce,
    });

    const isHttps =
      req.nextUrl.protocol === 'https:' ||
      req.headers.get('x-forwarded-proto') === 'https';

    const res = NextResponse.json({
      mode: 'google_oauth',
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      callbackUrl,
    });

    res.cookies.set(OAUTH_STATE_COOKIE, signedState, {
      httpOnly: true,
      sameSite: isHttps ? 'none' : 'lax',
      secure: isHttps,
      partitioned: isHttps ? true : undefined,
      path: '/auth/callback',
      maxAge: 600,
    });

    return res;
  }

  return NextResponse.json({
    mode,
    callbackUrl,
  });
}
