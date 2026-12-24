'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  Compass,
  CreditCard,
  Flame,
  FolderGit2,
  GraduationCap,
  Home,
  LayoutGrid,
  Loader2,
  LogOut,
  Menu,
  Sparkles,
  Trophy,
  User as UserIcon,
  Users,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { NotificationsBell } from '@/components/shared/NotificationsBell';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { useAppState } from '@/components/providers/AppProvider';
import { authClient } from '@/lib/auth-client';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { getContrastTextColor } from '@/lib/utils';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
};

type NavGroup = {
  title: string;
  items: NavItem[];
};

const LEARNER_NAV_GROUPS: NavGroup[] = [
  {
    title: 'Apprendre',
    items: [
      { href: '/tableau-de-bord', label: 'Tableau de bord', icon: LayoutGrid },
      { href: '/mes-cours', label: 'Mes cours', icon: BookOpen },
      { href: '/mes-quiz', label: 'Mes quiz', icon: CheckCircle2 },
      { href: '/tuteur-ia', label: 'Tuteur IA', icon: Sparkles, badge: 'IA' },
      { href: '/parcours-ia', label: 'Parcours & Analyse', icon: Compass },
    ],
  },
  {
    title: 'Pratique & Carrière',
    items: [
      { href: '/pratique', label: 'Pratique & Code', icon: Code2 },
      { href: '/projets', label: 'Projets guidés', icon: FolderGit2 },
      { href: '/portfolio', label: 'Mon portfolio', icon: Briefcase },
      { href: '/certificats', label: 'Certificats', icon: Award },
    ],
  },
  {
    title: 'Communauté & Compte',
    items: [
      { href: '/classement', label: 'Classement', icon: Trophy },
      { href: '/communaute', label: 'Communauté', icon: Users },
      { href: '/abonnement', label: 'Abonnement', icon: CreditCard },
      { href: '/profil', label: 'Profil', icon: UserIcon },
    ],
  },
];

const STORAGE_KEY = 'learnity:learner-sidebar-collapsed';

function subscribeCollapsed(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener('learnity-sidebar-change', callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener('learnity-sidebar-change', callback);
  };
}

function getCollapsedSnapshot() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function LearnerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, setStateDirect } = useAppState();
  const convexAuth = isConvexAuthConfigured();

  const collapsed = useSyncExternalStore(
    subscribeCollapsed,
    getCollapsedSnapshot,
    () => false
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const toggleCollapsed = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(!collapsed));
      window.dispatchEvent(new Event('learnity-sidebar-change'));
    } catch {
      // Ignore storage errors
    }
  };

  const user = state?.user;
  const totalXp = state?.totalXp ?? 0;
  const streakDays = user?.streakDays ?? 1;
  const avatarColor = user?.avatarColor || '#141413';
  const initials = user?.initials ?? user?.name?.slice(0, 2).toUpperCase() ?? 'LN';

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
      toast.success('Déconnexion effectuée.');
      router.push('/');
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  const isRouteActive = (href: string) =>
    href === '/tableau-de-bord'
      ? pathname === href
      : pathname === href || pathname.startsWith(`${href}/`);

  const renderGroups = (isCompact: boolean, onNavigate?: () => void) => (
    <div className={isCompact ? 'space-y-3' : 'space-y-5'}>
      {LEARNER_NAV_GROUPS.map((group, groupIdx) => (
        <div key={group.title} className="space-y-1.5">
          {!isCompact ? (
            <p className="px-3 text-[11px] font-bold uppercase tracking-[0.1em] text-[#6E6B65]">
              {group.title}
            </p>
          ) : groupIdx > 0 ? (
            <Separator className="mx-auto w-7 bg-[#E8E5DE] mb-2" />
          ) : null}

          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = isRouteActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  title={isCompact ? item.label : undefined}
                  className={`group relative flex items-center rounded-xl text-[13px] transition-all duration-150 ${
                    isCompact
                      ? 'justify-center h-9 w-9 mx-auto'
                      : 'justify-between px-3 py-2'
                  } ${
                    active
                      ? 'bg-[#FFEFE8] text-[#C93B10] font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]'
                      : 'text-[#4A4741] font-medium hover:bg-[#F0EDE6] hover:text-[#141413]'
                  }`}
                >
                  {active && !isCompact && (
                    <span
                      className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-full bg-[#FF5218]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                        active
                          ? 'text-[#FF5218]'
                          : 'text-[#736F67] group-hover:text-[#141413] group-hover:scale-105'
                      }`}
                    />
                    {!isCompact && <span className="truncate">{item.label}</span>}
                  </span>
                  {!isCompact && item.badge && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tracking-wide leading-none ${
                        active
                          ? 'bg-[#FF5218] text-[#141413]'
                          : 'bg-[#141413] text-[#FCE068]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                  {isCompact && active && (
                    <span
                      className="absolute -right-1 top-1/2 -translate-y-1/2 w-1 h-4 rounded-full bg-[#FF5218]"
                      aria-hidden="true"
                    />
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  const renderFooter = (isCompact: boolean, onNavigate?: () => void) => (
    <div className="space-y-2.5">
      {/* Quick Stats & User Card */}
      {user && (
        <Link
          href="/profil"
          onClick={onNavigate}
          title={isCompact ? `${user.name} · ${totalXp} XP` : undefined}
          className={`flex items-center rounded-2xl border border-[#2A2926] bg-[#141413] hover:bg-[#1F1E1C] hover:border-[#3A3834] transition-all shadow-[0_2px_8px_rgba(20,20,19,0.12)] ${
            isCompact ? 'justify-center p-1.5 w-11 h-11 mx-auto' : 'gap-2.5 p-2.5'
          }`}
        >
          <Avatar className="w-8 h-8 shrink-0 ring-2 ring-white/15">
            {user.avatarUrl && (
              <AvatarImage src={user.avatarUrl} alt={user.name} referrerPolicy="no-referrer" />
            )}
            <AvatarFallback
              style={{
                backgroundColor: avatarColor,
                color: getContrastTextColor(avatarColor),
              }}
              className="text-[11px] font-extrabold"
            >
              {initials}
            </AvatarFallback>
          </Avatar>
          {!isCompact && (
            <div className="min-w-0 flex-1">
              <p className="text-xs font-extrabold text-white truncate leading-tight">
                {user.name}
              </p>
              <div className="flex items-center gap-2 mt-0.5 text-[11px] font-bold text-white/85 tabular-nums">
                <span className="inline-flex items-center gap-1 text-white">
                  <Zap className="w-3 h-3 fill-[#FF5218] text-[#FF5218]" />
                  {totalXp.toLocaleString('fr-FR')} XP
                </span>
                <span className="text-white/35">·</span>
                <span className="inline-flex items-center gap-1 text-white">
                  <Flame className="w-3 h-3 text-[#FBBF24]" />
                  {streakDays}j
                </span>
              </div>
            </div>
          )}
        </Link>
      )}

      <div className="space-y-0.5">
        <ThemeToggle
          variant={isCompact ? 'icon' : 'row'}
          className={isCompact ? 'mx-auto border-transparent bg-transparent dark:bg-transparent' : ''}
        />
        <Link
          href="/formations"
          onClick={onNavigate}
          title={isCompact ? 'Catalogue formations' : undefined}
          className={`flex items-center rounded-xl text-xs font-medium text-[#6E6B65] hover:text-[#141413] hover:bg-[#F0EDE6] transition-colors ${
            isCompact ? 'justify-center h-9 w-9 mx-auto' : 'gap-2.5 px-3 py-1.5'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5 shrink-0" />
          {!isCompact && <span className="truncate">Catalogue formations</span>}
        </Link>
        <Link
          href="/renforcement/mon-semestre"
          onClick={onNavigate}
          title={isCompact ? 'Mon semestre UNCHK' : undefined}
          className={`flex items-center rounded-xl text-xs font-medium text-[#6E6B65] hover:text-[#141413] hover:bg-[#F0EDE6] transition-colors ${
            isCompact ? 'justify-center h-9 w-9 mx-auto' : 'gap-2.5 px-3 py-1.5'
          }`}
        >
          <GraduationCap className="w-3.5 h-3.5 shrink-0" />
          {!isCompact && <span className="truncate">Mon semestre UNCHK</span>}
        </Link>
        <button
          type="button"
          disabled={loggingOut}
          aria-busy={loggingOut || undefined}
          onClick={() => {
            onNavigate?.();
            void handleLogout();
          }}
          title={isCompact ? 'Déconnexion' : undefined}
          className={`w-full flex items-center rounded-xl text-xs font-semibold text-[#C93B10] hover:bg-[#FFF0EB] cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-wait ${
            isCompact ? 'justify-center h-9 w-9 mx-auto' : 'gap-2.5 px-3 py-1.5'
          }`}
        >
          {loggingOut ? (
            <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
          ) : (
            <LogOut className="w-3.5 h-3.5 shrink-0" />
          )}
          {!isCompact && <span>{loggingOut ? 'Déconnexion...' : 'Déconnexion'}</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col lg:flex-row">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex lg:shrink-0 lg:flex-col lg:justify-between bg-[#F7F4EE] border-r border-[#E8E5DE] sticky top-0 h-screen transition-[width] duration-200 ease-out relative ${
          collapsed ? 'lg:w-[78px] px-2.5 py-5' : 'lg:w-[252px] p-4'
        }`}
      >
        {/* Floating Collapse Toggle */}
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? 'Déplier la navigation' : 'Réduire la navigation'}
          title={collapsed ? 'Déplier le menu' : 'Réduire le menu'}
          className="absolute -right-4 top-6 z-20 w-8 h-8 rounded-full bg-white border border-[#DED9CE] text-[#6E6B65] hover:text-[#141413] hover:border-[#141413] shadow-xs flex items-center justify-center cursor-pointer transition-colors"
        >
          {collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
        </button>

        <div className="flex flex-col min-h-0 flex-1 space-y-6">
          <div
            className={
              collapsed
                ? 'flex flex-col items-center gap-3 pt-1'
                : 'flex items-center justify-between gap-2 px-2 pt-1'
            }
          >
            {collapsed ? (
              <Link
                href="/tableau-de-bord"
                aria-label="Learnity"
                className="w-9 h-9 rounded-xl bg-[#141413] text-[#FF5218] font-extrabold text-sm flex items-center justify-center shadow-xs"
              >
                L
              </Link>
            ) : (
              <BrandLogo />
            )}
            <NotificationsBell align="left" />
          </div>

          <nav
            className="flex-1 overflow-y-auto no-scrollbar"
            aria-label="Espace apprenant"
          >
            {renderGroups(collapsed)}
          </nav>
        </div>

        <div className="pt-3 border-t border-[#E8E5DE]/80">{renderFooter(collapsed)}</div>
      </aside>

      {/* Mobile & Tablet Top Header (exposes Brand + ThemeToggle + NotificationsBell) */}
      <header className="lg:hidden sticky top-0 z-30 bg-[#FAF8F5]/95 backdrop-blur-md border-b border-[#E8E5DE] px-4 h-14 flex items-center justify-between gap-3">
        <BrandLogo href="/tableau-de-bord" />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <NotificationsBell align="right" />
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-12">
        <div className="max-w-[1040px] mx-auto px-4 sm:px-8 py-6 sm:py-8">{children}</div>
      </main>

      {/* Mobile Bottom Tab Bar + Full Menu Drawer */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E8E5DE] grid grid-cols-5 min-h-16 px-1 pb-[env(safe-area-inset-bottom)]"
        aria-label="Navigation mobile"
      >
        <Link
          href="/tableau-de-bord"
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            pathname === '/tableau-de-bord' ? 'text-[#FF5218] font-bold' : 'text-[#6E6B65]'
          }`}
        >
          <Home className="w-4 h-4" />
          <span>Accueil</span>
        </Link>
        <Link
          href="/formations"
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            pathname.startsWith('/formations') ? 'text-[#FF5218] font-bold' : 'text-[#6E6B65]'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Formations</span>
        </Link>
        <Link
          href="/pratique"
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            pathname.startsWith('/pratique') ? 'text-[#FF5218] font-bold' : 'text-[#6E6B65]'
          }`}
        >
          <Code2 className="w-4 h-4" />
          <span>Pratique</span>
        </Link>
        <Link
          href="/projets"
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            pathname.startsWith('/projets') ? 'text-[#FF5218] font-bold' : 'text-[#6E6B65]'
          }`}
        >
          <FolderGit2 className="w-4 h-4" />
          <span>Projets</span>
        </Link>

        <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <SheetTrigger
            render={
              <button
                type="button"
                className="flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-[#6E6B65] cursor-pointer"
                aria-label="Ouvrir tout le menu"
              />
            }
          >
            <Menu className="w-4 h-4" />
            <span>Menu</span>
          </SheetTrigger>
          <SheetContent
            side="left"
            className="w-[86vw] max-w-[284px] h-[100dvh] overflow-hidden p-4 bg-[#F7F4EE] border-r border-[#E8E5DE] flex flex-col justify-between"
          >
            <div className="flex flex-col min-h-0 flex-1 space-y-5">
              <SheetTitle className="sr-only">Navigation espace apprenant</SheetTitle>
              <div className="px-2 pt-1 shrink-0">
                <BrandLogo />
              </div>
              <nav className="flex-1 min-h-0 overflow-y-auto no-scrollbar" aria-label="Menu complet mobile">
                {renderGroups(false, () => setMobileMenuOpen(false))}
              </nav>
            </div>
            <div className="pt-3 border-t border-[#E8E5DE] shrink-0">
              {renderFooter(false, () => setMobileMenuOpen(false))}
            </div>
          </SheetContent>
        </Sheet>
      </nav>
    </div>
  );
}
