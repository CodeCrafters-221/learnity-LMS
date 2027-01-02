import type { BadgeDefinition, XpReason } from './gamification-types';

export const XP_REWARD_AMOUNTS: Record<XpReason, number> = {
  lesson_complete: 15,
  quiz_pass: 50,
  quiz_perfect: 100,
  exercise_done: 30,
  project_done: 200,
  challenge_done: 75,
  community_contribution: 20,
  daily_quest: 35,
  boss_defeated: 120,
  admin_bonus: 50,
};

export const XP_DAILY_CAPS: Record<XpReason, number> = {
  lesson_complete: 150, // max 10 lessons per day
  quiz_pass: 250,
  quiz_perfect: 300,
  exercise_done: 180,
  project_done: 400,
  challenge_done: 225,
  community_contribution: 100,
  daily_quest: 150,
  boss_defeated: 360,
  admin_bonus: 500,
};

export const BADGE_CATALOG: BadgeDefinition[] = [
  {
    id: 'b_streak_7',
    slug: 'flamme-7-jours',
    title: 'Flamme d’or (7 jours)',
    description: 'Maintenir une série d’apprentissage quotidienne pendant 7 jours consécutifs.',
    category: 'consistency',
    iconName: 'Flame',
    xpBonus: 100,
    criteriaSummary: 'Streak >= 7 jours',
  },
  {
    id: 'b_streak_30',
    slug: 'discipline-fer',
    title: 'Discipline de fer (30 jours)',
    description: 'Apprendre chaque jour pendant 30 jours consécutifs.',
    category: 'consistency',
    iconName: 'Zap',
    xpBonus: 500,
    criteriaSummary: 'Streak >= 30 jours',
  },
  {
    id: 'b_quiz_master',
    slug: 'maitre-quiz',
    title: 'Maître des Quiz',
    description: 'Obtenir 100% de réussite à 5 quiz différents.',
    category: 'achievement',
    iconName: 'Award',
    xpBonus: 250,
    criteriaSummary: '5 quiz parfaits (100%)',
  },
  {
    id: 'b_code_adept',
    slug: 'code-adept',
    title: 'Adepte du Code',
    description: 'Valider 10 exercices ou défis dans le laboratoire Monaco.',
    category: 'progression',
    iconName: 'Code',
    xpBonus: 200,
    criteriaSummary: '10 exercices validés',
  },
  {
    id: 'b_tech_react',
    slug: 'expert-react',
    title: 'Expert React & Frontend',
    description: 'Terminer toutes les leçons et projets de la filière React.',
    category: 'tech_mastery',
    iconName: 'Layers',
    xpBonus: 350,
    criteriaSummary: 'Cours React complété à 100%',
  },
  {
    id: 'b_portfolio_builder',
    slug: 'createur-portfolio',
    title: 'Créateur de Portfolio',
    description: 'Construire et publier un projet concret sur son portfolio étudiant.',
    category: 'project',
    iconName: 'Briefcase',
    xpBonus: 300,
    criteriaSummary: '1 projet publié',
  },
];

export function generateCertificateNumber(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let randPart = '';
  for (let i = 0; i < 8; i++) {
    randPart += chars.charAt(bytes[i] % chars.length);
  }
  return `LRN-CERT-${new Date().getFullYear()}-${randPart}`;
}

export async function computeCertificateHash(
  certNum: string,
  userId: string,
  courseId: string,
  secret?: string
): Promise<string> {
  const configuredSecret =
    secret?.trim() ||
    (typeof process !== 'undefined'
      ? process.env.CERTIFICATE_HMAC_SECRET?.trim() ||
        process.env.AUTH_SESSION_SECRET?.trim()
      : undefined);

  if (!configuredSecret && typeof process !== 'undefined' && process.env.NODE_ENV === 'production') {
    throw new Error(
      'CERTIFICATE_HMAC_SECRET (ou AUTH_SESSION_SECRET) doit être configuré en production.'
    );
  }

  const keyMaterial = configuredSecret || 'learnity-dev-cert-hmac-key';

  const encoder = new TextEncoder();
  const payload = `${certNum}:${userId}:${courseId}`;

  if (typeof globalThis.crypto?.subtle !== 'undefined') {
    const cryptoKey = await globalThis.crypto.subtle.importKey(
      'raw',
      encoder.encode(keyMaterial),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sig = await globalThis.crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(payload));
    return Array.from(new Uint8Array(sig))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  return Buffer.from(`${payload}:${keyMaterial}`).toString('base64url');
}

export function verifyCertificateHash(certNum: string, userId: string, courseId: string): string {
  return Buffer.from(`${certNum}:${userId}:${courseId}:learnity_secure_salt`).toString('base64url');
}
