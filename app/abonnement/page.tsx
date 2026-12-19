import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import { buildBreadcrumbJsonLd, buildFaqJsonLd } from '@/lib/seo/jsonld';
import { buildStaticRouteMetadata } from '@/lib/seo/server';
import AbonnementClient from './AbonnementClient';

const PRICING_FAQS = [
  {
    question: 'Comment payer avec Wave ou Orange Money ?',
    answer:
      'Choisis ton offre, puis Wave ou Orange Money : tu confirmes le paiement sur ton téléphone et ton accès s’ouvre dès la confirmation.',
  },
  {
    question: 'L’abonnement se renouvelle-t-il tout seul ?',
    answer:
      'Non. Learnity fonctionne en prépayé sans prélèvement automatique. Tu reçois un rappel 3 jours avant la fin, puis 5 jours de grâce.',
  },
  {
    question: 'Que se passe-t-il à la fin de mon abonnement ?',
    answer:
      'Tu conserves toute ta progression, tes XP et les cours achetés à vie. Seuls les contenus réservés à Premium se verrouillent jusqu’au renouvellement.',
  },
  {
    question: 'Quelle différence entre Premium et l’achat d’un cours à vie ?',
    answer:
      'L’achat à vie te donne un accès permanent à un cours précis (PDF et code source inclus), même sans abonnement actif. Premium ouvre tout le catalogue de formations.',
  },
];

export async function generateMetadata(): Promise<Metadata> {
  return buildStaticRouteMetadata('/abonnement');
}

export default function AbonnementPage() {
  return (
    <>
      <JsonLd
        data={[
          buildBreadcrumbJsonLd([
            { name: 'Accueil', path: '/' },
            { name: 'Abonnement & Tarifs', path: '/abonnement' },
          ]),
          buildFaqJsonLd(PRICING_FAQS),
        ]}
      />
      <AbonnementClient />
    </>
  );
}
