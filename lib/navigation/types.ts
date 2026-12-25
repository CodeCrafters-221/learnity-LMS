import type { ComponentType } from 'react';

export type SidebarSurface = 'light' | 'dark';

export type SidebarBadgeKey = 'moderation' | 'payments';

export type SidebarBadgeCounts = Partial<Record<SidebarBadgeKey, number>>;

export type SidebarIconComponent = ComponentType<{ className?: string }>;

export interface SidebarLinkItem {
  kind: 'link';
  id: string;
  href: string;
  label: string;
  icon: SidebarIconComponent;
  /** Match exact pathname only (useful for root routes like /admin or /tableau-de-bord). */
  exact?: boolean;
  /** Additional pathname prefixes that should activate this link (e.g. /admin/cours for /admin/formations). */
  matchPrefixes?: string[];
  /** For tab-based pages like /admin/gestion?tab=... */
  matchTab?: string;
  /** Static text badge (e.g. 'IA'). */
  staticBadge?: string;
  /** Dynamic numeric alert badge key. */
  badgeKey?: SidebarBadgeKey;
}

export interface SidebarGroupItem {
  kind: 'group';
  id: string;
  label: string;
  icon: SidebarIconComponent;
  /** Static text badge displayed on the group header (e.g. 'IA'). */
  staticBadge?: string;
  items: SidebarLinkItem[];
}

export type SidebarNavEntry = SidebarLinkItem | SidebarGroupItem;

export interface SidebarAccountLink {
  href: string;
  label: string;
  icon: SidebarIconComponent;
}
