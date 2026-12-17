import type { Plan } from './types';

export const LEARNITY_PLANS: Plan[] = [
  {
    id: 'free',
    name: 'Gratuit',
    priceFcfa: 0,
    durationDays: 0,
    periodLabel: '',
    description: 'Pour découvrir les cours.',
    features: [
      'Les 3 premières leçons de chaque cours',
      'Questions sur les leçons',
      'Fiches, programmes et avis',
    ],
    scopes: [],
    displayOn: 'public',
  },
  {
    id: 'premium_monthly',
    name: 'Premium mensuel',
    priceFcfa: 3500,
    durationDays: 30,
    periodLabel: '/ mois',
    description: 'Tous les cours, quiz et exercices corrigés, PDF et code source.',
    features: [
      'Tous les cours en entier',
      'Quiz et exercices corrigés',
      'PDF et code source',
      'XP et classements',
    ],
    scopes: ['all_courses'],
    displayOn: 'public',
  },
  {
    id: 'premium_annual',
    name: 'Premium annuel',
    priceFcfa: 29000,
    discountBadge: 'LE PLUS AVANTAGEUX · −31 %',
    durationDays: 365,
    periodLabel: '/ an',
    monthlyEquivalent: 'Soit 2 417 FCFA par mois',
    description: 'Soit 2 417 FCFA par mois, 12 mois pour apprendre à ton rythme.',
    features: [
      'Tout le Premium mensuel',
      "12 mois d'accès",
      'Un seul paiement',
    ],
    scopes: ['all_courses'],
    displayOn: 'public',
    highlighted: true,
  },
  {
    id: 'renfo_monthly',
    name: 'Pass Renforcement',
    priceFcfa: 3000,
    durationDays: 30,
    periodLabel: '/ mois',
    description: 'Tout le renforcement de ton semestre, 30 jours.',
    features: [
      'Cours et explications avec du code',
      'Guides PDF et fiches de synthèse',
      'Quiz et prépa examen',
      'Séances live et replays',
    ],
    scopes: ['reinforcement'],
    displayOn: 'reinforcement',
  },
  {
    id: 'renfo_annual',
    name: 'Pass Renforcement annuel',
    priceFcfa: 28800,
    originalPriceFcfa: 36000,
    discountBadge: '−20 % · LE PLUS AVANTAGEUX',
    durationDays: 365,
    periodLabel: '/ an',
    monthlyEquivalent: 'Soit 2 400 FCFA par mois',
    description: 'Soit 2 400 FCFA par mois, tous tes semestres pendant 12 mois.',
    features: [
      'Tout le Pass Renforcement',
      'Tous les semestres de ta filière',
      'Un seul paiement',
    ],
    scopes: ['reinforcement'],
    displayOn: 'reinforcement',
    highlighted: true,
  },
  {
    id: 'premium_renfo',
    name: 'Premium + Renforcement',
    priceFcfa: 5900,
    durationDays: 30,
    periodLabel: '/ mois',
    description:
      'Au lieu de 6 500 FCFA. Le renforcement + toutes les formations tech pour apprendre à coder.',
    features: [
      'Tout le Pass Renforcement',
      'Toutes les formations : web, mobile, IA…',
      'Exercices corrigés, PDF et code source',
    ],
    scopes: ['all_courses', 'reinforcement'],
    displayOn: 'reinforcement',
  },
];

export function findPlanById(planId: string | undefined | null): Plan | null {
  if (!planId) return null;
  return LEARNITY_PLANS.find((p) => p.id === planId) ?? null;
}
