import type { BadgeDefinition, XpReason } from './gamification-types';

export const XP_REWARD_AMOUNTS: Record<XpReason, number> = {
  lesson_complete: 15,
  quiz_pass: 50,
  quiz_perfect: 100,
  exercise_done: 30,
  project_done: 200,
  challenge_done: 75,
  community_contribution: 20,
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
  let randPart = '';
  for (let i = 0; i < 8; i++) {
    randPart += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `LRN-CERT-${new Date().getFullYear()}-${randPart}`;
}

export function verifyCertificateHash(certNum: string, userId: string, courseId: string): string {
  return Buffer.from(`${certNum}:${userId}:${courseId}:learnity_secure_salt`).toString('base64url');
}
