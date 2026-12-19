import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWhatsAppPaymentUrl, processPaymentWebhook, resolveCheckoutPrice } from './payment';
import { findPlanById } from './plans';
import { getSubscriptionStatus } from './subscription';
import type { Entitlement, PaymentRecord } from './types';

test('buildWhatsAppPaymentUrl encodes reference, offer, amount and user info', () => {
  const url = buildWhatsAppPaymentUrl({
    phoneNumber: '+221 77 123 45 67',
    reference: 'LRN-2026-1234',
    userName: 'Aminata Diallo',
    userEmail: 'aminata@exemple.com',
    label: 'Premium annuel',
    amountFcfa: 29000,
  });

  assert.ok(url.startsWith('https://wa.me/221771234567?text='));
  const decoded = decodeURIComponent(url.split('?text=')[1]);
  assert.ok(decoded.includes('LRN-2026-1234'));
  assert.ok(decoded.includes('Premium annuel'));
  assert.ok(decoded.includes('Aminata Diallo'));
  assert.ok(decoded.includes('aminata@exemple.com'));
});

test('resolveCheckoutPrice always uses server plan catalog price', () => {
  const plan = findPlanById('premium_monthly');
  assert.ok(plan);
  const resolved = resolveCheckoutPrice({ plan });
  assert.equal(resolved.amountFcfa, 3500);
  assert.deepEqual(resolved.scopes, ['all_courses']);
});

test('processPaymentWebhook is idempotent for already paid WhatsApp payment', () => {
  const plan = findPlanById('premium_monthly')!;
  const pending: PaymentRecord = {
    id: 'pay_1',
    reference: 'LRN-TEST-1',
    userId: 'u1',
    userName: 'Test User',
    planId: plan.id,
    label: plan.name,
    method: 'whatsapp',
    amountFcfa: plan.priceFcfa,
    status: 'pending',
    date: "Aujourd'hui",
  };

  const now = new Date('2026-12-01T10:00:00.000Z');
  const first = processPaymentWebhook({ payment: pending, existingEntitlements: [], plan, now });
  assert.equal(first.alreadyProcessed, false);
  assert.equal(first.updatedPayment.status, 'paid');
  assert.equal(first.createdOrExtendedEntitlements.length, 1);

  const second = processPaymentWebhook({
    payment: first.updatedPayment,
    existingEntitlements: first.createdOrExtendedEntitlements,
    plan,
    now,
  });
  assert.equal(second.alreadyProcessed, true);
  assert.equal(second.createdOrExtendedEntitlements.length, 0);
});

test('getSubscriptionStatus handles J-3 reminder, 5-day grace, and expiry', () => {
  const ent: Entitlement = {
    id: 'e1',
    userId: 'u1',
    scope: 'all_courses',
    planId: 'premium_monthly',
    startsAt: '2026-11-01T00:00:00.000Z',
    endsAt: '2026-12-01T00:00:00.000Z',
    source: 'payment',
    active: true,
  };

  const j2 = getSubscriptionStatus(ent, new Date('2026-11-29T12:00:00.000Z'));
  assert.equal(j2.status, 'active');
  assert.equal(j2.needsReminderJ3, true);

  const grace = getSubscriptionStatus(ent, new Date('2026-12-03T12:00:00.000Z'));
  assert.equal(grace.status, 'grace');
  assert.equal(grace.inGraceBanner, true);

  const expired = getSubscriptionStatus(ent, new Date('2026-12-07T12:00:00.000Z'));
  assert.equal(expired.status, 'expired');
});
