import Image from 'next/image';
import Link from 'next/link';

function ScrollTransitionMark({ scrolled }: { scrolled: boolean }) {
  return (
    <span
      className="relative w-7 h-7 rounded-lg flex items-center justify-center shrink-0 overflow-hidden"
      data-scrolled={scrolled ? 'true' : 'false'}
    >
      <span
        aria-hidden={!scrolled}
        className={`absolute inset-0 flex items-center justify-center will-change-transform transition-[opacity,transform] duration-300 ease-out ${
          scrolled ? 'opacity-0 scale-[0.72] -translate-y-2.5' : 'opacity-100 scale-100 translate-y-0'
        }`}
      >
        <Image
          src="/assets/aistudio/learnity-symbole-encre_d6a72ff1.png"
          alt=""
          width={28}
          height={28}
          referrerPolicy="no-referrer"
          className="w-7 h-7 object-contain"
          priority
        />
      </span>

      <span
        aria-hidden={scrolled}
        className={`absolute inset-0 flex items-center justify-center will-change-transform transition-[opacity,transform] duration-300 ease-out ${
          scrolled
            ? 'opacity-100 scale-100 translate-y-0 rotate-0'
            : 'opacity-0 scale-[0.72] translate-y-2.5 -rotate-[10deg]'
        }`}
      >
        <Image
          src="/assets/aistudio/learnity-symbole-orange_bec329c0.png"
          alt=""
          width={28}
          height={28}
          referrerPolicy="no-referrer"
          className="w-7 h-7 object-contain"
          priority
        />
      </span>
    </span>
  );
}

export function BrandLogo({
  theme = 'light',
  badge,
  href = '/',
  scrolled = false,
  scrollTransition = false,
}: {
  theme?: 'light' | 'dark';
  badge?: string;
  href?: string;
  scrolled?: boolean;
  scrollTransition?: boolean;
}) {
  const isDark = theme === 'dark';
  const showOrange = !isDark && scrollTransition && scrolled;

  return (
    <Link
      href={href}
      data-logo-state={isDark ? 'dark' : showOrange ? 'orange' : 'encre'}
      className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5218] rounded-lg"
    >
      {isDark ? (
        <span className="w-7 h-7 rounded-lg bg-white p-[3px] flex items-center justify-center shrink-0 overflow-hidden">
          <Image
            src="/assets/aistudio/learnity-symbole-blanc_c5deaeab.png"
            alt=""
            width={22}
            height={22}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain"
            priority
          />
        </span>
      ) : scrollTransition ? (
        <ScrollTransitionMark scrolled={scrolled} />
      ) : (
        <span className="relative w-7 h-7 rounded-lg flex items-center justify-center shrink-0 overflow-hidden">
          <Image
            src="/assets/aistudio/learnity-symbole-encre_d6a72ff1.png"
            alt=""
            width={28}
            height={28}
            referrerPolicy="no-referrer"
            className="w-7 h-7 object-contain"
            priority
          />
        </span>
      )}
      <span
        className={`text-lg font-extrabold tracking-tight ${
          isDark ? 'text-white' : 'text-[#141413]'
        }`}
      >
        learnity
      </span>
      {badge && (
        <span className="ml-1 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded bg-[#FF5218] text-white">
          {badge}
        </span>
      )}
    </Link>
  );
}
