'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, Eye, EyeOff, Mail } from 'lucide-react';
import { toast } from 'sonner';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { useAppState } from '@/components/providers/AppProvider';
import { authClient } from '@/lib/auth-client';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

type Step = 'forgot' | 'sent' | 'reset' | 'verify';

function MotDePasseInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get('token') ?? '';
  const errorParam = searchParams.get('error') ?? '';
  const initialStep =
    (searchParams.get('step') as Step | null) ?? (tokenParam ? 'reset' : 'forgot');

  const { state, setStateDirect } = useAppState();
  const [step, setStep] = useState<Step>(
    initialStep === 'forgot' ||
      initialStep === 'sent' ||
      initialStep === 'reset' ||
      initialStep === 'verify'
      ? initialStep
      : 'forgot'
  );
  const [email, setEmail] = useState(state?.user?.email ?? '');
  const [resetToken, setResetToken] = useState(tokenParam);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmMsg, setConfirmMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState(
    errorParam === 'INVALID_TOKEN'
      ? 'Ce lien de réinitialisation est invalide ou a expiré. Demande un nouveau lien.'
      : ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);

  useEffect(() => {
    if (tokenParam) {
      setResetToken(tokenParam);
      setStep('reset');
    }
  }, [tokenParam]);

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const trimmedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      const msg = 'Indique une adresse e-mail valide.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      if (isConvexAuthConfigured()) {
        const redirectTo =
          typeof window !== 'undefined'
            ? `${window.location.origin}/mot-de-passe?step=reset`
            : '/mot-de-passe?step=reset';
        const result = await authClient.requestPasswordReset({
          email: trimmedEmail,
          redirectTo,
        });
        if (result?.error) {
          const msg =
            result.error.message ??
            "Impossible d'envoyer l'e-mail de réinitialisation pour le moment.";
          setErrorMsg(msg);
          toast.error(msg);
          return;
        }
        setStep('sent');
        toast.success('Si un compte existe, un e-mail a été envoyé.');
        return;
      }

      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_request', email: trimmedEmail }),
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
    } catch {
      const msg = 'Impossible de joindre le serveur. Réessaie dans un instant.';
      setErrorMsg(msg);
      toast.error(msg);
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
    if (newPassword !== confirmPassword) {
      const msg = 'Les deux mots de passe ne correspondent pas.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      if (isConvexAuthConfigured()) {
        const token = resetToken.trim();
        if (!token) {
          const msg =
            'Jeton de réinitialisation manquant. Ouvre le lien reçu par e-mail ou colle le code ci-dessus.';
          setErrorMsg(msg);
          toast.error(msg);
          return;
        }
        const result = await authClient.resetPassword({
          newPassword,
          token,
        });
        if (result?.error) {
          const msg =
            result.error.message?.toLowerCase().includes('token')
              ? 'Lien de réinitialisation invalide ou expiré. Demande un nouveau lien.'
              : result.error.message ?? 'Impossible de mettre à jour le mot de passe.';
          setErrorMsg(msg);
          toast.error(msg);
          return;
        }
        setNewPassword('');
        setConfirmPassword('');
        setResetSuccess(true);
        const msg = 'Mot de passe mis à jour avec succès. Tu peux te connecter.';
        setConfirmMsg(msg);
        toast.success(msg);
        return;
      }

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
      setConfirmPassword('');
      setResetSuccess(true);
      const msg = data.message || 'Mot de passe mis à jour avec succès.';
      setConfirmMsg(msg);
      toast.success(msg);
    } catch {
      const msg = 'Impossible de joindre le serveur. Réessaie dans un instant.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmail = async () => {
    setErrorMsg('');
    setConfirmMsg('');
    setSubmitting(true);
    try {
      if (isConvexAuthConfigured()) {
        const targetEmail = (email || state?.user?.email || '').trim();
        if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
          const msg = 'Indique une adresse e-mail valide pour recevoir le lien de vérification.';
          setErrorMsg(msg);
          toast.error(msg);
          return;
        }
        const callbackURL =
          typeof window !== 'undefined'
            ? `${window.location.origin}/profil`
            : '/profil';
        const result = await authClient.sendVerificationEmail({
          email: targetEmail,
          callbackURL,
        });
        if (result?.error) {
          const msg =
            result.error.message ??
            "Impossible d'envoyer l'e-mail de vérification pour le moment.";
          setErrorMsg(msg);
          toast.error(msg);
          return;
        }
        const msg =
          `Un lien de vérification a été envoyé à ${targetEmail}. Vérifie ta boîte de réception (et tes spams).`;
        setConfirmMsg(msg);
        toast.success('E-mail de vérification envoyé.');
        return;
      }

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
    } catch {
      const msg = 'Impossible de joindre le serveur. Réessaie dans un instant.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="max-w-[1200px] w-full mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-4">
        <BrandLogo />
        <Tabs
          value={step}
          onValueChange={(v) => {
            if (v === 'forgot' || v === 'sent' || v === 'reset' || v === 'verify') {
              setStep(v);
              setConfirmMsg('');
              setErrorMsg('');
              setResetSuccess(false);
            }
          }}
          className="hidden sm:block"
        >
          <TabsList className="inline-flex !h-10 items-center gap-1 p-1 rounded-xl bg-muted">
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
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
              >
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <Card className="relative w-full max-w-[440px] rounded-3xl bg-white border border-border ring-0 p-8 shadow-xs overflow-hidden gap-5">
          <div
            className="absolute -top-8 -right-8 w-24 h-24 rounded-full bg-[#FF5218] pointer-events-none"
            aria-hidden="true"
          />

          {step === 'forgot' && (
            <>
              <div className="space-y-2 pr-10">
                <h1 className="text-2xl font-extrabold text-foreground">
                  Mot de passe oublié ?
                </h1>
                <p className="text-sm text-muted-foreground">
                  Indique ton e-mail : nous t&apos;envoyons un lien sécurisé par e-mail pour en
                  choisir un nouveau.
                </p>
              </div>
              <form onSubmit={handleRequestReset} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="reset-email" className="text-xs font-semibold text-foreground">
                    E-mail
                  </Label>
                  <Input
                    id="reset-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="toi@exemple.com"
                    className="h-11 px-3.5 rounded-xl border-input bg-white text-sm"
                  />
                </div>
                {errorMsg && <p className="text-xs font-semibold text-[#D9383A]">{errorMsg}</p>}
                <Button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer"
                >
                  {submitting ? 'Envoi en cours…' : 'Envoyer le lien'}
                </Button>
              </form>
            </>
          )}

          {step === 'sent' && (
            <div className="space-y-4 pr-6">
              <div className="w-11 h-11 rounded-2xl bg-[#FFEFE8] text-[#FF5218] flex items-center justify-center">
                <Mail className="w-5 h-5" />
              </div>
              <h1 className="text-2xl font-extrabold text-foreground">E-mail envoyé</h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Si un compte correspond à{' '}
                <strong className="text-foreground">{email.trim() || 'cet e-mail'}</strong>, un
                lien valable 1 heure vient d&apos;être envoyé. Pense à vérifier tes spams ou
                courriers indésirables.
              </p>
              <div className="flex flex-col gap-2 pt-1">
                <Button
                  type="button"
                  onClick={() => setStep('reset')}
                  className="w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer"
                >
                  J&apos;ai déjà un code de réinitialisation
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setStep('forgot');
                    setErrorMsg('');
                  }}
                  className="w-full h-10 rounded-xl border-input text-xs font-semibold text-foreground cursor-pointer"
                >
                  Utiliser une autre adresse e-mail
                </Button>
              </div>
            </div>
          )}

          {step === 'reset' && (
            resetSuccess ? (
              <div className="space-y-4 pr-6">
                <div className="w-11 h-11 rounded-2xl bg-[#E8F8EF] text-[#1D9A56] flex items-center justify-center">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <h1 className="text-2xl font-extrabold text-foreground">Mot de passe mis à jour</h1>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {confirmMsg || 'Tu peux maintenant te connecter avec ton nouveau mot de passe.'}
                </p>
                <Button
                  type="button"
                  onClick={() => router.push('/connexion')}
                  className="w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer"
                >
                  Aller à la connexion
                </Button>
              </div>
            ) : (
              <form onSubmit={handleResetPassword} className="space-y-4">
                <div className="space-y-1 pr-10">
                  <h1 className="text-2xl font-extrabold text-foreground">Nouveau mot de passe</h1>
                  <p className="text-xs text-muted-foreground">
                    Choisis un mot de passe d&apos;au moins 8 caractères.
                  </p>
                </div>

                {!tokenParam && (!state?.user || isConvexAuthConfigured()) && (
                  <div className="space-y-1.5">
                    <Label htmlFor="reset-token" className="text-xs font-semibold text-foreground">
                      Code de réinitialisation (reçu par e-mail)
                    </Label>
                    <Input
                      id="reset-token"
                      type="text"
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="Colle le jeton du lien reçu"
                      className="h-10 px-3.5 rounded-xl border-input bg-white text-xs font-mono"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="new-pw" className="text-xs font-semibold text-foreground">
                    Nouveau mot de passe
                  </Label>
                  <div className="relative">
                    <Input
                      id="new-pw"
                      type={showPassword ? 'text' : 'password'}
                      minLength={8}
                      required
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="8 caractères minimum"
                      className="h-11 px-3.5 pr-11 rounded-xl border-input bg-white text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'
                      }
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="confirm-pw" className="text-xs font-semibold text-foreground">
                    Confirmer le mot de passe
                  </Label>
                  <Input
                    id="confirm-pw"
                    type={showPassword ? 'text' : 'password'}
                    minLength={8}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Retape le mot de passe"
                    className="h-11 px-3.5 rounded-xl border-input bg-white text-sm"
                  />
                </div>

                {errorMsg && <p className="text-xs font-semibold text-[#D9383A]">{errorMsg}</p>}
                <Button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer"
                >
                  {submitting ? 'Mise à jour…' : 'Enregistrer le mot de passe'}
                </Button>
                {confirmMsg && <p className="text-xs font-semibold text-[#1D9A56]">{confirmMsg}</p>}
              </form>
            )
          )}

          {step === 'verify' && (
            <div className="space-y-4 pr-6">
              <h1 className="text-2xl font-extrabold text-foreground">Vérifier l&apos;e-mail</h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Tu peux déjà tester les 3 premières leçons gratuites. Confirme ton e-mail avant de
                passer un paiement.
              </p>
              {isConvexAuthConfigured() && (
                <div className="space-y-1.5">
                  <Label htmlFor="verify-email" className="text-xs font-semibold text-foreground">
                    Adresse e-mail
                  </Label>
                  <Input
                    id="verify-email"
                    type="email"
                    autoComplete="email"
                    value={email || state?.user?.email || ''}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="toi@exemple.com"
                    className="h-11 px-3.5 rounded-xl border-input bg-white text-sm"
                  />
                </div>
              )}
              <Button
                type="button"
                disabled={submitting}
                onClick={handleVerifyEmail}
                className="w-full h-11 rounded-xl bg-[#FF5218] hover:bg-[#E0430F] text-white text-sm font-bold cursor-pointer"
              >
                {submitting ? 'Envoi en cours…' : 'Envoyer le lien de vérification'}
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
    <Suspense fallback={<div className="p-8 text-sm text-muted-foreground">Chargement…</div>}>
      <MotDePasseInner />
    </Suspense>
  );
}
