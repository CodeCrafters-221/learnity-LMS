export const DEFAULT_SITE_NAME = 'Learnity';
export const DEFAULT_TITLE_TEMPLATE = '%s | Learnity';
export const DEFAULT_SITE_TITLE = 'Learnity — Le déclic qui lance ta carrière tech.';
export const DEFAULT_SITE_DESCRIPTION =
  'Des cours clairs en vidéo et en texte, du code à copier, des quiz corrigés, des projets concrets et du renforcement universitaire UNCHK. Paiement Wave, Orange Money et Visa.';
export const DEFAULT_OG_IMAGE_PATH = '/opengraph-image';
export const DEFAULT_LOCALE = 'fr_SN';
export const DEFAULT_KEYWORDS = [
  'Learnity',
  'formation tech',
  'apprendre à coder',
  'développement web',
  'JavaScript',
  'React',
  'TypeScript',
  'Python',
  'UNCHK',
  'renforcement universitaire',
  'Sénégal',
  'Afrique francophone',
  'cours informatique en français',
];

export interface StaticRouteSeoPreset {
  routeKey: string;
  label: string;
  defaultTitle: string;
  defaultDescription: string;
  defaultKeywords?: string[];
  priority: number;
  changeFrequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
}

export const STATIC_SEO_ROUTES: StaticRouteSeoPreset[] = [
  {
    routeKey: '/',
    label: 'Accueil',
    defaultTitle: DEFAULT_SITE_TITLE,
    defaultDescription: DEFAULT_SITE_DESCRIPTION,
    defaultKeywords: DEFAULT_KEYWORDS,
    priority: 1.0,
    changeFrequency: 'daily',
  },
  {
    routeKey: '/formations',
    label: 'Catalogue des formations',
    defaultTitle: 'Toutes les formations tech en français',
    defaultDescription:
      'Explore les formations Learnity en développement web, JavaScript, TypeScript, React, Python, bases de données et plus. 3 leçons gratuites par cours.',
    defaultKeywords: [
      'formations développement web',
      'cours JavaScript français',
      'apprendre React',
      'cours programmation débutant',
    ],
    priority: 0.95,
    changeFrequency: 'daily',
  },
  {
    routeKey: '/renforcement',
    label: 'Renforcement UNCHK',
    defaultTitle: 'Renforcement universitaire UNCHK (L1, L2, L3)',
    defaultDescription:
      'Réussis tes UE à l’UNCHK avec des fiches claires, des TD corrigés, des annales et des préparations d’examens en informatique et mathématiques.',
    defaultKeywords: [
      'UNCHK',
      'renforcement UNCHK',
      'UE informatique UNCHK',
      'annales corrigées UNCHK',
      'licence informatique Sénégal',
    ],
    priority: 0.9,
    changeFrequency: 'weekly',
  },
  {
    routeKey: '/blog',
    label: 'Blog technique & guides',
    defaultTitle: 'Blog — Guides pratiques, code et conseils carrière tech',
    defaultDescription:
      'Articles concrets sur le développement web, les bonnes pratiques de code, l’apprentissage efficace et la réussite universitaire en informatique.',
    defaultKeywords: [
      'blog développement web',
      'tutoriels code français',
      'conseils carrière tech',
    ],
    priority: 0.85,
    changeFrequency: 'weekly',
  },
  {
    routeKey: '/premium',
    label: 'Tarifs & abonnement Premium',
    defaultTitle: 'Tarifs & Abonnement Premium — Wave, Orange Money',
    defaultDescription:
      'Découvre les offres Learnity : Premium mensuel ou annuel en FCFA, sans prélèvement automatique, ou achat d’un cours à vie. Paiement Wave ou Orange Money via WhatsApp.',
    defaultKeywords: [
      'tarif Learnity',
      'abonnement formation tech FCFA',
      'paiement Wave Orange Money',
    ],
    priority: 0.85,
    changeFrequency: 'monthly',
  },
  {
    routeKey: '/pratique',
    label: 'Lab de pratique (Exercices)',
    defaultTitle: 'Lab de pratique — Exercices de code auto-corrigés',
    defaultDescription:
      'Entraîne-toi sur des exercices interactifs HTML, CSS, JavaScript et TypeScript avec tests automatiques instantanés dans le navigateur.',
    defaultKeywords: [
      'exercices JavaScript corrigés',
      'pratique HTML CSS',
      'sandbox code en ligne',
    ],
    priority: 0.8,
    changeFrequency: 'weekly',
  },
  {
    routeKey: '/projets',
    label: 'Projets guidés & Portfolio',
    defaultTitle: 'Projets guidés — Construis ton portfolio développeur',
    defaultDescription:
      'Réalise des projets web complets étape par étape, valide les critères techniques et publie tes réalisations sur ton portfolio Learnity.',
    defaultKeywords: [
      'projets développeur web',
      'portfolio junior',
      'projets pratiques JavaScript',
    ],
    priority: 0.8,
    changeFrequency: 'weekly',
  },
  {
    routeKey: '/a-propos',
    label: 'À propos',
    defaultTitle: 'À propos de Learnity — Notre mission pédagogique',
    defaultDescription:
      'Découvre la mission de Learnity : rendre l’apprentissage des métiers tech accessible, pratique et adapté aux réalités des étudiants et développeurs francophones.',
    priority: 0.6,
    changeFrequency: 'monthly',
  },
  {
    routeKey: '/contact',
    label: 'Contact',
    defaultTitle: 'Contact & Support',
    defaultDescription:
      'Une question sur un cours, le renforcement UNCHK ou un paiement Wave/Orange Money ? Contacte l’équipe Learnity.',
    priority: 0.6,
    changeFrequency: 'monthly',
  },
  {
    routeKey: '/cgu',
    label: 'Conditions générales d’utilisation',
    defaultTitle: 'Conditions générales d’utilisation (CGU)',
    defaultDescription:
      'Consulte les conditions générales d’utilisation et d’accès aux formations de la plateforme Learnity.',
    priority: 0.3,
    changeFrequency: 'yearly',
  },
  {
    routeKey: '/confidentialite',
    label: 'Politique de confidentialité',
    defaultTitle: 'Politique de confidentialité',
    defaultDescription:
      'Comment Learnity protège tes données personnelles, ta progression et tes informations de paiement.',
    priority: 0.3,
    changeFrequency: 'yearly',
  },
];

export function getSiteUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.SITE_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : '') ||
    (process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL.trim()}`
      : '');

  const fallback =
    process.env.NODE_ENV === 'production'
      ? 'https://learnity-lms.vercel.app'
      : 'http://localhost:3000';

  const raw = configured || fallback;
  return raw.replace(/\/+$/, '');
}

export function getSiteHost(): string {
  try {
    return new URL(getSiteUrl()).host;
  } catch {
    return 'learnity-lms.vercel.app';
  }
}

export function getContactEmail(): string {
  return process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || 'code.crafters221@gmail.com';
}

export function absoluteUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${getSiteUrl()}${normalized}`;
}

export function getStaticRoutePreset(
  routeKey: string
): StaticRouteSeoPreset | undefined {
  return STATIC_SEO_ROUTES.find((r) => r.routeKey === routeKey);
}
