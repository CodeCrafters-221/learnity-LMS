'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { CheckCircle2, Loader2, MessageCircle } from 'lucide-react';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { UnchkAccessGate } from '@/components/renforcement/UnchkAccessGate';
import { useAppState } from '@/components/providers/AppProvider';
import {
  formatFcfa,
  getPayablePlans,
  getPlanDiscountPercent,
  resolvePlans,
} from '@/lib/core/plans';
import { isStaffRole } from '@/lib/core/rbac';
import { canAccessUnchk, isReinforcementPlan } from '@/lib/core/unchk-access';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

function PaiementContent() {
  const searchParams = useSearchParams();
  const planParam = searchParams.get('plan');
  const courseParam = searchParams.get('course');
  const fromParam = searchParams.get('from');

  return (
    <PaiementInner
      key={`${planParam ?? ''}-${courseParam ?? ''}-${fromParam ?? ''}`}
      planParam={planParam}
      courseParam={courseParam}
      fromParam={fromParam}
    />
  );
}

function PaiementInner({
  planParam,
  courseParam,
  fromParam,
}: {
  planParam: string | null;
  courseParam: string | null;
  fromParam: string | null;
}) {
  const router = useRouter();
  const { state, setStateDirect } = useAppState();
  const user = state?.user;
  const showUnchk = canAccessUnchk(user);

  useEffect(() => {
    if (user && !isStaffRole(user.role) && user.onboardingCompleted === false) {
      router.replace('/onboarding');
    }
  }, [user, router]);

  const allPlans = resolvePlans(state?.plans);
  const requestedPlan = planParam
    ? (allPlans.find((p) => p.id === planParam) ?? { id: planParam })
    : null;
  const isFromRenfo =
    fromParam === 'renforcement' || isReinforcementPlan(requestedPlan);

  const [universe, setUniverse] = useState<'premium' | 'renforcement'>(
    isFromRenfo ? 'renforcement' : 'premium'
  );
  const [selectedPlanId, setSelectedPlanId] = useState<string>(
    planParam ?? (isFromRenfo ? 'renfo_annual' : 'premium_annual')
  );
  const [checkoutStep, setCheckoutStep] = useState<'form' | 'creating' | 'awaiting'>('form');
  const [request, setRequest] = useState<{ reference: string; whatsappUrl: string } | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState('');

  const plans = allPlans.filter((p) => showUnchk || !isReinforcementPlan(p));
  const effectiveUniverse: 'premium' | 'renforcement' = showUnchk ? universe : 'premium';
  const lifetimeCourse = courseParam
    ? (state?.courses.find((c) => c.id === courseParam) ?? null)
    : null;
  const courseMissing = Boolean(state) && Boolean(courseParam) && !lifetimeCourse;
  const isCourseBlocked = Boolean(
    lifetimeCourse &&
      (lifetimeCourse.isAvailable === false || lifetimeCourse.status !== 'Publié')
  );

  const visiblePlans = getPayablePlans(plans, effectiveUniverse);
  const defaultSelectedId =
    effectiveUniverse === 'premium'
      ? (visiblePlans.find((p) => p.id === 'premium_annual')?.id ?? visiblePlans[0]?.id ?? '')
      : (visiblePlans.find((p) => p.id === 'renfo_annual')?.id ?? visiblePlans[0]?.id ?? '');
  const effectiveSelectedId = visiblePlans.some((p) => p.id === selectedPlanId)
    ? selectedPlanId
    : defaultSelectedId;
  const selectedPlan = visiblePlans.find((p) => p.id === effectiveSelectedId) ?? null;

  const amountFcfa = lifetimeCourse
    ? lifetimeCourse.lifetimePriceFcfa
    : (selectedPlan?.priceFcfa ?? 0);
  const summaryTitle = lifetimeCourse
    ? `${lifetimeCourse.title} (à vie)`
    : (selectedPlan?.name ?? '—');
  const canPay =
    Boolean(lifetimeCourse || selectedPlan) && amountFcfa > 0 && !isCourseBlocked;

  const handleUniverseSwitch = (next: 'premium' | 'renforcement') => {
    setUniverse(next);
    setSelectedPlanId(next === 'premium' ? 'premium_annual' : 'renfo_annual');
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!lifetimeCourse && !selectedPlan) {
      setErrorMsg('Choisis une offre avant de continuer.');
      return;
    }

    setCheckoutStep('creating');

    try {
      const res = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'initiate',
          planId: lifetimeCourse ? undefined : selectedPlan?.id,
          courseId: lifetimeCourse?.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Demande impossible.';
        setErrorMsg(msg);
        toast.error(msg);
        setCheckoutStep('form');
        return;
      }
      if (data.state) setStateDirect(data.state);
      setRequest({ reference: data.payment.reference, whatsappUrl: data.whatsappUrl });
      setCheckoutStep('awaiting');
      window.open(data.whatsappUrl, '_blank', 'noopener,noreferrer');
    } catch {
      setErrorMsg('Erreur réseau. Réessaie dans un instant.');
      setCheckoutStep('form');
    }
  };

  if (!state) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <header className="max-w-[1040px] w-full mx-auto px-4 sm:px-6 h-20 flex items-center justify-between">
          <BrandLogo />
        </header>
        <main className="flex-1 max-w-[1040px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-10">
          <Card className="rounded-3xl border border-border ring-0 py-0 shadow-none max-w-lg">
            <CardContent className="p-10 text-center space-y-4">
              <Loader2 className="w-10 h-10 text-[#FF5218] animate-spin mx-auto" />
              <h1 className="text-xl font-extrabold text-foreground">
                Chargement des offres…
              </h1>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  if (!lifetimeCourse && isFromRenfo && !showUnchk) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <header className="max-w-[1040px] w-full mx-auto px-4 sm:px-6 h-20 flex items-center justify-between">
          <BrandLogo />
        </header>
        <main className="flex-1">
          <UnchkAccessGate
            user={state.user}
            callbackURL={`/paiement${planParam ? `?plan=${encodeURIComponent(planParam)}` : ''}`}
          />
        </main>
      </div>
    );
  }

  if (courseMissing) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <header className="max-w-[1040px] w-full mx-auto px-4 sm:px-6 h-20 flex items-center justify-between">
          <BrandLogo />
        </header>
        <main className="flex-1 max-w-[1040px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-10">
          <Card className="rounded-3xl border border-border ring-0 py-0 shadow-none max-w-lg">
            <CardContent className="p-8 space-y-4">
              <h1 className="text-2xl font-extrabold text-foreground">
                Cours introuvable
              </h1>
              <p className="text-sm text-muted-foreground">
                Ce cours n&apos;existe pas ou n&apos;est plus disponible à l&apos;achat.
              </p>
              <Button
                nativeButton={false}
                render={
                  <Link
                    href="/formations"
                    className="px-5 h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold inline-flex items-center"
                  />
                }
              >
                Retour au catalogue
              </Button>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="max-w-[1040px] w-full mx-auto px-4 sm:px-6 h-20 flex items-center justify-between">
        <BrandLogo />
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <MessageCircle className="w-3.5 h-3.5" />
          <span>Paiement via WhatsApp</span>
        </div>
      </header>

      <main className="flex-1 max-w-[1040px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
        {!lifetimeCourse && showUnchk && checkoutStep === 'form' && (
          <Tabs
            value={effectiveUniverse}
            onValueChange={(value) => {
              if (value === 'premium' || value === 'renforcement') {
                handleUniverseSwitch(value);
              }
            }}
          >
            <TabsList className="inline-flex w-fit !h-10 items-center gap-1 p-1 rounded-xl bg-muted">
              <TabsTrigger
                value="premium"
                className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                Depuis Premium
              </TabsTrigger>
              <TabsTrigger
                value="renforcement"
                className="px-4 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                Depuis Renforcement
              </TabsTrigger>
            </TabsList>
          </Tabs>
        )}

        <h1 className="text-3xl font-extrabold tracking-tight text-foreground">
          {lifetimeCourse ? 'Acheter ce cours à vie' : 'Passer Premium'}
        </h1>

        {checkoutStep === 'creating' && (
          <Card className="rounded-3xl border border-border ring-0 py-0 shadow-none max-w-lg">
            <CardContent className="p-10 text-center space-y-4">
              <Loader2 className="w-10 h-10 text-[#FF5218] animate-spin mx-auto" />
              <h2 className="text-xl font-extrabold text-foreground">Préparation de ta demande…</h2>
            </CardContent>
          </Card>
        )}

        {checkoutStep === 'awaiting' && request && (
          <Card className="rounded-3xl border border-[#28A766] ring-0 py-0 shadow-none max-w-lg">
            <CardContent className="p-8 space-y-4">
              <div className="inline-flex items-center gap-2 text-[#1D9A56] font-bold text-sm">
                <CheckCircle2 className="w-5 h-5" />
                <span>Demande enregistrée</span>
              </div>
              <h2 className="text-2xl font-extrabold text-foreground">
                Finalise sur WhatsApp
              </h2>
              <ol className="list-decimal pl-5 text-sm text-muted-foreground space-y-1.5">
                <li>
                  Envoie <strong>{formatFcfa(amountFcfa)}</strong> par Wave ou
                  Orange Money au numéro indiqué dans la conversation WhatsApp.
                </li>
                <li>Envoie la capture de ton paiement avec la référence ci-dessous.</li>
                <li>Ton accès « {summaryTitle} » est activé dès que nous avons validé le paiement.</li>
              </ol>
              <p className="text-sm">
                Référence :{' '}
                <span className="font-mono font-bold text-foreground">{request.reference}</span>
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Button
                  nativeButton={false}
                  render={
                    <a
                      href={request.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-5 h-11 rounded-xl bg-[#25D366] hover:bg-[#20BD5A] text-[#141413] text-sm font-bold inline-flex items-center gap-2"
                    />
                  }
                >
                  <MessageCircle className="w-4 h-4" />
                  Ouvrir WhatsApp
                </Button>
                <Button
                  nativeButton={false}
                  variant="outline"
                  render={
                    <Link
                      href="/abonnement"
                      className="px-5 h-11 rounded-xl border-input hover:border-[#141413] text-sm font-bold text-foreground"
                    />
                  }
                >
                  Suivre ma demande
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {checkoutStep === 'form' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <form onSubmit={handlePay} className="lg:col-span-7 space-y-7">
              {!lifetimeCourse && (
                <div className="space-y-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
                    1 · TON OFFRE
                  </p>
                  {visiblePlans.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Aucune offre n&apos;est disponible pour le moment.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {visiblePlans.map((plan) => {
                        const selected = selectedPlan?.id === plan.id;
                        const discount = getPlanDiscountPercent(plan, plans);
                        return (
                          <button
                            key={plan.id}
                            type="button"
                            onClick={() => setSelectedPlanId(plan.id)}
                            className={`relative text-left p-5 rounded-2xl border-2 transition-colors cursor-pointer ${
                              selected
                                ? 'border-[#141413] bg-white'
                                : 'border-border bg-card hover:border-input'
                            }`}
                          >
                            {discount !== null && (
                              <Badge className="absolute top-3 right-3 px-2 py-0.5 rounded bg-[#FF5218] text-white text-[10px] font-bold h-auto">
                                −{discount} %
                              </Badge>
                            )}
                            <p className="text-sm font-bold text-foreground">{plan.name}</p>
                            <p className="text-2xl font-extrabold text-foreground mt-1 tabular-nums">
                              {formatFcfa(plan.priceFcfa)}
                            </p>
                            <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed">
                              {plan.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
                  {lifetimeCourse ? '1' : '2'} · PAIEMENT
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Tu règles par Wave ou Orange Money et tu envoies la preuve sur WhatsApp. Ton
                  accès est activé après validation par notre équipe.
                </p>
              </div>

              {errorMsg && <p className="text-xs font-semibold text-[#D9383A]">{errorMsg}</p>}

              {isCourseBlocked && lifetimeCourse && (
                <div className="rounded-xl border border-border bg-muted px-4 py-3 text-xs font-semibold text-[#5C5953]">
                  {lifetimeCourse.status === 'Bientôt'
                    ? 'Ce cours est actuellement affiché comme « Bientôt disponible ». L’achat est bloqué jusqu’à sa publication.'
                    : 'Ce cours est temporairement indisponible. L’achat est suspendu.'}
                </div>
              )}

              <Button
                type="submit"
                disabled={!canPay}
                className={
                  !canPay
                    ? 'px-7 h-12 rounded-xl bg-secondary text-muted-foreground text-sm font-bold tabular-nums cursor-not-allowed'
                    : 'px-7 h-12 rounded-xl bg-[#25D366] hover:bg-[#1EBE5A] text-white text-sm font-bold tabular-nums cursor-pointer'
                }
              >
                <MessageCircle className="w-4 h-4 mr-2" />
                {isCourseBlocked
                  ? 'Achat indisponible pour ce cours'
                  : canPay
                    ? `Payer ${formatFcfa(amountFcfa)} via WhatsApp`
                    : 'Offre indisponible'}
              </Button>
            </form>

            <aside className="lg:col-span-5">
              <Card className="rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
                <CardContent className="p-7 space-y-5">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
                    RÉCAPITULATIF
                  </p>
                  <div className="space-y-2.5 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-[#D8D4CC]">{summaryTitle}</span>
                      <span className="font-bold tabular-nums">{formatFcfa(amountFcfa)}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-[#8D8982]">
                      <span>Durée d&apos;accès</span>
                      <span>
                        {lifetimeCourse
                          ? 'Accès à vie'
                          : selectedPlan
                            ? `${selectedPlan.durationDays} jours`
                            : '—'}
                      </span>
                    </div>
                  </div>

                  <Separator className="bg-[#262522]" />

                  <div className="flex items-center justify-between text-base font-extrabold">
                    <span>Total</span>
                    <span className="tabular-nums">{formatFcfa(amountFcfa)}</span>
                  </div>

                  <ul className="space-y-2 text-xs text-[#A6A199] pt-2">
                    <li>• Sans renouvellement automatique</li>
                    <li>• Rappel 3 jours avant la fin</li>
                    <li>• 5 jours de grâce après l&apos;échéance</li>
                  </ul>
                </CardContent>
              </Card>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}

export default function PaiementPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm">Chargement du paiement…</div>}>
      <PaiementContent />
    </Suspense>
  );
}
