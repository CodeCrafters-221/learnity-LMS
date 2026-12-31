import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/server/rate-limit';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import { verifySameOriginRequest } from '@/lib/server/security';
import {
  syncNewsletterSubscribeToConvex,
  syncContactMessageToConvex,
} from '@/lib/server/convex-sync';

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: 'Origine de requête non autorisée.' }, { status: 403 });
  }

  const rl = checkRateLimit(`newsletter:${getClientIp(req)}`, {
    max: 10,
    windowMs: 10 * 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Trop de soumissions. Réessaie dans ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Requête JSON invalide.' }, { status: 400 });
  }

  const store = await loadStoreAsync();

  if (body.type === 'newsletter') {
    const email = String(body.email ?? '').trim().toLowerCase();
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: 'Indique une adresse e-mail valide.' },
        { status: 400 }
      );
    }

    const rawSource = typeof body.source === 'string' ? body.source.trim() : '';
    const allowedSources = new Set(['blog', 'homepage', 'footer', 'newsletter_form']);
    const source = allowedSources.has(rawSource) ? rawSource : 'newsletter_form';

    // Persist to Convex first (awaited so serverless never drops the write)
    const convexResult = await syncNewsletterSubscribeToConvex({ email, source });

    if (convexResult.configured && !convexResult.ok) {
      return NextResponse.json(
        { error: "Impossible d'enregistrer ton inscription pour le moment. Réessaie dans un instant." },
        { status: 500 }
      );
    }

    // Keep local store in sync for fallback / demo mode
    const alreadyInLocal = store.newsletterEmails.includes(email);
    if (!alreadyInLocal) {
      store.newsletterEmails.push(email);
      await saveStoreAsync(store).catch(() => {
        // Ignore read-only filesystem errors in serverless production
      });
    }

    const alreadySubscribed = convexResult.configured
      ? convexResult.status === 'already_subscribed'
      : alreadyInLocal;

    if (alreadySubscribed) {
      return NextResponse.json({
        ok: true,
        alreadySubscribed: true,
        status: 'already_subscribed',
        message: 'Tu es déjà inscrit à la newsletter Learnity !',
      });
    }

    if (convexResult.status === 'resubscribed') {
      return NextResponse.json({
        ok: true,
        alreadySubscribed: false,
        status: 'resubscribed',
        message: 'Bon retour ! Ton inscription à la newsletter est réactivée.',
      });
    }

    return NextResponse.json({
      ok: true,
      alreadySubscribed: false,
      status: 'subscribed',
      message: 'Inscription confirmée ! Vérifie ta boîte mail et rendez-vous dimanche soir.',
    });
  }

  if (body.type === 'contact') {
    const name = String(body.name ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const subject = String(body.subject ?? 'Question générale').trim() || 'Question générale';
    const message = String(body.message ?? '').trim();
    if (
      !name ||
      !email ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      message.length < 5
    ) {
      return NextResponse.json(
        { error: 'Merci de remplir tous les champs avec un e-mail valide.' },
        { status: 400 }
      );
    }

    const localId = `msg_${Date.now()}`;
    const entry = {
      id: localId,
      name: name.slice(0, 120),
      email,
      subject: subject.slice(0, 160),
      message: message.slice(0, 2000),
      date: "Aujourd'hui",
      status: 'Nouveau' as const,
    };

    // Persist to Convex first (awaited so serverless never drops the write)
    const convexResult = await syncContactMessageToConvex({
      localId,
      name: entry.name,
      email: entry.email,
      subject: entry.subject,
      message: entry.message,
    });

    if (convexResult.configured && !convexResult.ok) {
      return NextResponse.json(
        {
          error:
            "Impossible d'enregistrer ton message pour le moment. Réessaie dans un instant.",
        },
        { status: 500 }
      );
    }

    // Keep local store in sync for fallback / demo mode
    store.contactMessages = store.contactMessages ?? [];
    store.contactMessages.unshift(entry);
    await saveStoreAsync(store).catch(() => {
      // Ignore read-only filesystem errors in serverless production
    });

    return NextResponse.json({
      ok: true,
      id: convexResult.id ?? localId,
      message: "Message envoyé à l'équipe Learnity. Réponse sous 24h.",
    });
  }

  return NextResponse.json({ error: 'Type inconnu.' }, { status: 400 });
}
