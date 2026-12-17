'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useConvexAuth, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Briefcase,
  Check,
  Code2,
  Compass,
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { useAppState } from '@/components/providers/AppProvider';
import { authClient } from '@/lib/auth-client';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

const SEMESTERS_BY_LEVEL: Record<'L1' | 'L2' | 'L3', ('S1' | 'S2' | 'S3' | 'S4' | 'S5')[]> = {
  L1: ['S1', 'S2'],
  L2: ['S3', 'S4'],
  L3: ['S5'],
};

const GOAL_OPTIONS = [
  {
    value: 'Découvrir la tech',
    shortLabel: 'Découvrir la tech',
    description: 'Bases du code & orientation',
    icon: Compass,
  },
  {
    value: 'Devenir développeur front-end',
    shortLabel: 'Développeur front-end',
    description: 'HTML, JS, React & Next.js',
    icon: Code2,
  },
  {
    value: 'Réussir mes examens UNCHK',
    shortLabel: 'Examens UNCHK',
    description: 'Fiches UE, quiz & lives',
    icon: GraduationCap,
  },
  {
    value: 'Me lancer en freelance',
    shortLabel: 'Freelance & projets',
    description: 'Portfolio & clients locaux',
    icon: Briefcase,
  },
] as const;

const UNIVERSITIES = [
  'UNCHK — Université numérique Cheikh Hamidou Kane',
  'UCAD',
  'UGB',
  'Autre université / école',
] as const;

const DEFAULT_FILIERE = "Informatique, Développement d'Applications (IDA)";

function computeInitials(rawName: string): string {
  const cleaned = rawName.trim();
  if (!cleaned) return 'AD';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function getShortUniversity(univ: string): string {
  if (univ.startsWith('UNCHK')) return 'UNCHK';
  if (univ.startsWith('Autre')) return 'Université';
  return univ;
}

function getShortFiliere(filiereName: string): string {
  const match = filiereName.match(/\(([^)]+)\)/);
  if (match?.[1]) return match[1];
  return filiereName.length > 22 ? `${filiereName.slice(0, 20)}…` : filiereName;
}

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

interface FieldErrors {
  name?: string;
  email?: string;
  password?: string;
  terms?: string;
}

export function AuthSplitViewClient({ initialMode }: { initialMode: 'register' | 'login' }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawRedirect = searchParams.get('redirect') ?? '';
  const redirectTarget =
    rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
      ? rawRedirect
      : '/tableau-de-bord';
  const { state, setStateDirect, refreshState } = useAppState();
  const { isAuthenticated: convexAuthenticated } = useConvexAuth();
  const ensureProfile = useMutation(api.users.ensureProfile);

  const [mode, setMode] = useState<'register' | 'login'>(initialMode);
  const [registerStep, setRegisterStep] = useState<1 | 2>(1);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [goal, setGoal] = useState<string>('Découvrir la tech');
  const [isStudent, setIsStudent] = useState(true);
  const [university, setUniversity] = useState<string>(UNIVERSITIES[0]);
  const [filiere, setFiliere] = useState<string>(DEFAULT_FILIERE);
  const [level, setLevel] = useState<'L1' | 'L2' | 'L3'>('L3');
  const [semester, setSemester] = useState<'S1' | 'S2' | 'S3' | 'S4' | 'S5'>('S5');
  const [acceptTerms, setAcceptTerms] = useState(true);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState('');
  const [oauthFallbackUrl, setOauthFallbackUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [demoLoadingRole, setDemoLoadingRole] = useState<'learner' | 'admin' | null>(null);

  const popupRef = useRef<Window | null>(null);
  const popupTimerRef = useRef<number | null>(null);
  const oauthCompletedRef = useRef(false);
  const autoRedirectedRef = useRef(false);

  const availableFilieres = useMemo(() => {
    const fromState = (state?.filieres ?? []).map((f) => f.name).filter(Boolean);
    const merged = Array.from(new Set([DEFAULT_FILIERE, ...fromState]));
    return merged;
  }, [state?.filieres]);

  const passwordMetrics = useMemo(() => {
    const hasMinLength = password.length >= 8;
    const hasNumberOrSymbol = /[0-9!@#$%^&*(),.?":{}|<>_\-+=]/.test(password);
    const hasMixedCase = /[a-z]/.test(password) && /[A-Z]/.test(password);

    if (!password) {
      return {
        score: 0 as const,
        label: '8 caractères minimum',
        hasMinLength,
        hasNumberOrSymbol,
        hasMixedCase,
      };
    }
    if (!hasMinLength) {
      return {
        score: 1 as const,
        label: 'Trop court (8 car. min.)',
        hasMinLength,
        hasNumberOrSymbol,
        hasMixedCase,
      };
    }
    if (hasNumberOrSymbol && hasMixedCase) {
      return {
        score: 3 as const,
        label: 'Mot de passe solide',
        hasMinLength,
        hasNumberOrSymbol,
        hasMixedCase,
      };
    }
    return {
      score: 2 as const,
      label: 'Mot de passe valide',
      hasMinLength,
      hasNumberOrSymbol,
      hasMixedCase,
    };
  }, [password]);

  const clearOAuthMonitor = useCallback(() => {
    if (popupTimerRef.current !== null) {
      window.clearInterval(popupTimerRef.current);
      popupTimerRef.current = null;
    }
    popupRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      clearOAuthMonitor();
    };
  }, [clearOAuthMonitor]);

  // Redirect automatically once when Convex auth becomes active (e.g. after Google OAuth callback)
  useEffect(() => {
    if (autoRedirectedRef.current) return;
    const isAuthed = isConvexAuthConfigured() ? convexAuthenticated : Boolean(state?.user);
    if (isAuthed) {
      autoRedirectedRef.current = true;
      router.replace(redirectTarget);
    }
  }, [convexAuthenticated, state?.user, router, redirectTarget]);

  const handleModeSwitch = (nextMode: 'register' | 'login') => {
    clearOAuthMonitor();
    setMode(nextMode);
    setRegisterStep(1);
    setFieldErrors({});
    setError('');
    setOauthFallbackUrl(null);
    setSubmitting(false);
    setGoogleSubmitting(false);
    setDemoLoadingRole(null);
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

      const payload = event.data as {
        type?: string;
        code?: string | null;
        accessToken?: string | null;
        error?: string;
      } | null;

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
          // Créer le profil Learnity si absent (première connexion Google)
          await ensureProfile({}).catch(() => null);
          await refreshState();
          toast.success('Connexion Google réussie.');
          router.push('/tableau-de-bord');
          router.refresh();
        } finally {
          setGoogleSubmitting(false);
        }
      }
    };

    window.addEventListener('message', handleOAuthMessage);
    return () => window.removeEventListener('message', handleOAuthMessage);
  }, [clearOAuthMonitor, refreshState, router, setStateDirect]);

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
            "La fenêtre Google a été fermée avant la fin de la connexion. Utilise le lien direct ci-dessous, ton e-mail ou les accès rapides."
          );
        }
      }
    }, 350);
  };

  const validateRegisterStep1 = (): boolean => {
    const nextErrors: FieldErrors = {};
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (trimmedName.length < 2) {
      nextErrors.name = 'Indique ton prénom et ton nom (2 caractères minimum).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = 'Indique une adresse e-mail valide (ex. aminata@exemple.com).';
    }
    if (password.length < 8) {
      nextErrors.password = 'Choisis un mot de passe d’au moins 8 caractères.';
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const validateLogin = (): boolean => {
    const nextErrors: FieldErrors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = 'Indique une adresse e-mail valide.';
    }
    if (password.length < 4) {
      nextErrors.password = 'Indique ton mot de passe (4 caractères minimum).';
    }
    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleContinueToStep2 = () => {
    setError('');
    if (validateRegisterStep1()) {
      setRegisterStep(2);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setOauthFallbackUrl(null);

    if (mode === 'register') {
      if (registerStep === 1) {
        handleContinueToStep2();
        return;
      }
      if (!validateRegisterStep1()) {
        setRegisterStep(1);
        return;
      }
      if (!acceptTerms) {
        setFieldErrors((prev) => ({
          ...prev,
          terms: "Merci d'accepter les conditions d'utilisation pour créer ton compte.",
        }));
        return;
      }
    } else if (!validateLogin()) {
      return;
    }

    setSubmitting(true);
    try {
      if (isConvexAuthConfigured()) {
        if (mode === 'register') {
          if (!validateRegisterStep1()) {
            setRegisterStep(1);
            return;
          }
          if (!acceptTerms) {
            setFieldErrors((prev) => ({
              ...prev,
              terms: "Merci d'accepter les conditions d'utilisation pour créer ton compte.",
            }));
            return;
          }
          const result = await authClient.signUp.email({
            email: email.trim(),
            password,
            name: name.trim(),
          });
          if (result.error) {
            const msg = result.error.message ?? 'Une erreur est survenue.';
            setError(msg);
            toast.error(msg);
            if (result.error.status === 409) {
              setFieldErrors((prev) => ({ ...prev, email: msg }));
              setRegisterStep(1);
            }
            return;
          }
          // Persist onboarding choices so ConvexAppSync can also complete profile if token propagation is async
          if (typeof window !== 'undefined') {
            try {
              window.sessionStorage.setItem(
                'learnity_pending_profile',
                JSON.stringify({
                  goal,
                  isStudent,
                  university,
                  filiere,
                  academicLevel: level,
                  semester,
                })
              );
            } catch {
              // ignore storage errors
            }
          }
          // Créer le profil Learnity dans la table users (avec attente courte pour propagation du JWT Convex)
          for (let attempt = 0; attempt < 5; attempt++) {
            try {
              await ensureProfile({
                goal,
                isStudent,
                university,
                filiere,
                academicLevel: level,
                semester,
              });
              if (typeof window !== 'undefined') {
                window.sessionStorage.removeItem('learnity_pending_profile');
              }
              break;
            } catch {
              if (attempt < 4) {
                await new Promise((r) => setTimeout(r, 350));
              }
            }
          }
          toast.success('Compte créé ! Bienvenue sur Learnity.');
        } else {
          if (!validateLogin()) {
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
          // Créer le profil si absent (connexion après inscription incomplète)
          await ensureProfile({}).catch(() => null);
          toast.success('Connexion réussie.');
        }
        await refreshState();
        router.push(redirectTarget);
        router.refresh();
        return;
      }

      if (mode === 'register') {
        if (registerStep === 1) {
          handleContinueToStep2();
          return;
        }
        if (!validateRegisterStep1()) {
          setRegisterStep(1);
          return;
        }
        if (!acceptTerms) {
          setFieldErrors((prev) => ({
            ...prev,
            terms: "Merci d'accepter les conditions d'utilisation pour créer ton compte.",
          }));
          return;
        }
      } else if (!validateLogin()) {
        return;
      }

      const payload =
        mode === 'register'
          ? {
              action: 'register',
              name: name.trim(),
              email: email.trim(),
              password,
              goal,
              isStudent,
              university,
              filiere,
              level,
              semester,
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
          setRegisterStep(1);
        }
      } else {
        setStateDirect(data);
        toast.success(mode === 'register' ? 'Compte créé ! Bienvenue sur Learnity.' : 'Connexion réussie.');
        router.push(redirectTarget);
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
        const result = await authClient.signIn.social({
          provider: 'google',
          callbackURL: redirectTarget,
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
        if (redirectUrl) {
          window.location.assign(redirectUrl);
        }
        return;
      } catch {
        const msg = 'Impossible de démarrer la connexion Google. Réessaie dans un instant.';
        setError(msg);
        toast.error(msg);
        setGoogleSubmitting(false);
        return;
      }
    }

    const pendingPopup = window.open('about:blank', 'learnity_google_oauth', 'width=560,height=680');

    try {
      const urlRes = await fetch('/api/auth/google/url', { cache: 'no-store' });
      if (!urlRes.ok) {
        throw new Error('auth_url_failed');
      }
      const urlData = (await urlRes.json()) as {
        mode: 'google_oauth' | 'demo';
        url?: string;
        callbackUrl?: string;
      };

      let targetOAuthUrl: string | null = null;

      if (urlData.mode === 'google_oauth' && urlData.url) {
        targetOAuthUrl = urlData.url;
      }

      if (targetOAuthUrl) {
        if (!pendingPopup || pendingPopup.closed) {
          setOauthFallbackUrl(targetOAuthUrl);
          setError('Autorise les popups dans ton navigateur ou utilise le lien ci-dessous pour te connecter avec Google.');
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
        router.push('/tableau-de-bord');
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

  const handleDemoLogin = async (role: 'learner' | 'admin') => {
    clearOAuthMonitor();
    setGoogleSubmitting(false);
    setOauthFallbackUrl(null);
    setError('');
    setDemoLoadingRole(role);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'demo_login', role }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Impossible de lancer cet accès rapide.';
        setError(msg);
        toast.error(msg);
        return;
      }
      setStateDirect(data);
      toast.success(role === 'admin' ? 'Connecté en tant qu’Admin.' : 'Connecté en tant qu’Aminata.');
      router.push(role === 'admin' ? '/admin' : '/tableau-de-bord');
      router.refresh();
    } catch {
      setError('Impossible de joindre le serveur pour cet accès rapide.');
    } finally {
      setDemoLoadingRole(null);
    }
  };

  const anyBusy = submitting || googleSubmitting || demoLoadingRole !== null;
  const previewInitials = computeInitials(name);
  const previewName = name.trim() || 'Aminata Diallo';
  const previewEmail = email.trim() || 'aminata@exemple.com';

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#FAF8F5]">
      {/* Left Dark Editorial & Live Profile Preview Panel */}
      <aside className="hidden lg:flex lg:col-span-5 bg-[#141413] text-white p-10 xl:p-12 flex-col justify-between relative overflow-hidden">
        {/* Crisp geometric brand accents */}
        <div
          className="absolute -right-20 -top-20 w-56 h-56 rounded-full bg-[#FF5218]/20 pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute left-0 bottom-0 w-full h-1.5 bg-[#FF5218] pointer-events-none"
          aria-hidden="true"
        />

        {/* Top bar */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <BrandLogo theme="dark" />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A6A199] hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] rounded-md px-1.5 py-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Accueil</span>
          </Link>
        </div>

        {/* Centerpiece Copy + Live Learner Preview */}
        <div className="relative z-10 space-y-8 my-auto py-8">
          <div className="space-y-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#FF7A4D]">
              {mode === 'register' ? 'Inscription gratuite · Sans carte' : 'Espace apprenant & UNCHK'}
            </p>
            <h2 className="text-3xl xl:text-[34px] font-extrabold leading-[1.12] tracking-tight text-balance">
              {mode === 'register' ? (
                <>
                  Le déclic qui lance ta carrière <span className="text-[#FCE068]">tech</span>
                  <span className="text-[#FF5218]">.</span>
                </>
              ) : (
                <>
                  Reprends ton parcours là où tu l&apos;as laissé
                  <span className="text-[#FF5218]">.</span>
                </>
              )}
            </h2>
          </div>

          {/* Live Learner Card Preview */}
          <div className="rounded-2xl bg-[#1D1C1A] border border-[#2E2C29] p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-[#FF5218] text-white font-extrabold text-sm flex items-center justify-center shrink-0 tabular-nums">
                  {mode === 'register' ? previewInitials : 'LN'}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">
                    {mode === 'register' ? previewName : 'Ton espace Learnity'}
                  </p>
                  <p className="text-xs text-[#A6A199] truncate">
                    {mode === 'register' ? previewEmail : 'Progression synchronisée'}
                  </p>
                </div>
              </div>
              <span className="font-mono text-[11px] font-semibold text-[#FCE068] whitespace-nowrap shrink-0 tabular-nums">
                {mode === 'register' ? 'JOUR 1' : 'ACTIF'}
              </span>
            </div>

            <div className="border-t border-[#2E2C29] pt-3.5 grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <span className="block text-[11px] text-[#A6A199]">Objectif</span>
                <span className="block font-semibold text-white truncate">
                  {mode === 'register' ? goal : 'Cours & Quiz'}
                </span>
              </div>
              <div className="space-y-1">
                <span className="block text-[11px] text-[#A6A199]">Parcours</span>
                <span className="block font-mono font-semibold text-[#E8E5DE] truncate tabular-nums">
                  {mode === 'register'
                    ? isStudent
                      ? `${getShortUniversity(university)} · ${getShortFiliere(filiere)} · ${level} ${semester}`
                      : 'Apprenant indépendant'
                    : 'Web · Mobile · UNCHK'}
                </span>
              </div>
            </div>
          </div>

          {/* Grounded value checklist */}
          <ul className="space-y-3 text-sm text-[#D8D4CC]">
            <li className="flex items-start gap-3">
              <Check className="w-4 h-4 text-[#FF5218] shrink-0 mt-0.5" />
              <span>3 leçons gratuites débloquées immédiatement dans chaque formation</span>
            </li>
            <li className="flex items-start gap-3">
              <Check className="w-4 h-4 text-[#FF5218] shrink-0 mt-0.5" />
              <span>Extraits de code prêts à copier, exercices pratiques et quiz corrigés</span>
            </li>
            <li className="flex items-start gap-3">
              <BookOpen className="w-4 h-4 text-[#FCE068] shrink-0 mt-0.5" />
              <span>Fiches UE, annales et lives dédiés au renforcement UNCHK</span>
            </li>
          </ul>
        </div>

        {/* Bottom footer track list */}
        <div className="relative z-10 border-t border-[#2E2C29] pt-5 flex items-center justify-between gap-4 text-xs text-[#A6A199]">
          <span className="font-mono tracking-wide">HTML · JS · React · Flutter · IA</span>
          <span className="whitespace-nowrap shrink-0">Wave &amp; Orange Money</span>
        </div>
      </aside>

      {/* Right Auth Form Panel */}
      <main className="lg:col-span-7 flex flex-col justify-between p-5 sm:p-10 lg:p-12">
        {/* Mobile Header */}
        <div className="lg:hidden flex items-center justify-between gap-4 pb-6">
          <BrandLogo />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6E6B65] hover:text-[#141413] whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Accueil</span>
          </Link>
        </div>

        <div className="w-full max-w-[490px] mx-auto my-auto space-y-6">
          {/* Mode Switcher */}
          <Tabs
            value={mode}
            onValueChange={(value) => {
              if (value === 'register' || value === 'login') {
                handleModeSwitch(value);
              }
            }}
          >
            <TabsList
              aria-label="Mode d'authentification"
              className="grid w-full grid-cols-2 !h-11 rounded-xl bg-[#EFECE6] p-1"
            >
              <TabsTrigger
                value="register"
                className="rounded-lg text-xs font-bold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer whitespace-nowrap"
              >
                Créer un compte
              </TabsTrigger>
              <TabsTrigger
                value="login"
                className="rounded-lg text-xs font-bold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer whitespace-nowrap"
              >
                Se connecter
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {/* Header & Step Progress Indicator for Registration */}
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-[#141413] text-balance">
                  {mode === 'register'
                    ? registerStep === 1
                      ? 'Crée ton compte gratuit'
                      : 'Personnalise ton parcours'
                    : 'Content de te revoir'}
                </h1>
                <p className="text-sm text-[#6E6B65] mt-1">
                  {mode === 'register'
                    ? registerStep === 1
                      ? "Accède aux premières leçons en moins d'une minute."
                      : 'Adapte Learnity à ton objectif et à ton cursus universitaire.'
                    : 'Reprends tes leçons et ta préparation UNCHK.'}
                </p>
              </div>
              {mode === 'register' && (
                <span className="font-mono text-xs font-bold text-[#141413] bg-[#EFECE6] px-2.5 py-1 rounded-lg whitespace-nowrap shrink-0 tabular-nums">
                  {registerStep === 1 ? '01 / 02' : '02 / 02'}
                </span>
              )}
            </div>

            {mode === 'register' && (
              <nav aria-label="Étapes d'inscription" className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setRegisterStep(1)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] ${
                    registerStep === 1
                      ? 'bg-white border-[#141413] text-[#141413]'
                      : 'bg-white/60 border-[#E8E5DE] text-[#5C5953] hover:border-[#D8D4CC]'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-md text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                      registerStep === 2
                        ? 'bg-[#1D9A56] text-white'
                        : 'bg-[#141413] text-white'
                    }`}
                  >
                    {registerStep === 2 ? <Check className="w-3 h-3" /> : '1'}
                  </span>
                  <span className="text-xs font-bold truncate">Identifiants</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (registerStep === 1) handleContinueToStep2();
                  }}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] ${
                    registerStep === 2
                      ? 'bg-white border-[#141413] text-[#141413]'
                      : 'bg-white/60 border-[#E8E5DE] text-[#6E6B65] hover:border-[#D8D4CC]'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-md text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                      registerStep === 2
                        ? 'bg-[#FF5218] text-white'
                        : 'bg-[#EFECE6] text-[#6E6B65]'
                    }`}
                  >
                    2
                  </span>
                  <span className="text-xs font-bold truncate">Objectif &amp; UNCHK</span>
                </button>
              </nav>
            )}
          </div>

          {/* Google OAuth shown on Login & Register Step 1 */}
          {(mode === 'login' || registerStep === 1) && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={handleGoogleAuth}
                disabled={anyBusy}
                className="w-full h-11 rounded-xl bg-white border-[#D8D4CC] hover:border-[#141413] hover:bg-white text-sm font-bold text-[#141413] flex items-center justify-center gap-2.5 cursor-pointer"
              >
                <GoogleMark />
                <span className="whitespace-nowrap">
                  {googleSubmitting ? 'Connexion Google en cours…' : 'Continuer avec Google'}
                </span>
              </Button>

              <div className="flex items-center gap-3 text-xs text-[#6E6B65]">
                <Separator className="!w-auto flex-1 bg-[#E8E5DE]" />
                <span className="whitespace-nowrap">ou avec ton e-mail</span>
                <Separator className="!w-auto flex-1 bg-[#E8E5DE]" />
              </div>
            </>
          )}

          {/* Main Form */}
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {/* REGISTER STEP 1 or LOGIN */}
            {(mode === 'login' || registerStep === 1) && (
              <div className="space-y-4">
                {mode === 'register' && (
                  <div className="space-y-1.5">
                    <Label htmlFor="auth-name" className="text-xs font-semibold text-[#141413]">
                      Prénom et nom
                    </Label>
                    <div className="relative">
                      <UserIcon
                        className="w-4 h-4 text-[#6E6B65] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <Input
                        id="auth-name"
                        type="text"
                        required
                        autoComplete="name"
                        value={name}
                        aria-invalid={Boolean(fieldErrors.name)}
                        aria-describedby={fieldErrors.name ? 'auth-name-error' : undefined}
                        onChange={(e) => {
                          setName(e.target.value);
                          if (fieldErrors.name) {
                            setFieldErrors((prev) => ({ ...prev, name: undefined }));
                          }
                        }}
                        placeholder="Aminata Diallo"
                        className="h-11 pl-10 pr-3.5 rounded-xl bg-white border-[#D8D4CC] text-sm"
                      />
                    </div>
                    {fieldErrors.name && (
                      <p
                        id="auth-name-error"
                        className="flex items-center gap-1.5 text-xs font-medium text-[#D9383A]"
                      >
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{fieldErrors.name}</span>
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="auth-email" className="text-xs font-semibold text-[#141413]">
                    Adresse e-mail
                  </Label>
                  <div className="relative">
                    <Mail
                      className="w-4 h-4 text-[#6E6B65] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <Input
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? 'auth-email-error' : undefined}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (fieldErrors.email) {
                          setFieldErrors((prev) => ({ ...prev, email: undefined }));
                        }
                      }}
                      placeholder="aminata@exemple.com"
                      className="h-11 pl-10 pr-3.5 rounded-xl bg-white border-[#D8D4CC] text-sm"
                    />
                  </div>
                  {fieldErrors.email && (
                    <p
                      id="auth-email-error"
                      className="flex items-center gap-1.5 text-xs font-medium text-[#D9383A]"
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fieldErrors.email}</span>
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="auth-password" className="text-xs font-semibold text-[#141413]">
                      Mot de passe
                    </Label>
                    {mode === 'login' && (
                      <Link
                        href="/mot-de-passe"
                        className="text-xs font-semibold text-[#D94312] hover:underline whitespace-nowrap"
                      >
                        Mot de passe oublié ?
                      </Link>
                    )}
                  </div>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-[#6E6B65] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <Input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={mode === 'register' ? 8 : 4}
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      value={password}
                      aria-invalid={Boolean(fieldErrors.password)}
                      aria-describedby={
                        fieldErrors.password
                          ? 'auth-password-error'
                          : mode === 'register'
                            ? 'auth-password-strength'
                            : undefined
                      }
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (fieldErrors.password) {
                          setFieldErrors((prev) => ({ ...prev, password: undefined }));
                        }
                      }}
                      placeholder={mode === 'register' ? '8 caractères minimum' : 'Ton mot de passe'}
                      className="h-11 pl-10 pr-11 rounded-xl bg-white border-[#D8D4CC] text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-[#6E6B65] hover:text-[#141413] hover:bg-[#F1EFEA] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218]"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {fieldErrors.password && (
                    <p
                      id="auth-password-error"
                      className="flex items-center gap-1.5 text-xs font-medium text-[#D9383A]"
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fieldErrors.password}</span>
                    </p>
                  )}

                  {mode === 'register' && (
                    <div id="auth-password-strength" className="pt-1 space-y-2">
                      <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
                        <div
                          className={`h-1 rounded-full transition-colors ${
                            passwordMetrics.score === 0
                              ? 'bg-[#E8E5DE]'
                              : passwordMetrics.score === 1
                                ? 'bg-[#D9383A]'
                                : passwordMetrics.score === 2
                                  ? 'bg-[#FF5218]'
                                  : 'bg-[#1D9A56]'
                          }`}
                        />
                        <div
                          className={`h-1 rounded-full transition-colors ${
                            passwordMetrics.score >= 2
                              ? passwordMetrics.score === 3
                                ? 'bg-[#1D9A56]'
                                : 'bg-[#FF5218]'
                              : 'bg-[#E8E5DE]'
                          }`}
                        />
                        <div
                          className={`h-1 rounded-full transition-colors ${
                            passwordMetrics.score === 3 ? 'bg-[#1D9A56]' : 'bg-[#E8E5DE]'
                          }`}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            passwordMetrics.score === 3
                              ? 'text-[#1D9A56]'
                              : passwordMetrics.score === 1
                                ? 'text-[#D9383A]'
                                : 'text-[#5C5953]'
                          }`}
                        >
                          {passwordMetrics.score === 3 ? (
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          ) : passwordMetrics.score === 2 ? (
                            <Check className="w-3.5 h-3.5 shrink-0 text-[#1D9A56]" />
                          ) : passwordMetrics.score === 1 ? (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          ) : null}
                          <span>{passwordMetrics.label}</span>
                        </span>

                        <span className="text-[#6E6B65] tabular-nums">
                          {password.length}/8+ caractères
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* REGISTER STEP 2: Goal + Academic UNCHK + Terms */}
            {mode === 'register' && registerStep === 2 && (
              <div className="space-y-5">
                {/* Summary bar of Step 1 */}
                <div className="flex items-center justify-between gap-3 rounded-xl bg-white border border-[#E8E5DE] px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-[#141413] text-white text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                      {previewInitials}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#141413] truncate">{name.trim()}</p>
                      <p className="text-[11px] text-[#6E6B65] truncate">{email.trim()}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRegisterStep(1)}
                    className="text-xs font-semibold text-[#D94312] hover:underline whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] rounded px-1"
                  >
                    Modifier
                  </button>
                </div>

                {/* Tactile Goal Cards */}
                <div className="space-y-2">
                  <span id="goal-label" className="block text-xs font-semibold text-[#141413]">
                    Mon objectif principal
                  </span>
                  <div
                    role="radiogroup"
                    aria-labelledby="goal-label"
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                  >
                    {GOAL_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const selected = goal === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => {
                            setGoal(opt.value);
                            if (opt.value === 'Réussir mes examens UNCHK') {
                              setIsStudent(true);
                            }
                          }}
                          className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] ${
                            selected
                              ? 'bg-[#FFEFE8] border-[#FF5218] text-[#141413]'
                              : 'bg-white border-[#E8E5DE] text-[#141413] hover:border-[#D8D4CC]'
                          }`}
                        >
                          <span
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                              selected
                                ? 'bg-[#FF5218] text-white'
                                : 'bg-[#F1EFEA] text-[#5C5953]'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-xs font-bold leading-snug">
                              {opt.shortLabel}
                            </span>
                            <span className="block text-[11px] text-[#6E6B65] mt-0.5 leading-snug">
                              {opt.description}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Student Toggle & Academic Fields */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs font-semibold text-[#141413]">
                      Tu es étudiant ?
                    </span>
                    <Tabs
                      value={isStudent ? 'yes' : 'no'}
                      onValueChange={(v) => {
                        if (v === 'yes' || v === 'no') {
                          setIsStudent(v === 'yes');
                        }
                      }}
                    >
                      <TabsList className="grid grid-cols-2 !h-9 w-[156px] rounded-xl bg-[#EFECE6] p-1">
                        <TabsTrigger
                          value="yes"
                          className="rounded-lg text-xs font-bold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
                        >
                          Oui
                        </TabsTrigger>
                        <TabsTrigger
                          value="no"
                          className="rounded-lg text-xs font-bold text-[#6E6B65] data-active:bg-white data-active:text-[#141413] data-active:shadow-xs cursor-pointer"
                        >
                          Non
                        </TabsTrigger>
                      </TabsList>
                    </Tabs>
                  </div>

                  {isStudent && (
                    <div className="rounded-2xl bg-white border border-[#E8E5DE] p-4 space-y-3">
                      <div className="space-y-1">
                        <Label htmlFor="reg-univ" className="text-[11px] font-semibold text-[#5C5953]">
                          Université / établissement
                        </Label>
                        <Select
                          value={university}
                          onValueChange={(v) => {
                            if (v !== null) setUniversity(v);
                          }}
                        >
                          <SelectTrigger
                            id="reg-univ"
                            className="w-full !h-10 px-3 rounded-xl bg-[#FAF8F5] border-[#D8D4CC] text-xs font-medium"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {UNIVERSITIES.map((u) => (
                              <SelectItem key={u} value={u}>
                                {u}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="reg-filiere" className="text-[11px] font-semibold text-[#5C5953]">
                          Filière
                        </Label>
                        <Select
                          value={filiere}
                          onValueChange={(v) => {
                            if (v !== null) setFiliere(v);
                          }}
                        >
                          <SelectTrigger
                            id="reg-filiere"
                            className="w-full !h-10 px-3 rounded-xl bg-[#FAF8F5] border-[#D8D4CC] text-xs font-medium"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {availableFilieres.map((f) => (
                              <SelectItem key={f} value={f}>
                                {f}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label htmlFor="reg-niveau" className="text-[11px] font-semibold text-[#5C5953]">
                            Niveau
                          </Label>
                          <Select
                            value={level}
                            onValueChange={(v) => {
                              if (v === 'L1' || v === 'L2' || v === 'L3') {
                                setLevel(v);
                                setSemester(SEMESTERS_BY_LEVEL[v][0]);
                              }
                            }}
                          >
                            <SelectTrigger
                              id="reg-niveau"
                              className="w-full !h-10 px-3 rounded-xl bg-[#FAF8F5] border-[#D8D4CC] text-xs font-medium"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="L1">Licence 1 (L1)</SelectItem>
                              <SelectItem value="L2">Licence 2 (L2)</SelectItem>
                              <SelectItem value="L3">Licence 3 (L3)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1">
                          <Label htmlFor="reg-semestre" className="text-[11px] font-semibold text-[#5C5953]">
                            Semestre
                          </Label>
                          <Select
                            value={semester}
                            onValueChange={(v) => {
                              if (
                                v === 'S1' ||
                                v === 'S2' ||
                                v === 'S3' ||
                                v === 'S4' ||
                                v === 'S5'
                              ) {
                                setSemester(v);
                              }
                            }}
                          >
                            <SelectTrigger
                              id="reg-semestre"
                              className="w-full !h-10 px-3 rounded-xl bg-[#FAF8F5] border-[#D8D4CC] text-xs font-medium"
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {SEMESTERS_BY_LEVEL[level].map((s) => (
                                <SelectItem key={s} value={s}>
                                  Semestre {s.slice(1)} ({s})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <p className="text-[11px] text-[#6E6B65]">
                        Tu pourras modifier ton semestre ou ta filière à tout moment depuis ton profil.
                      </p>
                    </div>
                  )}
                </div>

                {/* Terms & Privacy Checkbox */}
                <div className="space-y-1.5">
                  <div className="flex items-start gap-2.5 text-xs text-[#5C5953]">
                    <Checkbox
                      id="auth-terms"
                      checked={acceptTerms}
                      aria-invalid={Boolean(fieldErrors.terms)}
                      onCheckedChange={(checked) => {
                        const next = Boolean(checked);
                        setAcceptTerms(next);
                        if (next && fieldErrors.terms) {
                          setFieldErrors((prev) => ({ ...prev, terms: undefined }));
                        }
                      }}
                      className="mt-0.5 cursor-pointer"
                    />
                    <Label
                      htmlFor="auth-terms"
                      className="text-xs font-normal text-[#5C5953] leading-relaxed cursor-pointer block"
                    >
                      J&apos;accepte les{' '}
                      <Link href="/cgu" className="text-[#D94312] font-medium underline underline-offset-2">
                        conditions d&apos;utilisation
                      </Link>{' '}
                      et la{' '}
                      <Link
                        href="/confidentialite"
                        className="text-[#D94312] font-medium underline underline-offset-2"
                      >
                        politique de confidentialité
                      </Link>
                      .
                    </Label>
                  </div>
                  {fieldErrors.terms && (
                    <p className="flex items-center gap-1.5 text-xs font-medium text-[#D9383A]">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fieldErrors.terms}</span>
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Global Server / OAuth Error */}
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
                    className="inline-block underline text-[#141413] hover:text-[#FF5218] pl-6"
                  >
                    Ouvrir la fenêtre Google directement →
                  </a>
                )}
              </div>
            )}

            {/* Submit / Navigation Buttons */}
            {mode === 'register' && registerStep === 1 ? (
              <Button
                type="submit"
                disabled={anyBusy}
                className="w-full h-12 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <span>Continuer vers mon parcours</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            ) : mode === 'register' && registerStep === 2 ? (
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={anyBusy}
                  onClick={() => setRegisterStep(1)}
                  className="h-12 px-4 rounded-xl bg-white border-[#D8D4CC] hover:border-[#141413] hover:bg-white text-xs font-bold text-[#141413] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Retour</span>
                </Button>
                <Button
                  type="submit"
                  disabled={anyBusy}
                  className="flex-1 h-12 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer whitespace-nowrap"
                >
                  {submitting ? 'Création du compte…' : 'Créer mon compte gratuit'}
                </Button>
              </div>
            ) : (
              <Button
                type="submit"
                disabled={anyBusy}
                className="w-full h-12 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer whitespace-nowrap"
              >
                {submitting ? 'Connexion en cours…' : 'Se connecter'}
              </Button>
            )}
          </form>

          {/* Quick Demo Access */}
          <div className="pt-4 border-t border-[#E8E5DE] space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6E6B65]">
              Accès rapide démonstration
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={anyBusy}
                onClick={() => handleDemoLogin('learner')}
                className="h-10 rounded-xl bg-white border-[#D8D4CC] hover:border-[#141413] hover:bg-white text-xs font-semibold text-[#141413] cursor-pointer whitespace-nowrap"
              >
                {demoLoadingRole === 'learner' ? 'Connexion Aminata…' : 'Accès rapide · Aminata'}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={anyBusy}
                onClick={() => router.push('/admin')}
                className="h-10 rounded-xl bg-white border-[#D8D4CC] hover:border-[#141413] hover:bg-white text-xs font-semibold text-[#141413] cursor-pointer whitespace-nowrap"
              >
                Espace Admin (/admin)
              </Button>
            </div>
          </div>
        </div>

        {/* Bottom mobile-safe spacer */}
        <div className="pt-6 lg:hidden text-center text-xs text-[#6E6B65]">
          HTML · JS · React · Flutter · Renforcement UNCHK
        </div>
      </main>
    </div>
  );
}
