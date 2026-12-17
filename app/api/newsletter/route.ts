import { NextRequest, NextResponse } from 'next/server';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import { verifySameOriginRequest } from '@/lib/server/security';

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

  const store = await loadStoreAsync();

  if (body.type === 'newsletter') {
    const email = String(body.email ?? '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: 'Indique une adresse e-mail valide.' },
        { status: 400 }
      );
    }
    if (!store.newsletterEmails.includes(email)) {
      store.newsletterEmails.push(email);
      await saveStoreAsync(store);
    }
    return NextResponse.json({
      ok: true,
      message: 'Inscription confirmée ! Tu recevras ton prochain tutoriel dimanche soir.',
    });
  }

  if (body.type === 'contact') {
    const name = String(body.name ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const subject = String(body.subject ?? 'Question générale').trim();
    const message = String(body.message ?? '').trim();
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 5) {
      return NextResponse.json(
        { error: 'Merci de remplir tous les champs avec un e-mail valide.' },
        { status: 400 }
      );
    }

    const entry = {
      id: `msg_${Date.now()}`,
      name: name.slice(0, 120),
      email,
      subject: subject.slice(0, 160),
      message: message.slice(0, 2000),
      date: "Aujourd'hui",
      status: 'Nouveau' as const,
    };

    store.contactMessages = store.contactMessages ?? [];
    store.contactMessages.unshift(entry);
    await saveStoreAsync(store);

    return NextResponse.json({
      ok: true,
      message: 'Message envoyé à l’équipe Learnity. Réponse sous 24h.',
    });
  }

  return NextResponse.json({ error: 'Type inconnu.' }, { status: 400 });
}
