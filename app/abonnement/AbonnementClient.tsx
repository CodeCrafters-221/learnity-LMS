'use client';

import Link from 'next/link';
import { toast } from 'sonner';
import { LearnerShell } from '@/components/layout/LearnerShell';
import { useAppState } from '@/components/providers/AppProvider';
import { downloadPaymentReceiptPdf } from '@/lib/client/receipt-pdf';
import { LEARNITY_PLANS, formatFcfa, resolvePlans } from '@/lib/core/plans';
import { canAccessUnchk, isReinforcementPlan } from '@/lib/core/unchk-access';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export default function AbonnementPage() {
  const { state } = useAppState();
  const payments = state?.user
    ? state.payments.filter((p) => p.userId === state.user!.id)
    : [];
  const lifetimeCourses = (state?.courses ?? []).filter((c) =>
    (state?.entitlements ?? []).some((e) => e.scope === 'course' && e.active && e.courseId === c.id)
  );

  const showUnchk = canAccessUnchk(state?.user);
  const activeRenfoEnt = showUnchk
    ? (state?.entitlements ?? []).find((e) => e.scope === 'reinforcement' && e.active)
    : undefined;
  const activeTrainingEnt = (state?.entitlements ?? []).find(
    (e) => e.scope === 'all_courses' && e.active
  );
  // Show the entitlement expiring first so the status/progress reflect the most urgent one.
  const primaryEnt =
    [activeRenfoEnt, activeTrainingEnt]
      .filter((ent): ent is NonNullable<typeof ent> => Boolean(ent))
      .sort((a, b) => {
        const aEnd = a.endsAt ? Date.parse(a.endsAt) : Number.POSITIVE_INFINITY;
        const bEnd = b.endsAt ? Date.parse(b.endsAt) : Number.POSITIVE_INFINITY;
        return aEnd - bEnd;
      })[0] ?? null;
  const primaryStatus = primaryEnt
    ? primaryEnt.scope === 'reinforcement'
      ? state?.renfoSubStatus
      : state?.trainingSubStatus
    : {
        status: 'free' as const,
        daysRemaining: 0,
        graceDaysRemaining: 0,
        needsReminderJ3: false,
        inGraceBanner: false,
      };
  const primaryPlan = (state?.plans ?? []).find((p) => p.id === primaryEnt?.planId) ?? null;
  const formattedEnd = primaryEnt?.endsAt
    ? new Intl.DateTimeFormat('fr-FR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date(primaryEnt.endsAt))
    : null;
  const planDuration = primaryPlan?.durationDays ?? 30;
  const progressPct =
    primaryStatus?.status === 'active'
      ? Math.min(
          100,
          Math.max(8, Math.round(((planDuration - primaryStatus.daysRemaining) / planDuration) * 100))
        )
      : primaryStatus?.status === 'grace'
        ? 100
        : 0;

  const badgeConfig =
    primaryStatus?.status === 'active'
      ? { label: 'ACTIF', cls: 'bg-[#163423] text-[#34D399]' }
      : primaryStatus?.status === 'grace'
        ? { label: 'PÉRIODE DE GRÂCE', cls: 'bg-[#FEF3C7] text-[#B45309]' }
        : primaryStatus?.status === 'expired'
          ? { label: 'EXPIRÉ', cls: 'bg-[#FEECEE] text-[#D9383A]' }
          : { label: 'COMPTE GRATUIT', cls: 'bg-[#262522] text-[#D8D4CC]' };

  const hasBothBundles = Boolean(showUnchk && activeRenfoEnt && activeTrainingEnt);
  const hasFullStandardAccess = Boolean(!showUnchk && activeTrainingEnt && primaryEnt?.planId === 'premium_annual');
  const upsellPlanId = showUnchk
    ? activeRenfoEnt && !activeTrainingEnt
      ? 'premium_renfo'
      : !activeRenfoEnt && activeTrainingEnt
        ? 'premium_renfo'
        : 'premium_annual'
    : 'premium_annual';
  const availablePlans = resolvePlans(state?.plans).filter(
    (p) => showUnchk || !isReinforcementPlan(p)
  );
  const fallbackPlans = LEARNITY_PLANS.filter((p) => showUnchk || !isReinforcementPlan(p));
  const upsellPlan =
    availablePlans.find((p) => p.id === upsellPlanId) ??
    fallbackPlans.find((p) => p.id === upsellPlanId) ??
    fallbackPlans.find((p) => p.id === 'premium_annual') ??
    LEARNITY_PLANS.find((p) => p.id === 'premium_annual')!;

  const formatPaymentMethod = (method: (typeof payments)[number]['method']) => {
    switch (method) {
      case 'whatsapp':
        return 'WhatsApp';
      case 'paydunya':
        return 'PayDunya';
      case 'wave':
        return 'Wave';
      case 'orange_money':
        return 'Orange Money';
      case 'visa':
        return 'Carte Visa';
    }
  };

  const downloadReceipt = async (p: (typeof payments)[number]) => {
    try {
      await downloadPaymentReceiptPdf(p, {
        userEmail: state?.user?.email,
        userName: state?.user?.name,
      });
      toast.success(`Reçu PDF « ${p.reference} » téléchargé.`);
    } catch {
      toast.error('Impossible de générer le reçu PDF pour le moment.');
    }
  };

  return (
    <LearnerShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground">Abonnement</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Ton offre, tes achats et tes reçus.
          </p>
        </div>

        {/* Top Two-Column Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <Card className="lg:col-span-8 relative overflow-hidden rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
            <div
              className="hidden sm:block absolute -top-10 -right-10 w-32 h-32 rounded-full bg-[#FF5218] pointer-events-none"
              aria-hidden="true"
            />
            <CardContent className="p-6 sm:p-7 h-full flex flex-col justify-between space-y-5">
              <div className="space-y-3 relative z-10">
                <Badge
                  variant="secondary"
                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider h-auto ${badgeConfig.cls}`}
                >
                  {badgeConfig.label}
                </Badge>
                <h2 className="text-2xl font-extrabold">
                  {primaryPlan?.name ??
                    (primaryEnt
                      ? primaryEnt.scope === 'reinforcement'
                        ? 'Pass Renforcement UNCHK'
                        : 'Abonnement Premium'
                      : 'Accès gratuit aux aperçus')}
                </h2>
                <p className="text-xs sm:text-sm text-[#A6A199] leading-relaxed max-w-lg">
                  {primaryEnt
                    ? `${
                        primaryEnt.scope === 'reinforcement'
                          ? 'Accès à tout le renforcement UNCHK (IDA, S1 à S5)'
                          : 'Accès illimité à toutes les formations tech'
                      }${formattedEnd ? ` jusqu'au ${formattedEnd}` : ''}. Rappel envoyé 3 jours avant, puis 5 jours de grâce.`
                    : showUnchk
                      ? 'Débloque toutes les leçons, quiz corrigés, fiches PDF et le renforcement UNCHK avec une formule adaptée.'
                      : 'Débloque toutes les leçons, quiz corrigés, exercices et fiches PDF avec une formule adaptée.'}
                </p>

                {primaryEnt && (
                  <div className="flex items-center gap-3 pt-1">
                    <Progress
                      value={progressPct}
                      className="flex-1 max-w-sm"
                      trackClassName="h-1.5 bg-[#2E2C28]"
                      indicatorClassName="bg-[#FF5218]"
                    />
                    <span className="text-xs font-mono text-[#D8D4CC] tabular-nums">
                      {primaryStatus?.status === 'grace'
                        ? `Grâce · ${primaryStatus.graceDaysRemaining} j`
                        : `J-${primaryStatus?.daysRemaining ?? 0}`}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-3 relative z-10">
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href={
                        primaryEnt?.planId
                          ? `/paiement?plan=${primaryEnt.planId}${primaryEnt.scope === 'reinforcement' ? '&from=renforcement' : ''}`
                          : '/paiement?plan=premium_monthly'
                      }
                      className="px-5 h-10 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-xs font-bold"
                    />
                  }
                >
                  {primaryEnt ? 'Renouveler' : 'Passer Premium'}
                </Button>
                <Button
                  nativeButton={false}
                  render={
                    <Link
                      href={
                        showUnchk && primaryEnt?.scope === 'reinforcement'
                          ? '/renforcement#tarifs'
                          : '/premium'
                      }
                      className="px-5 h-10 rounded-xl bg-[#262522] hover:bg-[#35332F] text-white text-xs font-bold"
                    />
                  }
                >
                  Changer d&apos;offre
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-4 rounded-2xl bg-highlight-surface bg-linear-to-br from-highlight-surface to-highlight-surface-to border border-highlight-border ring-0 py-0 shadow-none">
            <CardContent className="p-6 h-full flex flex-col justify-between space-y-5">
              <div className="space-y-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-highlight-eyebrow">
                  {hasBothBundles || hasFullStandardAccess ? 'ACCÈS COMPLET ACTIF' : 'FORMULE RECOMMANDÉE'}
                </p>
                <h2 className="text-lg font-extrabold text-foreground leading-snug">
                  {hasBothBundles
                    ? 'Tu profites de toutes les formations et du renforcement'
                    : hasFullStandardAccess
                      ? 'Tu profites de toutes les formations en illimité'
                      : `${upsellPlan.name} · ${formatFcfa(upsellPlan.priceFcfa)} ${upsellPlan.periodLabel}`}
                </h2>
                <p className="text-xs text-highlight-muted leading-relaxed">
                  {hasBothBundles
                    ? 'Ton compte cumule les formations tech et les UE de renforcement UNCHK.'
                    : hasFullStandardAccess
                      ? 'Ton abonnement annuel te donne un accès complet à tout le catalogue Learnity.'
                      : upsellPlan.description}
                </p>
              </div>
              <Button
                nativeButton={false}
                render={
                  <Link
                    href={
                      hasBothBundles || hasFullStandardAccess
                        ? '/formations'
                        : `/paiement?plan=${upsellPlan.id}${
                            showUnchk && upsellPlan.displayOn === 'reinforcement'
                              ? '&from=renforcement'
                              : ''
                          }`
                    }
                    className="w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                  />
                }
              >
                {hasBothBundles || hasFullStandardAccess
                  ? 'Explorer le catalogue'
                  : `Passer à ${upsellPlan.name}`}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Cours achetés à vie */}
        <Card className="rounded-2xl border border-border ring-0 py-0 shadow-none">
          <CardHeader className="px-5 pt-5 pb-2">
            <CardTitle className="text-base font-extrabold text-foreground">
              Cours achetés à vie
            </CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-5 pt-1 space-y-3">
            {lifetimeCourses.length === 0 ? (
              <p className="text-xs text-muted-foreground">Aucun cours acheté à vie pour le moment.</p>
            ) : (
              <div className="space-y-2">
                {lifetimeCourses.map((c) => (
                  <Link
                    key={c.id}
                    href={`/cours/${c.slug}`}
                    className="flex items-center gap-3 p-2 -mx-2 rounded-xl hover:bg-background"
                  >
                    <Badge className="px-2 py-1 rounded bg-[#FCE068] font-mono text-[11px] font-bold text-[#141413] h-auto">
                      {c.iconText}
                    </Badge>
                    <span className="text-sm font-bold text-foreground">{c.title}</span>
                  </Link>
                ))}
                <p className="text-xs text-muted-foreground pt-1">
                  Reste accessible sans abonnement, PDF et code source compris.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Historique des paiements */}
        <Card className="rounded-2xl border border-border ring-0 py-0 overflow-hidden shadow-none">
          <CardHeader className="px-6 py-4 border-b border-border">
            <CardTitle className="text-base font-extrabold text-foreground">
              Historique des paiements
            </CardTitle>
          </CardHeader>
          {/* Mobile Payment History Cards */}
          <div className="md:hidden divide-y divide-border">
            {payments.length === 0 ? (
              <p className="px-5 py-6 text-xs text-muted-foreground">
                Aucun paiement enregistré pour le moment.
              </p>
            ) : (
              payments.map((p) => (
                <div key={p.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-foreground truncate">{p.label}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {p.date} · {formatPaymentMethod(p.method)}
                      </p>
                    </div>
                    <Badge
                      variant="secondary"
                      className={`shrink-0 px-2 py-0.5 rounded text-[11px] font-bold h-auto ${
                        p.status === 'paid'
                          ? 'bg-[#EAF7EF] text-[#1D9A56]'
                          : p.status === 'pending'
                            ? 'bg-[#FEF3C7] text-[#B45309]'
                            : 'bg-[#FEECEE] text-[#D9383A]'
                      }`}
                    >
                      {p.status === 'paid'
                        ? 'Payé'
                        : p.status === 'pending'
                          ? 'En attente'
                          : p.status === 'failed'
                            ? 'Refusé'
                            : p.status === 'refunded'
                              ? 'Remboursé'
                              : 'Expiré'}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="font-mono text-sm font-bold text-foreground tabular-nums">
                      {p.amountFcfa.toLocaleString('fr-FR')} FCFA
                    </span>
                    {p.status === 'paid' && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => downloadReceipt(p)}
                        className="h-9 px-3 rounded-lg border-input text-xs font-bold text-[#D94312] cursor-pointer"
                      >
                        Reçu PDF
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden md:block">
            <Table className="min-w-[600px]">
            <TableHeader>
              <TableRow className="border-b border-border hover:bg-transparent text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                <TableHead className="py-3.5 px-6 h-auto text-muted-foreground">DATE</TableHead>
                <TableHead className="py-3.5 px-6 h-auto text-muted-foreground">ACHAT</TableHead>
                <TableHead className="py-3.5 px-6 h-auto text-muted-foreground">MOYEN</TableHead>
                <TableHead className="py-3.5 px-6 h-auto text-muted-foreground">MONTANT</TableHead>
                <TableHead className="py-3.5 px-6 h-auto text-muted-foreground">STATUT</TableHead>
                <TableHead className="py-3.5 px-6 h-auto text-right text-muted-foreground">
                  REÇU
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-border text-sm">
              {payments.map((p) => (
                <TableRow key={p.id} className="hover:bg-background/60">
                  <TableCell className="py-3.5 px-6 text-xs text-muted-foreground">{p.date}</TableCell>
                  <TableCell className="py-3.5 px-6 font-semibold text-foreground">
                    {p.label}
                  </TableCell>
                  <TableCell className="py-3.5 px-6 text-xs text-[#5C5953]">
                    {formatPaymentMethod(p.method)}
                  </TableCell>
                  <TableCell className="py-3.5 px-6 font-mono font-semibold tabular-nums">
                    {p.amountFcfa.toLocaleString('fr-FR')} FCFA
                  </TableCell>
                  <TableCell className="py-3.5 px-6">
                    <Badge
                      variant="secondary"
                      className={`px-2 py-0.5 rounded text-[11px] font-bold h-auto ${
                        p.status === 'paid'
                          ? 'bg-[#EAF7EF] text-[#1D9A56]'
                          : p.status === 'pending'
                            ? 'bg-[#FEF3C7] text-[#B45309]'
                            : 'bg-[#FEECEE] text-[#D9383A]'
                      }`}
                    >
                      {p.status === 'paid'
                        ? 'Payé'
                        : p.status === 'pending'
                          ? 'En attente'
                          : p.status === 'failed'
                            ? 'Refusé'
                            : p.status === 'refunded'
                              ? 'Remboursé'
                              : 'Expiré'}
                    </Badge>
                  </TableCell>
                  <TableCell className="py-3.5 px-6 text-right">
                    {p.status === 'paid' ? (
                      <Button
                        type="button"
                        variant="link"
                        onClick={() => downloadReceipt(p)}
                        className="h-auto p-0 text-xs font-bold text-[#D94312] cursor-pointer"
                      >
                        Reçu PDF
                      </Button>
                    ) : (
                      <span className="text-[#8D8982]">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>
        </Card>
      </div>
    </LearnerShell>
  );
}
