import type { Entitlement, SubscriptionStatus } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;
export const GRACE_DAYS = 5;
export const REMINDER_DAYS_BEFORE = 3;

/**
 * BR-06 & Section 4.3:
 * - Active: startsAt <= now <= endsAt
 * - J-3 reminder flag when 0 <= daysRemaining <= 3
 * - Grace: endsAt < now <= endsAt + 5 days (access kept!)
 * - Expired: now > endsAt + 5 days
 */
export function getSubscriptionStatus(
  entitlement: Entitlement | null,
  now: Date = new Date()
): {
  status: SubscriptionStatus;
  daysRemaining: number;
  graceDaysRemaining: number;
  needsReminderJ3: boolean;
  inGraceBanner: boolean;
} {
  if (!entitlement || !entitlement.active) {
    return {
      status: 'free',
      daysRemaining: 0,
      graceDaysRemaining: 0,
      needsReminderJ3: false,
      inGraceBanner: false,
    };
  }

  if (entitlement.endsAt === null) {
    return {
      status: 'active',
      daysRemaining: 9999,
      graceDaysRemaining: 0,
      needsReminderJ3: false,
      inGraceBanner: false,
    };
  }

  const endMs = new Date(entitlement.endsAt).getTime();
  const nowMs = now.getTime();
  const diffMs = endMs - nowMs;

  if (diffMs >= 0) {
    const daysRemaining = Math.ceil(diffMs / DAY_MS);
    return {
      status: 'active',
      daysRemaining,
      graceDaysRemaining: 0,
      needsReminderJ3: daysRemaining <= REMINDER_DAYS_BEFORE,
      inGraceBanner: false,
    };
  }

  const overdueMs = Math.abs(diffMs);
  const graceWindowMs = GRACE_DAYS * DAY_MS;

  if (overdueMs <= graceWindowMs) {
    const graceDaysRemaining = Math.ceil((graceWindowMs - overdueMs) / DAY_MS);
    return {
      status: 'grace',
      daysRemaining: 0,
      graceDaysRemaining,
      needsReminderJ3: false,
      inGraceBanner: true,
    };
  }

  return {
    status: 'expired',
    daysRemaining: 0,
    graceDaysRemaining: 0,
    needsReminderJ3: false,
    inGraceBanner: false,
  };
}

/**
 * Section 4.3 Rule 5 & BR-12:
 * Renewing during 'active' or 'grace' extends from the existing endsAt (not today).
 * Switching plans starts the new period at the end of the current one.
 */
export function computeRenewalEndsAt(
  currentEndsAt: string | null,
  durationDays: number,
  now: Date = new Date()
): string {
  const nowMs = now.getTime();
  let anchorMs = nowMs;

  if (currentEndsAt) {
    const existingMs = new Date(currentEndsAt).getTime();
    const graceCutoff = existingMs + GRACE_DAYS * DAY_MS;
    if (nowMs <= graceCutoff) {
      anchorMs = existingMs;
    }
  }

  return new Date(anchorMs + durationDays * DAY_MS).toISOString();
}
