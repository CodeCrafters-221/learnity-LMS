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
            ? 'text-[#968F85] hover:text-[#EAE4DA] hover:bg-[#262421]'
            : 'text-[#6E6B65] hover:text-[#141413] hover:bg-[#F0EDE6] dark:text-[#968F85] dark:hover:text-[#EAE4DA] dark:hover:bg-[#272421]',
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
          ? 'border-[#2F2C29] bg-[#1F1D1B] text-[#D8D1C6] hover:text-[#EAE4DA] hover:border-[#EAE4DA]/35 hover:bg-[#272421]'
          : 'border-[#E8E5DE] bg-white text-[#3D3B37] hover:text-[#141413] hover:bg-[#F1EFEA] dark:border-[#2F2C29] dark:bg-[#1F1D1B] dark:text-[#D8D1C6] dark:hover:text-[#EAE4DA] dark:hover:border-[#EAE4DA]/35 dark:hover:bg-[#2D2A27]',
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
