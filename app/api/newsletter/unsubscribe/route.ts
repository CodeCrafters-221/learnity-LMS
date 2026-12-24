import { NextRequest, NextResponse } from 'next/server';
import { verifySameOriginRequest } from '@/lib/server/security';
import { syncNewsletterUnsubscribeToConvex } from '@/lib/server/convex-sync';

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: 'Origine de requête non autorisée.' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Requête JSON invalide.' }, { status: 400 });
  }

  const token = String(body.token ?? '').trim();
  if (!token) {
    return NextResponse.json(
      { error: 'Lien de désinscription invalide ou incomplet.' },
      { status: 400 }
    );
  }

  const result = await syncNewsletterUnsubscribeToConvex(token);

  if (!result.configured) {
    return NextResponse.json(
      { error: 'Le service newsletter n’est pas configuré sur cet environnement.' },
      { status: 503 }
    );
  }

  if (!result.ok && result.status === 'not_found') {
    return NextResponse.json(
      { error: 'Ce lien de désinscription est introuvable ou expiré.' },
      { status: 404 }
    );
  }

  if (!result.ok) {
    return NextResponse.json(
      { error: 'Impossible de traiter la désinscription pour le moment.' },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    status: result.status,
    maskedEmail: result.maskedEmail,
    message:
      result.status === 'already_unsubscribed'
        ? 'Cette adresse est déjà désinscrite de la newsletter Learnity.'
        : 'Tu as bien été désinscrit de la newsletter Learnity.',
  });
}
