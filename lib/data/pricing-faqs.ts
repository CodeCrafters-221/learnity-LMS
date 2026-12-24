export interface PricingFaq {
  question: string;
  answer: string;
}

/**
 * Single source for the pricing FAQ, rendered visibly on /premium and exposed
 * as FAQPage JSON-LD on the same page (Google requires the content to be visible).
 */
export const PRICING_FAQS: PricingFaq[] = [
  {
    question: 'Comment payer avec Wave ou Orange Money ?',
    answer:
      'Choisis ton offre, puis clique sur Payer : tu règles par Wave ou Orange Money et tu envoies la preuve de paiement sur WhatsApp. Ton accès est activé dès que notre équipe a validé le paiement.',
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
