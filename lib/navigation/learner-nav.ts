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
  LayoutGrid,
  Sparkles,
  Trophy,
  User as UserIcon,
  Users,
} from 'lucide-react';
import type { SidebarAccountLink, SidebarNavEntry } from './types';

export const LEARNER_NAV_ENTRIES: SidebarNavEntry[] = [
  {
    kind: 'link',
    id: 'dashboard',
    href: '/tableau-de-bord',
    label: 'Tableau de bord',
    icon: LayoutGrid,
    exact: true,
  },
  {
    kind: 'group',
    id: 'learn',
    label: 'Apprendre',
    icon: BookOpen,
    items: [
      {
        kind: 'link',
        id: 'my-courses',
        href: '/mes-cours',
        label: 'Mes cours',
        icon: BookOpen,
      },
      {
        kind: 'link',
        id: 'my-quizzes',
        href: '/mes-quiz',
        label: 'Mes quiz',
        icon: CheckCircle2,
      },
      {
        kind: 'link',
        id: 'catalog',
        href: '/formations',
        label: 'Catalogue',
        icon: Compass,
      },
      {
        kind: 'link',
        id: 'unchk',
        href: '/renforcement/mon-semestre',
        label: 'Mon semestre UNCHK',
        icon: GraduationCap,
      },
    ],
  },
  {
    kind: 'group',
    id: 'practice',
    label: 'Pratique',
    icon: Code2,
    items: [
      {
        kind: 'link',
        id: 'practice-code',
        href: '/pratique',
        label: 'Pratique & Code',
        icon: Code2,
      },
      {
        kind: 'link',
        id: 'projects',
        href: '/projets',
        label: 'Projets guidés',
        icon: FolderGit2,
      },
      {
        kind: 'link',
        id: 'portfolio',
        href: '/portfolio',
        label: 'Mon portfolio',
        icon: Briefcase,
      },
      {
        kind: 'link',
        id: 'certificates',
        href: '/certificats',
        label: 'Certificats',
        icon: Award,
      },
    ],
  },
  {
    kind: 'group',
    id: 'ai',
    label: 'Assistant IA',
    icon: Sparkles,
    staticBadge: 'IA',
    items: [
      {
        kind: 'link',
        id: 'ai-tutor',
        href: '/tuteur-ia',
        label: 'Tuteur IA',
        icon: Sparkles,
      },
      {
        kind: 'link',
        id: 'ai-path',
        href: '/parcours-ia',
        label: 'Parcours & Analyse',
        icon: Compass,
      },
    ],
  },
  {
    kind: 'group',
    id: 'community',
    label: 'Communauté',
    icon: Users,
    items: [
      {
        kind: 'link',
        id: 'discussions',
        href: '/communaute',
        label: 'Discussions',
        icon: Users,
      },
      {
        kind: 'link',
        id: 'leaderboard',
        href: '/classement',
        label: 'Classement',
        icon: Trophy,
      },
    ],
  },
];

export function getLearnerNavEntries(canSeeUnchk: boolean): SidebarNavEntry[] {
  if (canSeeUnchk) return LEARNER_NAV_ENTRIES;
  return LEARNER_NAV_ENTRIES.map((entry) => {
    if (entry.kind !== 'group') return entry;
    return {
      ...entry,
      items: entry.items.filter((item) => item.id !== 'unchk'),
    };
  });
}

export const LEARNER_ACCOUNT_LINKS: SidebarAccountLink[] = [
  { href: '/profil', label: 'Mon profil', icon: UserIcon },
  { href: '/abonnement', label: 'Abonnement', icon: CreditCard },
];
