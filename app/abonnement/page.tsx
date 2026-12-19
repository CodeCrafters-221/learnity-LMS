'use client';

import Link from 'next/link';
import { LearnerShell } from '@/components/layout/LearnerShell';
import { useAppState } from '@/components/providers/AppProvider';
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
  const payments =
    state?.payments.filter((p) => p.userId === (state.user?.id ?? 'user_aminata')) ?? [];
  const lifetimeCourses = (state?.courses ?? []).filter((c) =>
    (state?.entitlements ?? []).some((e) => e.scope === 'course' && e.active && e.courseId === c.id)
  );

  const activeRenfoEnt = (state?.entitlements ?? []).find(
    (e) => e.scope === 'reinforcement' && e.active
  );
  const activeTrainingEnt = (state?.entitlements ?? []).find(
    (e) => e.scope === 'all_courses' && e.active
  );
  const primaryEnt = activeRenfoEnt ?? activeTrainingEnt ?? null;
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

  const hasBothBundles = Boolean(activeRenfoEnt && activeTrainingEnt);
  const upsellPlanId = activeRenfoEnt && !activeTrainingEnt
    ? 'premium_renfo'
    : !activeRenfoEnt && activeTrainingEnt
      ? 'premium_renfo'
      : 'premium_annual';
  const upsellPlan = (state?.plans ?? []).find((p) => p.id === upsellPlanId);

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

  const downloadReceipt = (p: (typeof payments)[number]) => {
    const content = [
      'LEARNITY — REÇU DE PAIEMENT',
      `Référence : ${p.reference}`,
      `Date : ${p.date}`,
      `Client : ${p.userName}`,
      `Offre : ${p.label}`,
      `Moyen : ${formatPaymentMethod(p.method)}`,
      `Montant : ${p.amountFcfa.toLocaleString('fr-FR')} FCFA`,
      `Statut : Payé`,
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `recu-${p.reference}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <LearnerShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#141413]">Abonnement</h1>
          <p className="text-sm text-[#6E6B65] mt-1">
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
                    : 'Débloque toutes les leçons, quiz corrigés, fiches PDF et le renforcement UNCHK avec une formule adaptée.'}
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
                      href={primaryEnt?.scope === 'reinforcement' ? '/renforcement#tarifs' : '/formations'}
                      className="px-5 h-10 rounded-xl bg-[#262522] hover:bg-[#35332F] text-white text-xs font-bold"
                    />
                  }
                >
                  Changer d&apos;offre
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-4 rounded-2xl bg-[#FCE068] border border-[#EBD055] ring-0 py-0 shadow-none">
            <CardContent className="p-6 h-full flex flex-col justify-between space-y-5">
              <div className="space-y-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E5C14]">
                  {hasBothBundles ? 'ACCÈS COMPLET ACTIF' : 'FORMULE RECOMMANDÉE'}
                </p>
                <h2 className="text-lg font-extrabold text-[#141413] leading-snug">
                  {hasBothBundles
                    ? 'Tu profites de toutes les formations et du renforcement'
                    : `${upsellPlan?.name ?? 'Premium + Renforcement'} · ${(
                        upsellPlan?.priceFcfa ?? 5900
                      ).toLocaleString('fr-FR')} FCFA ${upsellPlan?.periodLabel ?? '/ mois'}`}
                </h2>
                <p className="text-xs text-[#4B4010] leading-relaxed">
                  {hasBothBundles
                    ? 'Ton compte cumule les formations tech et les UE de renforcement UNCHK.'
                    : upsellPlan?.description ??
                      'Débloque toutes les formations tech et le renforcement UNCHK dans un seul Pass.'}
                </p>
              </div>
              <Button
                nativeButton={false}
                render={
                  <Link
                    href={
                      hasBothBundles
                        ? '/formations'
                        : `/paiement?plan=${upsellPlan?.id ?? 'premium_renfo'}${
                            upsellPlan?.displayOn === 'reinforcement' ? '&from=renforcement' : ''
                          }`
                    }
                    className="w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-xs font-bold"
                  />
                }
              >
                {hasBothBundles ? 'Explorer le catalogue' : `Passer à ${upsellPlan?.name ?? 'Premium'}`}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Cours achetés à vie */}
        <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 shadow-none">
          <CardHeader className="px-5 pt-5 pb-2">
            <CardTitle className="text-base font-extrabold text-[#141413]">
              Cours achetés à vie
            </CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-5 pt-1 space-y-3">
            {lifetimeCourses.length === 0 ? (
              <p className="text-xs text-[#6E6B65]">Aucun cours acheté à vie pour le moment.</p>
            ) : (
              <div className="space-y-2">
                {lifetimeCourses.map((c) => (
                  <Link
                    key={c.id}
                    href={`/cours/${c.slug}`}
                    className="flex items-center gap-3 p-2 -mx-2 rounded-xl hover:bg-[#FAF8F5]"
                  >
                    <Badge className="px-2 py-1 rounded bg-[#FCE068] font-mono text-[11px] font-bold text-[#141413] h-auto">
                      {c.iconText}
                    </Badge>
                    <span className="text-sm font-bold text-[#141413]">{c.title}</span>
                  </Link>
                ))}
                <p className="text-xs text-[#6E6B65] pt-1">
                  Reste accessible sans abonnement, PDF et code source compris.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Historique des paiements */}
        <Card className="rounded-2xl border border-[#E8E5DE] ring-0 py-0 overflow-hidden shadow-none">
          <CardHeader className="px-6 py-4 border-b border-[#E8E5DE]">
            <CardTitle className="text-base font-extrabold text-[#141413]">
              Historique des paiements
            </CardTitle>
          </CardHeader>
          <Table className="min-w-[600px]">
            <TableHeader>
              <TableRow className="border-b border-[#E8E5DE] hover:bg-transparent text-[10px] font-bold uppercase tracking-wider text-[#6E6B65]">
                <TableHead className="py-3.5 px-6 h-auto text-[#6E6B65]">DATE</TableHead>
                <TableHead className="py-3.5 px-6 h-auto text-[#6E6B65]">ACHAT</TableHead>
                <TableHead className="py-3.5 px-6 h-auto text-[#6E6B65]">MOYEN</TableHead>
                <TableHead className="py-3.5 px-6 h-auto text-[#6E6B65]">MONTANT</TableHead>
                <TableHead className="py-3.5 px-6 h-auto text-[#6E6B65]">STATUT</TableHead>
                <TableHead className="py-3.5 px-6 h-auto text-right text-[#6E6B65]">
                  REÇU
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-[#F1EFEA] text-sm">
              {payments.map((p) => (
                <TableRow key={p.id} className="hover:bg-[#FAF8F5]/60">
                  <TableCell className="py-3.5 px-6 text-xs text-[#6E6B65]">{p.date}</TableCell>
                  <TableCell className="py-3.5 px-6 font-semibold text-[#141413]">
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
        </Card>
      </div>
    </LearnerShell>
  );
}
