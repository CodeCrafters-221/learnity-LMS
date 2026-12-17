import { NextRequest, NextResponse } from 'next/server';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import { verifySameOriginRequest } from '@/lib/server/security';
import {
  ensureDemoLearner,
  getSessionUser,
  serializeClientState,
  setSessionCookie,
} from '@/lib/server/session';

const ALLOWED_AVATAR_COLORS = [
  '#141413',
  '#FF5218',
  '#1D9A56',
  '#2563EB',
  '#7C3AED',
  '#D97706',
];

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
  const sessionUser = await getSessionUser(store);
  const hadSession = Boolean(sessionUser);
  if (!sessionUser && isConvexAuthConfigured()) {
    return NextResponse.json({ error: 'Authentification requise.' }, { status: 401 });
  }
  const user = ensureDemoLearner(store, sessionUser);

  const respond = (payload: unknown) => {
    const res = NextResponse.json(payload);
    if (!hadSession) {
      setSessionCookie(res, req, user.id);
    }
    return res;
  };

  const action = String(body.action ?? '');

  if (action === 'update_profile') {
    const name = String(body.name ?? user.name).trim();
    const email = String(body.email ?? user.email).trim().toLowerCase();
    const goal = String(body.goal ?? user.goal);
    const level = (body.level as typeof user.level) ?? user.level;
    const technologies = Array.isArray(body.technologies)
      ? body.technologies.map(String)
      : user.technologies;
    const requestedColor = String(body.avatarColor ?? user.avatarColor ?? '#141413');
    const avatarColor = ALLOWED_AVATAR_COLORS.includes(requestedColor)
      ? requestedColor
      : user.avatarColor ?? '#141413';

    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: 'Nom et adresse e-mail valide requis.' },
        { status: 400 }
      );
    }

    if (store.users.some((u) => u.id !== user.id && u.email.toLowerCase() === email)) {
      return NextResponse.json(
        { error: 'Cette adresse e-mail est déjà utilisée par un autre compte.' },
        { status: 409 }
      );
    }

    const parts = name.split(/\s+/).filter(Boolean);
    const initials =
      parts.length >= 2
        ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
        : name.slice(0, 2).toUpperCase();

    user.name = name;
    user.initials = initials || user.initials;
    user.email = email;
    user.avatarColor = avatarColor;
    user.goal = goal;
    user.level = level;
    user.technologies = technologies;
    await saveStoreAsync(store);

    return respond({ state: serializeClientState(store, user) });
  }

  if (action === 'update_avatar') {
    const requestedColor = String(body.avatarColor ?? '#141413');
    if (!ALLOWED_AVATAR_COLORS.includes(requestedColor)) {
      return NextResponse.json({ error: 'Couleur d’avatar invalide.' }, { status: 400 });
    }
    user.avatarColor = requestedColor;
    await saveStoreAsync(store);
    return respond({ state: serializeClientState(store, user) });
  }

  if (action === 'update_academic') {
    user.academic = {
      isStudent: true,
      university: String(body.university ?? user.academic.university),
      filiere: String(body.filiere ?? user.academic.filiere),
      level: (body.level ?? user.academic.level) as 'L1' | 'L2' | 'L3',
      semester: (body.semester ?? user.academic.semester) as
        | 'S1'
        | 'S2'
        | 'S3'
        | 'S4'
        | 'S5',
    };
    await saveStoreAsync(store);
    return respond({ state: serializeClientState(store, user) });
  }

  if (action === 'update_notifications') {
    user.notifications = {
      emailReminders: Boolean(body.emailReminders),
      liveSessionAlerts: Boolean(body.liveSessionAlerts),
      weeklyTip: Boolean(body.weeklyTip),
      questionReplies: Boolean(body.questionReplies),
    };
    await saveStoreAsync(store);
    return respond({ state: serializeClientState(store, user) });
  }

  if (action === 'export_data') {
    return respond({
      exportedAt: new Date().toISOString(),
      user,
      completedLessons: store.completedLessonIds[user.id] ?? [],
      completedExercises: store.completedExerciseIds[user.id] ?? [],
      prepaChecklist: store.prepaChecklistIds?.[user.id] ?? [],
      quizAttempts: store.quizAttempts.filter((qa) =>
        qa.userId ? qa.userId === user.id : user.id === 'user_aminata'
      ),
      payments: store.payments.filter((p) => p.userId === user.id),
    });
  }

  return NextResponse.json({ error: 'Action inconnue.' }, { status: 400 });
}
