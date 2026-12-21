'use client';

import Link from 'next/link';
import { useQuery } from 'convex/react';
import { Check } from 'lucide-react';
import { api } from '@/convex/_generated/api';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

// ─── Données statiques (non gérées par l'admin) ──────────────────────────────

const COMPARISON_ROWS = [
  { label: 'Les 3 premières leçons de chaque cours', free: '✓', lifetime: '✓', premium: '✓' },
  { label: 'Tous les cours en entier', free: '—', lifetime: 'Ce cours', premium: '✓' },
  { label: 'Quiz et tests finaux corrigés', free: '—', lifetime: 'Ce cours', premium: '✓' },
  { label: 'Exercices corrigés', free: '—', lifetime: 'Ce cours', premium: '✓' },
  { label: 'Supports PDF', free: '—', lifetime: 'Ce cours', premium: '✓' },
  { label: 'Code source des projets', free: '—', lifetime: 'Ce cours', premium: '✓' },
  { label: 'XP et classements', free: '—', lifetime: 'Ce cours', premium: '✓' },
  { label: "Questions à l'équipe Learnity", free: '✓', lifetime: '✓', premium: '✓' },
];

const FAQS = [
  {
    q: 'Comment payer avec Wave ou Orange Money ?',
    a: "Choisis ton offre, puis Wave ou Orange Money : tu confirmes le paiement sur ton téléphone et ton accès s'ouvre dès la confirmation.",
  },
  {
    q: "L'abonnement se renouvelle-t-il tout seul ?",
    a: 'Non. Learnity fonctionne en prépayé sans prélèvement automatique. Tu reçois un rappel 3 jours avant la fin, puis 5 jours de grâce.',
  },
  {
    q: 'Que se passe-t-il à la fin de mon abonnement ?',
    a: "Tu conserves toute ta progression, tes XP et les cours achetés à vie. Seuls les contenus réservés à Premium se verrouillent jusqu'au renouvellement.",
  },
  {
    q: "Quelle différence entre Premium et l'achat d'un cours ?",
    a: "L'achat à vie te donne un accès permanent à un cours précis (PDF et code source inclus), même sans abonnement actif. Premium ouvre tout le catalogue de formations.",
  },
];

// Plans affichés quand Convex n'est pas encore peuplé
const FALLBACK_PLANS = [
  {
    planId: 'free',
    name: 'Gratuit',
    priceFcfa: 0,
    periodLabel: '',
    description: 'Pour découvrir les cours.',
    highlighted: false,
    discountBadge: undefined as string | undefined,
  },
  {
    planId: 'premium_monthly',
    name: 'Premium mensuel',
    priceFcfa: 3500,
    periodLabel: '/ mois',
    description: "30 jours d'accès à toutes les formations.",
    highlighted: false,
    discountBadge: undefined as string | undefined,
  },
  {
    planId: 'premium_annual',
    name: 'Premium annuel',
    priceFcfa: 29000,
    periodLabel: '/ an',
    description: 'Soit 2 417 FCFA par mois.',
    highlighted: true,
    discountBadge: '−31 %',
  },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatPrice(fcfa: number): string {
  return fcfa === 0 ? '0 FCFA' : `${fcfa.toLocaleString('fr-FR')} FCFA`;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function PremiumPage() {
  const livePlans = useQuery(api.plans.listAll, {});

  // Filter to public-facing plans only, ordered by price
  const rawPlans = livePlans && livePlans.length > 0
    ? livePlans.filter((p) => p.displayOn === 'public').sort((a, b) => a.priceFcfa - b.priceFcfa)
    : null;

  // Use Convex plans if available, otherwise fall back to hardcoded values
  const plans = rawPlans ?? FALLBACK_PLANS;

  // Find specific plans for card rendering
  const freePlan = plans.find((p) => p.planId === 'free') ?? plans[0];
  const monthlyPlan = plans.find((p) => p.planId === 'premium_monthly') ?? plans[1];
  const annualPlan =
    plans.find((p) => p.planId === 'premium_annual') ??
    plans.find((p) => p.highlighted) ??
    plans[plans.length - 1];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F5]">
      <Navbar />

      <main className="flex-1 max-w-[1040px] w-full mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-16">
        {/* Hero */}
        <section className="text-center max-w-2xl mx-auto space-y-4">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
            LEARNITY PREMIUM
          </p>
          <h1 className="text-3xl sm:text-[46px] font-extrabold tracking-tight leading-[1.08] text-[#141413]">
            Toute la formation tech, <span className="highlight-yellow">en illimité</span>.
          </h1>
          <p className="text-sm sm:text-base text-[#6E6B65]">
            Paiement par Wave, Orange Money ou carte Visa. Sans renouvellement automatique.
          </p>
        </section>

        {/* 3 Pricing Cards */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {/* Free */}
          <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-7 flex flex-col justify-between gap-8 shadow-none">
            <div>
              <h2 className="text-sm font-bold text-[#141413]">{freePlan.name}</h2>
              <p className="text-3xl font-extrabold text-[#141413] mt-2 tabular-nums">
                {formatPrice(freePlan.priceFcfa)}
              </p>
              <p className="text-xs text-[#6E6B65] mt-2">{freePlan.description}</p>
            </div>
            <Button
              nativeButton={false}
              variant="outline"
              render={<Link href="/inscription" />}
              className="w-full h-11 rounded-xl border-[#D8D4CC] hover:bg-[#FAF8F5] text-sm font-bold text-[#141413]"
            >
              Créer mon compte
            </Button>
          </Card>

          {/* Monthly */}
          <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-7 flex flex-col justify-between gap-8 shadow-none">
            <div>
              <h2 className="text-sm font-bold text-[#141413]">{monthlyPlan.name}</h2>
              <p className="text-3xl font-extrabold text-[#141413] mt-2 tabular-nums">
                {formatPrice(monthlyPlan.priceFcfa)}{' '}
                {monthlyPlan.periodLabel && (
                  <span className="text-xs font-medium text-[#6E6B65]">{monthlyPlan.periodLabel}</span>
                )}
              </p>
              <p className="text-xs text-[#6E6B65] mt-2">{monthlyPlan.description}</p>
            </div>
            <Button
              nativeButton={false}
              render={<Link href={`/paiement?plan=${monthlyPlan.planId}`} />}
              className="w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-sm font-bold text-white"
            >
              Choisir le mensuel
            </Button>
          </Card>

          {/* Annual (highlighted) */}
          <Card className="relative rounded-2xl bg-[#141413] text-white border-0 ring-0 p-7 flex flex-col justify-between gap-8 shadow-none overflow-visible">
            {annualPlan.discountBadge && (
              <Badge className="absolute -top-3 right-5 h-auto px-3 py-1 rounded-full bg-[#FF5218] text-white text-[10px] font-bold uppercase tracking-wider">
                {annualPlan.discountBadge}
              </Badge>
            )}
            <div>
              <h2 className="text-sm font-bold text-white">{annualPlan.name}</h2>
              <p className="text-3xl font-extrabold text-white mt-2 tabular-nums">
                {formatPrice(annualPlan.priceFcfa)}{' '}
                {annualPlan.periodLabel && (
                  <span className="text-xs font-medium text-[#A6A199]">{annualPlan.periodLabel}</span>
                )}
              </p>
              <p className="text-xs text-[#A6A199] mt-2">{annualPlan.description}</p>
            </div>
            <Button
              nativeButton={false}
              render={<Link href={`/paiement?plan=${annualPlan.planId}`} />}
              className="w-full h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-sm font-bold text-white"
            >
              {annualPlan.priceFcfa === 0 ? "S'inscrire" : "Choisir l'annuel"}
            </Button>
          </Card>
        </section>

        {/* Comparer les accès */}
        <section className="space-y-5">
          <h2 className="text-2xl font-extrabold tracking-tight text-[#141413]">
            Comparer les accès
          </h2>
          <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 py-0 shadow-none overflow-hidden">
            <Table className="min-w-[540px]">
              <TableHeader>
                <TableRow className="border-b border-[#E8E5DE] hover:bg-transparent">
                  <TableHead className="py-4 px-5 text-[11px] font-bold uppercase tracking-wider text-[#6E6B65]">
                    INCLUS
                  </TableHead>
                  <TableHead className="py-4 px-5 text-center text-[11px] font-bold uppercase tracking-wider text-[#6E6B65]">
                    GRATUIT
                  </TableHead>
                  <TableHead className="py-4 px-5 text-center text-[11px] font-bold uppercase tracking-wider text-[#6E6B65]">
                    ACHAT À VIE
                  </TableHead>
                  <TableHead className="py-4 px-5 text-center text-[11px] font-bold uppercase tracking-wider text-[#C93B10]">
                    PREMIUM
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-[#F1EFEA] text-sm">
                {COMPARISON_ROWS.map((row) => (
                  <TableRow key={row.label} className="hover:bg-[#FAF8F5]/60">
                    <TableCell className="py-3.5 px-5 font-medium text-[#141413]">{row.label}</TableCell>
                    <TableCell className="py-3.5 px-5 text-center text-[#6E6B65]">
                      {row.free === '✓' ? (
                        <Check className="w-4 h-4 text-[#1D9A56] mx-auto" aria-label="Inclus" />
                      ) : (
                        row.free
                      )}
                    </TableCell>
                    <TableCell className="py-3.5 px-5 text-center text-[#6E6B65]">
                      {row.lifetime === '✓' ? (
                        <Check className="w-4 h-4 text-[#1D9A56] mx-auto" aria-label="Inclus" />
                      ) : (
                        row.lifetime
                      )}
                    </TableCell>
                    <TableCell className="py-3.5 px-5 text-center font-bold text-[#141413]">
                      {row.premium === '✓' ? (
                        <Check className="w-4 h-4 text-[#1D9A56] mx-auto" aria-label="Inclus" />
                      ) : (
                        row.premium
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </section>

        {/* FAQ */}
        <section className="space-y-5">
          <h2 className="text-2xl font-extrabold tracking-tight text-[#141413]">
            Questions fréquentes
          </h2>
          <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 py-0 shadow-none overflow-hidden">
            <Accordion defaultValue={['faq-0']}>
              {FAQS.map((faq, idx) => (
                <AccordionItem
                  key={faq.q}
                  value={`faq-${idx}`}
                  className="border-[#E8E5DE] px-6"
                >
                  <AccordionTrigger className="py-4 text-sm font-bold text-[#141413] hover:no-underline cursor-pointer">
                    {faq.q}
                  </AccordionTrigger>
                  <AccordionContent className="text-sm text-[#6E6B65] leading-relaxed pb-5">
                    {faq.a}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </Card>
        </section>
      </main>

      <Footer />
    </div>
  );
}
