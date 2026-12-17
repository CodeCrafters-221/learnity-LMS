'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Code2,
  Compass,
  CreditCard,
  FolderGit2,
  GraduationCap,
  Home,
  LayoutGrid,
  LogOut,
  Sparkles,
  Trophy,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { useAppState } from '@/components/providers/AppProvider';
import { authClient } from '@/lib/auth-client';
import { isConvexAuthConfigured } from '@/lib/convex/config';
import { Separator } from '@/components/ui/separator';

const NAV_ITEMS = [
  { href: '/tableau-de-bord', label: 'Tableau de bord', icon: LayoutGrid },
  { href: '/tuteur-ia', label: 'Tuteur IA', icon: Sparkles },
  { href: '/parcours-ia', label: 'Parcours & Analyse', icon: Compass },
  { href: '/mes-cours', label: 'Mes cours', icon: BookOpen },
  { href: '/pratique', label: 'Pratique & Code', icon: Code2 },
  { href: '/projets', label: 'Projets guidés', icon: FolderGit2 },
  { href: '/portfolio', label: 'Mon portfolio', icon: Briefcase },
  { href: '/mes-quiz', label: 'Mes quiz', icon: CheckCircle2 },
  { href: '/classement', label: 'Classement', icon: Trophy },
  { href: '/certificats', label: 'Certificats', icon: Award },
  { href: '/communaute', label: 'Communauté', icon: Users },
  { href: '/abonnement', label: 'Abonnement', icon: CreditCard },
  { href: '/profil', label: 'Profil', icon: UserIcon },
];

export function LearnerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, refreshState, setStateDirect } = useAppState();
  const convexAuth = isConvexAuthConfigured();

  useEffect(() => {
    if (convexAuth) {
      return;
    }
    if (state && !state.user) {
      void refreshState('learner');
    }
  }, [convexAuth, state, refreshState]);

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
    toast.success('Déconnexion effectuée.');
    router.push('/');
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] flex flex-col md:flex-row">
      {/* Desktop Left Sidebar matching Pages 14-18 */}
      <aside className="hidden md:flex md:w-[228px] md:shrink-0 md:flex-col md:justify-between bg-[#FAF8F5] border-r border-[#E8E5DE] p-5 sticky top-0 h-screen">
        <div className="space-y-8">
          <div className="px-2 pt-1">
            <BrandLogo />
          </div>

          <nav className="space-y-1" aria-label="Espace apprenant">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#FFEFE8] text-[#D94312] font-semibold'
                      : 'text-[#3D3B37] hover:bg-[#F1EFEA] hover:text-[#141413]'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-[#FF5218]' : 'text-[#6E6B65]'}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2">
          <Separator className="mb-3 bg-[#E8E5DE]" />
          <Link
            href="/formations"
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#6E6B65] hover:text-[#141413] hover:bg-[#F1EFEA]"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Catalogue formations</span>
          </Link>
          <Link
            href="/renforcement/mon-semestre"
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#6E6B65] hover:text-[#141413] hover:bg-[#F1EFEA]"
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Mon semestre UNCHK</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#C93B10] hover:bg-[#FFF0EB] cursor-pointer transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Déconnexion</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 pb-24 md:pb-12">
        <div className="max-w-[1040px] mx-auto px-4 sm:px-8 py-6 sm:py-8">{children}</div>
      </main>

      {/* Mobile Bottom Tab Bar matching Page 28 */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#E8E5DE] grid grid-cols-5 h-16 px-1"
        aria-label="Navigation mobile"
      >
        <Link
          href="/tableau-de-bord"
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            pathname === '/tableau-de-bord' ? 'text-[#FF5218]' : 'text-[#6E6B65]'
          }`}
        >
          <Home className="w-4 h-4" />
          <span>Accueil</span>
        </Link>
        <Link
          href="/formations"
          className="flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-[#6E6B65]"
        >
          <BookOpen className="w-4 h-4" />
          <span>Formations</span>
        </Link>
        <Link
          href="/pratique"
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            pathname.startsWith('/pratique') ? 'text-[#FF5218]' : 'text-[#6E6B65]'
          }`}
        >
          <Code2 className="w-4 h-4" />
          <span>Pratique</span>
        </Link>
        <Link
          href="/projets"
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            pathname.startsWith('/projets') ? 'text-[#FF5218]' : 'text-[#6E6B65]'
          }`}
        >
          <FolderGit2 className="w-4 h-4" />
          <span>Projets</span>
        </Link>
        <Link
          href="/profil"
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
            pathname === '/profil' ? 'text-[#FF5218]' : 'text-[#6E6B65]'
          }`}
        >
          <UserIcon className="w-4 h-4" />
          <span>Profil</span>
        </Link>
      </nav>
    </div>
  );
}
