'use client';

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2, LogOut, Menu } from 'lucide-react';
import { toast } from 'sonner';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { NotificationsBell } from '@/components/shared/NotificationsBell';
import { useAppState } from '@/components/providers/AppProvider';
import { authClient } from '@/lib/auth-client';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { isStaffRole } from '@/lib/core/rbac';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';

function subscribeScroll(callback: () => void) {
  window.addEventListener('scroll', callback, { passive: true });
  return () => window.removeEventListener('scroll', callback);
}

function getScrolledSnapshot() {
  const y = window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
  return y > 24;
}

function getScrolledServerSnapshot() {
  return false;
}

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { state, setStateDirect } = useAppState();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      if (isConvexAuthConfigured()) {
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
      setMobileOpen(false);
      toast.success('Déconnexion effectuée.');
      router.push('/');
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };
  const scrolled = useSyncExternalStore(
    subscribeScroll,
    getScrolledSnapshot,
    getScrolledServerSnapshot
  );

  const user = state?.user ?? null;

  const isActive = (href: string) => {
    if (href === '/formations') {
      return pathname.startsWith('/formations') || pathname.startsWith('/cours');
    }
    if (href === '/renforcement') {
      return pathname.startsWith('/renforcement');
    }
    return pathname.startsWith(href);
  };

  return (
    <header
      data-nav-mode={scrolled ? 'scrolled' : 'initial'}
      className={`sticky top-0 z-40 w-full backdrop-blur-md border-b transition-all duration-300 ease-out ${
        scrolled
          ? 'bg-[#FAF8F5]/98 border-[#D8D4CC] shadow-xs'
          : 'bg-[#FAF8F5]/95 border-[#E8E5DE]'
      }`}
    >
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-[68px] flex items-center justify-between gap-8">
        <BrandLogo scrolled={scrolled} scrollTransition />

        {/* Desktop Nav Links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium" aria-label="Navigation principale">
          <Link
            href="/formations"
            className={`whitespace-nowrap shrink-0 transition-colors ${
              isActive('/formations') ? 'text-[#FF5218] font-semibold' : 'text-[#3D3B37] hover:text-[#141413]'
            }`}
          >
            Formations
          </Link>
          <Link
            href="/renforcement"
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
              isActive('/renforcement') ? 'text-[#FF5218] font-semibold' : 'text-[#3D3B37] hover:text-[#141413]'
            }`}
          >
            <span>Renforcement</span>
            <Badge className="h-auto rounded bg-[#141413] px-1.5 py-0.5 text-[10px] font-bold tracking-wide uppercase text-white leading-none">
              UNCHK
            </Badge>
          </Link>
          <Link
            href="/pratique"
            className={`whitespace-nowrap shrink-0 transition-colors ${
              isActive('/pratique') || isActive('/projets') || isActive('/portfolio')
                ? 'text-[#FF5218] font-semibold'
                : 'text-[#3D3B37] hover:text-[#141413]'
            }`}
          >
            Pratique
          </Link>
          <Link
            href="/blog"
            className={`whitespace-nowrap shrink-0 transition-colors ${
              isActive('/blog') ? 'text-[#FF5218] font-semibold' : 'text-[#3D3B37] hover:text-[#141413]'
            }`}
          >
            Blog
          </Link>
          <Link
            href="/premium"
            className={`whitespace-nowrap shrink-0 transition-colors ${
              isActive('/premium') ? 'text-[#FF5218] font-semibold' : 'text-[#3D3B37] hover:text-[#141413]'
            }`}
          >
            Premium
          </Link>
        </nav>

        {/* Desktop Auth / User Action */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          {user ? (
            <>
              <NotificationsBell align="right" />
              <Button
                nativeButton={false}
                variant="ghost"
                render={<Link href="/tableau-de-bord" />}
                className="text-sm font-medium text-[#3D3B37] hover:text-[#141413] hover:bg-transparent px-2 whitespace-nowrap shrink-0"
              >
                Mon espace
              </Button>
              <Button
                nativeButton={false}
                render={<Link href={isStaffRole(user.role) ? '/admin' : '/tableau-de-bord'} />}
                style={{ backgroundColor: user.avatarColor || '#141413' }}
                className="h-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-white text-xs font-semibold hover:opacity-90 transition-all duration-300 whitespace-nowrap shrink-0"
              >
                <Avatar
                  style={{ backgroundColor: user.avatarColor || '#FF5218' }}
                  className="size-5 ring-1 ring-white/25 transition-colors duration-300"
                >
                  {user.avatarUrl && (
                    <AvatarImage
                      src={user.avatarUrl}
                      alt={user.name}
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <AvatarFallback
                    style={{ backgroundColor: user.avatarColor || '#FF5218' }}
                    className="text-white text-[10px] font-bold"
                  >
                    {user.initials}
                  </AvatarFallback>
                </Avatar>
                <span>
                  {isStaffRole(user.role)
                    ? `Admin · ${state?.totalXp ?? 0} XP`
                    : `${state?.totalXp ?? 0} XP`}
                </span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={loggingOut}
                onClick={handleLogout}
                title="Se déconnecter"
                aria-label="Se déconnecter"
                aria-busy={loggingOut || undefined}
                className="w-9 h-9 rounded-xl text-[#6E6B65] hover:text-[#C93B10] hover:bg-[#FFF0EB] cursor-pointer"
              >
                {loggingOut ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogOut className="w-4 h-4" />
                )}
              </Button>
            </>
          ) : (
            <>
              <Button
                nativeButton={false}
                variant="ghost"
                render={<Link href="/connexion" />}
                className="text-sm font-semibold text-[#141413] hover:text-[#FF5218] hover:bg-transparent px-2.5 whitespace-nowrap shrink-0"
              >
                Connexion
              </Button>
              <Button
                nativeButton={false}
                render={<Link href="/inscription" />}
                className="h-auto px-4 py-2.5 rounded-xl bg-[#141413] text-white text-sm font-semibold hover:bg-[#2A2926] whitespace-nowrap shrink-0"
              >
                S&apos;inscrire
              </Button>
            </>
          )}
        </div>

        {/* Mobile menu Sheet */}
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Ouvrir le menu"
                className="md:hidden w-10 h-10 rounded-xl border-[#E8E5DE] bg-white text-[#141413] cursor-pointer"
              />
            }
          >
            <Menu className="w-5 h-5" />
          </SheetTrigger>
          <SheetContent side="right" className="bg-[#FAF8F5] border-[#E8E5DE] p-6 w-[300px]">
            <SheetHeader className="p-0 pb-4 text-left">
              <SheetTitle className="text-base font-extrabold text-[#141413]">
                Navigation Learnity
              </SheetTitle>
            </SheetHeader>
            <div className="flex flex-col gap-1.5">
              <Link
                href="/formations"
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2.5 rounded-xl text-sm font-semibold text-[#141413] hover:bg-[#F1EFEA]"
              >
                Formations
              </Link>
              <Link
                href="/renforcement"
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2.5 rounded-xl text-sm font-semibold text-[#141413] hover:bg-[#F1EFEA] flex items-center justify-between"
              >
                <span>Renforcement</span>
                <Badge className="h-auto px-1.5 py-0.5 rounded bg-[#141413] text-[10px] font-bold uppercase text-white">
                  UNCHK
                </Badge>
              </Link>
              <Link
                href="/pratique"
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2.5 rounded-xl text-sm font-semibold text-[#141413] hover:bg-[#F1EFEA]"
              >
                Pratique & Défis
              </Link>
              <Link
                href="/projets"
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2.5 rounded-xl text-sm font-semibold text-[#141413] hover:bg-[#F1EFEA]"
              >
                Projets guidés
              </Link>
              <Link
                href="/portfolio"
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2.5 rounded-xl text-sm font-semibold text-[#141413] hover:bg-[#F1EFEA]"
              >
                Mon portfolio
              </Link>
              <Link
                href="/blog"
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2.5 rounded-xl text-sm font-semibold text-[#141413] hover:bg-[#F1EFEA]"
              >
                Blog
              </Link>
              <Link
                href="/premium"
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2.5 rounded-xl text-sm font-semibold text-[#141413] hover:bg-[#F1EFEA]"
              >
                Premium
              </Link>
              <Link
                href="/tableau-de-bord"
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2.5 rounded-xl text-sm font-semibold text-[#141413] hover:bg-[#F1EFEA]"
              >
                Tableau de bord
              </Link>
            </div>

            <Separator className="my-4 bg-[#E8E5DE]" />

            <div className="flex items-center gap-3">
              {user ? (
                <>
                  <Button
                    nativeButton={false}
                    onClick={() => setMobileOpen(false)}
                    render={<Link href="/tableau-de-bord" />}
                    className="flex-1 h-10 rounded-xl bg-[#141413] text-white text-sm font-semibold"
                  >
                    Mon espace
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={loggingOut}
                    onClick={handleLogout}
                    aria-busy={loggingOut || undefined}
                    className="h-10 px-3 rounded-xl border-[#E8E5DE] bg-white text-sm font-semibold text-[#C93B10] cursor-pointer"
                  >
                    {loggingOut ? (
                      <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                    ) : (
                      <LogOut className="w-4 h-4 mr-1.5" />
                    )}
                    {loggingOut ? 'Sortie...' : 'Quitter'}
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    nativeButton={false}
                    variant="outline"
                    onClick={() => setMobileOpen(false)}
                    render={<Link href="/connexion" />}
                    className="flex-1 h-10 rounded-xl border-[#E8E5DE] bg-white text-sm font-semibold text-[#141413]"
                  >
                    Connexion
                  </Button>
                  <Button
                    nativeButton={false}
                    onClick={() => setMobileOpen(false)}
                    render={<Link href="/inscription" />}
                    className="flex-1 h-10 rounded-xl bg-[#141413] text-white text-sm font-semibold"
                  >
                    S&apos;inscrire
                  </Button>
                </>
              )}
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
