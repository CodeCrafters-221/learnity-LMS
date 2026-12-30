'use client';

import { Briefcase, Code2, Compass, GraduationCap } from 'lucide-react';

export const SEMESTERS_BY_LEVEL: Record<'L1' | 'L2' | 'L3', ('S1' | 'S2' | 'S3' | 'S4' | 'S5')[]> = {
  L1: ['S1', 'S2'],
  L2: ['S3', 'S4'],
  L3: ['S5'],
};

export const GOAL_OPTIONS = [
  {
    value: 'Découvrir la tech',
    shortLabel: 'Découvrir la tech',
    description: 'Bases du code & orientation',
    icon: Compass,
  },
  {
    value: 'Devenir développeur front-end',
    shortLabel: 'Développeur front-end',
    description: 'HTML, JS, React & Next.js',
    icon: Code2,
  },
  {
    value: 'Réussir mes examens UNCHK',
    shortLabel: 'Examens UNCHK',
    description: 'Fiches UE, quiz & lives',
    icon: GraduationCap,
  },
  {
    value: 'Me lancer en freelance',
    shortLabel: 'Freelance & projets',
    description: 'Portfolio & clients locaux',
    icon: Briefcase,
  },
] as const;

export const UNIVERSITIES = [
  'UNCHK — Université numérique Cheikh Hamidou Kane',
  'UCAD',
  'UGB',
  'Autre université / école',
] as const;

export const DEFAULT_FILIERE = "Informatique, Développement d'Applications (IDA)";

export function computeInitials(rawName: string): string {
  const cleaned = rawName.trim();
  if (!cleaned) return 'AD';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function getShortUniversity(univ: string): string {
  if (univ.startsWith('UNCHK')) return 'UNCHK';
  if (univ.startsWith('Autre')) return 'Université';
  return univ;
}

export function getShortFiliere(filiereName: string): string {
  const match = filiereName.match(/\(([^)]+)\)/);
  if (match?.[1]) return match[1];
  return filiereName.length > 22 ? `${filiereName.slice(0, 20)}…` : filiereName;
}

export function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}
