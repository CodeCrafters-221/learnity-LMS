'use client';

import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Award,
  BookOpen,
  Code2,
  Compass,
  Cpu,
  Crown,
  Flame,
  Layers,
  Rocket,
  Shield,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  Trophy,
} from 'lucide-react';

export type GamificationVisualSlot =
  | 'streak-flame'
  | 'shield-save'
  | 'level-up'
  | 'boss-victory';

/**
 * Emplacements recommandés pour des illustrations animées externes (Lottie .json / Rive .riv).
 * Chaque slot dispose déjà d'une animation vectorielle `motion/react` légère et compatible dark mode.
 * Pour brancher un Lottie/Rive plus tard, passez simplement `customIllustration={<Lottie ... />}`.
 */
export const ANIMATED_ILLUSTRATION_SLOTS: Record<
  GamificationVisualSlot,
  { location: string; recommendedAsset: string }
> = {
  'streak-flame': {
    location: 'Tableau de bord — Widget Série Bienveillante',
    recommendedAsset: 'Flamme dynamique qui grandit selon le nombre de jours de série',
  },
  'shield-save': {
    location: 'Tableau de bord — Bannière / Badge Bouclier de série',
    recommendedAsset: 'Bouclier lumineux qui s’active pour protéger un jour manqué',
  },
  'level-up': {
    location: 'Tableau de bord — Célébration de passage de niveau',
    recommendedAsset: 'Explosion d’étoiles / montée de rang',
  },
  'boss-victory': {
    location: 'Quiz final — Écran de victoire Défi Boss',
    recommendedAsset: 'Trophée ou couronne animée lors de la victoire contre un Boss',
  },
};

export function LevelIcon({
  name,
  className = 'w-5 h-5',
}: {
  name: string;
  className?: string;
}) {
  switch (name) {
    case 'Compass':
      return <Compass className={className} />;
    case 'Sparkles':
      return <Sparkles className={className} />;
    case 'Code2':
      return <Code2 className={className} />;
    case 'Layers':
      return <Layers className={className} />;
    case 'Flame':
      return <Flame className={className} />;
    case 'Shield':
      return <Shield className={className} />;
    case 'Cpu':
      return <Cpu className={className} />;
    case 'Rocket':
      return <Rocket className={className} />;
    case 'Trophy':
      return <Trophy className={className} />;
    case 'Crown':
      return <Crown className={className} />;
    case 'BookOpen':
      return <BookOpen className={className} />;
    case 'Target':
      return <Target className={className} />;
    default:
      return <Award className={className} />;
  }
}

interface GamificationVisualProps {
  slot: GamificationVisualSlot;
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
  /** Optional Lottie / Rive element to override the built-in motion/react animation */
  customIllustration?: ReactNode;
}

const SIZE_MAP = {
  sm: 'w-10 h-10',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
} as const;

const ICON_SIZE_MAP = {
  sm: 'w-5 h-5',
  md: 'w-6 h-6',
  lg: 'w-8 h-8',
} as const;

export function GamificationVisual({
  slot,
  size = 'md',
  active = true,
  customIllustration,
}: GamificationVisualProps) {
  const prefersReducedMotion = useReducedMotion();

  if (customIllustration) {
    return (
      <div className={`${SIZE_MAP[size]} flex items-center justify-center shrink-0`}>
        {customIllustration}
      </div>
    );
  }

  const boxClass = SIZE_MAP[size];
  const iconClass = ICON_SIZE_MAP[size];

  if (slot === 'streak-flame') {
    return (
      <div
        className={`relative ${boxClass} rounded-2xl flex items-center justify-center shrink-0 ${
          active
            ? 'bg-[#FFF3EC] dark:bg-[#FF5218]/15 text-[#FF5218]'
            : 'bg-muted text-muted-foreground'
        }`}
        aria-hidden="true"
      >
        {active && !prefersReducedMotion && (
          <motion.span
            className="absolute inset-0 rounded-2xl bg-[#FF5218]/20"
            animate={{ scale: [1, 1.14, 1], opacity: [0.45, 0.12, 0.45] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          />
        )}
        <motion.div
          animate={
            active && !prefersReducedMotion
              ? { y: [0, -2, 0], scale: [1, 1.08, 1] }
              : undefined
          }
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
          className="relative z-10"
        >
          <Flame className={`${iconClass} ${active ? 'fill-[#FF5218]/25' : ''}`} />
        </motion.div>
      </div>
    );
  }

  if (slot === 'shield-save') {
    return (
      <div
        className={`relative ${boxClass} rounded-2xl flex items-center justify-center shrink-0 bg-sky-500/12 text-sky-600 dark:text-sky-400`}
        aria-hidden="true"
      >
        {!prefersReducedMotion && (
          <motion.span
            className="absolute inset-0 rounded-2xl border border-sky-500/40"
            animate={{ scale: [1, 1.12, 1], opacity: [0.6, 0, 0.6] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          />
        )}
        <ShieldCheck className={`${iconClass} relative z-10`} />
      </div>
    );
  }

  if (slot === 'level-up') {
    return (
      <div
        className={`relative ${boxClass} rounded-2xl flex items-center justify-center shrink-0 bg-amber-500/15 text-amber-600 dark:text-amber-400`}
        aria-hidden="true"
      >
        {!prefersReducedMotion && (
          <motion.span
            className="absolute inset-0 rounded-2xl bg-amber-400/25"
            animate={{ rotate: [0, 90, 180], scale: [0.95, 1.08, 0.95] }}
            transition={{ duration: 4, repeat: Infinity, ease: 'linear' }}
          />
        )}
        <motion.div
          animate={!prefersReducedMotion ? { scale: [1, 1.12, 1] } : undefined}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          className="relative z-10"
        >
          <Sparkles className={iconClass} />
        </motion.div>
      </div>
    );
  }

  // boss-victory
  return (
    <div
      className={`relative ${boxClass} rounded-2xl flex items-center justify-center shrink-0 bg-[#FF5218]/15 text-[#FF5218]`}
      aria-hidden="true"
    >
      {!prefersReducedMotion && (
        <motion.span
          className="absolute -inset-1 rounded-2xl border-2 border-[#FF5218]/35"
          animate={{ scale: [0.96, 1.1, 0.96], opacity: [0.7, 0.15, 0.7] }}
          transition={{ duration: 2.1, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}
      <motion.div
        initial={!prefersReducedMotion ? { scale: 0.7, rotate: -10 } : undefined}
        animate={!prefersReducedMotion ? { scale: 1, rotate: 0 } : undefined}
        transition={{ type: 'spring', stiffness: 260, damping: 16 }}
        className="relative z-10 flex items-center justify-center"
      >
        <Crown className={`${iconClass} fill-[#FF5218]/20`} />
      </motion.div>
      <Swords className="w-3.5 h-3.5 absolute -bottom-1 -right-1 text-amber-500 bg-card rounded-full p-0.5 border border-border" />
    </div>
  );
}
