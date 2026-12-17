'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useMutation, useQuery } from 'convex/react';
import { AlertCircle, Eye, EyeOff, Lock, LogOut, Mail, ShieldCheck, User as UserIcon } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { useAppState } from '@/components/providers/AppProvider';
import { authClient } from '@/lib/auth-client';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { isStaffRole } from '@/lib/core/rbac';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';

const ADMIN_LINKS = [
  { href: '/admin', label: 'Indicateurs' },
  { href: '/admin/formations', label: 'Formations' },
  { href: '/admin/renforcement', label: 'Renforcement' },
  { href: '/admin/gestion?tab=quiz', label: 'Quiz et questions', matchTab: 'quiz' },
  { href: '/admin/gestion?tab=categories', label: 'Catégories', matchTab: 'categories' },
  { href: '/admin/gestion?tab=apprenants', label: 'Apprenants', matchTab: 'apprenants' },
  { href: '/admin/gestion?tab=offres', label: 'Offres', matchTab: 'offres' },
  { href: '/admin/gestion?tab=paiements', label: 'Paiements', matchTab: 'paiements' },
  { href: '/admin/gestion?tab=moderation', label: 'Modération', matchTab: 'moderation', badge: true },
];

export function AdminShell({
  children,
  activeTab,
}: {
  children: React.ReactNode;
  activeTab?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, loading, refreshState, setStateDirect } = useAppState();
  const convexAuth = isConvexAuthConfigured();

  const hasRealSuperAdmin = useQuery(
    api.users.hasRealSuperAdmin,
    convexAuth ? {} : 'skip'
  );
  const bootstrapSuperAdmin = useMutation(api.users.bootstrapSuperAdmin);

  const [adminMode, setAdminMode] = useState<'login' | 'setup'>('login');
  const [adminName, setAdminName] = useState('Super Administrateur');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isAdmin = isStaffRole(state?.user?.role);
  const needsSetup = convexAuth
    ? hasRealSuperAdmin === false
    : Boolean(state?.adminSetupRequired);
  const effectiveSetup = convexAuth ? (needsSetup || adminMode === 'setup') : needsSetup;

  const pendingModerationCount =
    (state?.lessonQuestions.filter((q) => q.status === 'En attente').length ?? 0) +
    (state?.allReviews.filter((r) => r.status === 'En attente').length ?? 0);

  const handleLogout = async () => {
    if (convexAuth) {
      await authClient.signOut().catch(() => null);
    }
    const res = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    }).catch(() => null);
    if (res?.ok) {
      const data = await res.json().catch(() => null);
      if (data) setStateDirect(data);
    }
    toast.success('Déconnexion administrateur effectuée.');
    router.push('/');
    router.refresh();
  };

  const handleAdminAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    if (convexAuth) {
      const trimmedEmail = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        setAuthError('Indique une adresse e-mail administrateur valide.');
        return;
      }
      if (password.length < 8) {
        setAuthError('Le mot de passe doit contenir au moins 8 caractères.');
        return;
      }
      if (effectiveSetup && password !== confirmPassword) {
        setAuthError('Les deux mots de passe ne correspondent pas.');
        return;
      }

      setSubmitting(true);
      try {
        if (effectiveSetup) {
          const signUpRes = await authClient.signUp.email({
            email: trimmedEmail,
            password,
            name: adminName.trim() || 'Super Administrateur',
          });
          if (signUpRes.error) {
            // If account already exists, try signing in directly
            const signInRes = await authClient.signIn.email({
              email: trimmedEmail,
              password,
            });
            if (signInRes.error) {
              const msg = signInRes.error.message ?? signUpRes.error.message ?? 'Connexion SuperAdmin impossible.';
              setAuthError(msg);
              toast.error(msg);
              return;
            }
          }
        } else {
          const signInRes = await authClient.signIn.email({
            email: trimmedEmail,
            password,
          });
          if (signInRes.error) {
            const msg = signInRes.error.message ?? 'E-mail ou mot de passe incorrect.';
            setAuthError(msg);
            toast.error(msg);
            return;
          }
        }

        // Wait briefly for Convex JWT propagation, then promote/verify SuperAdmin in Convex
        let promoted = false;
        let lastErr = '';
        for (let attempt = 0; attempt < 5; attempt++) {
          try {
            await bootstrapSuperAdmin({
              passcode: passcode.trim() || undefined,
              name: adminName.trim() || undefined,
            });
            promoted = true;
            break;
          } catch (err) {
            lastErr = err instanceof Error ? err.message : String(err);
            if (lastErr.includes('FORBIDDEN') || lastErr.includes('existe déjà')) {
              break;
            }
            if (attempt < 4) {
              await new Promise((r) => setTimeout(r, 350));
            }
          }
        }

        if (!promoted && lastErr) {
          setAuthError(lastErr);
          toast.error(lastErr);
          return;
        }

        await refreshState();
        setPassword('');
        setConfirmPassword('');
        setPasscode('');
        toast.success('Connecté à l’espace SuperAdmin.');
        router.refresh();
      } catch {
        setAuthError('Impossible de joindre le serveur d’authentification.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (needsSetup) {
      if (password.length < 8) {
        setAuthError('Choisis un mot de passe d’au moins 8 caractères.');
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('Les deux mots de passe ne correspondent pas.');
        return;
      }
    } else if (!password) {
      setAuthError('Indique le mot de passe administrateur.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: needsSetup ? 'admin_claim' : 'admin_unlock',
          password,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || 'Authentification administrateur impossible.';
        setAuthError(msg);
        toast.error(msg);
      } else {
        setStateDirect(data);
        setPassword('');
        setConfirmPassword('');
        toast.success(
          needsSetup
            ? 'Accès administrateur configuré et déverrouillé.'
            : 'Espace administrateur déverrouillé.'
        );
      }
    } catch {
      setAuthError('Impossible de joindre le serveur.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col md:flex-row">
      {/* Dark Admin Sidebar */}
      <aside className="md:w-[228px] md:shrink-0 bg-[#141413] text-white p-5 flex flex-col justify-between md:sticky md:top-0 md:h-screen">
        <div className="space-y-7">
          <div className="px-1 pt-1">
            <BrandLogo theme="dark" badge="ADMIN" href="/admin" />
          </div>

          <nav className="flex md:flex-col gap-1 overflow-x-auto md:overflow-visible" aria-label="Administration">
            {ADMIN_LINKS.map((link) => {
              const isCurrent = link.matchTab
                ? pathname.startsWith('/admin/gestion') && activeTab === link.matchTab
                : link.href === '/admin'
                  ? pathname === '/admin'
                  : link.href === '/admin/formations' &&
                      (pathname.startsWith('/admin/formations') || pathname.startsWith('/admin/cours'))
                    ? true
                    : pathname === link.href;

              return (
                <Link
                  key={link.label}
                  href={link.href}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                    isCurrent
                      ? 'bg-[#262522] text-white font-semibold'
                      : 'text-[#A6A199] hover:text-white hover:bg-[#1E1D1B]'
                  }`}
                >
                  <span>{link.label}</span>
                  {link.badge && (
                    <Badge className="ml-2 h-auto rounded bg-[#FF5218] px-1.5 py-0.5 text-[10px] font-bold text-white leading-none tabular-nums">
                      {pendingModerationCount || 0}
                    </Badge>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden md:block space-y-2">
          <Separator className="mb-3 bg-[#262522]" />
          <Link
            href="/"
            className="block px-3 py-2 rounded-xl text-xs font-medium text-[#A6A199] hover:text-white hover:bg-[#1E1D1B]"
          >
            ← Retour au site public
          </Link>
          <Link
            href="/tableau-de-bord"
            className="block px-3 py-2 rounded-xl text-xs font-medium text-[#A6A199] hover:text-white hover:bg-[#1E1D1B]"
          >
            Vue apprenant
          </Link>
          {isAdmin && (
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#FF7A4D] hover:bg-[#262522] cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Déconnexion</span>
            </button>
          )}
        </div>
      </aside>

      <main className="flex-1 min-w-0">
        <div className="max-w-[1100px] mx-auto px-4 sm:px-8 py-7">
          {loading ? (
            <div className="py-16 text-center text-sm text-[#6E6B65]">
              Vérification de la session administrateur…
            </div>
          ) : !isAdmin ? (
            <div className="min-h-[70vh] flex items-center justify-center">
              <div className="w-full max-w-[440px] rounded-2xl bg-white border border-[#E8E5DE] p-7 space-y-5">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#141413] text-white flex items-center justify-center shrink-0">
                    {needsSetup ? (
                      <ShieldCheck className="w-5 h-5 text-[#FF5218]" />
                    ) : (
                      <Lock className="w-5 h-5 text-[#FF5218]" />
                    )}
                  </div>
                  <div>
                    <h1 className="text-lg font-extrabold text-[#141413]">
                      {effectiveSetup
                        ? 'Créer le compte SuperAdmin'
                        : 'Connexion SuperAdmin'}
                    </h1>
                    <p className="text-xs text-[#6E6B65] mt-1 leading-relaxed">
                      {effectiveSetup
                        ? 'Aucun compte SuperAdmin actif n’est encore configuré. Crée ton accès e-mail + mot de passe pour administrer la base Convex.'
                        : 'Connecte-toi directement avec ton e-mail et ton mot de passe SuperAdmin.'}
                    </p>
                  </div>
                </div>

                {convexAuth && hasRealSuperAdmin !== false && (
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#EFECE6]">
                    <button
                      type="button"
                      onClick={() => {
                        setAdminMode('login');
                        setAuthError('');
                      }}
                      className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        adminMode === 'login'
                          ? 'bg-white text-[#141413] shadow-xs'
                          : 'text-[#6E6B65] hover:text-[#141413]'
                      }`}
                    >
                      Se connecter
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdminMode('setup');
                        setAuthError('');
                      }}
                      className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        adminMode === 'setup'
                          ? 'bg-white text-[#141413] shadow-xs'
                          : 'text-[#6E6B65] hover:text-[#141413]'
                      }`}
                    >
                      Activer un admin
                    </button>
                  </div>
                )}

                <form onSubmit={handleAdminAuth} className="space-y-4">
                  {convexAuth && effectiveSetup && (
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-name" className="text-xs font-semibold text-[#141413]">
                        Nom complet
                      </Label>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-[#6E6B65] absolute left-3 top-1/2 -translate-y-1/2" />
                        <Input
                          id="admin-name"
                          type="text"
                          required
                          value={adminName}
                          onChange={(e) => setAdminName(e.target.value)}
                          placeholder="Super Administrateur"
                          className="h-11 pl-9 rounded-xl bg-[#FAF8F5] border-[#D8D4CC] text-sm"
                        />
                      </div>
                    </div>
                  )}

                  {convexAuth && (
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-email" className="text-xs font-semibold text-[#141413]">
                        E-mail administrateur
                      </Label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[#6E6B65] absolute left-3 top-1/2 -translate-y-1/2" />
                        <Input
                          id="admin-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => {
                            setEmail(e.target.value);
                            if (authError) setAuthError('');
                          }}
                          placeholder="admin@learnity.sn"
                          className="h-11 pl-9 rounded-xl bg-[#FAF8F5] border-[#D8D4CC] text-sm"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="admin-passcode" className="text-xs font-semibold text-[#141413]">
                      {effectiveSetup ? 'Nouveau mot de passe' : 'Mot de passe'}
                    </Label>
                    <div className="relative">
                      <Input
                        id="admin-passcode"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete={effectiveSetup ? 'new-password' : 'current-password'}
                        minLength={effectiveSetup || convexAuth ? 8 : 1}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (authError) setAuthError('');
                        }}
                        placeholder={effectiveSetup ? '8 caractères minimum' : 'Mot de passe SuperAdmin'}
                        className="h-11 pr-10 rounded-xl bg-[#FAF8F5] border-[#D8D4CC] text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        aria-label={showPassword ? 'Masquer' : 'Afficher'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-[#6E6B65] hover:text-[#141413] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {effectiveSetup && (
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-passcode-confirm" className="text-xs font-semibold text-[#141413]">
                        Confirmer le mot de passe
                      </Label>
                      <Input
                        id="admin-passcode-confirm"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          if (authError) setAuthError('');
                        }}
                        placeholder="Retape le mot de passe"
                        className="h-11 rounded-xl bg-[#FAF8F5] border-[#D8D4CC] text-sm"
                      />
                    </div>
                  )}

                  {convexAuth && adminMode === 'setup' && hasRealSuperAdmin === true && (
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-secret-code" className="text-xs font-semibold text-[#141413]">
                        Code d&apos;accès serveur (ADMIN_ACCESS_PASSCODE)
                      </Label>
                      <Input
                        id="admin-secret-code"
                        type="password"
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value)}
                        placeholder="Requis si un SuperAdmin existe déjà"
                        className="h-11 rounded-xl bg-[#FAF8F5] border-[#D8D4CC] text-sm"
                      />
                    </div>
                  )}

                  {authError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 text-xs font-semibold text-[#D9383A] bg-[#FEECEE] border border-[#F5C2C7] px-3.5 py-2.5 rounded-xl"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{authError}</span>
                    </div>
                  )}

                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-11 rounded-xl bg-[#141413] hover:bg-[#2A2926] text-white text-sm font-bold cursor-pointer"
                  >
                    {submitting
                      ? 'Connexion en cours…'
                      : effectiveSetup
                        ? 'Créer et ouvrir /admin'
                        : 'Se connecter à /admin'}
                  </Button>
                </form>
              </div>
            </div>
          ) : (
            children
          )}
        </div>
      </main>
    </div>
  );
}
