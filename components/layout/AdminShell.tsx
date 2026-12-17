'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertCircle, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { useAppState } from '@/components/providers/AppProvider';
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
  const { state, loading, setStateDirect } = useAppState();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isAdmin = isStaffRole(state?.user?.role);
  const needsSetup = Boolean(state?.adminSetupRequired);

  const pendingModerationCount =
    (state?.lessonQuestions.filter((q) => q.status === 'En attente').length ?? 0) +
    (state?.allReviews.filter((r) => r.status === 'En attente').length ?? 0);

  const handleAdminAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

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
                      {needsSetup
                        ? 'Configurer l’accès administrateur'
                        : 'Accès administrateur protégé'}
                    </h1>
                    <p className="text-xs text-[#6E6B65] mt-1 leading-relaxed">
                      {needsSetup
                        ? 'Aucun mot de passe administrateur n’est encore défini. Choisis un mot de passe (8 caractères min.) pour revendiquer et sécuriser cet espace.'
                        : 'Saisis le mot de passe administrateur (ou le secret ADMIN_ACCESS_PASSCODE) pour accéder au studio et aux paiements.'}
                    </p>
                  </div>
                </div>

                <form onSubmit={handleAdminAuth} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="admin-passcode" className="text-xs font-semibold text-[#141413]">
                      {needsSetup ? 'Nouveau mot de passe admin' : 'Mot de passe administrateur'}
                    </Label>
                    <div className="relative">
                      <Input
                        id="admin-passcode"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={needsSetup ? 8 : 1}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (authError) setAuthError('');
                        }}
                        placeholder={needsSetup ? '8 caractères minimum' : 'Mot de passe admin'}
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

                  {needsSetup && (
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
                      ? 'Vérification…'
                      : needsSetup
                        ? 'Activer et ouvrir /admin'
                        : 'Déverrouiller /admin'}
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
