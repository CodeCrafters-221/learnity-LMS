import type { usePreloadedQuery } from 'convex/react';
import type { api } from '@/convex/_generated/api';
import type { User } from '@/lib/core/types';

export const ALL_TECHS = ['JavaScript', 'React', 'Next.js', 'Node.js', 'Flutter', 'IA', 'Figma'];

export const AVATAR_COLORS = [
  { hex: '#141413', label: 'Noir' },
  { hex: '#FF5218', label: 'Orange' },
  { hex: '#1D9A56', label: 'Vert' },
  { hex: '#2563EB', label: 'Bleu' },
  { hex: '#7C3AED', label: 'Violet' },
  { hex: '#D97706', label: 'Ambre' },
];

export const UNIVERSITIES = [
  'UNCHK — Université numérique Cheikh Hamidou Kane',
  'UNCHK',
  'UCAD',
  'UGB',
  'Autre',
];

export const SEMESTERS_BY_LEVEL: Record<'L1' | 'L2' | 'L3', ('S1' | 'S2' | 'S3' | 'S4' | 'S5')[]> = {
  L1: ['S1', 'S2'],
  L2: ['S3', 'S4'],
  L3: ['S5'],
};

export function mapConvexUserToLegacy(
  me: NonNullable<ReturnType<typeof usePreloadedQuery<typeof api.users.me>>>
): User {
  const roleMap: Record<string, User['role']> = {
    Student: 'learner',
    Instructor: 'Instructor',
    Admin: 'admin',
    SuperAdmin: 'SuperAdmin',
  };
  return {
    id: String(me._id),
    name: me.name,
    initials: me.initials,
    avatarColor: me.avatarColor,
    email: me.email,
    emailVerified: me.emailVerified,
    role: roleMap[me.roleName] ?? 'learner',
    goal: me.goal,
    level: me.level,
    technologies: me.technologies,
    academic: me.academic,
    streakDays: me.streakDays,
    notifications: me.notifications,
    onboardingCompleted: me.onboardingCompleted,
  };
}
