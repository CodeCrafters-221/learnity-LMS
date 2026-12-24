'use client';

import { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { cn } from '@/lib/utils';

const emptySubscribe = () => () => {};

function useMounted() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

export function ThemeToggle({
  variant = 'icon',
  surface = 'default',
  className,
}: {
  variant?: 'icon' | 'row';
  surface?: 'default' | 'dark';
  className?: string;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const isDark = mounted && resolvedTheme === 'dark';

  const handleToggle = () => {
    setTheme(isDark ? 'light' : 'dark');
  };

  const label = isDark ? 'Passer en mode clair' : 'Passer en mode sombre';

  if (variant === 'row') {
    const isDarkSurface = surface === 'dark';
    return (
      <button
        type="button"
        onClick={handleToggle}
        aria-label={label}
        aria-pressed={isDark}
        className={cn(
          'w-full flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-xs font-medium cursor-pointer transition-colors',
          isDarkSurface
            ? 'text-[#A6A199] hover:text-white hover:bg-[#1E1D1B]'
            : 'text-[#6E6B65] hover:text-[#141413] hover:bg-[#F0EDE6] dark:text-[#A09A90] dark:hover:text-[#F2EFE9] dark:hover:bg-[#262420]',
          className
        )}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          {isDark ? (
            <Sun className="w-3.5 h-3.5 shrink-0 text-[#FCE068]" />
          ) : (
            <Moon className="w-3.5 h-3.5 shrink-0 text-[#FF5218]" />
          )}
          <span className="truncate">{isDark ? 'Mode clair' : 'Mode sombre'}</span>
        </span>
        <span
          aria-hidden="true"
          className={cn(
            'inline-flex items-center w-8 h-4.5 rounded-full p-0.5 transition-colors shrink-0',
            isDark
              ? 'bg-[#FF5218] justify-end'
              : isDarkSurface
                ? 'bg-[#2E2C29] justify-start'
                : 'bg-[#DED9CE] justify-start'
          )}
        >
          <span className="w-3.5 h-3.5 rounded-full bg-white dark:bg-[#F2EFE9] shadow-xs" />
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      title={label}
      aria-label={label}
      aria-pressed={isDark}
      className={cn(
        'inline-flex items-center justify-center w-9 h-9 rounded-xl border cursor-pointer transition-colors shrink-0',
        surface === 'dark'
          ? 'border-[#2C2A27] bg-[#1E1D1B] text-[#E5E0D7] hover:text-white hover:border-[#FF5218]/60 hover:bg-[#262420]'
          : 'border-[#E8E5DE] bg-white text-[#3D3B37] hover:text-[#141413] hover:bg-[#F1EFEA] dark:border-[#2C2A26] dark:bg-[#1B1A18] dark:text-[#E5E0D7] dark:hover:text-white dark:hover:bg-[#262420]',
        className
      )}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-[#FCE068]" />
      ) : (
        <Moon className="w-4 h-4 text-[#3D3B37] dark:text-[#E5E0D7]" />
      )}
    </button>
  );
}
