'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useMutation, useQuery } from 'convex/react';
import {
  AlertCircle,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Code2,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  FolderTree,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Newspaper,
  Search,
  ShieldAlert,
  ShieldCheck,
  Tag,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/convex/_generated/api';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { useAppState } from '@/components/providers/AppProvider';
import { authClient } from '@/lib/auth-client';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { isStaffRole } from '@/lib/core/rbac';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';

type AdminNavItem = {
  href: string;
  label: string;
  matchTab?: string;
  badge?: 'moderation' | 'payments';
  icon: React.ComponentType<{ className?: string }>;
};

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

const ADMIN_NAV_GROUPS: { title: string; items: AdminNavItem[] }[] = [
  {
    title: 'Vue d’ensemble',
    items: [
      { href: '/admin', label: 'Indicateurs', icon: LayoutDashboard },
      { href: '/admin/formations', label: 'Formations', icon: BookOpen },
      { href: '/admin/renforcement', label: 'Renforcement', icon: GraduationCap },
      { href: '/admin/pratique', label: 'Pratique & Projets', icon: Code2 },
    ],
  },
  {
    title: 'Catalogue & Contenu',
    items: [
      { href: '/admin/gestion?tab=quiz', label: 'Quiz & questions', matchTab: 'quiz', icon: HelpCircle },
      { href: '/admin/gestion?tab=categories', label: 'Catégories', matchTab: 'categories', icon: FolderTree },
      { href: '/admin/gestion?tab=offres', label: 'Offres & tarifs', matchTab: 'offres', icon: Tag },
      { href: '/admin/gestion?tab=blog', label: 'Blog', matchTab: 'blog', icon: Newspaper },
    ],
  },
  {
    title: 'Suivi & Communauté',
    items: [
      { href: '/admin/gestion?tab=apprenants', label: 'Utilisateurs', matchTab: 'apprenants', icon: Users },
      {
        href: '/admin/gestion?tab=paiements',
        label: 'Paiements',
        matchTab: 'paiements',
        badge: 'payments',
        icon: CreditCard,
      },
      {
        href: '/admin/gestion?tab=moderation',
        label: 'Modération',
        matchTab: 'moderation',
        badge: 'moderation',
        icon: ShieldAlert,
      },
      {
        href: '/admin/gestion?tab=communaute',
        label: 'Communauté',
        matchTab: 'communaute',
        icon: MessageSquare,
      },
    ],
  },
];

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
  const hasRealSuperAdmin = useQuery(api.users.hasRealSuperAdmin, {});
  const bootstrapSuperAdmin = useMutation(api.users.bootstrapSuperAdmin);

  return (
    <AdminShellInner
      activeTab={activeTab}
      convexAuth={true}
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
  hasRealSuperAdmin,
  bootstrapSuperAdmin,
}: {
  children: React.ReactNode;
  activeTab?: string;
  convexAuth: boolean;
  hasRealSuperAdmin: boolean | undefined;
  bootstrapSuperAdmin:
    | ((args: { passcode?: string; name?: string }) => Promise<unknown>)
    | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, loading, refreshState, setStateDirect } = useAppState();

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
  const [navQuery, setNavQuery] = useState('');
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

        // Wait briefly for Convex JWT propagation, then promote/verify SuperAdmin in Convex
        let promoted = false;
        let lastErr = '';
        if (bootstrapSuperAdmin) {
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

  const renderNavGroups = (isCompact = false, onNavigate?: () => void) => {
    const query = isCompact ? '' : navQuery.trim().toLowerCase();
    const visibleGroups = ADMIN_NAV_GROUPS.map((group) => ({
      ...group,
      items: query
        ? group.items.filter((item) => item.label.toLowerCase().includes(query))
        : group.items,
    })).filter((group) => group.items.length > 0);

    return (
      <div className={isCompact ? 'space-y-3' : 'space-y-5'}>
        {!isCompact && (
          <div className="relative px-1">
            <Search className="w-3.5 h-3.5 text-[#7D7870] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="text"
              value={navQuery}
              onChange={(e) => setNavQuery(e.target.value)}
              placeholder="Filtrer un module..."
              aria-label="Filtrer les modules d'administration"
              className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#1E1D1B] border-[#2C2A27] text-xs text-white placeholder:text-[#9C978F] focus-visible:border-[#FF5218]/60 focus-visible:ring-[#FF5218]/20 transition-colors"
            />
          </div>
        )}

        {!isCompact && totalAlertCount > 0 && !query && (
          <Link
            href={
              pendingModerationCount > 0
                ? '/admin/gestion?tab=moderation'
                : '/admin/gestion?tab=paiements'
            }
            onClick={onNavigate}
            className="mx-1 flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#FF5218]/12 border border-[#FF5218]/30 hover:bg-[#FF5218]/20 transition-colors"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-[#FF5218] animate-pulse shrink-0" />
              <span className="text-[11px] font-semibold text-[#FFD5C4] truncate">
                {totalAlertCount} action{totalAlertCount > 1 ? 's' : ''} en attente
              </span>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-[#FF8C66] shrink-0" />
          </Link>
        )}

        {visibleGroups.length === 0 ? (
          <p className="px-3 text-xs text-[#7D7870]">Aucun module trouvé.</p>
        ) : (
          visibleGroups.map((group, groupIdx) => (
            <div key={group.title} className="space-y-1.5">
              {!isCompact ? (
                <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#7D7870]">
                  {group.title}
                </p>
              ) : groupIdx > 0 ? (
                <Separator className="mx-auto w-7 bg-[#262522] mb-2" />
              ) : null}
              <div className="space-y-0.5">
                {group.items.map((link) => {
                  const Icon = link.icon;
                  const isCurrent = link.matchTab
                    ? pathname.startsWith('/admin/gestion') && activeTab === link.matchTab
                    : link.href === '/admin'
                      ? pathname === '/admin'
                      : link.href === '/admin/formations' &&
                          (pathname.startsWith('/admin/formations') ||
                            pathname.startsWith('/admin/cours'))
                        ? true
                        : link.href === '/admin/pratique' &&
                            pathname.startsWith('/admin/pratique')
                          ? true
                          : pathname === link.href;
                  const badgeCount =
                    link.badge === 'moderation'
                      ? pendingModerationCount
                      : link.badge === 'payments'
                        ? pendingPaymentsCount
                        : 0;

                  return (
                    <Link
                      key={link.label}
                      href={link.href}
                      onClick={onNavigate}
                      aria-current={isCurrent ? 'page' : undefined}
                      title={isCompact ? link.label : undefined}
                      className={`group relative flex items-center rounded-xl text-[13px] transition-all duration-150 ${
                        isCompact
                          ? 'justify-center h-9 w-9 mx-auto'
                          : 'justify-between px-3 py-2'
                      } ${
                        isCurrent
                          ? 'bg-[#262420] text-white font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                          : 'text-[#B5B0A8] font-medium hover:text-white hover:bg-[#1E1D1B]'
                      }`}
                    >
                      {isCurrent && !isCompact && (
                        <span
                          className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-full bg-[#FF5218]"
                          aria-hidden="true"
                        />
                      )}
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                            isCurrent
                              ? 'text-[#FF6D3D]'
                              : 'text-[#8C877E] group-hover:text-[#E5E0D7] group-hover:scale-105'
                          }`}
                        />
                        {!isCompact && <span className="truncate">{link.label}</span>}
                      </span>
                      {!isCompact && link.badge === 'moderation' && badgeCount > 0 && (
                        <Badge className="ml-2 h-5 min-w-5 px-1.5 rounded-full bg-[#FF5218] text-[10px] font-bold text-white leading-none tabular-nums flex items-center justify-center">
                          {badgeCount}
                        </Badge>
                      )}
                      {!isCompact && link.badge === 'payments' && badgeCount > 0 && (
                        <Badge className="ml-2 h-5 min-w-5 px-1.5 rounded-full bg-[#F59E0B] text-[10px] font-bold text-[#141413] leading-none tabular-nums flex items-center justify-center">
                          {badgeCount}
                        </Badge>
                      )}
                      {isCompact && badgeCount > 0 && (
                        <span
                          className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ring-2 ring-[#141413] ${
                            link.badge === 'moderation' ? 'bg-[#FF5218]' : 'bg-[#F59E0B]'
                          }`}
                        />
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    );
  };

  const renderSidebarFooter = (isCompact = false, onNavigate?: () => void) => {
    const adminUser = state?.user;
    return (
      <div className="space-y-2">
        <Separator className="mb-2.5 bg-[#262522]" />
        {isAdmin && adminUser && (
          <div
            className={`flex items-center rounded-xl bg-[#1D1C19] border border-[#2C2A27] ${
              isCompact ? 'justify-center p-1.5 w-10 h-10 mx-auto' : 'gap-2.5 p-2.5'
            }`}
            title={isCompact ? `${adminUser.name} · ${adminUser.role}` : undefined}
          >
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
          </div>
        )}

        <div className="space-y-0.5">
          <ThemeToggle
            variant={isCompact ? 'icon' : 'row'}
            surface="dark"
            className={isCompact ? 'mx-auto border-transparent bg-transparent' : ''}
          />
          <Link
            href="/"
            onClick={onNavigate}
            title={isCompact ? 'Site public' : undefined}
            className={`flex items-center rounded-xl text-xs font-medium text-[#A6A199] hover:text-white hover:bg-[#1E1D1B] transition-colors ${
              isCompact ? 'justify-center h-9 w-9 mx-auto' : 'justify-between px-3 py-1.5'
            }`}
          >
            {!isCompact && <span>Site public</span>}
            <ExternalLink className="w-3.5 h-3.5 opacity-70" />
          </Link>
          <Link
            href="/tableau-de-bord"
            onClick={onNavigate}
            title={isCompact ? 'Vue apprenant' : undefined}
            className={`flex items-center rounded-xl text-xs font-medium text-[#A6A199] hover:text-white hover:bg-[#1E1D1B] transition-colors ${
              isCompact ? 'justify-center h-9 w-9 mx-auto' : 'justify-between px-3 py-1.5'
            }`}
          >
            {!isCompact && <span>Vue apprenant</span>}
            <GraduationCap className="w-3.5 h-3.5 opacity-70" />
          </Link>
          {isAdmin && (
            <button
              type="button"
              disabled={loggingOut}
              aria-busy={loggingOut || undefined}
              onClick={() => {
                onNavigate?.();
                void handleLogout();
              }}
              title={isCompact ? 'Déconnexion' : undefined}
              className={`w-full flex items-center rounded-xl text-xs font-semibold text-[#FF8C66] hover:bg-[#2A2825] cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-wait ${
                isCompact ? 'justify-center h-9 w-9 mx-auto' : 'gap-2 px-3 py-1.5'
              }`}
            >
              {loggingOut ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LogOut className="w-3.5 h-3.5" />
              )}
              {!isCompact && <span>{loggingOut ? 'Déconnexion...' : 'Déconnexion'}</span>}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col lg:flex-row">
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
                size="icon-sm"
                aria-label="Ouvrir le menu d'administration"
                className="text-white hover:bg-[#262522] rounded-xl cursor-pointer relative"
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
              <nav aria-label="Administration mobile" className="flex-1 min-h-0 overflow-y-auto no-scrollbar pr-1">
                {renderNavGroups(false, () => setMobileNavOpen(false))}
              </nav>
            </div>
            <div className="pt-2 shrink-0">{renderSidebarFooter(false, () => setMobileNavOpen(false))}</div>
          </SheetContent>
        </Sheet>
        </div>
      </header>

      {/* Desktop Collapsible Dark Admin Sidebar */}
      <aside
        className={`hidden lg:flex lg:shrink-0 bg-[#141413] text-white flex-col justify-between lg:sticky lg:top-0 lg:h-screen border-r border-[#232220] transition-[width] duration-200 ease-out relative ${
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

          <nav
            aria-label="Administration"
            className="flex-1 overflow-y-auto no-scrollbar"
          >
            {renderNavGroups(collapsed)}
          </nav>
        </div>

        <div className="pt-3">{renderSidebarFooter(collapsed)}</div>
      </aside>

      <main className="flex-1 min-w-0">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-8 lg:px-10 py-6 sm:py-8">
          {loading ? (
            <div
              className="space-y-6 animate-pulse"
              role="status"
              aria-label="Vérification de la session administrateur"
            >
              <div className="h-8 w-56 rounded-xl bg-[#E8E5DE]" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-24 rounded-2xl bg-white border border-[#E8E5DE]" />
                ))}
              </div>
              <div className="h-64 rounded-2xl bg-white border border-[#E8E5DE]" />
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
