'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { ConvexError } from 'convex/values';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Menu,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { SidebarNav } from '@/components/layout/SidebarNav';
import { SidebarAccountMenu } from '@/components/layout/SidebarAccountMenu';
import { useAppState } from '@/components/providers/AppProvider';
import { authClient } from '@/lib/auth-client';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { isAdminRole, isStaffRole } from '@/lib/core/rbac';
import { ADMIN_ACCOUNT_LINKS, ADMIN_NAV_ENTRIES } from '@/lib/navigation/admin-nav';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';

const ADMIN_SIDEBAR_STORAGE_KEY = 'learnity:admin-sidebar-collapsed';

function subscribeAdminCollapsed(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener('learnity-admin-sidebar-change', callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener('learnity-admin-sidebar-change', callback);
  };
}

function getAdminCollapsedSnapshot() {
  try {
    return window.localStorage.getItem(ADMIN_SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function extractAdminAuthErrorMessage(err: unknown): string {
  if (err instanceof ConvexError) {
    const data = err.data;
    if (typeof data === 'string' && data.trim()) return data;
    if (data && typeof data === 'object' && 'message' in data) {
      const msg = (data as { message?: unknown }).message;
      if (typeof msg === 'string' && msg.trim()) return msg;
    }
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return 'Authentification administrateur impossible.';
}

export function AdminShell({
  children,
  activeTab,
}: {
  children: React.ReactNode;
  activeTab?: string;
}) {
  const convexAuth = isConvexAuthConfigured();
  if (convexAuth) {
    return (
      <AdminShellConvex activeTab={activeTab}>
        {children}
      </AdminShellConvex>
    );
  }
  return (
    <AdminShellInner
      activeTab={activeTab}
      convexAuth={false}
      isConvexAuthenticated={false}
      hasRealSuperAdmin={undefined}
      bootstrapSuperAdmin={null}
    >
      {children}
    </AdminShellInner>
  );
}

function AdminShellConvex({
  children,
  activeTab,
}: {
  children: React.ReactNode;
  activeTab?: string;
}) {
  const { isAuthenticated: isConvexAuthenticated } = useConvexAuth();
  const hasRealSuperAdmin = useQuery(api.users.hasRealSuperAdmin, {});
  const bootstrapSuperAdmin = useMutation(api.users.bootstrapSuperAdmin);

  return (
    <AdminShellInner
      activeTab={activeTab}
      convexAuth={true}
      isConvexAuthenticated={isConvexAuthenticated}
      hasRealSuperAdmin={hasRealSuperAdmin}
      bootstrapSuperAdmin={bootstrapSuperAdmin}
    >
      {children}
    </AdminShellInner>
  );
}

function AdminShellInner({
  children,
  activeTab,
  convexAuth,
  isConvexAuthenticated,
  hasRealSuperAdmin,
  bootstrapSuperAdmin,
}: {
  children: React.ReactNode;
  activeTab?: string;
  convexAuth: boolean;
  isConvexAuthenticated: boolean;
  hasRealSuperAdmin: boolean | undefined;
  bootstrapSuperAdmin:
    | ((args: { passcode?: string; name?: string }) => Promise<unknown>)
    | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, loading, refreshState, setStateDirect } = useAppState();
  const isConvexAuthRef = useRef(isConvexAuthenticated);

  useEffect(() => {
    isConvexAuthRef.current = isConvexAuthenticated;
  }, [isConvexAuthenticated]);

  const [adminMode, setAdminMode] = useState<'login' | 'setup'>('login');
  const [adminName, setAdminName] = useState('Super Administrateur');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const collapsed = useSyncExternalStore(
    subscribeAdminCollapsed,
    getAdminCollapsedSnapshot,
    () => false
  );
  const [loggingOut, setLoggingOut] = useState(false);

  const toggleCollapsed = () => {
    try {
      window.localStorage.setItem(ADMIN_SIDEBAR_STORAGE_KEY, String(!collapsed));
      window.dispatchEvent(new Event('learnity-admin-sidebar-change'));
    } catch {
      // Ignore storage errors
    }
  };

  const isAdmin = isStaffRole(state?.user?.role);
  const canManageAdminOnly = isAdminRole(state?.user?.role);
  const visibleAdminNavEntries = canManageAdminOnly
    ? ADMIN_NAV_ENTRIES
    : ADMIN_NAV_ENTRIES.map((entry) =>
        entry.kind === 'group'
          ? {
              ...entry,
              items: entry.items.filter((item) => item.id !== 'quotas-ia'),
            }
          : entry
      );
  const needsSetup = convexAuth
    ? hasRealSuperAdmin === false
    : Boolean(state?.adminSetupRequired);
  const effectiveSetup = convexAuth ? (needsSetup || adminMode === 'setup') : needsSetup;

  const pendingModerationCount =
    (state?.lessonQuestions.filter((q) => q.status === 'En attente').length ?? 0) +
    (state?.allReviews.filter((r) => r.status === 'En attente').length ?? 0) +
    (state?.contactMessages?.filter((m) => m.status === 'Nouveau').length ?? 0);
  const pendingPaymentsCount = (state?.payments ?? []).filter((p) => p.status === 'pending').length;
  const totalAlertCount = pendingModerationCount + pendingPaymentsCount;

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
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
    } finally {
      setLoggingOut(false);
    }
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

        // Wait for ConvexBetterAuthProvider to sync the Better Auth JWT to Convex
        // before calling bootstrapSuperAdmin, avoiding premature UNAUTHENTICATED errors.
        const waitForConvexAuth = async (timeoutMs = 8000): Promise<boolean> => {
          const deadline = Date.now() + timeoutMs;
          while (!isConvexAuthRef.current && Date.now() < deadline) {
            await new Promise((r) => setTimeout(r, 100));
          }
          return isConvexAuthRef.current;
        };

        const synced = await waitForConvexAuth();
        if (!synced) {
          const msg =
            'Session authentifiée, mais la synchronisation Convex a expiré. Vérifie BETTER_AUTH_SECRET et SITE_URL côté Convex puis réessaie.';
          setAuthError(msg);
          toast.error(msg);
          return;
        }

        if (bootstrapSuperAdmin) {
          try {
            await bootstrapSuperAdmin({
              passcode: passcode.trim() || undefined,
              name: adminName.trim() || undefined,
            });
          } catch (err) {
            const msg = extractAdminAuthErrorMessage(err);
            setAuthError(msg);
            toast.error(msg);
            return;
          }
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

  const adminBadges = {
    moderation: pendingModerationCount,
    payments: pendingPaymentsCount,
  };

  const renderSidebarFooter = (isCompact = false, onNavigate?: () => void) => {
    const adminUser = state?.user;
    const triggerContent =
      isAdmin && adminUser ? (
        <>
          <Avatar className="w-7 h-7 shrink-0">
            {adminUser.avatarUrl && (
              <AvatarImage
                src={adminUser.avatarUrl}
                alt={adminUser.name}
                referrerPolicy="no-referrer"
              />
            )}
            <AvatarFallback
              style={{ backgroundColor: adminUser.avatarColor || '#FF5218' }}
              className="text-white text-[10px] font-extrabold"
            >
              {adminUser.initials}
            </AvatarFallback>
          </Avatar>
          {!isCompact && (
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white truncate leading-tight">
                {adminUser.name}
              </p>
              <p className="text-[10px] font-semibold text-[#FF8C66] truncate">
                {adminUser.role}
              </p>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="w-7 h-7 rounded-full bg-[#2A2825] text-[#B5B0A8] flex items-center justify-center shrink-0">
            <UserIcon className="w-3.5 h-3.5" />
          </div>
          {!isCompact && (
            <span className="text-xs font-bold text-white truncate">Menu admin</span>
          )}
        </>
      );

    return (
      <SidebarAccountMenu
        surface="dark"
        collapsed={isCompact}
        triggerContent={triggerContent}
        triggerAriaLabel="Ouvrir le menu du compte administrateur"
        triggerTitle={
          isAdmin && adminUser ? `${adminUser.name} · ${adminUser.role}` : 'Menu administrateur'
        }
        links={ADMIN_ACCOUNT_LINKS}
        onNavigate={onNavigate}
        showThemeToggle
        onLogout={isAdmin ? () => void handleLogout() : undefined}
        loggingOut={loggingOut}
      />
    );
  };

  return (
    <div className="min-h-screen bg-background flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-[#141413] text-white px-4 py-3 flex items-center justify-between border-b border-[#262522]">
        <BrandLogo theme="dark" badge="ADMIN" href="/admin" />
        <div className="flex items-center gap-2">
          <ThemeToggle surface="dark" />
          <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
          <SheetTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Ouvrir le menu d'administration"
                className="w-10 h-10 text-white hover:bg-[#262522] rounded-xl cursor-pointer relative"
              />
            }
          >
            <Menu className="w-5 h-5" />
            {totalAlertCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#FF5218] ring-2 ring-[#141413]" />
            )}
          </SheetTrigger>
          <SheetContent
            side="left"
            className="w-[86vw] max-w-[276px] h-[100dvh] overflow-hidden p-5 bg-[#141413] border-r border-[#262522] text-white flex flex-col justify-between"
          >
            <div className="flex flex-col min-h-0 flex-1 space-y-5">
              <SheetTitle className="sr-only">Navigation administration</SheetTitle>
              <div className="px-1 pt-1 shrink-0">
                <BrandLogo theme="dark" badge="ADMIN" href="/admin" />
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar pr-1">
                <SidebarNav
                  entries={visibleAdminNavEntries}
                  pathname={pathname}
                  activeTab={activeTab}
                  badges={adminBadges}
                  surface="dark"
                  onNavigate={() => setMobileNavOpen(false)}
                  ariaLabel="Administration mobile"
                />
              </div>
            </div>
            <div className="pt-3 border-t border-[#262522] shrink-0">
              {renderSidebarFooter(false, () => setMobileNavOpen(false))}
            </div>
          </SheetContent>
        </Sheet>
        </div>
      </header>

      {/* Desktop Collapsible Dark Admin Sidebar */}
      <aside
        className={`hidden lg:flex lg:shrink-0 bg-[#141413] text-white flex-col justify-between lg:sticky lg:top-0 lg:h-[100dvh] border-r border-[#232220] transition-[width] duration-200 ease-out relative ${
          collapsed ? 'lg:w-[78px] px-2.5 py-5' : 'lg:w-[264px] p-4'
        }`}
      >
        {/* Floating Collapse Toggle */}
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? 'Déplier la navigation admin' : 'Réduire la navigation admin'}
          title={collapsed ? 'Déplier le menu' : 'Réduire le menu'}
          className="absolute -right-4 top-6 z-20 w-8 h-8 rounded-full bg-[#1E1D1B] border border-[#36332E] text-[#B5B0A8] hover:text-white hover:border-[#FF5218] shadow-sm flex items-center justify-center cursor-pointer transition-colors"
        >
          {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
        </button>

        <div className="flex flex-col min-h-0 flex-1 space-y-6">
          <div className={collapsed ? 'flex justify-center pt-1' : 'px-2 pt-1'}>
            {collapsed ? (
              <Link
                href="/admin"
                aria-label="Learnity Admin"
                className="w-9 h-9 rounded-xl bg-[#FF5218] text-white font-extrabold text-sm flex items-center justify-center shadow-xs"
              >
                L
              </Link>
            ) : (
              <BrandLogo theme="dark" badge="ADMIN" href="/admin" />
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
            <SidebarNav
              entries={visibleAdminNavEntries}
              pathname={pathname}
              activeTab={activeTab}
              badges={adminBadges}
              surface="dark"
              collapsed={collapsed}
              ariaLabel="Administration"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-[#262522]">{renderSidebarFooter(collapsed)}</div>
      </aside>

      <main className="flex-1 min-w-0">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-8 lg:px-10 py-6 sm:py-8">
          {loading ? (
            <div
              className="space-y-6 animate-pulse"
              role="status"
              aria-label="Vérification de la session administrateur"
            >
              <div className="h-8 w-56 rounded-xl bg-secondary" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-24 rounded-2xl bg-white border border-border" />
                ))}
              </div>
              <div className="h-64 rounded-2xl bg-white border border-border" />
            </div>
          ) : !isAdmin ? (
            <div className="min-h-[70vh] flex items-center justify-center">
              <div className="w-full max-w-[440px] rounded-2xl bg-white border border-border p-7 space-y-5">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#141413] text-white flex items-center justify-center shrink-0">
                    {needsSetup ? (
                      <ShieldCheck className="w-5 h-5 text-[#FF5218]" />
                    ) : (
                      <Lock className="w-5 h-5 text-[#FF5218]" />
                    )}
                  </div>
                  <div>
                    <h1 className="text-lg font-extrabold text-foreground">
                      {effectiveSetup
                        ? 'Créer le compte SuperAdmin'
                        : 'Connexion SuperAdmin'}
                    </h1>
                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                      {effectiveSetup
                        ? 'Aucun compte SuperAdmin actif n’est encore configuré. Crée ton accès e-mail + mot de passe pour administrer la base Convex.'
                        : 'Connecte-toi directement avec ton e-mail et ton mot de passe SuperAdmin.'}
                    </p>
                  </div>
                </div>

                {convexAuth && hasRealSuperAdmin !== false && (
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-muted">
                    <button
                      type="button"
                      onClick={() => {
                        setAdminMode('login');
                        setAuthError('');
                      }}
                      className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        adminMode === 'login'
                          ? 'bg-white text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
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
                          ? 'bg-white text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Activer un admin
                    </button>
                  </div>
                )}

                <form onSubmit={handleAdminAuth} className="space-y-4">
                  {convexAuth && effectiveSetup && (
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-name" className="text-xs font-semibold text-foreground">
                        Nom complet
                      </Label>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                        <Input
                          id="admin-name"
                          type="text"
                          required
                          value={adminName}
                          onChange={(e) => setAdminName(e.target.value)}
                          placeholder="Super Administrateur"
                          className="h-11 pl-9 rounded-xl bg-background border-input text-sm"
                        />
                      </div>
                    </div>
                  )}

                  {convexAuth && (
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-email" className="text-xs font-semibold text-foreground">
                        E-mail administrateur
                      </Label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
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
                          className="h-11 pl-9 rounded-xl bg-background border-input text-sm"
                        />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="admin-passcode" className="text-xs font-semibold text-foreground">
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
                        className="h-11 pr-10 rounded-xl bg-background border-input text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        aria-label={showPassword ? 'Masquer' : 'Afficher'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {effectiveSetup && (
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-passcode-confirm" className="text-xs font-semibold text-foreground">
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
                        className="h-11 rounded-xl bg-background border-input text-sm"
                      />
                    </div>
                  )}

                  {convexAuth && adminMode === 'setup' && hasRealSuperAdmin === true && (
                    <div className="space-y-1.5">
                      <Label htmlFor="admin-secret-code" className="text-xs font-semibold text-foreground">
                        Code d&apos;accès serveur (ADMIN_ACCESS_PASSCODE)
                      </Label>
                      <Input
                        id="admin-secret-code"
                        type="password"
                        value={passcode}
                        onChange={(e) => setPasscode(e.target.value)}
                        placeholder="Requis si un SuperAdmin existe déjà"
                        className="h-11 rounded-xl bg-background border-input text-sm"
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
