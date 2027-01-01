import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isUnchkEmail,
  canAccessUnchk,
  isPendingUnchkVerification,
  getUserAudience,
  isReinforcementPlan,
} from './unchk-access';
import { getAccess } from './access';
import type { Entitlement, User } from './types';

test('isUnchkEmail accepts valid prenom.nom@unchk.edu.sn formats and rejects spoofing', () => {
  assert.equal(isUnchkEmail('aminata.diallo@unchk.edu.sn'), true);
  assert.equal(isUnchkEmail('  Mamadou-Lamine.Diop1@UNCHK.EDU.SN '), true);
  assert.equal(isUnchkEmail('a.b.c@unchk.edu.sn'), true);

  // Rejects missing dot, consecutive dots, wrong domains, spoofing subdomains
  assert.equal(isUnchkEmail('aminata@unchk.edu.sn'), false);
  assert.equal(isUnchkEmail('aminata..diallo@unchk.edu.sn'), false);
  assert.equal(isUnchkEmail('.diallo@unchk.edu.sn'), false);
  assert.equal(isUnchkEmail('aminata.@unchk.edu.sn'), false);
  assert.equal(isUnchkEmail('aminata.diallo@unchk.edu.sn.evil.com'), false);
  assert.equal(isUnchkEmail('aminata.diallo@gmail.com'), false);
  assert.equal(isUnchkEmail(''), false);
  assert.equal(isUnchkEmail(null), false);
});

test('canAccessUnchk enforces verified UNCHK email or staff role', () => {
  assert.equal(canAccessUnchk(null), false);
  assert.equal(
    canAccessUnchk({ email: 'user@gmail.com', emailVerified: true, role: 'learner' }),
    false
  );
  assert.equal(
    canAccessUnchk({ email: 'prenom.nom@unchk.edu.sn', emailVerified: false, role: 'learner' }),
    false
  );
  assert.equal(
    canAccessUnchk({ email: 'prenom.nom@unchk.edu.sn', emailVerified: true, role: 'learner' }),
    true
  );
  assert.equal(
    canAccessUnchk({ email: 'admin@learnity.sn', emailVerified: false, role: 'Admin' }),
    true
  );
  assert.equal(
    canAccessUnchk({ email: 'prof@learnity.sn', emailVerified: true, roleName: 'Instructor' }),
    true
  );
});

test('isPendingUnchkVerification and getUserAudience classify the 3 user forms', () => {
  const pending = { email: 'moussa.ndiaye@unchk.edu.sn', emailVerified: false, role: 'learner' };
  const verified = { email: 'moussa.ndiaye@unchk.edu.sn', emailVerified: true, role: 'learner' };
  const standard = { email: 'awa@gmail.com', emailVerified: true, role: 'learner' };
  const staff = { email: 'admin@learnity.sn', emailVerified: true, role: 'SuperAdmin' };

  assert.equal(isPendingUnchkVerification(pending), true);
  assert.equal(isPendingUnchkVerification(verified), false);
  assert.equal(isPendingUnchkVerification(standard), false);
  assert.equal(isPendingUnchkVerification(staff), false);

  assert.equal(getUserAudience(pending), 'learnity_learner');
  assert.equal(getUserAudience(verified), 'unchk_student');
  assert.equal(getUserAudience(standard), 'learnity_learner');
  assert.equal(getUserAudience(staff), 'staff');
});

test('isReinforcementPlan detects any reinforcement or bundled plan', () => {
  assert.equal(
    isReinforcementPlan({ id: 'renfo_monthly', scopes: ['reinforcement'], displayOn: 'reinforcement' }),
    true
  );
  assert.equal(
    isReinforcementPlan({
      id: 'premium_renfo',
      scopes: ['all_courses', 'reinforcement'],
      displayOn: 'reinforcement',
    }),
    true
  );
  assert.equal(
    isReinforcementPlan({ id: 'premium_monthly', scopes: ['all_courses'], displayOn: 'public' }),
    false
  );
});

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'u_1',
    name: 'Test User',
    initials: 'TU',
    email: 'test@gmail.com',
    emailVerified: true,
    role: 'learner',
    goal: 'Découvrir la tech',
    level: 'Débutant',
    technologies: ['JavaScript'],
    academic: {
      isStudent: false,
      university: '',
      filiere: '',
      level: 'L1',
      semester: 'S1',
    },
    streakDays: 1,
    notifications: {
      emailReminders: true,
      liveSessionAlerts: true,
      weeklyTip: false,
      questionReplies: true,
    },
    ...overrides,
  };
}

test('getAccess denies reinforcement metadata and lessons to non-UNCHK and unverified UNCHK users even with entitlements', () => {
  const renfoCourse = { id: 'c_renfo', kind: 'reinforcement' as const };
  const renfoEnt: Entitlement[] = [
    {
      id: 'e1',
      userId: 'u_1',
      scope: 'reinforcement',
      startsAt: new Date(Date.now() - 1000).toISOString(),
      endsAt: null,
      source: 'payment',
      active: true,
    },
  ];

  const guestAccess = getAccess(null, [], renfoCourse);
  assert.equal(guestAccess.canViewMeta, false);
  assert.equal(guestAccess.hasPaidEntitlement, false);
  assert.equal(guestAccess.reason, 'locked_auth');

  const nonUnchkAccess = getAccess(makeUser({ email: 'awa@gmail.com' }), renfoEnt, renfoCourse);
  assert.equal(nonUnchkAccess.canViewMeta, false);
  assert.equal(nonUnchkAccess.hasPaidEntitlement, false);
  assert.equal(nonUnchkAccess.reason, 'locked_auth');

  const unverifiedUnchkAccess = getAccess(
    makeUser({ email: 'awa.diop@unchk.edu.sn', emailVerified: false }),
    renfoEnt,
    renfoCourse
  );
  assert.equal(unverifiedUnchkAccess.canViewMeta, false);
  assert.equal(unverifiedUnchkAccess.hasPaidEntitlement, false);
  assert.equal(unverifiedUnchkAccess.reason, 'locked_auth');

  const verifiedUnchkNoPass = getAccess(
    makeUser({ email: 'awa.diop@unchk.edu.sn', emailVerified: true }),
    [],
    renfoCourse
  );
  assert.equal(verifiedUnchkNoPass.canViewMeta, true);
  assert.equal(verifiedUnchkNoPass.hasPaidEntitlement, false);
  assert.equal(verifiedUnchkNoPass.reason, 'locked_paywall');

  const verifiedUnchkWithPass = getAccess(
    makeUser({ email: 'awa.diop@unchk.edu.sn', emailVerified: true }),
    renfoEnt,
    renfoCourse
  );
  assert.equal(verifiedUnchkWithPass.canViewMeta, true);
  assert.equal(verifiedUnchkWithPass.hasPaidEntitlement, true);
  assert.equal(verifiedUnchkWithPass.canAccessLesson({ id: 'l1', previewRank: null }), true);
});
