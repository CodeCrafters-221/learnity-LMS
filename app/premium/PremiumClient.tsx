'use client';

import Link from 'next/link';
import { Check } from 'lucide-react';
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
    a: 'Tu conserves toute ta progression, tes XP et les cours achetés à vie. Seuls les contenus réservés à Premium se verrouillent jusqu’au renouvellement.',
  },
  {
    q: "Quelle différence entre Premium et l'achat d'un cours ?",
    a: "L'achat à vie te donne un accès permanent à un cours précis (PDF et code source inclus), même sans abonnement actif. Premium ouvre tout le catalogue de formations.",
  },
];

export default function PremiumPage() {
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

        {/* 3 Pricing Cards matching Page 6 */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-7 flex flex-col justify-between gap-8 shadow-none">
            <div>
              <h2 className="text-sm font-bold text-[#141413]">Gratuit</h2>
              <p className="text-3xl font-extrabold text-[#141413] mt-2 tabular-nums">0 FCFA</p>
              <p className="text-xs text-[#6E6B65] mt-2">Pour découvrir les cours.</p>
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

          <Card className="rounded-2xl bg-white border border-[#E8E5DE] ring-0 p-7 flex flex-col justify-between gap-8 shadow-none">
            <div>
              <h2 className="text-sm font-bold text-[#141413]">Premium mensuel</h2>
              <p className="text-3xl font-extrabold text-[#141413] mt-2 tabular-nums">
                3 500 FCFA <span className="text-xs font-medium text-[#6E6B65]">/ mois</span>
              </p>
              <p className="text-xs text-[#6E6B65] mt-2">
                30 jours d&apos;accès à toutes les formations.
              </p>
            </div>
            <Button
              nativeButton={false}
              render={<Link href="/paiement?plan=premium_monthly" />}
              className="w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-sm font-bold text-white"
            >
              Choisir le mensuel
            </Button>
          </Card>

          <Card className="relative rounded-2xl bg-[#141413] text-white border-0 ring-0 p-7 flex flex-col justify-between gap-8 shadow-none overflow-visible">
            <Badge className="absolute -top-3 right-5 h-auto px-3 py-1 rounded-full bg-[#FF5218] text-white text-[10px] font-bold uppercase tracking-wider">
              −31 %
            </Badge>
            <div>
              <h2 className="text-sm font-bold text-white">Premium annuel</h2>
              <p className="text-3xl font-extrabold text-white mt-2 tabular-nums">
                29 000 FCFA <span className="text-xs font-medium text-[#A6A199]">/ an</span>
              </p>
              <p className="text-xs text-[#A6A199] mt-2">Soit 2 417 FCFA par mois.</p>
            </div>
            <Button
              nativeButton={false}
              render={<Link href="/paiement?plan=premium_annual" />}
              className="w-full h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-sm font-bold text-white"
            >
              Choisir l&apos;annuel
            </Button>
          </Card>
        </section>

        {/* Comparer les accès table */}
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
