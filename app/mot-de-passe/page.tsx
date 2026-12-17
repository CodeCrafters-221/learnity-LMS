'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { useAppState } from '@/components/providers/AppProvider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

type Step = 'forgot' | 'sent' | 'reset' | 'verify';

function MotDePasseInner() {
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get('token') ?? '';
  const initialStep = (searchParams.get('step') as Step | null) ?? (tokenParam ? 'reset' : 'forgot');

  const { state, setStateDirect } = useAppState();
  const [step, setStep] = useState<Step>(
    initialStep === 'forgot' || initialStep === 'sent' || initialStep === 'reset' || initialStep === 'verify'
      ? initialStep
      : 'forgot'
  );
  const [email, setEmail] = useState(state?.user?.email ?? '');
  const [resetToken, setResetToken] = useState(tokenParam);
  const [newPassword, setNewPassword] = useState('');
  const [confirmMsg, setConfirmMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_request', email }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Adresse e-mail invalide.';
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      setStep('sent');
      toast.success('Lien de réinitialisation envoyé.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setConfirmMsg('');
    if (newPassword.length < 8) {
      const msg = 'Le nouveau mot de passe doit contenir au moins 8 caractères.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset_password',
          newPassword,
          token: resetToken.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Impossible de mettre à jour le mot de passe.';
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      if (data.state) {
        setStateDirect(data.state);
      }
      setNewPassword('');
      const msg = data.message || 'Mot de passe mis à jour avec succès.';
      setConfirmMsg(msg);
      toast.success(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmail = async () => {
    setErrorMsg('');
    setConfirmMsg('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify_email' }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Connexion requise pour confirmer ton e-mail.';
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      setStateDirect(data);
      const msg = 'E-mail vérifié ! Tu peux accéder au paiement.';
      setConfirmMsg(msg);
      toast.success(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col">
      <header className="max-w-[1200px] w-full mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-4">
        <BrandLogo />
        <Tabs
          value={step}
          onValueChange={(v) => {
            if (v === 'forgot' || v === 'sent' || v === 'reset' || v === 'verify') {
              setStep(v);
              setConfirmMsg('');
              setErrorMsg('');
            }
          }}
          className="hidden sm:block"
        >
          <TabsList className="inline-flex !h-10 items-center gap-1 p-1 rounded-xl bg-[#EFECE6]">
            {(
              [
                { id: 'forgot', label: 'Mot de passe oublié' },
                { id: 'sent', label: 'E-mail envoyé' },
                { id: 'reset', label: 'Nouveau mot de passe' },
                { id: 'verify', label: "Vérifier l'e-mail" },
              ] as const
            ).map((tab) => (
              <TabsTrigger
                key={tab.id}
                value={tab.id}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <Card className="relative w-full max-w-[440px] rounded-3xl bg-white border border-[#E8E5DE] ring-0 p-8 shadow-xs overflow-hidden gap-5">
          <div
            className="absolute -top-8 -right-8 w-24 h-24 rounded-full bg-[#FF5218] pointer-events-none"
            aria-hidden="true"
          />

          {step === 'forgot' && (
            <>
              <div className="space-y-2 pr-10">
                <h1 className="text-2xl font-extrabold text-[#141413]">
                  Mot de passe oublié ?
                </h1>
                <p className="text-sm text-[#6E6B65]">
                  Indique ton e-mail : nous t&apos;envoyons un lien pour en choisir un nouveau.
                </p>
              </div>
              <form onSubmit={handleRequestReset} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="reset-email" className="text-xs font-semibold text-[#141413]">
                    E-mail
                  </Label>
                  <Input
                    id="reset-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="toi@exemple.com"
                    className="h-11 px-3.5 rounded-xl border-[#D8D4CC] bg-white text-sm"
                  />
                </div>
                {errorMsg && <p className="text-xs font-semibold text-[#D9383A]">{errorMsg}</p>}
                <Button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer"
                >
                  Envoyer le lien
                </Button>
              </form>
            </>
          )}

          {step === 'sent' && (
            <div className="space-y-4 pr-8">
              <h1 className="text-2xl font-extrabold text-[#141413]">E-mail envoyé</h1>
              <p className="text-sm text-[#6E6B65] leading-relaxed">
                Si un compte correspond à cet e-mail, un lien valable 1 heure vient d&apos;être
                envoyé. Pense à vérifier tes spams.
              </p>
              <Button
                type="button"
                onClick={() => setStep('reset')}
                className="w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer"
              >
                Ouvrir le lien de réinitialisation
              </Button>
            </div>
          )}

          {step === 'reset' && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <h1 className="text-2xl font-extrabold text-[#141413]">Nouveau mot de passe</h1>
              {!state?.user && (
                <div className="space-y-1.5">
                  <Label htmlFor="reset-token" className="text-xs font-semibold text-[#141413]">
                    Code de réinitialisation (reçu par e-mail)
                  </Label>
                  <Input
                    id="reset-token"
                    type="text"
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Colle le jeton du lien reçu"
                    className="h-10 px-3.5 rounded-xl border-[#D8D4CC] bg-white text-xs font-mono"
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="new-pw" className="text-xs font-semibold text-[#141413]">
                  Nouveau mot de passe
                </Label>
                <Input
                  id="new-pw"
                  type="password"
                  minLength={8}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="8 caractères minimum"
                  className="h-11 px-3.5 rounded-xl border-[#D8D4CC] bg-white text-sm"
                />
              </div>
              {errorMsg && <p className="text-xs font-semibold text-[#D9383A]">{errorMsg}</p>}
              <Button
                type="submit"
                disabled={submitting}
                className="w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer"
              >
                Enregistrer le mot de passe
              </Button>
              {confirmMsg && <p className="text-xs font-semibold text-[#1D9A56]">{confirmMsg}</p>}
            </form>
          )}

          {step === 'verify' && (
            <div className="space-y-4 pr-8">
              <h1 className="text-2xl font-extrabold text-[#141413]">Vérifier l&apos;e-mail</h1>
              <p className="text-sm text-[#6E6B65] leading-relaxed">
                Tu peux déjà tester les 3 premières leçons gratuites. Confirme ton e-mail avant de
                passer un paiement.
              </p>
              <Button
                type="button"
                disabled={submitting}
                onClick={handleVerifyEmail}
                className="w-full h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-sm font-bold cursor-pointer"
              >
                Confirmer mon adresse e-mail
              </Button>
              {errorMsg && <p className="text-xs font-semibold text-[#D9383A]">{errorMsg}</p>}
              {confirmMsg && <p className="text-xs font-semibold text-[#1D9A56]">{confirmMsg}</p>}
            </div>
          )}

          <div className="pt-1">
            <Link
              href="/connexion"
              className="text-xs font-semibold text-[#D94312] underline underline-offset-4"
            >
              ← Retour à la connexion
            </Link>
          </div>
        </Card>
      </main>
    </div>
  );
}

export default function MotDePassePage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-[#6E6B65]">Chargement…</div>}>
      <MotDePasseInner />
    </Suspense>
  );
}
