'use client';

import Image from 'next/image';
import Link from 'next/link';
import { motion, useScroll, useSpring, useTransform } from 'motion/react';

function ScrollTransitionMark({ scrolled }: { scrolled: boolean }) {
  const { scrollY } = useScroll();
  const rawProgress = useTransform(scrollY, [12, 96], [0, 1]);
  const progress = useSpring(rawProgress, {
    stiffness: 260,
    damping: 28,
    mass: 0.65,
  });

  const encreOpacity = useTransform(progress, [0, 0.75], [1, 0]);
  const encreScale = useTransform(progress, [0, 1], [1, 0.72]);
  const encreY = useTransform(progress, [0, 1], [0, -10]);

  const orangeOpacity = useTransform(progress, [0.2, 1], [0, 1]);
  const orangeScale = useTransform(progress, [0, 1], [0.72, 1]);
  const orangeY = useTransform(progress, [0, 1], [10, 0]);
  const orangeRotate = useTransform(progress, [0, 1], [-10, 0]);

  return (
    <span
      className="relative w-7 h-7 rounded-lg flex items-center justify-center shrink-0 overflow-hidden"
      data-scrolled={scrolled ? 'true' : 'false'}
    >
      <motion.span
        style={{
          opacity: encreOpacity,
          scale: encreScale,
          y: encreY,
        }}
        className="absolute inset-0 flex items-center justify-center will-change-transform"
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
      </motion.span>

      <motion.span
        style={{
          opacity: orangeOpacity,
          scale: orangeScale,
          y: orangeY,
          rotate: orangeRotate,
        }}
        className="absolute inset-0 flex items-center justify-center will-change-transform"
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
      </motion.span>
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
