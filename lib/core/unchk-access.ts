import { isStaffRole } from './rbac';

export type UserAudience = 'staff' | 'unchk_student' | 'learnity_learner';

export interface UnchkAccessSubject {
  email?: string | null;
  emailVerified?: boolean | null;
  role?: string | null;
  roleName?: string | null;
}

const UNCHK_DOMAIN = '@unchk.edu.sn';
const UNCHK_LOCAL_PART_RE = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/;

/**
 * Validates institutional UNCHK student emails following `prenom.nom@unchk.edu.sn`
 * (allowing composed names with hyphens/digits and multiple dot segments, rejecting `..`).
 */
export function isUnchkEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (normalized.length > 254) return false;
  if (!normalized.endsWith(UNCHK_DOMAIN)) return false;
  const atIndex = normalized.indexOf('@');
  if (atIndex <= 0 || normalized.indexOf('@', atIndex + 1) !== -1) return false;

  const localPart = normalized.slice(0, atIndex);
  if (!localPart.includes('.') || localPart.includes('..')) return false;
  return UNCHK_LOCAL_PART_RE.test(localPart);
}

function resolveSubjectRole(subject: UnchkAccessSubject | null | undefined): string | null {
  return subject?.roleName ?? subject?.role ?? null;
}

/**
 * Single source of truth for UNCHK data confidentiality.
 * Grants access only to platform staff or verified `@unchk.edu.sn` accounts.
 */
export function canAccessUnchk(subject: UnchkAccessSubject | null | undefined): boolean {
  if (!subject) return false;
  if (isStaffRole(resolveSubjectRole(subject))) return true;
  return isUnchkEmail(subject.email) && subject.emailVerified === true;
}

/**
 * True when a user signed up with a valid `@unchk.edu.sn` address
 * but has not yet confirmed email ownership.
 */
export function isPendingUnchkVerification(
  subject: UnchkAccessSubject | null | undefined
): boolean {
  if (!subject) return false;
  if (isStaffRole(resolveSubjectRole(subject))) return false;
  return isUnchkEmail(subject.email) && subject.emailVerified !== true;
}

export function getUserAudience(
  subject: UnchkAccessSubject | null | undefined
): UserAudience {
  if (!subject) return 'learnity_learner';
  if (isStaffRole(resolveSubjectRole(subject))) return 'staff';
  if (canAccessUnchk(subject)) return 'unchk_student';
  return 'learnity_learner';
}

export function isReinforcementPlan(
  plan: {
    id?: string;
    scopes?: readonly string[];
    displayOn?: string;
  } | null | undefined
): boolean {
  if (!plan) return false;
  if (plan.displayOn === 'reinforcement') return true;
  if (plan.scopes?.includes('reinforcement')) return true;
  return Boolean(plan.id && (plan.id.startsWith('renfo') || plan.id === 'premium_renfo'));
}
