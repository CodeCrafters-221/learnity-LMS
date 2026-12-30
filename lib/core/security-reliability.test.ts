import crypto from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { generatePaymentReference, verifyProviderWebhookSignature } from './payment';
import { computeCertificateHash, XP_REWARD_AMOUNTS } from './gamification-engine';
import { XP_REWARDS } from './xp';
import { executeInIsolatedSandbox } from '../server/code-sandbox';

test('generatePaymentReference produces collision-resistant LRN-YYYY-XXXXXXXX tokens', () => {
  const seen = new Set<string>();
  const refDate = new Date('2026-06-15T12:00:00Z');
  for (let i = 0; i < 500; i++) {
    const ref = generatePaymentReference(refDate);
    assert.match(ref, /^LRN-2026-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
    seen.add(ref);
  }
  assert.equal(seen.size, 500);
});

test('verifyWebhookSignature validates Wave t=<ts>,v1=<hex> format and rejects expired/tampered payloads', async () => {
  const secret = 'wave_test_secret_123';
  const rawBody = JSON.stringify({ event: 'checkout.session.completed', amount: 3500 });
  const nowSec = Math.floor(Date.now() / 1000);
  const validHex = crypto
    .createHmac('sha256', secret)
    .update(`${nowSec}${rawBody}`)
    .digest('hex');

  const ok = await verifyProviderWebhookSignature({
    provider: 'wave',
    rawBody,
    signatureHeader: `t=${nowSec},v1=${validHex}`,
    secret,
  });
  assert.equal(ok.valid, true);

  const tampered = await verifyProviderWebhookSignature({
    provider: 'wave',
    rawBody: rawBody + ' ',
    signatureHeader: `t=${nowSec},v1=${validHex}`,
    secret,
  });
  assert.equal(tampered.valid, false);

  const expiredTs = nowSec - 600;
  const expiredHex = crypto
    .createHmac('sha256', secret)
    .update(`${expiredTs}${rawBody}`)
    .digest('hex');
  const expired = await verifyProviderWebhookSignature({
    provider: 'wave',
    rawBody,
    signatureHeader: `t=${expiredTs},v1=${expiredHex}`,
    secret,
  });
  assert.equal(expired.valid, false);
});

test('computeCertificateHash generates deterministic HMAC-SHA256 hex digest sensitive to secret', async () => {
  const h1 = await computeCertificateHash('LRN-CERT-2026-ABCD1234', 'u1', 'c1', 'secret_a');
  const h2 = await computeCertificateHash('LRN-CERT-2026-ABCD1234', 'u1', 'c1', 'secret_a');
  const h3 = await computeCertificateHash('LRN-CERT-2026-ABCD1234', 'u1', 'c1', 'secret_b');

  assert.match(h1, /^[a-f0-9]{64}$/);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});

test('XP_REWARDS is aligned with XP_REWARD_AMOUNTS single source of truth', () => {
  assert.equal(XP_REWARDS.lesson_complete, XP_REWARD_AMOUNTS.lesson_complete);
  assert.equal(XP_REWARDS.quiz_pass, XP_REWARD_AMOUNTS.quiz_pass);
  assert.equal(XP_REWARDS.quiz_perfect, XP_REWARD_AMOUNTS.quiz_perfect);
  assert.equal(XP_REWARDS.exercise_done, XP_REWARD_AMOUNTS.exercise_done);
});

test('executeInIsolatedSandbox runs valid JS and blocks prototype-chain sandbox escape', async () => {
  const normal = await executeInIsolatedSandbox({
    language: 'javascript',
    files: { html: '', css: '', js: 'const sum = (a, b) => a + b; console.log(sum(2, 3));', ts: '' },
    tests: [
      {
        id: 't1',
        label: 'sum(2, 3) === 5',
        kind: 'js_eval',
        assertionCode: 'sum(2, 3) === 5',
      },
    ],
  });
  assert.equal(normal.ok, true);
  assert.equal(normal.allPassed, true);
  assert.equal(normal.consoleLines[0]?.text, '5');

  const escapeAttempt = await executeInIsolatedSandbox({
    language: 'javascript',
    files: {
      html: '',
      css: '',
      js: `
        const p = ({}).constructor.constructor('return process')();
        console.log(typeof p);
      `,
      ts: '',
    },
  });
  assert.equal(escapeAttempt.ok, false);
  assert.equal(escapeAttempt.consoleLines.length, 0);
});
