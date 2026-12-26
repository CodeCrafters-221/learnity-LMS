import type {
  SidebarBadgeCounts,
  SidebarGroupItem,
  SidebarLinkItem,
  SidebarNavEntry,
} from './types';

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function isSidebarLinkActive(
  item: SidebarLinkItem,
  pathname: string,
  activeTab?: string
): boolean {
  if (item.matchTab) {
    const basePath = item.href.split('?')[0];
    if (matchesPrefix(pathname, basePath) && activeTab === item.matchTab) {
      return true;
    }
    // Fallback : routes dédiées rattachées à un onglet (ex. /admin/blog/studio → onglet Blog)
    if (item.matchPrefixes && item.matchPrefixes.length > 0) {
      return item.matchPrefixes.some((prefix) => matchesPrefix(pathname, prefix));
    }
    return false;
  }

  if (item.matchPrefixes && item.matchPrefixes.length > 0) {
    return item.matchPrefixes.some((prefix) => matchesPrefix(pathname, prefix));
  }

  const baseHref = item.href.split('?')[0];
  if (item.exact) {
    return pathname === baseHref;
  }

  return matchesPrefix(pathname, baseHref);
}

export function isSidebarGroupActive(
  group: SidebarGroupItem,
  pathname: string,
  activeTab?: string
): boolean {
  return group.items.some((item) => isSidebarLinkActive(item, pathname, activeTab));
}

export function findActiveGroupId(
  entries: SidebarNavEntry[],
  pathname: string,
  activeTab?: string
): string | null {
  for (const entry of entries) {
    if (entry.kind === 'group' && isSidebarGroupActive(entry, pathname, activeTab)) {
      return entry.id;
    }
  }
  return null;
}

export function getLinkBadgeCount(
  item: SidebarLinkItem,
  badges?: SidebarBadgeCounts
): number {
  if (!item.badgeKey || !badges) return 0;
  return badges[item.badgeKey] ?? 0;
}

export function getGroupBadgeCount(
  group: SidebarGroupItem,
  badges?: SidebarBadgeCounts
): number {
  if (!badges) return 0;
  return group.items.reduce((sum, item) => sum + getLinkBadgeCount(item, badges), 0);
}
