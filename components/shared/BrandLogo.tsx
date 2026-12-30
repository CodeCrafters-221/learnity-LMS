import Image from 'next/image';
import Link from 'next/link';

export function BrandLogo({
  theme = 'light',
  badge,
  href = '/',
}: {
  theme?: 'light' | 'dark';
  badge?: string;
  href?: string;
}) {
  const isDark = theme === 'dark';

  return (
    <Link
      href={href}
      data-logo-state={isDark ? 'dark' : 'encre'}
      className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] rounded-lg"
    >
      {isDark ? (
        <span className="w-8 h-8 rounded-lg bg-white dark:bg-white p-[3px] flex items-center justify-center shrink-0 overflow-hidden">
          <Image
            src="/assets/aistudio/learnity-symbole-blanc_c5deaeab.png"
            alt=""
            width={26}
            height={26}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain"
            priority
          />
        </span>
      ) : (
        <span className="relative w-8 h-8 rounded-lg flex items-center justify-center shrink-0 overflow-hidden dark:bg-primary dark:p-[3px]">
          <Image
            src="/assets/aistudio/learnity-symbole-encre_d6a72ff1.png"
            alt=""
            width={32}
            height={32}
            referrerPolicy="no-referrer"
            className="w-8 h-8 object-contain dark:hidden"
            priority
          />
          <Image
            src="/assets/aistudio/learnity-symbole-blanc_c5deaeab.png"
            alt=""
            width={26}
            height={26}
            referrerPolicy="no-referrer"
            className="hidden dark:block w-full h-full object-contain"
          />
        </span>
      )}
      <span
        className={`font-brand text-[22px] font-extrabold tracking-[-0.035em] leading-none ${
          isDark ? 'text-white' : 'text-foreground'
        }`}
      >
        learn<span className={isDark ? 'text-[#FF5218]' : 'dark:text-[#FF5218]'}>ity</span>
      </span>
      {badge && (
        <span className="ml-1 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded bg-[#FF5218] text-white">
          {badge}
        </span>
      )}
    </Link>
  );
}
