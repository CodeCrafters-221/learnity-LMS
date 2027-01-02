import type { MetadataRoute } from 'next';
import { absoluteUrl } from '@/lib/seo/config';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/admin',
          '/admin/',
          '/api/',
          '/auth/',
          '/tableau-de-bord',
          '/mes-cours',
          '/mes-quiz',
          '/profil',
          '/paiement',
          '/connexion',
          '/inscription',
          '/mot-de-passe',
          '/tuteur-ia',
          '/parcours-ia',
          '/quiz/',
          '/certificats',
          '/portfolio',
          '/pratique',
          '/classement',
          '/communaute',
          '/onboarding',
          '/renforcement',
          '/renforcement/',
          '/abonnement',
          '/newsletter/',
          '/verifier/',
        ],
      },
    ],
    sitemap: absoluteUrl('/sitemap.xml'),
  };
}
