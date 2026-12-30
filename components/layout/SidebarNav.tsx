'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Popover } from '@base-ui/react/popover';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import {
  findActiveGroupId,
  getGroupBadgeCount,
  getLinkBadgeCount,
  isSidebarGroupActive,
  isSidebarLinkActive,
} from '@/lib/navigation/matcher';
import type {
  SidebarBadgeCounts,
  SidebarGroupItem,
  SidebarLinkItem,
  SidebarNavEntry,
  SidebarSurface,
} from '@/lib/navigation/types';

interface SidebarNavProps {
  entries: SidebarNavEntry[];
  pathname: string;
  activeTab?: string;
  badges?: SidebarBadgeCounts;
  surface: SidebarSurface;
  collapsed?: boolean;
  onNavigate?: () => void;
  ariaLabel: string;
}

function renderNumericBadge(count: number, badgeKey?: 'moderation' | 'payments') {
  if (count <= 0) return null;
  const isPaymentsOnly = badgeKey === 'payments';
  return (
    <Badge
      className={cn(
        'ml-2 h-5 min-w-5 px-1.5 rounded-full text-[10px] font-bold leading-none tabular-nums flex items-center justify-center border-0',
        isPaymentsOnly
          ? 'bg-[#F59E0B] text-[#141413]'
          : 'bg-[#FF5218] text-white'
      )}
    >
      {count}
    </Badge>
  );
}

function renderStaticBadge(label: string, active: boolean, surface: SidebarSurface) {
  return (
    <span
      className={cn(
        'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tracking-wide leading-none',
        active
          ? 'bg-[#FF5218] text-[#141413]'
          : surface === 'dark'
            ? 'bg-[#2C2A27] text-[#FCE068]'
            : 'bg-[#141413] text-[#FCE068]'
      )}
    >
      {label}
    </span>
  );
}

function CollapsedGroupFlyout({
  group,
  pathname,
  activeTab,
  badges,
  surface,
  onNavigate,
}: {
  group: SidebarGroupItem;
  pathname: string;
  activeTab?: string;
  badges?: SidebarBadgeCounts;
  surface: SidebarSurface;
  onNavigate?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const Icon = group.icon;
  const groupActive = isSidebarGroupActive(group, pathname, activeTab);
  const totalBadge = getGroupBadgeCount(group, badges);
  const isDark = surface === 'dark';

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={group.label}
        title={group.label}
        className={cn(
          'group relative flex items-center justify-center h-10 w-10 mx-auto rounded-xl transition-all duration-150 cursor-pointer',
          groupActive
            ? isDark
              ? 'bg-[#262420] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'bg-[#FFEFE8] text-[#C93B10] shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]'
            : isDark
              ? 'text-[#B5B0A8] hover:text-white hover:bg-[#1E1D1B]'
              : 'text-[#4A4741] hover:bg-muted hover:text-foreground'
        )}
      >
        <Icon
          className={cn(
            'w-[18px] h-[18px] shrink-0 transition-transform duration-150',
            groupActive
              ? isDark
                ? 'text-[#FF6D3D]'
                : 'text-[#FF5218]'
              : isDark
                ? 'text-[#8C877E] group-hover:text-[#E5E0D7] group-hover:scale-105'
                : 'text-muted-foreground group-hover:text-[#141413] group-hover:scale-105'
          )}
        />
        {groupActive && (
          <span
            className="absolute -right-1 top-1/2 -translate-y-1/2 w-1 h-4 rounded-full bg-[#FF5218]"
            aria-hidden="true"
          />
        )}
        {totalBadge > 0 && (
          <span
            className={cn(
              'absolute top-1.5 right-1.5 w-2 h-2 rounded-full ring-2 bg-[#FF5218]',
              isDark ? 'ring-[#141413]' : 'ring-[#F7F4EE]'
            )}
          />
        )}
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Positioner side="right" align="start" sideOffset={12} className="z-50">
          <Popover.Popup
            className={cn(
              'w-56 rounded-2xl p-2 shadow-xl outline-none border',
              isDark
                ? 'bg-[#1B1A18] border-[#2F2D29] text-white'
                : 'bg-white border-[#E5E0D7] text-foreground'
            )}
          >
            <div className="flex items-center justify-between px-2.5 py-1.5 mb-1">
              <span
                className={cn(
                  'text-[11px] font-bold uppercase tracking-[0.08em]',
                  isDark ? 'text-[#9C978F]' : 'text-muted-foreground'
                )}
              >
                {group.label}
              </span>
              {group.staticBadge && renderStaticBadge(group.staticBadge, groupActive, surface)}
            </div>

            <div className="space-y-0.5">
              {group.items.map((item) => {
                const ItemIcon = item.icon;
                const active = isSidebarLinkActive(item, pathname, activeTab);
                const badgeCount = getLinkBadgeCount(item, badges);

                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => {
                      setOpen(false);
                      onNavigate?.();
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center justify-between px-2.5 py-2 rounded-xl text-[13px] transition-colors',
                      active
                        ? isDark
                          ? 'bg-[#262420] text-white font-semibold'
                          : 'bg-[#FFEFE8] text-[#C93B10] font-bold'
                        : isDark
                          ? 'text-[#B5B0A8] font-medium hover:text-white hover:bg-[#24221F]'
                          : 'text-[#4A4741] font-medium hover:bg-muted hover:text-foreground'
                    )}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <ItemIcon
                        className={cn(
                          'w-4 h-4 shrink-0',
                          active
                            ? isDark
                              ? 'text-[#FF6D3D]'
                              : 'text-[#FF5218]'
                            : isDark
                              ? 'text-[#8C877E]'
                              : 'text-muted-foreground'
                        )}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {renderNumericBadge(badgeCount, item.badgeKey)}
                  </Link>
                );
              })}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function SidebarNav({
  entries,
  pathname,
  activeTab,
  badges,
  surface,
  collapsed = false,
  onNavigate,
  ariaLabel,
}: SidebarNavProps) {
  const activeGroupId = findActiveGroupId(entries, pathname, activeTab);
  const routeKey = `${pathname}?${activeTab ?? ''}`;
  const [override, setOverride] = useState<{ routeKey: string; groupId: string | null } | null>(
    null
  );

  const openGroupId =
    override && override.routeKey === routeKey ? override.groupId : activeGroupId;

  const isDark = surface === 'dark';

  const toggleGroup = (groupId: string) => {
    setOverride({
      routeKey,
      groupId: openGroupId === groupId ? null : groupId,
    });
  };

  const renderDirectLink = (item: SidebarLinkItem) => {
    const Icon = item.icon;
    const active = isSidebarLinkActive(item, pathname, activeTab);
    const badgeCount = getLinkBadgeCount(item, badges);

    return (
      <Link
        key={item.id}
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        title={collapsed ? item.label : undefined}
        className={cn(
          'group relative flex items-center rounded-xl text-[13px] transition-all duration-150',
          collapsed ? 'justify-center h-10 w-10 mx-auto' : 'justify-between px-3 py-2.5',
          active
            ? isDark
              ? 'bg-[#262420] text-white font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              : 'bg-[#FFEFE8] text-[#C93B10] font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.6)]'
            : isDark
              ? 'text-[#B5B0A8] font-medium hover:text-white hover:bg-[#1E1D1B]'
              : 'text-[#4A4741] font-medium hover:bg-muted hover:text-foreground'
        )}
      >
        {active && !collapsed && (
          <span
            className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-full bg-[#FF5218]"
            aria-hidden="true"
          />
        )}
        <span className="flex items-center gap-2.5 min-w-0">
          <Icon
            className={cn(
              'shrink-0 transition-transform duration-150',
              collapsed ? 'w-[18px] h-[18px]' : 'w-4 h-4',
              active
                ? isDark
                  ? 'text-[#FF6D3D]'
                  : 'text-[#FF5218]'
                : isDark
                  ? 'text-[#8C877E] group-hover:text-[#E5E0D7] group-hover:scale-105'
                  : 'text-muted-foreground group-hover:text-[#141413] group-hover:scale-105'
            )}
          />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </span>
        {!collapsed && item.staticBadge && renderStaticBadge(item.staticBadge, active, surface)}
        {!collapsed && renderNumericBadge(badgeCount, item.badgeKey)}
        {collapsed && active && (
          <span
            className="absolute -right-1 top-1/2 -translate-y-1/2 w-1 h-4 rounded-full bg-[#FF5218]"
            aria-hidden="true"
          />
        )}
      </Link>
    );
  };

  const renderExpandedGroup = (group: SidebarGroupItem) => {
    const Icon = group.icon;
    const isOpen = openGroupId === group.id;
    const groupActive = isSidebarGroupActive(group, pathname, activeTab);
    const totalBadge = getGroupBadgeCount(group, badges);
    const panelId = `sidebar-group-${group.id}`;

    return (
      <div key={group.id} className="space-y-1">
        <button
          type="button"
          onClick={() => toggleGroup(group.id)}
          aria-expanded={isOpen}
          aria-controls={panelId}
          className={cn(
            'group relative w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] transition-all duration-150 cursor-pointer',
            groupActive && !isOpen
              ? isDark
                ? 'bg-[#1F1E1B] text-white font-semibold'
                : 'bg-muted text-foreground font-bold'
              : groupActive
                ? isDark
                  ? 'text-white font-semibold hover:bg-[#1E1D1B]'
                  : 'text-foreground font-bold hover:bg-muted'
                : isDark
                  ? 'text-[#B5B0A8] font-medium hover:text-white hover:bg-[#1E1D1B]'
                  : 'text-[#4A4741] font-medium hover:bg-muted hover:text-foreground'
          )}
        >
          {groupActive && !isOpen && (
            <span
              className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-full bg-[#FF5218]"
              aria-hidden="true"
            />
          )}
          <span className="flex items-center gap-2.5 min-w-0">
            <Icon
              className={cn(
                'w-4 h-4 shrink-0 transition-transform duration-150',
                groupActive
                  ? isDark
                    ? 'text-[#FF6D3D]'
                    : 'text-[#FF5218]'
                  : isDark
                    ? 'text-[#8C877E] group-hover:text-[#E5E0D7]'
                    : 'text-muted-foreground group-hover:text-[#141413]'
              )}
            />
            <span className="truncate">{group.label}</span>
          </span>

          <span className="flex items-center gap-1.5 shrink-0">
            {group.staticBadge && renderStaticBadge(group.staticBadge, groupActive, surface)}
            {!isOpen && totalBadge > 0 && renderNumericBadge(totalBadge)}
            <ChevronDown
              className={cn(
                'w-3.5 h-3.5 transition-transform duration-150',
                isOpen ? 'rotate-180' : '',
                isDark ? 'text-[#7D7870]' : 'text-[#8C877E]'
              )}
            />
          </span>
        </button>

        {isOpen && (
          <div
            id={panelId}
            className={cn(
              'ml-4 pl-3 space-y-0.5 border-l',
              isDark ? 'border-[#2C2A27]' : 'border-border'
            )}
          >
            {group.items.map((item) => {
              const SubIcon = item.icon;
              const active = isSidebarLinkActive(item, pathname, activeTab);
              const badgeCount = getLinkBadgeCount(item, badges);

              return (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'group relative flex items-center justify-between px-2.5 py-2 rounded-xl text-[13px] transition-all duration-150',
                    active
                      ? isDark
                        ? 'bg-[#262420] text-white font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                        : 'bg-[#FFEFE8] text-[#C93B10] font-bold'
                      : isDark
                        ? 'text-[#A6A199] font-medium hover:text-white hover:bg-[#1E1D1B]'
                        : 'text-[#5A564F] font-medium hover:bg-muted hover:text-foreground'
                  )}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <SubIcon
                      className={cn(
                        'w-3.5 h-3.5 shrink-0',
                        active
                          ? isDark
                            ? 'text-[#FF6D3D]'
                            : 'text-[#FF5218]'
                          : isDark
                            ? 'text-[#7D7870] group-hover:text-[#E5E0D7]'
                            : 'text-[#8C877E] group-hover:text-[#141413]'
                      )}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {renderNumericBadge(badgeCount, item.badgeKey)}
                </Link>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <nav aria-label={ariaLabel} className={cn(collapsed ? 'space-y-2' : 'space-y-1')}>
      {entries.map((entry) => {
        if (entry.kind === 'link') {
          return renderDirectLink(entry);
        }
        if (collapsed) {
          return (
            <CollapsedGroupFlyout
              key={entry.id}
              group={entry}
              pathname={pathname}
              activeTab={activeTab}
              badges={badges}
              surface={surface}
              onNavigate={onNavigate}
            />
          );
        }
        return renderExpandedGroup(entry);
      })}
    </nav>
  );
}
