'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Popover } from '@base-ui/react/popover';
import { ChevronsUpDown, Loader2, LogOut } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { Separator } from '@/components/ui/separator';
import type { SidebarAccountLink, SidebarSurface } from '@/lib/navigation/types';

interface SidebarAccountMenuProps {
  surface: SidebarSurface;
  collapsed?: boolean;
  triggerContent: React.ReactNode;
  triggerAriaLabel: string;
  triggerTitle?: string;
  links: SidebarAccountLink[];
  onNavigate?: () => void;
  showThemeToggle?: boolean;
  onLogout?: () => void;
  loggingOut?: boolean;
}

export function SidebarAccountMenu({
  surface,
  collapsed = false,
  triggerContent,
  triggerAriaLabel,
  triggerTitle,
  links,
  onNavigate,
  showThemeToggle = true,
  onLogout,
  loggingOut = false,
}: SidebarAccountMenuProps) {
  const [open, setOpen] = useState(false);
  const isDark = surface === 'dark';

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={triggerAriaLabel}
        title={collapsed ? triggerTitle : undefined}
        className={cn(
          'w-full flex items-center rounded-2xl border transition-all cursor-pointer text-left',
          collapsed ? 'justify-center p-1.5 w-11 h-11 mx-auto' : 'justify-between gap-2 p-2.5',
          isDark
            ? 'bg-[#1D1C19] border-[#2C2A27] hover:bg-[#252320] hover:border-[#3A3733]'
            : 'bg-[#141413] border-[#2A2926] hover:bg-[#1F1E1C] hover:border-[#3A3834] shadow-[0_2px_8px_rgba(20,20,19,0.12)]'
        )}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">{triggerContent}</div>
        {!collapsed && <ChevronsUpDown className="w-3.5 h-3.5 text-white/50 shrink-0" />}
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Positioner
          side={collapsed ? 'right' : 'top'}
          align={collapsed ? 'end' : 'start'}
          sideOffset={10}
          className="z-50"
        >
          <Popover.Popup
            className={cn(
              'w-56 rounded-2xl p-2 shadow-xl outline-none border space-y-1',
              isDark
                ? 'bg-[#1B1A18] border-[#2F2D29] text-white'
                : 'bg-white border-[#E5E0D7] text-[#141413]'
            )}
          >
            {links.length > 0 && (
              <div className="space-y-0.5">
                {links.map((link) => {
                  const Icon = link.icon;
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={() => {
                        setOpen(false);
                        onNavigate?.();
                      }}
                      className={cn(
                        'flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors',
                        isDark
                          ? 'text-[#B5B0A8] hover:text-white hover:bg-[#262421]'
                          : 'text-[#4A4741] hover:text-[#141413] hover:bg-[#F5F2EC]'
                      )}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0 opacity-80" />
                      <span className="truncate">{link.label}</span>
                    </Link>
                  );
                })}
              </div>
            )}

            {showThemeToggle && (
              <>
                {links.length > 0 && (
                  <Separator className={isDark ? 'bg-[#2C2A27]' : 'bg-[#ECE8E0]'} />
                )}
                <ThemeToggle variant="row" surface={isDark ? 'dark' : 'default'} />
              </>
            )}

            {onLogout && (
              <>
                <Separator className={isDark ? 'bg-[#2C2A27]' : 'bg-[#ECE8E0]'} />
                <button
                  type="button"
                  disabled={loggingOut}
                  aria-busy={loggingOut || undefined}
                  onClick={() => {
                    setOpen(false);
                    onNavigate?.();
                    onLogout();
                  }}
                  className={cn(
                    'w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-wait',
                    isDark
                      ? 'text-[#FF8C66] hover:bg-[#2A2825]'
                      : 'text-[#C93B10] hover:bg-[#FFF0EB]'
                  )}
                >
                  {loggingOut ? (
                    <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{loggingOut ? 'Déconnexion...' : 'Déconnexion'}</span>
                </button>
              </>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
