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

/**
 * Returns live plans when available, otherwise the canonical catalog.
 * Keeps every public pricing surface aligned with the checkout store.
 */
export function resolvePlans(source: Plan[] | undefined | null): Plan[] {
  return source && source.length > 0 ? source : LEARNITY_PLANS;
}

export function getPlansForDisplay(
  source: Plan[] | undefined | null,
  displayOn: Plan['displayOn']
): Plan[] {
  return resolvePlans(source).filter((plan) => plan.displayOn === displayOn);
}

export function getPayablePlans(
  source: Plan[] | undefined | null,
  universe: 'premium' | 'renforcement'
): Plan[] {
  const plans = resolvePlans(source).filter(
    (plan) => plan.priceFcfa > 0 && plan.id !== 'free'
  );
  if (universe === 'premium') {
    return plans.filter((plan) => plan.displayOn === 'public');
  }
  return plans.filter((plan) => plan.displayOn === 'reinforcement');
}

/**
 * Computes the real discount percentage from the plan prices so badges never
 * drift when an admin updates a price.
 */
export function getPlanDiscountPercent(
  plan: Plan,
  source?: Plan[] | null
): number | null {
  if (plan.originalPriceFcfa && plan.originalPriceFcfa > plan.priceFcfa) {
    return Math.round((1 - plan.priceFcfa / plan.originalPriceFcfa) * 100);
  }
  if (plan.durationDays >= 365) {
    const plans = resolvePlans(source);
    const sameScopes = (a: Plan, b: Plan) =>
      a.scopes.length === b.scopes.length &&
      a.scopes.every((scope) => b.scopes.includes(scope));
    const monthly = plans.find(
      (candidate) =>
        candidate.durationDays <= 31 &&
        candidate.displayOn === plan.displayOn &&
        candidate.priceFcfa > 0 &&
        sameScopes(candidate, plan)
    );
    if (monthly) {
      const annualized = monthly.priceFcfa * 12;
      if (annualized > plan.priceFcfa) {
        return Math.round((1 - plan.priceFcfa / annualized) * 100);
      }
    }
  }
  return null;
}

export function formatFcfa(amount: number): string {
  return `${Math.round(amount).toLocaleString('fr-FR')} FCFA`;
}

export function getPlanCtaLabel(plan: Plan): string {
  if (plan.priceFcfa <= 0 || plan.id === 'free') return 'Créer mon compte';
  if (plan.name.includes('+')) return `Choisir ${plan.name}`;
  if (plan.periodLabel.includes('mois')) return 'Choisir le mensuel';
  if (plan.periodLabel.includes('an')) return "Choisir l'annuel";
  return `Choisir ${plan.name}`;
}

function getPaidPlans(
  source: Plan[] | undefined | null,
  displayOn: Plan['displayOn']
): Plan[] {
  return getPlansForDisplay(source, displayOn).filter(
    (plan) => plan.priceFcfa > 0 && plan.id !== 'free'
  );
}

export function getMonthlyPlanFor(
  source: Plan[] | undefined | null,
  displayOn: Plan['displayOn']
): Plan | null {
  return (
    getPaidPlans(source, displayOn)
      .filter((plan) => plan.durationDays > 0 && plan.durationDays <= 31)
      .sort((a, b) => a.priceFcfa - b.priceFcfa)[0] ?? null
  );
}

export function getAnnualPlanFor(
  source: Plan[] | undefined | null,
  displayOn: Plan['displayOn']
): Plan | null {
  return (
    getPaidPlans(source, displayOn)
      .filter((plan) => plan.durationDays >= 365)
      .sort((a, b) => a.priceFcfa - b.priceFcfa)[0] ?? null
  );
}

export function getPremiumMonthlyPlan(source?: Plan[] | null): Plan | null {
  return getMonthlyPlanFor(source, 'public');
}

export function getPremiumAnnualPlan(source?: Plan[] | null): Plan | null {
  return getAnnualPlanFor(source, 'public');
}

export function getRenforcementMonthlyPlan(source?: Plan[] | null): Plan | null {
  return getMonthlyPlanFor(source, 'reinforcement');
}

/** Monthly-equivalent price: annual plans are spread over 12 months. */
export function getPlanMonthlyPrice(plan: Plan): number {
  return plan.durationDays >= 365 ? Math.round(plan.priceFcfa / 12) : plan.priceFcfa;
}
