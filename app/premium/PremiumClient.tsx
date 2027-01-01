'use client';

import Link from 'next/link';
import { Check } from 'lucide-react';
import { useAppState } from '@/components/providers/AppProvider';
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
import { PRICING_FAQS } from '@/lib/data/pricing-faqs';
import {
  LEARNITY_PLANS,
  formatFcfa,
  getPlanCtaLabel,
  getPlanDiscountPercent,
  getPlansForDisplay,
} from '@/lib/core/plans';
import { isReinforcementPlan } from '@/lib/core/unchk-access';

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

// ─── Component ────────────────────────────────────────────────────────────────

export default function PremiumPage() {
  const { state } = useAppState();

  const livePublicPlans = getPlansForDisplay(state?.plans, 'public').filter(
    (p) => !isReinforcementPlan(p)
  );
  const plans = (
    livePublicPlans.length > 0
      ? livePublicPlans
      : getPlansForDisplay(LEARNITY_PLANS, 'public').filter((p) => !isReinforcementPlan(p))
  )
    .slice()
    .sort((a, b) => a.priceFcfa - b.priceFcfa);

  return (
    <main id="main-content" className="flex-1 max-w-[1040px] w-full mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-16">
      {/* Hero */}
      <section className="text-center max-w-2xl mx-auto space-y-4">
        <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
          LEARNITY PREMIUM
        </p>
        <h1 className="text-3xl sm:text-[46px] font-extrabold tracking-tight leading-[1.08] text-foreground">
          Toute la formation tech, <span className="highlight-yellow">en illimité</span>.
        </h1>
        <p className="text-sm sm:text-base text-muted-foreground">
          Paiement par Wave ou Orange Money via WhatsApp. Sans renouvellement automatique.
        </p>
      </section>

      {/* Pricing Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        {plans.map((plan) => {
                const highlighted = Boolean(plan.highlighted);
                const discount = getPlanDiscountPercent(plan, plans);
                const badge = highlighted
                  ? `LE PLUS AVANTAGEUX${discount ? ` · −${discount} %` : ''}`
                  : discount
                    ? `−${discount} %`
                    : null;
                const isFree = plan.priceFcfa <= 0 || plan.id === 'free';
                const href = isFree ? '/inscription' : `/paiement?plan=${plan.id}`;

                return (
                  <Card
                    key={plan.id}
                    className={
                      highlighted
                        ? 'relative rounded-2xl bg-[#141413] text-white border-0 ring-0 p-7 flex flex-col justify-between gap-8 shadow-none overflow-visible'
                        : 'rounded-2xl bg-white border border-border ring-0 p-7 flex flex-col justify-between gap-8 shadow-none'
                    }
                  >
                    {badge && (
                      <Badge className="absolute -top-3 right-5 h-auto px-3 py-1 rounded-full bg-[#FF5218] text-white text-[10px] font-bold uppercase tracking-wider">
                        {badge}
                      </Badge>
                    )}
                    <div className="space-y-4">
                      <div>
                        <h2
                          className={`text-sm font-bold ${highlighted ? 'text-white' : 'text-foreground'}`}
                        >
                          {plan.name}
                        </h2>
                        <p
                          className={`text-3xl font-extrabold mt-2 tabular-nums ${
                            highlighted ? 'text-white' : 'text-foreground'
                          }`}
                        >
                          {formatFcfa(plan.priceFcfa)}{' '}
                          {plan.periodLabel && (
                            <span
                              className={`text-xs font-medium ${
                                highlighted ? 'text-[#A6A199]' : 'text-muted-foreground'
                              }`}
                            >
                              {plan.periodLabel}
                            </span>
                          )}
                        </p>
                        <p
                          className={`text-xs mt-2 ${
                            highlighted ? 'text-[#A6A199]' : 'text-muted-foreground'
                          }`}
                        >
                          {plan.description}
                        </p>
                      </div>
                      {plan.features.length > 0 && (
                        <ul
                          className={`space-y-2 text-sm ${
                            highlighted ? 'text-[#E8E5DE]' : 'text-[#3D3B37]'
                          }`}
                        >
                          {plan.features.map((feature) => (
                            <li key={feature} className="flex items-start gap-2">
                              <span
                                className={
                                  highlighted ? 'text-[#FF5218]' : 'text-foreground'
                                }
                              >
                                •
                              </span>
                              <span>{feature}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <Button
                      nativeButton={false}
                      variant={isFree ? 'outline' : undefined}
                      render={<Link href={href} />}
                      className={
                        isFree
                          ? 'w-full h-11 rounded-xl border-input hover:bg-background text-sm font-bold text-foreground'
                          : highlighted
                            ? 'w-full h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-sm font-bold text-white'
                            : 'w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-sm font-bold text-white'
                      }
                    >
                      {getPlanCtaLabel(plan)}
                    </Button>
                  </Card>
                );
              })}
        </section>

        <p className="text-center text-sm text-muted-foreground -mt-8">
          Besoin d&apos;un seul cours ?{' '}
          <Link
            href="/formations"
            className="text-[#D94312] font-semibold underline underline-offset-4 hover:text-[#FF5218]"
          >
            Achète-le à vie, PDF et code source compris →
          </Link>
        </p>

        {/* Comparer les accès */}
        <section className="space-y-5">
          <h2 className="text-2xl font-extrabold tracking-tight text-foreground">
            Comparer les accès
          </h2>
          <Card className="rounded-2xl bg-white border border-border ring-0 py-0 shadow-none overflow-hidden">
            <Table className="min-w-[540px]">
              <TableHeader>
                <TableRow className="border-b border-border hover:bg-transparent">
                  <TableHead
                    scope="col"
                    className="py-4 px-5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
                  >
                    INCLUS
                  </TableHead>
                  <TableHead
                    scope="col"
                    className="py-4 px-5 text-center text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
                  >
                    GRATUIT
                  </TableHead>
                  <TableHead
                    scope="col"
                    className="py-4 px-5 text-center text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
                  >
                    ACHAT À VIE
                  </TableHead>
                  <TableHead
                    scope="col"
                    className="py-4 px-5 text-center text-[11px] font-bold uppercase tracking-wider text-[#C93B10]"
                  >
                    PREMIUM
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-border text-sm">
                {COMPARISON_ROWS.map((row) => (
                  <TableRow key={row.label} className="hover:bg-background/60">
                    <TableCell className="py-3.5 px-5 font-medium text-foreground">
                      {row.label}
                    </TableCell>
                    <TableCell className="py-3.5 px-5 text-center text-muted-foreground">
                      {row.free === '✓' ? (
                        <Check
                          className="w-4 h-4 text-[#1D9A56] mx-auto"
                          aria-label={`Inclus : ${row.label}`}
                        />
                      ) : (
                        row.free
                      )}
                    </TableCell>
                    <TableCell className="py-3.5 px-5 text-center text-muted-foreground">
                      {row.lifetime === '✓' ? (
                        <Check
                          className="w-4 h-4 text-[#1D9A56] mx-auto"
                          aria-label={`Inclus : ${row.label}`}
                        />
                      ) : (
                        row.lifetime
                      )}
                    </TableCell>
                    <TableCell className="py-3.5 px-5 text-center font-bold text-foreground">
                      {row.premium === '✓' ? (
                        <Check
                          className="w-4 h-4 text-[#1D9A56] mx-auto"
                          aria-label={`Inclus : ${row.label}`}
                        />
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
          <h2 className="text-2xl font-extrabold tracking-tight text-foreground">
            Questions fréquentes
          </h2>
          <Card className="rounded-2xl bg-white border border-border ring-0 py-0 shadow-none overflow-hidden">
            <Accordion defaultValue={['faq-0']}>
              {PRICING_FAQS.map((faq, idx) => (
                <AccordionItem
                  key={faq.question}
                  value={`faq-${idx}`}
                  className="border-border px-6"
                >
                  <AccordionTrigger className="py-4 text-sm font-bold text-foreground hover:no-underline cursor-pointer">
                    {faq.question}
                  </AccordionTrigger>
                  <AccordionContent className="text-sm text-muted-foreground leading-relaxed pb-5">
                    {faq.answer}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </Card>
        </section>
      </main>
  );
}
