import { NextRequest, NextResponse } from 'next/server';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { getConvexAuthNextServer } from '@/lib/convex/server';
import { SESSION_COOKIE_NAME } from '@/lib/server/session';
import { verifySignedValue } from '@/lib/server/security';

const PUBLIC_PATHS = [
  '/',
  '/connexion',
  '/inscription',
  '/mot-de-passe',
  '/cgu',
  '/confidentialite',
  '/formations',
  '/formation',
  '/cours',
  '/renforcement',
  '/abonnement',
  '/premium',
  '/projets',
  '/verifier',
  '/u',
  '/blog',
  '/a-propos',
  '/contact',
  '/auth/callback',
  '/api/better-auth',
  '/api/auth',
  '/api/state',
  '/_next',
  '/favicon.ico',
  '/favicon.svg',
  '/robots.txt',
  '/sitemap.xml',
  '/manifest.webmanifest',
  '/opengraph-image',
];

function isPublicPath(pathname: string): boolean {
  // Allow only the exact /admin login/bootstrap entry page; protect all /admin/* sub-routes.
  if (pathname === '/admin') return true;
  return PUBLIC_PATHS.some((p) =>
    pathname === p || pathname.startsWith(p + '/') || pathname.startsWith(p + '?')
  );
}

function hasLegacySessionCookie(request: NextRequest): boolean {
  const raw = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const uid = verifySignedValue(raw);
  return Boolean(uid && uid !== 'guest');
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  let authenticated = false;

  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    if (convexServer) {
      try {
        authenticated = await convexServer.isAuthenticated();
      } catch {
        authenticated = false;
      }
    }
  } else {
    authenticated = hasLegacySessionCookie(request);
  }

  if (!authenticated) {
    const loginUrl = new URL('/connexion', request.url);
    loginUrl.searchParams.set('redirect', `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|opengraph-image|.*\\..*).*)',
  ],
};