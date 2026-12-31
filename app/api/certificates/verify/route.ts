import { NextRequest, NextResponse } from 'next/server';
import { ConvexHttpClient } from 'convex/browser';
import { api } from '@/convex/_generated/api';
import { getConvexUrl } from '@/lib/convex/config';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';

let cachedClientUrl: string | null = null;
let cachedClient: ConvexHttpClient | null = null;

function getSharedConvexClient(convexUrl: string): ConvexHttpClient {
  if (cachedClient && cachedClientUrl === convexUrl) {
    return cachedClient;
  }
  cachedClientUrl = convexUrl;
  cachedClient = new ConvexHttpClient(convexUrl);
  return cachedClient;
}

/**
 * GET /api/certificates/verify?number=CERT-XXXX
 *
 * Route publique (aucune session requise) : interroge Convex via
 * ConvexHttpClient pour retourner les données d'un certificat si son
 * numéro existe, ou une 404 sinon.
 */
export async function GET(request: NextRequest) {
  const rl = checkRateLimit(`cert-verify:${getClientIp(request)}`, {
    max: 60,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Trop de vérifications. Réessaie dans ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const number = request.nextUrl.searchParams.get('number')?.trim();

  if (!number || number.length > 64) {
    return NextResponse.json(
      { error: 'Paramètre "number" requis.' },
      { status: 400 }
    );
  }

  const convexUrl = getConvexUrl();
  if (!convexUrl) {
    return NextResponse.json(
      { error: 'Service de vérification temporairement indisponible.' },
      { status: 503 }
    );
  }

  try {
    const client = getSharedConvexClient(convexUrl);
    const certificate = await client.query(
      api.certificates.verifyCertificateByNumber,
      { certificateNumber: number }
    );

    if (!certificate) {
      return NextResponse.json(
        { error: 'Certificat introuvable.' },
        {
          status: 404,
          headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' },
        }
      );
    }

    return NextResponse.json(
      { certificate },
      {
        headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
      }
    );
  } catch (err) {
    console.error(
      '[certificates/verify] Erreur Convex:',
      err instanceof Error ? err.message : String(err)
    );
    return NextResponse.json(
      { error: 'Erreur lors de la vérification du certificat.' },
      { status: 500 }
    );
  }
}
