'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { CheckCircle2, Loader2, Lock, XCircle } from 'lucide-react';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { useAppState } from '@/components/providers/AppProvider';
import type { PaymentMethod, PlanId } from '@/lib/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

function PaiementContent() {
  const searchParams = useSearchParams();
  const planParam = searchParams.get('plan') as PlanId | null;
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
  planParam: PlanId | null;
  courseParam: string | null;
  fromParam: string | null;
}) {
  const router = useRouter();
  const { state, setStateDirect } = useAppState();

  const isFromRenfo =
    fromParam === 'renforcement' ||
    planParam === 'renfo_monthly' ||
    planParam === 'renfo_annual' ||
    planParam === 'premium_renfo';

  const [universe, setUniverse] = useState<'premium' | 'renforcement'>(
    isFromRenfo ? 'renforcement' : 'premium'
  );
  const [selectedPlanId, setSelectedPlanId] = useState<PlanId>(
    planParam ?? (isFromRenfo ? 'renfo_annual' : 'premium_annual')
  );
  const [method, setMethod] = useState<PaymentMethod>('wave');
  const [phoneOrCard, setPhoneOrCard] = useState('77 000 00 00');
  const [checkoutStep, setCheckoutStep] = useState<'form' | 'confirming' | 'paid' | 'failed'>(
    'form'
  );
  const [pendingPaymentId, setPendingPaymentId] = useState<string | null>(null);
  const [paymentMode, setPaymentMode] = useState<'optional_sandbox' | 'live_api'>(
    'optional_sandbox'
  );
  const [errorMsg, setErrorMsg] = useState('');
  const [checkoutAnchorMs] = useState(() => Date.now());
  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
    };
  }, []);

  const plans = state?.plans ?? [];
  const lifetimeCourse = courseParam
    ? state?.courses.find((c) => c.id === courseParam) ?? null
    : null;

  const visiblePlans =
    universe === 'premium'
      ? plans.filter((p) => p.id === 'premium_monthly' || p.id === 'premium_annual')
      : plans.filter(
          (p) =>
            p.id === 'renfo_monthly' ||
            p.id === 'renfo_annual' ||
            p.id === 'premium_renfo'
        );

  const selectedPlan = plans.find((p) => p.id === selectedPlanId) ?? visiblePlans[0];
  const amountFcfa = lifetimeCourse
    ? lifetimeCourse.lifetimePriceFcfa
    : selectedPlan?.priceFcfa ?? 29000;
  const summaryTitle = lifetimeCourse
    ? `${lifetimeCourse.title} (à vie)`
    : selectedPlan?.name ?? 'Premium annuel';

  const methodLabel =
    method === 'paydunya'
      ? 'PayDunya'
      : method === 'wave'
        ? 'Wave'
        : method === 'orange_money'
          ? 'Orange Money'
          : 'Carte Visa';

  const handleUniverseSwitch = (next: 'premium' | 'renforcement') => {
    setUniverse(next);
    setSelectedPlanId(next === 'premium' ? 'premium_annual' : 'renfo_annual');
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setCheckoutStep('confirming');

    const initRes = await fetch('/api/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'initiate',
        planId: lifetimeCourse ? undefined : selectedPlan?.id,
        courseId: lifetimeCourse?.id,
        method,
        phoneOrLast4: phoneOrCard,
      }),
    });
    const initData = await initRes.json();
    if (!initRes.ok) {
      const msg = initData.error || 'Paiement impossible.';
      setErrorMsg(msg);
      toast.error(msg);
      setCheckoutStep('form');
      return;
    }

    setPendingPaymentId(initData.payment.id);
    if (initData.paymentMode === 'live_api' || initData.paymentMode === 'optional_sandbox') {
      setPaymentMode(initData.paymentMode);
    }

    confirmTimerRef.current = setTimeout(async () => {
      try {
        const confirmRes = await fetch('/api/payments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'confirm_webhook',
            paymentId: initData.payment.id,
          }),
        });
        const confirmData = await confirmRes.json();
        if (confirmRes.ok && confirmData.status === 'paid') {
          setStateDirect(confirmData.state);
          setCheckoutStep('paid');
          toast.success('Paiement confirmé !');
        } else {
          setErrorMsg(confirmData.error || 'Paiement non confirmé.');
          setCheckoutStep('failed');
          toast.error(confirmData.error || 'Paiement non confirmé.');
        }
      } catch {
        setCheckoutStep('failed');
        toast.error('Erreur réseau lors de la confirmation.');
      }
    }, 900);
  };

  const handleRetryConfirm = async () => {
    if (!pendingPaymentId) {
      setCheckoutStep('form');
      return;
    }
    setCheckoutStep('confirming');
    try {
      const confirmRes = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'confirm_webhook',
          paymentId: pendingPaymentId,
        }),
      });
      const confirmData = await confirmRes.json();
      if (confirmRes.ok && confirmData.status === 'paid') {
        setStateDirect(confirmData.state);
        setCheckoutStep('paid');
        toast.success('Paiement confirmé !');
      } else {
        setErrorMsg(confirmData.error || 'Paiement non confirmé.');
        setCheckoutStep('failed');
        toast.error(confirmData.error || 'Paiement non confirmé.');
      }
    } catch {
      setCheckoutStep('failed');
      toast.error('Erreur réseau lors de la confirmation.');
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col">
      <header className="max-w-[1040px] w-full mx-auto px-4 sm:px-6 h-20 flex items-center justify-between">
        <BrandLogo />
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6E6B65]">
          <Lock className="w-3.5 h-3.5" />
          <span>Paiement sécurisé</span>
        </div>
      </header>

      <main className="flex-1 max-w-[1040px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
        {!lifetimeCourse && (
          <Tabs
            value={universe}
            onValueChange={(value) => {
              if (value === 'premium' || value === 'renforcement') {
                handleUniverseSwitch(value);
              }
            }}
          >
            <TabsList className="inline-flex w-fit !h-10 items-center gap-1 p-1 rounded-xl bg-[#EFECE6]">
              <TabsTrigger
                value="premium"
                className="px-4 py-1.5 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                Depuis Premium
              </TabsTrigger>
              <TabsTrigger
                value="renforcement"
                className="px-4 py-1.5 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                Depuis Renforcement
              </TabsTrigger>
            </TabsList>
          </Tabs>
        )}

        <h1 className="text-3xl font-extrabold tracking-tight text-[#141413]">
          {lifetimeCourse ? 'Acheter ce cours à vie' : 'Passer Premium'}
        </h1>

        {checkoutStep === 'confirming' && (
          <Card className="rounded-3xl border border-[#E8E5DE] ring-0 py-0 shadow-none max-w-lg">
            <CardContent className="p-10 text-center space-y-4">
              <Loader2 className="w-10 h-10 text-[#FF5218] animate-spin mx-auto" />
              <h2 className="text-xl font-extrabold text-[#141413]">Confirmation en cours…</h2>
              <p className="text-sm text-[#6E6B65]">
                {paymentMode === 'live_api'
                  ? `Nous attendons la confirmation serveur de ${methodLabel}. Ne ferme pas cette page.`
                  : `Confirmation serveur en cours pour ${methodLabel} (mode optionnel sans API externe).`}
              </p>
            </CardContent>
          </Card>
        )}

        {checkoutStep === 'paid' && (
          <Card className="rounded-3xl border border-[#28A766] ring-0 py-0 shadow-none max-w-lg">
            <CardContent className="p-8 space-y-4">
              <div className="inline-flex items-center gap-2 text-[#1D9A56] font-bold text-sm">
                <CheckCircle2 className="w-5 h-5" />
                <span>Paiement confirmé</span>
              </div>
              <h2 className="text-2xl font-extrabold text-[#141413]">
                Ton accès « {summaryTitle} » est ouvert !
              </h2>
              <p className="text-sm text-[#6E6B65]">
                Montant réglé : {amountFcfa.toLocaleString('fr-FR')} FCFA via {methodLabel}. Ton
                reçu PDF est disponible dans ton espace Abonnement.
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <Button
                  type="button"
                  onClick={() => router.push('/abonnement')}
                  className="px-5 h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer"
                >
                  Voir mon abonnement
                </Button>
                <Button
                  nativeButton={false}
                  variant="outline"
                  render={
                    <Link
                      href="/tableau-de-bord"
                      className="px-5 h-11 rounded-xl border-[#D8D4CC] hover:border-[#141413] text-sm font-bold text-[#141413]"
                    />
                  }
                >
                  Aller au tableau de bord
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {checkoutStep === 'failed' && (
          <Card className="rounded-3xl border border-[#D9383A] ring-0 py-0 shadow-none max-w-lg">
            <CardContent className="p-8 space-y-4">
              <div className="inline-flex items-center gap-2 text-[#D9383A] font-bold text-sm">
                <XCircle className="w-5 h-5" />
                <span>Paiement non confirmé</span>
              </div>
              <p className="text-sm text-[#6E6B65]">
                La confirmation {methodLabel} n&apos;a pas abouti. Tu peux relancer sans frais.
              </p>
              <Button
                type="button"
                onClick={handleRetryConfirm}
                className="px-5 h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-sm font-bold cursor-pointer"
              >
                Relancer la vérification
              </Button>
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
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {visiblePlans.map((plan) => {
                      const selected = selectedPlan?.id === plan.id;
                      return (
                        <button
                          key={plan.id}
                          type="button"
                          onClick={() => setSelectedPlanId(plan.id)}
                          className={`relative text-left p-5 rounded-2xl border-2 transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#141413] bg-white'
                              : 'border-[#E8E5DE] bg-white hover:border-[#BDB8AF]'
                          }`}
                        >
                          {plan.discountBadge && (
                            <Badge className="absolute top-3 right-3 px-2 py-0.5 rounded bg-[#FF5218] text-white text-[10px] font-bold h-auto">
                              −{plan.id === 'renfo_annual' ? '20' : '31'} %
                            </Badge>
                          )}
                          <p className="text-sm font-bold text-[#141413]">{plan.name}</p>
                          <p className="text-2xl font-extrabold text-[#141413] mt-1 tabular-nums">
                            {plan.priceFcfa.toLocaleString('fr-FR')} FCFA
                          </p>
                          <p className="text-xs text-[#6E6B65] mt-1.5 leading-relaxed">
                            {plan.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF5218]">
                  {lifetimeCourse ? '1' : '2'} · MOYEN DE PAIEMENT
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <button
                    type="button"
                    onClick={() => setMethod('paydunya')}
                    className={`flex items-center gap-2.5 p-3.5 rounded-xl border-2 text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      method === 'paydunya'
                        ? 'border-[#141413] bg-white'
                        : 'border-[#E8E5DE] bg-white'
                    }`}
                  >
                    <span className="w-6 h-6 rounded-md bg-[#FF5218] text-white flex items-center justify-center text-[10px] font-extrabold shrink-0">
                      PD
                    </span>
                    <span className="truncate">PayDunya</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMethod('wave')}
                    className={`flex items-center gap-2.5 p-3.5 rounded-xl border-2 text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      method === 'wave'
                        ? 'border-[#141413] bg-white'
                        : 'border-[#E8E5DE] bg-white'
                    }`}
                  >
                    <span className="w-6 h-6 rounded-md bg-[#1DA1F2] text-white flex items-center justify-center text-xs font-extrabold shrink-0">
                      W
                    </span>
                    <span>Wave</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMethod('orange_money')}
                    className={`flex items-center gap-2.5 p-3.5 rounded-xl border-2 text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      method === 'orange_money'
                        ? 'border-[#141413] bg-white'
                        : 'border-[#E8E5DE] bg-white'
                    }`}
                  >
                    <span className="w-6 h-6 rounded-md bg-[#141413] text-[#FF7900] flex items-center justify-center text-[10px] font-extrabold shrink-0">
                      OM
                    </span>
                    <span className="truncate">Orange Money</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMethod('visa')}
                    className={`flex items-center gap-2.5 p-3.5 rounded-xl border-2 text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      method === 'visa'
                        ? 'border-[#141413] bg-white'
                        : 'border-[#E8E5DE] bg-white'
                    }`}
                  >
                    <span className="w-8 h-6 rounded-md bg-[#EFECE6] text-[#141413] flex items-center justify-center text-[10px] font-extrabold shrink-0">
                      VISA
                    </span>
                    <span className="truncate">Carte Visa</span>
                  </button>
                </div>

                <div className="pt-2 space-y-1.5">
                  <Label htmlFor="pay-phone" className="text-xs font-bold text-[#141413]">
                    {method === 'visa' ? 'Numéro de carte Visa' : `Numéro ${methodLabel}`}
                  </Label>
                  <Input
                    id="pay-phone"
                    type="text"
                    required
                    value={phoneOrCard}
                    onChange={(e) => setPhoneOrCard(e.target.value)}
                    placeholder={method === 'visa' ? '4532 •••• •••• 1234' : '77 000 00 00'}
                    className="h-11 px-3.5 rounded-xl bg-white border-[#D8D4CC] text-sm"
                  />
                  <p className="text-xs text-[#6E6B65] mt-1.5">
                    Les API PayDunya, Wave, Orange Money et Visa sont optionnelles pour
                    l&apos;instant : sans clés externes, la confirmation s&apos;effectue en mode
                    test sécurisé côté serveur.
                  </p>
                </div>
              </div>

              {errorMsg && <p className="text-xs font-semibold text-[#D9383A]">{errorMsg}</p>}

              <Button
                type="submit"
                className="px-7 h-12 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-sm font-bold tabular-nums cursor-pointer"
              >
                Payer {amountFcfa.toLocaleString('fr-FR')} FCFA avec {methodLabel}
              </Button>
            </form>

            {/* Right Dark Récapitulatif Card */}
            <aside className="lg:col-span-5">
              <Card className="rounded-2xl bg-[#141413] text-white border-0 ring-0 py-0 shadow-none">
                <CardContent className="p-7 space-y-5">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF5218]">
                    RÉCAPITULATIF
                  </p>
                  <div className="space-y-2.5 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-[#D8D4CC]">{summaryTitle}</span>
                      <span className="font-bold tabular-nums">
                        {amountFcfa.toLocaleString('fr-FR')} FCFA
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-[#8D8982]">
                      <span>Accès jusqu&apos;au</span>
                      <span>
                        {lifetimeCourse
                          ? 'Accès à vie'
                          : new Intl.DateTimeFormat('fr-FR', {
                              day: 'numeric',
                              month: 'long',
                              year: 'numeric',
                            }).format(
                              new Date(
                                checkoutAnchorMs +
                                  (selectedPlan?.durationDays ?? 30) * 24 * 60 * 60 * 1000
                              )
                            )}
                      </span>
                    </div>
                  </div>

                  <Separator className="bg-[#262522]" />

                  <div className="flex items-center justify-between text-base font-extrabold">
                    <span>Total</span>
                    <span className="tabular-nums">
                      {amountFcfa.toLocaleString('fr-FR')} FCFA
                    </span>
                  </div>

                  <ul className="space-y-2 text-xs text-[#A6A199] pt-2">
                    <li>• Sans renouvellement automatique</li>
                    <li>• Rappel par e-mail 3 jours avant la fin</li>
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
