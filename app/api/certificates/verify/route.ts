import { NextResponse } from 'next/server';
import { ConvexHttpClient } from 'convex/browser';
import { api } from '@/convex/_generated/api';
import { getConvexUrl } from '@/lib/convex/config';

/**
 * GET /api/certificates/verify?number=CERT-XXXX
 *
 * Route publique (aucune session requise) : interroge Convex via
 * ConvexHttpClient pour retourner les données d'un certificat si son
 * numéro existe, ou une 404 sinon.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const number = searchParams.get('number')?.trim();

  if (!number) {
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
    const client = new ConvexHttpClient(convexUrl);
    const certificate = await client.query(
      api.certificates.verifyCertificateByNumber,
      { certificateNumber: number }
    );

    if (!certificate) {
      return NextResponse.json(
        { error: 'Certificat introuvable.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ certificate });
  } catch (err) {
    console.error('[certificates/verify] Erreur Convex:', err);
    return NextResponse.json(
      { error: 'Erreur lors de la vérification du certificat.' },
      { status: 500 }
    );
  }
}
