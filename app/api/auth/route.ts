import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { loadStoreAsync, saveStoreAsync } from '@/lib/server/store';
import {
  hashPassword,
  verifyPassword,
  verifySameOriginRequest,
} from '@/lib/server/security';
import {
  getSessionUser,
  serializeClientState,
  setSessionCookie,
} from '@/lib/server/session';
import { isAdminRole, isStaffRole } from '@/lib/core/rbac';
import type { User } from '@/lib/core/types';

function safeTimingEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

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
  const action = String(body.action ?? '');

  if (action === 'logout') {
    const res = NextResponse.json(serializeClientState(store, null));
    setSessionCookie(res, req, 'guest');
    return res;
  }

  if (action === 'demo_login') {
    if (body.role === 'admin') {
      return NextResponse.json(
        { error: 'Utilise le mot de passe administrateur sur /admin.' },
        { status: 403 }
      );
    }
    const user =
      store.users.find((u) => u.id === 'user_aminata') ??
      store.users.find((u) => !isStaffRole(u.role)) ??
      store.users[0];
    const res = NextResponse.json(serializeClientState(store, user));
    setSessionCookie(res, req, user.id);
    return res;
  }

  if (action === 'admin_claim') {
    const envPasscode = process.env.ADMIN_ACCESS_PASSCODE?.trim();
    if (envPasscode || store.adminAccessHash) {
      return NextResponse.json(
        { error: 'Le mot de passe administrateur est déjà configuré.' },
        { status: 409 }
      );
    }
    const password = String(body.password ?? '');
    if (password.length < 8) {
      return NextResponse.json(
        { error: 'Choisis un mot de passe administrateur d’au moins 8 caractères.' },
        { status: 400 }
      );
    }
    const hashed = hashPassword(password);
    store.adminAccessHash = hashed;
    const adminUser =
      store.users.find((u) => isAdminRole(u.role)) ?? store.users[0];
    store.passwordHashes[adminUser.id] = hashed;
    await saveStoreAsync(store);

    const res = NextResponse.json(serializeClientState(store, adminUser));
    setSessionCookie(res, req, adminUser.id);
    return res;
  }

  if (action === 'admin_unlock') {
    const password = String(body.password ?? '');
    if (!password) {
      return NextResponse.json(
        { error: 'Mot de passe administrateur requis.' },
        { status: 400 }
      );
    }

    const envPasscode = process.env.ADMIN_ACCESS_PASSCODE?.trim();
    let authorized = false;

    if (envPasscode) {
      authorized = safeTimingEqualStrings(password, envPasscode);
    } else if (store.adminAccessHash) {
      authorized = verifyPassword(password, store.adminAccessHash);
    }

    if (!authorized) {
      return NextResponse.json(
        { error: 'Mot de passe administrateur incorrect.' },
        { status: 401 }
      );
    }

    const adminUser =
      store.users.find((u) => isAdminRole(u.role)) ?? store.users[0];
    const res = NextResponse.json(serializeClientState(store, adminUser));
    setSessionCookie(res, req, adminUser.id);
    return res;
  }

  if (action === 'login') {
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    if (!email || password.length < 4) {
      return NextResponse.json(
        { error: 'E-mail ou mot de passe invalide.' },
        { status: 400 }
      );
    }

    const existing = store.users.find(
      (u) => u.email.toLowerCase() === email
    );
    if (!existing) {
      return NextResponse.json(
        { error: 'E-mail ou mot de passe incorrect.' },
        { status: 401 }
      );
    }

    let passwordValid = false;
    if (isAdminRole(existing.role)) {
      const envPasscode = process.env.ADMIN_ACCESS_PASSCODE?.trim();
      if (envPasscode) {
        passwordValid = safeTimingEqualStrings(password, envPasscode);
      } else if (store.adminAccessHash) {
        passwordValid = verifyPassword(password, store.adminAccessHash);
      } else if (store.passwordHashes[existing.id]) {
        passwordValid = verifyPassword(password, store.passwordHashes[existing.id]);
      }
    } else {
      const storedHash = store.passwordHashes[existing.id];
      if (storedHash) {
        passwordValid = verifyPassword(password, storedHash);
      }
    }

    if (!passwordValid) {
      return NextResponse.json(
        {
          error:
            existing.id === 'user_aminata' && !store.passwordHashes[existing.id]
              ? 'Utilise le bouton Accès rapide · Aminata pour ce compte de démonstration.'
              : 'E-mail ou mot de passe incorrect.',
        },
        { status: 401 }
      );
    }

    const res = NextResponse.json(serializeClientState(store, existing));
    setSessionCookie(res, req, existing.id);
    return res;
  }

  if (action === 'register') {
    const name = String(body.name ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const goal = String(body.goal ?? 'Découvrir la tech');
    const acceptTerms = Boolean(body.acceptTerms);

    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
      return NextResponse.json(
        {
          error:
            'Nom, e-mail valide et mot de passe (8 caractères minimum) requis.',
        },
        { status: 400 }
      );
    }
    if (!acceptTerms) {
      return NextResponse.json(
        { error: "Merci d'accepter les conditions d'utilisation." },
        { status: 400 }
      );
    }
    if (store.users.some((u) => u.email.toLowerCase() === email)) {
      return NextResponse.json(
        { error: 'Un compte existe déjà avec cette adresse e-mail.' },
        { status: 409 }
      );
    }

    const parts = name.split(/\s+/).filter(Boolean);
    const initials =
      parts.length >= 2
        ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
        : name.slice(0, 2).toUpperCase();

    const newUser: User = {
      id: `user_${Date.now()}`,
      name,
      initials,
      avatarColor: '#141413',
      email,
      emailVerified: true,
      role: 'learner', // Least-privilege default role regardless of client payload
      goal,
      level: 'Débutant',
      technologies: ['HTML/CSS', 'JavaScript'],
      academic: {
        isStudent: Boolean(body.isStudent),
        university: String(body.university || 'UNCHK'),
        filiere: String(
          body.filiere ||
            "Informatique, Développement d'Applications (IDA)"
        ),
        level: (['L1', 'L2', 'L3'].includes(String(body.level))
          ? String(body.level)
          : 'L3') as 'L1' | 'L2' | 'L3',
        semester: (['S1', 'S2', 'S3', 'S4', 'S5'].includes(String(body.semester))
          ? String(body.semester)
          : 'S5') as 'S1' | 'S2' | 'S3' | 'S4' | 'S5',
      },
      streakDays: 1,
      notifications: {
        emailReminders: true,
        liveSessionAlerts: true,
        weeklyTip: false,
        questionReplies: true,
      },
    };

    const hashedPassword = hashPassword(password);
    store.users.push(newUser);
    store.passwordHashes[newUser.id] = hashedPassword;
    store.completedLessonIds[newUser.id] = [];
    store.completedExerciseIds[newUser.id] = [];
    store.favoriteCourseIds[newUser.id] = [];
    store.knownQuestionIds[newUser.id] = [];
    store.reviewQuestionIds[newUser.id] = [];
    store.prepaChecklistIds[newUser.id] = [];
    store.auditLogs.unshift({
      id: `log_${Date.now()}`,
      actor: newUser.name,
      action: 'Nouvelle inscription',
      target: `${newUser.email} (${newUser.academic.isStudent ? `UNCHK ${newUser.academic.level}` : 'Indépendant'})`,
      date: "Aujourd'hui",
    });
    await saveStoreAsync(store);

    const res = NextResponse.json(serializeClientState(store, newUser));
    setSessionCookie(res, req, newUser.id);
    return res;
  }

  if (action === 'google') {
    const user =
      store.users.find((u) => u.id === 'user_aminata') ??
      store.users.find((u) => !isStaffRole(u.role)) ??
      store.users[0];
    const res = NextResponse.json(serializeClientState(store, user));
    setSessionCookie(res, req, user.id);
    return res;
  }

  if (action === 'reset_request') {
    const email = String(body.email ?? '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: 'Indique une adresse e-mail valide.' },
        { status: 400 }
      );
    }

    const targetUser = store.users.find((u) => u.email.toLowerCase() === email);
    if (targetUser) {
      const now = Date.now();
      store.passwordResetTokens = (store.passwordResetTokens ?? []).filter(
        (t) => t.userId !== targetUser.id && new Date(t.expiresAt).getTime() > now
      );
      store.passwordResetTokens.push({
        token: crypto.randomBytes(24).toString('hex'),
        userId: targetUser.id,
        email: targetUser.email,
        expiresAt: new Date(now + 60 * 60 * 1000).toISOString(),
      });
      await saveStoreAsync(store);
    }

    return NextResponse.json({
      ok: true,
      message:
        'Si un compte correspond à cet e-mail, un lien valable 1 heure vient d’être envoyé.',
    });
  }

  if (action === 'reset_password') {
    const newPassword = String(body.newPassword ?? '');
    const token = String(body.token ?? '').trim();

    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' },
        { status: 400 }
      );
    }

    let targetUser: User | null = null;
    if (token) {
      const now = Date.now();
      const record = (store.passwordResetTokens ?? []).find(
        (t) => t.token === token && new Date(t.expiresAt).getTime() > now
      );
      if (!record) {
        return NextResponse.json(
          { error: 'Lien de réinitialisation invalide ou expiré.' },
          { status: 400 }
        );
      }
      targetUser = store.users.find((u) => u.id === record.userId) ?? null;
      store.passwordResetTokens = (store.passwordResetTokens ?? []).filter(
        (t) => t.token !== token
      );
    } else {
      targetUser = await getSessionUser(store);
      if (!targetUser) {
        return NextResponse.json(
          {
            error:
              'Jeton de réinitialisation manquant. Connecte-toi ou utilise le lien reçu par e-mail.',
          },
          { status: 401 }
        );
      }
    }

    if (!targetUser) {
      return NextResponse.json({ error: 'Compte introuvable.' }, { status: 404 });
    }

    const hashed = hashPassword(newPassword);
    store.passwordHashes[targetUser.id] = hashed;
    if (isAdminRole(targetUser.role) && !process.env.ADMIN_ACCESS_PASSCODE?.trim()) {
      store.adminAccessHash = hashed;
    }
    await saveStoreAsync(store);

    const res = NextResponse.json({
      ok: true,
      message: 'Mot de passe mis à jour avec succès.',
      state: serializeClientState(store, targetUser),
    });
    setSessionCookie(res, req, targetUser.id);
    return res;
  }

  if (action === 'change_password') {
    const user = await getSessionUser(store);
    if (!user) {
      return NextResponse.json({ error: 'Connexion requise.' }, { status: 401 });
    }
    const currentPassword = String(body.currentPassword ?? '');
    const newPassword = String(body.newPassword ?? '');
    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' },
        { status: 400 }
      );
    }
    const existingHash = store.passwordHashes[user.id];
    if (existingHash && !verifyPassword(currentPassword, existingHash)) {
      return NextResponse.json(
        { error: 'Mot de passe actuel incorrect.' },
        { status: 401 }
      );
    }
    const hashed = hashPassword(newPassword);
    store.passwordHashes[user.id] = hashed;
    await saveStoreAsync(store);
    return NextResponse.json({
      ok: true,
      message: 'Mot de passe modifié avec succès.',
    });
  }

  if (action === 'verify_email') {
    const user = await getSessionUser(store);
    if (!user) {
      return NextResponse.json(
        { error: 'Connexion requise pour confirmer ton e-mail.' },
        { status: 401 }
      );
    }
    user.emailVerified = true;
    await saveStoreAsync(store);
    return NextResponse.json(serializeClientState(store, user));
  }

  return NextResponse.json({ error: 'Action inconnue.' }, { status: 400 });
}
