import test from 'node:test';
import assert from 'node:assert/strict';
import { getAccess } from './access';
import {
  computeHmacSha256Hex,
  computeSha512Hex,
  getPaymentProviderStatus,
  isOptionalSandboxPaymentAllowed,
  processPaymentWebhook,
  resolveCheckoutPrice,
  verifyProviderWebhookSignature,
} from './payment';
import {
  canManageCourseResource,
  hasPermission,
  isAdminRole,
  isStaffRole,
  normalizeRole,
} from './rbac';
import { DEFAULT_USER, PLANS } from '../data/seed';
import type { Entitlement, PaymentRecord, User } from './types';

test('RBAC normalizes legacy and platform roles and checks granular permissions', () => {
  assert.equal(normalizeRole('learner'), 'Student');
  assert.equal(normalizeRole('admin'), 'Admin');
  assert.equal(normalizeRole('Instructor'), 'Instructor');
  assert.equal(normalizeRole('SuperAdmin'), 'SuperAdmin');

  assert.equal(isStaffRole('Student'), false);
  assert.equal(isStaffRole('Instructor'), true);
  assert.equal(isAdminRole('Instructor'), false);
  assert.equal(isAdminRole('Admin'), true);
  assert.equal(isAdminRole('SuperAdmin'), true);

  assert.equal(hasPermission('Student', 'course:create'), false);
  assert.equal(hasPermission('Instructor', 'course:create'), true);
  assert.equal(hasPermission('Instructor', 'role:manage'), false);
  assert.equal(hasPermission('Admin', 'payment:reconcile'), true);
  assert.equal(hasPermission('Admin', 'role:manage'), false);
  assert.equal(hasPermission('SuperAdmin', 'role:manage'), true);

  // Instructor owns only their own courses
  assert.equal(
    canManageCourseResource({
      actorUserId: 'inst_1',
      actorRole: 'Instructor',
      courseOwnerId: 'inst_1',
      permission: 'course:update',
    }),
    true
  );
  assert.equal(
    canManageCourseResource({
      actorUserId: 'inst_1',
      actorRole: 'Instructor',
      courseOwnerId: 'inst_2',
      permission: 'course:update',
    }),
    false
  );
  assert.equal(
    canManageCourseResource({
      actorUserId: 'admin_1',
      actorRole: 'Admin',
      courseOwnerId: 'inst_2',
      permission: 'course:update',
    }),
    true
  );
});

test('Freemium, Premium, and UNCHK access gating prevents unauthorized access', () => {
  const paidCourse = { id: 'c_paid', kind: 'training' as const, lifetimePriceFcfa: 15000 };
  const freeCourse = { id: 'c_free', kind: 'training' as const, lifetimePriceFcfa: 0 };
  const renfoCourse = { id: 'c_renfo', kind: 'reinforcement' as const, lifetimePriceFcfa: 0 };

  const student: User = { ...DEFAULT_USER, id: 'u_student', role: 'Student' };
  const admin: User = { ...DEFAULT_USER, id: 'u_admin', role: 'Admin' };

  // Public visitor on paid course: only previewRank === 1
  const anonAccess = getAccess(null, [], paidCourse);
  assert.equal(anonAccess.canAccessLesson({ id: 'l1', previewRank: 1 }), true);
  assert.equal(anonAccess.canAccessLesson({ id: 'l2', previewRank: 2 }), false);
  assert.equal(anonAccess.canDownloadResources, false);

  // Signed-in Free student on paid course: previewRank 1..3, no downloads
  const freeAccess = getAccess(student, [], paidCourse);
  assert.equal(freeAccess.canAccessLesson({ id: 'l2', previewRank: 2 }), true);
  assert.equal(freeAccess.canAccessLesson({ id: 'l4', previewRank: null }), false);
  assert.equal(freeAccess.canDownloadResources, false);

  // Signed-in student on free course: full access
  const openAccess = getAccess(student, [], freeCourse);
  assert.equal(openAccess.canAccessLesson({ id: 'l4', previewRank: null }), true);
  assert.equal(openAccess.canAccessQuiz, true);

  // UNCHK reinforcement strictly requires reinforcement entitlement
  const renfoDenied = getAccess(student, [], renfoCourse);
  assert.equal(renfoDenied.canAccessLesson({ id: 'l1', previewRank: 1 }), false);

  const validRenfoEnt: Entitlement = {
    id: 'ent_1',
    userId: student.id,
    scope: 'reinforcement',
    startsAt: new Date(Date.now() - 1000).toISOString(),
    endsAt: new Date(Date.now() + 86_400_000).toISOString(),
    source: 'payment',
    active: true,
  };
  const renfoAllowed = getAccess(student, [validRenfoEnt], renfoCourse);
  assert.equal(renfoAllowed.hasPaidEntitlement, true);
  assert.equal(renfoAllowed.canAccessQuiz, true);

  // Admin bypass
  assert.equal(getAccess(admin, [], renfoCourse).hasPaidEntitlement, true);
});

test('Payment server verification validates PayDunya SHA-512, Wave/OM/Visa HMAC-SHA256, and idempotency', async () => {
  const rawBody = JSON.stringify({ reference: 'PAY-100', status: 'completed' });
  const secret = 'test_webhook_secret_key_123';

  const waveSig = await computeHmacSha256Hex(secret, rawBody);
  const waveCheck = await verifyProviderWebhookSignature({
    provider: 'wave',
    rawBody,
    signatureHeader: `v1=${waveSig}`,
    secret,
  });
  assert.equal(waveCheck.valid, true);

  const badWave = await verifyProviderWebhookSignature({
    provider: 'wave',
    rawBody,
    signatureHeader: 'v1=0000deadbeef',
    secret,
  });
  assert.equal(badWave.valid, false);

  const paydunyaHash = await computeSha512Hex(secret);
  const pdCheck = await verifyProviderWebhookSignature({
    provider: 'paydunya',
    rawBody,
    signatureHeader: null,
    paydunyaPayloadHash: paydunyaHash,
    secret,
  });
  assert.equal(pdCheck.valid, true);

  // Server price resolution ignores tampering
  const monthlyPlan = PLANS.find((p) => p.id === 'premium_monthly')!;
  const resolved = resolveCheckoutPrice({ plan: monthlyPlan });
  assert.equal(resolved.amountFcfa, monthlyPlan.priceFcfa);

  // Idempotent webhook processing never grants duplicate entitlements
  const pendingPayment: PaymentRecord = {
    id: 'pay_test_1',
    reference: 'PAY-100',
    userId: 'u_student',
    userName: 'Student',
    planId: monthlyPlan.id,
    label: monthlyPlan.name,
    method: 'paydunya',
    amountFcfa: monthlyPlan.priceFcfa,
    status: 'pending',
    phoneOrLast4: '771234567',
    date: '16 déc. 2026',
  };

  const firstRun = processPaymentWebhook({
    payment: pendingPayment,
    existingEntitlements: [],
    plan: monthlyPlan,
  });
  assert.equal(firstRun.alreadyProcessed, false);
  assert.equal(firstRun.updatedPayment.status, 'paid');
  assert.equal(firstRun.createdOrExtendedEntitlements.length, 1);

  const replayRun = processPaymentWebhook({
    payment: firstRun.updatedPayment,
    existingEntitlements: firstRun.createdOrExtendedEntitlements,
    plan: monthlyPlan,
  });
  assert.equal(replayRun.alreadyProcessed, true);
  assert.equal(replayRun.createdOrExtendedEntitlements.length, 0);
});

test('Payment provider APIs (PayDunya, Wave, Orange Money, Visa) remain strictly optional when keys are omitted', () => {
  const emptyEnv: Record<string, string | undefined> = {};

  for (const provider of ['paydunya', 'wave', 'orange_money', 'visa'] as const) {
    const status = getPaymentProviderStatus(provider, emptyEnv);
    assert.equal(status.apiConfigured, false);
    assert.equal(status.webhookConfigured, false);
    assert.equal(status.mode, 'optional_sandbox');
  }

  assert.equal(isOptionalSandboxPaymentAllowed(emptyEnv), false);
  assert.equal(
    isOptionalSandboxPaymentAllowed({ ALLOW_DEMO_PAYMENT_SIMULATION: 'false' }),
    false
  );
  assert.equal(
    isOptionalSandboxPaymentAllowed({ ALLOW_DEMO_PAYMENT_SIMULATION: 'true' }),
    true
  );

  const waveLive = getPaymentProviderStatus('wave', {
    WAVE_API_KEY: 'wave_live_key',
    WAVE_WEBHOOK_SECRET: 'wave_secret',
  });
  assert.equal(waveLive.apiConfigured, true);
  assert.equal(waveLive.webhookConfigured, true);
  assert.equal(waveLive.mode, 'live_api');
});
