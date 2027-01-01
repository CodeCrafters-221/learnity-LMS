'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Code2,
  Flame,
  FolderGit2,
  Home,
  Menu,
  User as UserIcon,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { NotificationsBell } from '@/components/shared/NotificationsBell';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { SidebarNav } from '@/components/layout/SidebarNav';
import { SidebarAccountMenu } from '@/components/layout/SidebarAccountMenu';
import { useAppState } from '@/components/providers/AppProvider';
import { authClient } from '@/lib/auth-client';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { isStaffRole } from '@/lib/core/rbac';
import { canAccessUnchk } from '@/lib/core/unchk-access';
import {
  getLearnerNavEntries,
  LEARNER_ACCOUNT_LINKS,
} from '@/lib/navigation/learner-nav';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { getContrastTextColor } from '@/lib/utils';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';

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
  const canSeeUnchk = canAccessUnchk(user);
  const navEntries = useMemo(() => getLearnerNavEntries(canSeeUnchk), [canSeeUnchk]);
  const totalXp = state?.totalXp ?? 0;
  const streakDays = user?.streakDays ?? 1;
  const avatarColor = user?.avatarColor || '#141413';
  const initials = user?.initials ?? user?.name?.slice(0, 2).toUpperCase() ?? 'LN';

  useEffect(() => {
    if (
      user &&
      !isStaffRole(user.role) &&
      user.onboardingCompleted === false &&
      pathname !== '/onboarding'
    ) {
      router.replace('/onboarding');
    }
  }, [user, pathname, router]);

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

  const renderAccountMenu = (isCompact: boolean, onNavigate?: () => void) => {
    const triggerContent = user ? (
      <>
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
      </>
    ) : (
      <>
        <div className="w-8 h-8 rounded-full bg-white/10 text-white flex items-center justify-center shrink-0">
          <UserIcon className="w-4 h-4" />
        </div>
        {!isCompact && (
          <span className="text-xs font-bold text-white truncate">Mon compte</span>
        )}
      </>
    );

    return (
      <SidebarAccountMenu
        surface="light"
        collapsed={isCompact}
        triggerContent={triggerContent}
        triggerAriaLabel="Ouvrir le menu du compte"
        triggerTitle={user ? `${user.name} · ${totalXp} XP` : 'Mon compte'}
        links={LEARNER_ACCOUNT_LINKS}
        onNavigate={onNavigate}
        showThemeToggle
        onLogout={user ? () => void handleLogout() : undefined}
        loggingOut={loggingOut}
      />
    );
  };

  return (
    <div className="min-h-screen bg-background flex flex-col lg:flex-row">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex lg:shrink-0 lg:flex-col lg:justify-between bg-sidebar border-r border-border sticky top-0 h-screen transition-[width] duration-200 ease-out relative ${
          collapsed ? 'lg:w-[78px] px-2.5 py-5' : 'lg:w-[252px] p-4'
        }`}
      >
        {/* Floating Collapse Toggle */}
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? 'Déplier la navigation' : 'Réduire la navigation'}
          title={collapsed ? 'Déplier le menu' : 'Réduire le menu'}
          className="absolute -right-4 top-6 z-20 w-8 h-8 rounded-full bg-white border border-input text-muted-foreground hover:text-foreground hover:border-[#141413] shadow-xs flex items-center justify-center cursor-pointer transition-colors"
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

          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
            <SidebarNav
              entries={navEntries}
              pathname={pathname}
              surface="light"
              collapsed={collapsed}
              ariaLabel="Espace apprenant"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-border/80">
          {renderAccountMenu(collapsed)}
        </div>
      </aside>

      {/* Mobile & Tablet Top Header */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-[#141413] focus:text-white focus:text-xs focus:font-bold focus:shadow-lg"
      >
        Aller au contenu principal
      </a>
      <header className="lg:hidden sticky top-0 z-30 bg-background/95 backdrop-blur-md border-b border-border px-4 h-14 flex items-center justify-between gap-3">
        <BrandLogo href="/tableau-de-bord" />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <NotificationsBell align="right" />
        </div>
      </header>

      {/* Main Content */}
      <main id="main-content" className="flex-1 min-w-0 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-12">
        <div className="max-w-[1040px] mx-auto px-4 sm:px-8 py-6 sm:py-8">{children}</div>
      </main>

      {/* Mobile Bottom Tab Bar + Full Menu Drawer */}
      <nav
        data-learner-bottom-nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-border grid grid-cols-5 min-h-16 px-1 pb-[env(safe-area-inset-bottom)]"
        aria-label="Navigation mobile"
      >
        <Link
          href="/tableau-de-bord"
          aria-current={pathname === '/tableau-de-bord' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            pathname === '/tableau-de-bord' ? 'text-[#FF5218] font-bold' : 'text-muted-foreground'
          }`}
        >
          <Home className="w-5 h-5" />
          <span>Accueil</span>
        </Link>
        <Link
          href="/formations"
          aria-current={pathname.startsWith('/formations') ? 'page' : undefined}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            pathname.startsWith('/formations') ? 'text-[#FF5218] font-bold' : 'text-muted-foreground'
          }`}
        >
          <BookOpen className="w-5 h-5" />
          <span>Formations</span>
        </Link>
        <Link
          href="/pratique"
          aria-current={pathname.startsWith('/pratique') ? 'page' : undefined}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            pathname.startsWith('/pratique') ? 'text-[#FF5218] font-bold' : 'text-muted-foreground'
          }`}
        >
          <Code2 className="w-5 h-5" />
          <span>Pratique</span>
        </Link>
        <Link
          href="/projets"
          aria-current={pathname.startsWith('/projets') ? 'page' : undefined}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            pathname.startsWith('/projets') ? 'text-[#FF5218] font-bold' : 'text-muted-foreground'
          }`}
        >
          <FolderGit2 className="w-5 h-5" />
          <span>Projets</span>
        </Link>

        <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <SheetTrigger
            render={
              <button
                type="button"
                className="flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground cursor-pointer"
                aria-label="Ouvrir tout le menu"
              />
            }
          >
            <Menu className="w-5 h-5" />
            <span>Menu</span>
          </SheetTrigger>
          <SheetContent
            side="left"
            className="w-[86vw] max-w-[284px] h-[100dvh] overflow-hidden p-4 bg-sidebar border-r border-border flex flex-col justify-between"
          >
            <div className="flex flex-col min-h-0 flex-1 space-y-5">
              <SheetTitle className="sr-only">Navigation espace apprenant</SheetTitle>
              <div className="px-2 pt-1 shrink-0">
                <BrandLogo />
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar">
                <SidebarNav
                  entries={navEntries}
                  pathname={pathname}
                  surface="light"
                  onNavigate={() => setMobileMenuOpen(false)}
                  ariaLabel="Menu complet mobile"
                />
              </div>
            </div>
            <div className="pt-3 border-t border-border shrink-0">
              {renderAccountMenu(false, () => setMobileMenuOpen(false))}
            </div>
          </SheetContent>
        </Sheet>
      </nav>
    </div>
  );
}
