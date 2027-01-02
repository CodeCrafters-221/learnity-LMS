'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useConvexAuth, useQuery } from 'convex/react';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { isStaffRole } from '@/lib/core/rbac';
import { isUnchkEmail } from '@/lib/core/unchk-access';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { useAppState } from '@/components/providers/AppProvider';
import { authClient } from '@/lib/auth-client';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { GoogleMark, computeInitials } from './auth-constants';
import { AuthEditorialPanel } from './AuthEditorialPanel';
import { AuthCredentialsStep, type AuthFieldErrors } from './AuthCredentialsStep';

export function AuthSplitViewClient({ initialMode }: { initialMode: 'register' | 'login' }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawRedirect = searchParams.get('redirect') ?? '';
  const hasExplicitRedirect = Boolean(
    rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
  );
  const redirectTarget = hasExplicitRedirect ? rawRedirect : '/tableau-de-bord';

  const { state, setStateDirect, refreshState } = useAppState();
  const { isAuthenticated: convexAuthenticated } = useConvexAuth();
  const me = useQuery(
    api.users.me,
    isConvexAuthConfigured() && convexAuthenticated ? {} : 'skip'
  );
  const [awaitingPostLoginRedirect, setAwaitingPostLoginRedirect] = useState(false);

  const [mode, setMode] = useState<'register' | 'login'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<AuthFieldErrors>({});
  const [error, setError] = useState('');
  const [oauthFallbackUrl, setOauthFallbackUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const popupTimerRef = useRef<number | null>(null);
  const oauthCompletedRef = useRef(false);
  const autoRedirectedRef = useRef(false);
  const justSignedUpRef = useRef(false);

  const detectedUnchk = useMemo(() => isUnchkEmail(email), [email]);

  const resolvePostAuthTarget = useCallback(
    (roleName?: string | null, onboardingCompleted?: boolean) => {
      if (isStaffRole(roleName)) {
        return hasExplicitRedirect ? redirectTarget : '/admin';
      }
      if (justSignedUpRef.current || onboardingCompleted === false) {
        return '/onboarding';
      }
      return hasExplicitRedirect ? redirectTarget : '/tableau-de-bord';
    },
    [hasExplicitRedirect, redirectTarget]
  );

  const passwordMetrics = useMemo(() => {
    const hasMinLength = password.length >= 8;
    const hasNumberOrSymbol = /[0-9!@#$%^&*(),.?":{}|<>_\-+=]/.test(password);
    const hasMixedCase = /[a-z]/.test(password) && /[A-Z]/.test(password);

    if (!password) return { score: 0 as const, label: '8 caractères minimum' };
    if (!hasMinLength) return { score: 1 as const, label: 'Trop court (8 car. min.)' };
    if (hasNumberOrSymbol && hasMixedCase) {
      return { score: 3 as const, label: 'Mot de passe solide' };
    }
    return { score: 2 as const, label: 'Mot de passe valide' };
  }, [password]);

  const clearOAuthMonitor = useCallback(() => {
    if (popupTimerRef.current !== null) {
      window.clearInterval(popupTimerRef.current);
      popupTimerRef.current = null;
    }
    popupRef.current = null;
  }, []);

  useEffect(() => () => clearOAuthMonitor(), [clearOAuthMonitor]);

  useEffect(() => {
    if (autoRedirectedRef.current) return;

    if (isConvexAuthConfigured()) {
      if (!convexAuthenticated && !awaitingPostLoginRedirect) return;
      if (me) {
        autoRedirectedRef.current = true;
        router.replace(resolvePostAuthTarget(me.roleName, me.onboardingCompleted));
        router.refresh();
        return;
      }
      if (!awaitingPostLoginRedirect) return;
      const timer = window.setTimeout(() => {
        if (autoRedirectedRef.current) return;
        autoRedirectedRef.current = true;
        setAwaitingPostLoginRedirect(false);
        const fallbackTarget =
          justSignedUpRef.current ||
          (state?.user &&
            !isStaffRole(state.user.role) &&
            state.user.onboardingCompleted === false)
            ? '/onboarding'
            : redirectTarget;
        router.replace(fallbackTarget);
        router.refresh();
      }, 4000);
      return () => window.clearTimeout(timer);
    }

    if (state?.user) {
      autoRedirectedRef.current = true;
      router.replace(
        resolvePostAuthTarget(state.user.role, state.user.onboardingCompleted)
      );
    }
  }, [
    awaitingPostLoginRedirect,
    convexAuthenticated,
    me,
    redirectTarget,
    resolvePostAuthTarget,
    router,
    state?.user,
  ]);

  const handleModeSwitch = (nextMode: 'register' | 'login') => {
    clearOAuthMonitor();
    setMode(nextMode);
    setFieldErrors({});
    setError('');
    setOauthFallbackUrl(null);
    setSubmitting(false);
    setGoogleSubmitting(false);
    if (typeof window !== 'undefined') {
      const targetPath = nextMode === 'register' ? '/inscription' : '/connexion';
      if (window.location.pathname !== targetPath) {
        window.history.replaceState(null, '', targetPath);
      }
    }
  };

  useEffect(() => {
    const handleOAuthMessage = async (event: MessageEvent) => {
      const origin = event.origin || '';
      if (
        !origin.endsWith('.run.app') &&
        !origin.includes('localhost') &&
        origin !== window.location.origin
      ) {
        return;
      }

      const payload = event.data as { type?: string } | null;
      if (!payload?.type) return;

      if (payload.type === 'OAUTH_AUTH_ERROR') {
        oauthCompletedRef.current = true;
        clearOAuthMonitor();
        setGoogleSubmitting(false);
        const msg = 'La connexion avec Google a été annulée ou refusée.';
        setError(msg);
        toast.error(msg);
        return;
      }

      if (payload.type === 'OAUTH_AUTH_SUCCESS') {
        oauthCompletedRef.current = true;
        clearOAuthMonitor();
        try {
          await refreshState();
          toast.success('Connexion Google réussie.');
          if (isConvexAuthConfigured()) {
            setAwaitingPostLoginRedirect(true);
          } else {
            router.push(
              resolvePostAuthTarget(
                state?.user?.role,
                state?.user?.onboardingCompleted
              )
            );
            router.refresh();
          }
        } finally {
          setGoogleSubmitting(false);
        }
      }
    };

    window.addEventListener('message', handleOAuthMessage);
    return () => window.removeEventListener('message', handleOAuthMessage);
  }, [
    clearOAuthMonitor,
    hasExplicitRedirect,
    redirectTarget,
    refreshState,
    resolvePostAuthTarget,
    router,
    state?.user?.onboardingCompleted,
    state?.user?.role,
  ]);

  const startPopupMonitor = (popup: Window, authUrl: string) => {
    clearOAuthMonitor();
    oauthCompletedRef.current = false;
    popupRef.current = popup;

    popupTimerRef.current = window.setInterval(() => {
      if (!popupRef.current || popupRef.current.closed) {
        clearOAuthMonitor();
        setGoogleSubmitting(false);
        if (!oauthCompletedRef.current) {
          setOauthFallbackUrl(authUrl);
          setError(
            "La fenêtre Google a été fermée avant la fin de la connexion. Utilise le lien direct ci-dessous ou ton e-mail."
          );
        }
      }
    }, 350);
  };

  const validateRegister = (): boolean => {
    const nextErrors: AuthFieldErrors = {};
    if (name.trim().length < 2) {
      nextErrors.name = 'Indique ton prénom et ton nom (2 caractères minimum).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = 'Indique une adresse e-mail valide (ex. aminata@exemple.com).';
    }
    if (password.length < 8) {
      nextErrors.password = 'Choisis un mot de passe d’au moins 8 caractères.';
    }
    if (!acceptTerms) {
      nextErrors.terms = "Merci d'accepter les conditions d'utilisation pour créer ton compte.";
    }
    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const validateLogin = (): boolean => {
    const nextErrors: AuthFieldErrors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = 'Indique une adresse e-mail valide.';
    }
    if (password.length < 4) {
      nextErrors.password = 'Indique ton mot de passe (4 caractères minimum).';
    }
    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setOauthFallbackUrl(null);

    if (mode === 'register') {
      if (!validateRegister()) return;
    } else if (!validateLogin()) {
      return;
    }

    setSubmitting(true);
    try {
      if (isConvexAuthConfigured()) {
        if (mode === 'register') {
          const result = await authClient.signUp.email({
            email: email.trim(),
            password,
            name: name.trim(),
            callbackURL: '/tableau-de-bord?verified=1',
          });
          if (result.error) {
            const msg = result.error.message ?? 'Une erreur est survenue.';
            setError(msg);
            toast.error(msg);
            if (result.error.status === 409) {
              setFieldErrors((prev) => ({ ...prev, email: msg }));
            }
            return;
          }
          if (typeof window !== 'undefined') {
            try {
              window.sessionStorage.removeItem('learnity_pending_profile');
            } catch {
              // ignore storage errors
            }
          }
          justSignedUpRef.current = true;
          toast.success(
            detectedUnchk
              ? "Compte créé ! Un lien de confirmation vient d'être envoyé à ton adresse @unchk.edu.sn."
              : 'Compte créé ! Choisis tes technologies pour démarrer.'
          );
          await refreshState();
          setAwaitingPostLoginRedirect(true);
          return;
        }

        const result = await authClient.signIn.email({
          email: email.trim(),
          password,
        });
        if (result.error) {
          const msg = result.error.message ?? 'Une erreur est survenue.';
          setError(msg);
          toast.error(msg);
          return;
        }
        toast.success('Connexion réussie.');
        await refreshState();
        setAwaitingPostLoginRedirect(true);
        return;
      }

      const payload =
        mode === 'register'
          ? {
              action: 'register',
              name: name.trim(),
              email: email.trim(),
              password,
              isStudent: detectedUnchk,
              acceptTerms,
            }
          : {
              action: 'login',
              email: email.trim(),
              password,
            };

      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Une erreur est survenue.';
        setError(msg);
        toast.error(msg);
        if (res.status === 409 && mode === 'register') {
          setFieldErrors((prev) => ({ ...prev, email: msg }));
        }
      } else {
        setStateDirect(data);
        if (mode === 'register') {
          justSignedUpRef.current = true;
        }
        toast.success(
          mode === 'register'
            ? detectedUnchk
              ? "Compte créé ! Confirme ton adresse @unchk.edu.sn pour activer ton espace UNCHK."
              : 'Compte créé ! Choisis tes technologies pour démarrer.'
            : 'Connexion réussie.'
        );
        router.push(
          resolvePostAuthTarget(
            data?.user?.role,
            mode === 'register' ? false : data?.user?.onboardingCompleted
          )
        );
        router.refresh();
      }
    } catch {
      const msg = 'Impossible de joindre le serveur. Réessaie dans un instant.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleAuth = async () => {
    setError('');
    setOauthFallbackUrl(null);
    clearOAuthMonitor();
    setGoogleSubmitting(true);

    if (isConvexAuthConfigured()) {
      try {
        const oauthCallbackUrl =
          hasExplicitRedirect && redirectTarget === '/onboarding'
            ? '/onboarding'
            : hasExplicitRedirect
              ? `/connexion?redirect=${encodeURIComponent(redirectTarget)}`
              : '/connexion';
        const result = await authClient.signIn.social({
          provider: 'google',
          callbackURL: oauthCallbackUrl,
        });
        if (result?.error) {
          const msg =
            result.error.message ??
            'La connexion Google est indisponible. Vérifie la configuration OAuth sur le serveur.';
          setError(msg);
          toast.error(msg);
          setGoogleSubmitting(false);
          return;
        }
        const redirectUrl = (result?.data as { url?: string } | undefined)?.url;
        if (redirectUrl) window.location.assign(redirectUrl);
        return;
      } catch {
        const msg = 'Impossible de démarrer la connexion Google. Réessaie dans un instant.';
        setError(msg);
        toast.error(msg);
        setGoogleSubmitting(false);
        return;
      }
    }

    const pendingPopup = window.open(
      'about:blank',
      'learnity_google_oauth',
      'width=560,height=680'
    );

    try {
      const urlRes = await fetch('/api/auth/google/url', { cache: 'no-store' });
      if (!urlRes.ok) throw new Error('auth_url_failed');
      const urlData = (await urlRes.json()) as {
        mode: 'google_oauth' | 'demo';
        url?: string;
      };

      const targetOAuthUrl =
        urlData.mode === 'google_oauth' && urlData.url ? urlData.url : null;

      if (targetOAuthUrl) {
        if (!pendingPopup || pendingPopup.closed) {
          setOauthFallbackUrl(targetOAuthUrl);
          setError(
            'Autorise les popups dans ton navigateur ou utilise le lien ci-dessous pour te connecter avec Google.'
          );
          setGoogleSubmitting(false);
          return;
        }
        pendingPopup.location.replace(targetOAuthUrl);
        startPopupMonitor(pendingPopup, targetOAuthUrl);
        return;
      }

      if (pendingPopup && !pendingPopup.closed) pendingPopup.close();

      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'google' }),
      });
      if (res.ok) {
        const data = await res.json();
        setStateDirect(data);
        toast.success('Connexion Google réussie.');
        router.push(
          resolvePostAuthTarget(data?.user?.role, data?.user?.onboardingCompleted)
        );
        router.refresh();
      } else {
        setError('Une erreur est survenue lors de la connexion Google.');
      }
      setGoogleSubmitting(false);
    } catch {
      if (pendingPopup && !pendingPopup.closed) pendingPopup.close();
      setError('Une erreur est survenue lors de la connexion Google.');
      setGoogleSubmitting(false);
    }
  };

  const anyBusy = submitting || googleSubmitting || awaitingPostLoginRedirect;
  const previewInitials = computeInitials(name);
  const previewName = name.trim() || 'Aminata Diallo';
  const previewEmail = email.trim() || 'aminata@exemple.com';

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-background">
      <AuthEditorialPanel
        mode={mode}
        previewInitials={previewInitials}
        previewName={previewName}
        previewEmail={previewEmail}
        detectedUnchk={detectedUnchk}
      />

      <main className="lg:col-span-7 flex flex-col justify-between p-5 sm:p-10 lg:p-12">
        <div className="lg:hidden flex items-center justify-between gap-4 pb-6">
          <BrandLogo />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Accueil</span>
          </Link>
        </div>

        <div className="w-full max-w-[490px] mx-auto my-auto space-y-6">
          <Tabs
            value={mode}
            onValueChange={(value) => {
              if (value === 'register' || value === 'login') handleModeSwitch(value);
            }}
          >
            <TabsList
              aria-label="Mode d'authentification"
              className="grid w-full grid-cols-2 !h-11 rounded-xl bg-muted p-1"
            >
              <TabsTrigger
                value="register"
                className="rounded-lg text-xs font-bold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer whitespace-nowrap"
              >
                Créer un compte
              </TabsTrigger>
              <TabsTrigger
                value="login"
                className="rounded-lg text-xs font-bold text-muted-foreground data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer whitespace-nowrap"
              >
                Se connecter
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="space-y-1">
            <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-foreground text-balance">
              {mode === 'register' ? 'Crée ton compte gratuit' : 'Content de te revoir'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {mode === 'register'
                ? "Inscris-toi en quelques secondes, puis personnalise tes technologies."
                : 'Reprends tes formations, tes exercices pratiques et ton Parcours IA.'}
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={handleGoogleAuth}
            disabled={anyBusy}
            className="w-full h-11 rounded-xl bg-white border-input hover:border-[#141413] hover:bg-white text-sm font-bold text-foreground flex items-center justify-center gap-2.5 cursor-pointer"
          >
            <GoogleMark />
            <span className="whitespace-nowrap">
              {googleSubmitting ? 'Connexion Google en cours…' : 'Continuer avec Google'}
            </span>
          </Button>

          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <Separator className="!w-auto flex-1 bg-secondary" />
            <span className="whitespace-nowrap">ou avec ton e-mail</span>
            <Separator className="!w-auto flex-1 bg-secondary" />
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <AuthCredentialsStep
              mode={mode}
              name={name}
              email={email}
              password={password}
              showPassword={showPassword}
              detectedUnchk={detectedUnchk}
              acceptTerms={acceptTerms}
              fieldErrors={fieldErrors}
              passwordMetrics={passwordMetrics}
              onNameChange={(v) => {
                setName(v);
                if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: undefined }));
              }}
              onEmailChange={(v) => {
                setEmail(v);
                if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
              }}
              onPasswordChange={(v) => {
                setPassword(v);
                if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
              }}
              onToggleShowPassword={() => setShowPassword((prev) => !prev)}
              onAcceptTermsChange={(next) => {
                setAcceptTerms(next);
                if (next && fieldErrors.terms) {
                  setFieldErrors((p) => ({ ...p, terms: undefined }));
                }
              }}
            />

            {error && (
              <div
                role="alert"
                className="text-xs font-semibold text-[#D9383A] bg-[#FEECEE] border border-[#F5C2C7] px-3.5 py-2.5 rounded-xl space-y-1.5"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <p>{error}</p>
                </div>
                {oauthFallbackUrl && (
                  <a
                    href={oauthFallbackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block underline text-foreground hover:text-[#FF5218] pl-6"
                  >
                    Ouvrir la fenêtre Google directement →
                  </a>
                )}
              </div>
            )}

            <Button
              type="submit"
              disabled={anyBusy}
              loading={submitting}
              className="w-full h-12 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer whitespace-nowrap"
            >
              {mode === 'register'
                ? submitting
                  ? 'Création du compte…'
                  : 'Créer mon compte gratuit'
                : submitting
                  ? 'Connexion en cours…'
                  : 'Se connecter'}
            </Button>
          </form>
        </div>

        <div className="pt-6 lg:hidden text-center text-xs text-muted-foreground">
          HTML · JS · React · Flutter · IA
        </div>
      </main>
    </div>
  );
}
