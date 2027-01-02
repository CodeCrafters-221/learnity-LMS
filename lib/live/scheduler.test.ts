import assert from 'node:assert/strict';
import { InMemoryLiveScheduler } from './scheduler';
import {
  isDuplexLanguageSupported,
  normalizeLiveLanguage,
} from './types';

function runLiveSchedulerTests() {
  const baseTime = 1_700_000_000_000;

  // 1. Language gating for gemini-live-duplex-1
  assert.equal(isDuplexLanguageSupported('en'), true);
  assert.equal(isDuplexLanguageSupported('en-US'), true);
  assert.equal(isDuplexLanguageSupported('EN_GB'), true);
  assert.equal(isDuplexLanguageSupported('fr'), false);
  assert.equal(isDuplexLanguageSupported('fr-SN'), false);
  assert.equal(normalizeLiveLanguage(''), 'fr');

  // 2. Concurrent clicks when 1 slot is free: User A gets slot, User B is queued at #1
  {
    const scheduler = new InMemoryLiveScheduler({
      maxConcurrentSessions: 1,
      maxDurationSec: 600,
      heartbeatGraceSec: 75,
      queueEntryTtlSec: 45,
    });

    const resA = scheduler.requestSlot('user_a', 'en', baseTime);
    const resB = scheduler.requestSlot('user_b', 'en', baseTime);
    const resC = scheduler.requestSlot('user_c', 'en', baseTime + 10);

    assert.equal(resA.status, 'granted');
    assert.equal(resB.status, 'queued');
    assert.equal(resC.status, 'queued');
    if (resB.status === 'queued') assert.equal(resB.position, 1);
    if (resC.status === 'queued') assert.equal(resC.position, 2);

    // Idempotent retry by User A does not consume another slot
    const retryA = scheduler.requestSlot('user_a', 'en', baseTime + 5_000);
    assert.equal(retryA.status, 'granted');
    if (resA.status === 'granted' && retryA.status === 'granted') {
      assert.equal(retryA.lease.sessionId, resA.lease.sessionId);
    }

    // Security: User B cannot heartbeat or release User A's session
    if (resA.status === 'granted') {
      const hijackHb = scheduler.heartbeat('user_b', resA.lease.sessionId, baseTime + 10_000);
      assert.equal(hijackHb.ok, false);
      if (!hijackHb.ok) assert.equal(hijackHb.code, 'FORBIDDEN');

      const hijackRelease = scheduler.release(
        'user_b',
        { sessionId: resA.lease.sessionId },
        baseTime + 10_000
      );
      assert.equal(hijackRelease.released, false);
      assert.equal(scheduler.getStats(baseTime + 10_000).activeLeases, 1);
    }
  }

  // 3. Abandoned tab without calling /release -> heartbeat expires after 75s & promotes #1
  {
    const scheduler = new InMemoryLiveScheduler({
      maxConcurrentSessions: 1,
      maxDurationSec: 600,
      heartbeatGraceSec: 75,
      queueEntryTtlSec: 45,
    });

    const resA = scheduler.requestSlot('user_a', 'en', baseTime);
    const resB = scheduler.requestSlot('user_b', 'en', baseTime + 1_000);
    assert.equal(resA.status, 'granted');
    assert.equal(resB.status, 'queued');

    // User B keeps polling while User A goes silent
    const pollB1 = scheduler.pollQueue('user_b', undefined, baseTime + 30_000);
    assert.equal(pollB1.status, 'queued');
    const pollB2 = scheduler.pollQueue('user_b', undefined, baseTime + 60_000);
    assert.equal(pollB2.status, 'queued');

    // At +76s, User A missed heartbeat -> automatically evicted and User B promoted
    const pollB3 = scheduler.pollQueue('user_b', undefined, baseTime + 76_000);
    assert.equal(pollB3.status, 'granted');
    if (pollB3.status === 'granted') {
      assert.equal(pollB3.lease.userId, 'user_b');
      assert.equal(pollB3.lease.promotedFromQueue, true);
    }
  }

  // 4. Queue #1 abandons before slot frees -> #2 gets promoted cleanly
  {
    const scheduler = new InMemoryLiveScheduler({
      maxConcurrentSessions: 1,
      maxDurationSec: 600,
      heartbeatGraceSec: 75,
      queueEntryTtlSec: 45,
    });

    const resA = scheduler.requestSlot('user_a', 'en', baseTime);
    scheduler.requestSlot('user_b', 'en', baseTime + 1_000); // #1
    scheduler.requestSlot('user_c', 'en', baseTime + 2_000); // #2
    assert.equal(resA.status, 'granted');

    // User A sends heartbeat; User C polls; User B stops polling and expires at +46s
    if (resA.status === 'granted') {
      const hbA = scheduler.heartbeat('user_a', resA.lease.sessionId, baseTime + 30_000);
      assert.equal(hbA.ok, true);
    }
    const pollC1 = scheduler.pollQueue('user_c', undefined, baseTime + 30_000);
    assert.equal(pollC1.status, 'queued');
    if (pollC1.status === 'queued') assert.equal(pollC1.position, 2);

    // At +50s User B has expired -> User C moves to position #1
    const pollC2 = scheduler.pollQueue('user_c', undefined, baseTime + 50_000);
    assert.equal(pollC2.status, 'queued');
    if (pollC2.status === 'queued') assert.equal(pollC2.position, 1);

    // User A releases -> User C is promoted immediately
    if (resA.status === 'granted') {
      const rel = scheduler.release('user_a', { sessionId: resA.lease.sessionId }, baseTime + 55_000);
      assert.equal(rel.released, true);
      assert.equal(rel.promotedSessionIds.length, 1);
    }

    const pollC3 = scheduler.pollQueue('user_c', undefined, baseTime + 56_000);
    assert.equal(pollC3.status, 'granted');
    if (pollC3.status === 'granted') {
      assert.equal(pollC3.lease.userId, 'user_c');
    }
  }

  // 5. Absolute maxDurationSec cap (cost protection) even when heartbeats keep arriving
  {
    const scheduler = new InMemoryLiveScheduler({
      maxConcurrentSessions: 1,
      maxDurationSec: 120,
      heartbeatGraceSec: 75,
      queueEntryTtlSec: 45,
    });

    const resA = scheduler.requestSlot('user_a', 'en', baseTime);
    assert.equal(resA.status, 'granted');
    if (resA.status === 'granted') {
      assert.equal(
        scheduler.heartbeat('user_a', resA.lease.sessionId, baseTime + 60_000).ok,
        true
      );
      assert.equal(
        scheduler.heartbeat('user_a', resA.lease.sessionId, baseTime + 115_000).ok,
        true
      );
      // At +121s, absolute cap exceeded -> heartbeat rejected and slot freed
      const expired = scheduler.heartbeat('user_a', resA.lease.sessionId, baseTime + 121_000);
      assert.equal(expired.ok, false);
      assert.equal(scheduler.getStats(baseTime + 121_000).activeLeases, 0);
    }
  }

  // 6. Strict 9-minute (540s) daily quota across multiple sessions (Duplex + Live 1) and abandoned tabs
  {
    const scheduler = new InMemoryLiveScheduler({
      maxConcurrentSessions: 1,
      maxDurationSec: 540,
      dailyQuotaSec: 540,
      heartbeatGraceSec: 75,
      queueEntryTtlSec: 45,
    });

    // Session 1: 5 minutes (300s) on Duplex then released
    const s1 = scheduler.requestSlot('user_quota', 'en', baseTime);
    assert.equal(s1.status, 'granted');
    if (s1.status === 'granted') {
      assert.equal(s1.lease.maxDurationSec, 540);
      // Heartbeats at 60s, 120s, 180s, 240s, 300s
      for (let t = 60; t <= 300; t += 60) {
        const hb = scheduler.heartbeat('user_quota', s1.lease.sessionId, baseTime + t * 1000);
        assert.equal(hb.ok, true);
      }
      const rel = scheduler.release('user_quota', { sessionId: s1.lease.sessionId }, baseTime + 300_000);
      assert.equal(rel.dailyQuota.usedSec, 300);
      assert.equal(rel.dailyQuota.remainingSec, 240);
    }

    // Session 2: starts with only 240s (4 min) remaining -> maxDurationSec is capped at 240s!
    const s2 = scheduler.startLive1Session('user_quota', 'fr', baseTime + 310_000);
    assert.equal(s2.ok, true);
    if (s2.ok) {
      assert.equal(s2.session.maxDurationSec, 240);
      // Periodic heartbeats keep the Live 1 lease alive until the remaining 240s are consumed
      for (const offset of [60, 120, 180]) {
        const hb = scheduler.heartbeatLive1('user_quota', s2.session.sessionId, baseTime + (310 + offset) * 1000);
        assert.equal(hb.ok, true);
      }
      const hbEnd = scheduler.heartbeatLive1('user_quota', s2.session.sessionId, baseTime + 550_000);
      assert.equal(hbEnd.ok, false);
    }

    // Session 3 same day -> blocked (quota_exceeded)
    const s3 = scheduler.requestSlot('user_quota', 'en', baseTime + 560_000);
    assert.equal(s3.status, 'quota_exceeded');
    const s3Live1 = scheduler.startLive1Session('user_quota', 'fr', baseTime + 560_000);
    assert.equal(s3Live1.ok, false);

    // Next UTC day (+24h) -> quota resets to 540s (9 min)
    const nextDay = baseTime + 24 * 60 * 60 * 1000;
    const s4 = scheduler.requestSlot('user_quota', 'en', nextDay);
    assert.equal(s4.status, 'granted');
    if (s4.status === 'granted') {
      assert.equal(s4.dailyQuota.remainingSec, 540);
    }
  }

  // 7. C2: Ghost Live 1 session (crash without /release) is capped at leaseExpiresAt (+75s), not full 540s
  {
    const scheduler = new InMemoryLiveScheduler({
      maxConcurrentSessions: 1,
      maxDurationSec: 540,
      dailyQuotaSec: 540,
      heartbeatGraceSec: 75,
      queueEntryTtlSec: 45,
    });

    const s1 = scheduler.startLive1Session('user_crash', 'fr', baseTime);
    assert.equal(s1.ok, true);
    if (s1.ok) {
      assert.equal(s1.session.leaseExpiresAt, baseTime + 75_000);
      // One heartbeat at +30s extends leaseExpiresAt to +105s
      const hb = scheduler.heartbeatLive1('user_crash', s1.session.sessionId, baseTime + 30_000);
      assert.equal(hb.ok, true);
      if (hb.ok) {
        assert.equal(hb.leaseExpiresAt, baseTime + 105_000);
      }
      // App crashes at +30s; cleanup runs 10 minutes later (+600s)
      scheduler.cleanupAndPromote(baseTime + 600_000);
      const quotaAfter = scheduler.getDailyQuota('user_crash', baseTime + 600_000);
      // Billed only up to leaseExpiresAt (+105s), NOT full 540s!
      assert.equal(quotaAfter.usedSec, 105);
      assert.equal(quotaAfter.remainingSec, 435);
      assert.equal(scheduler.getStats(baseTime + 600_000).activeLive1Sessions, 0);
    }
  }

  // 8. Uniqueness: 1 active session max per userId across Duplex + Live 1 (starting one evicts the other with billing)
  {
    const scheduler = new InMemoryLiveScheduler({
      maxConcurrentSessions: 1,
      maxDurationSec: 540,
      dailyQuotaSec: 540,
      heartbeatGraceSec: 75,
      queueEntryTtlSec: 45,
    });

    const live1 = scheduler.startLive1Session('user_u', 'fr', baseTime);
    assert.equal(live1.ok, true);
    assert.equal(scheduler.getStats(baseTime).activeLive1Sessions, 1);

    // At +20s, same user starts Duplex -> Live 1 is evicted & billed 20s
    const duplex = scheduler.requestSlot('user_u', 'en', baseTime + 20_000);
    assert.equal(duplex.status, 'granted');
    assert.equal(scheduler.getStats(baseTime + 20_000).activeLive1Sessions, 0);
    assert.equal(scheduler.getStats(baseTime + 20_000).activeLeases, 1);
    assert.equal(scheduler.getDailyQuota('user_u', baseTime + 20_000).usedSec, 20);

    // Another user queues for Duplex
    const qB = scheduler.requestSlot('user_b', 'en', baseTime + 25_000);
    assert.equal(qB.status, 'queued');

    // At +50s, user_u switches back to Live 1 -> Duplex is evicted & billed 30s (total 50s), and user_b is promoted!
    const live1Again = scheduler.startLive1Session('user_u', 'fr', baseTime + 50_000);
    assert.equal(live1Again.ok, true);
    assert.equal(scheduler.getDailyQuota('user_u', baseTime + 50_000).usedSec, 50);
    assert.equal(scheduler.getStats(baseTime + 50_000).activeLive1Sessions, 1);
    const pollB = scheduler.pollQueue('user_b', undefined, baseTime + 51_000);
    assert.equal(pollB.status, 'granted');
  }

  // 9. C5: Promoted Duplex lease bills 0s if unclaimed & only starts billing at claimedAt
  {
    const scheduler = new InMemoryLiveScheduler({
      maxConcurrentSessions: 1,
      maxDurationSec: 540,
      dailyQuotaSec: 540,
      heartbeatGraceSec: 75,
      queueEntryTtlSec: 45,
    });

    const sA = scheduler.requestSlot('user_a', 'en', baseTime);
    const qB = scheduler.requestSlot('user_b', 'en', baseTime + 1_000);
    assert.equal(sA.status, 'granted');
    assert.equal(qB.status, 'queued');

    // User A releases at +20s -> User B is promoted (unclaimed)
    if (sA.status === 'granted') {
      scheduler.release('user_a', { sessionId: sA.lease.sessionId }, baseTime + 20_000);
    }

    // Case A: User B never claims -> promoted lease expires after 45s (+65s) with 0s billed!
    scheduler.cleanupAndPromote(baseTime + 70_000);
    assert.equal(scheduler.getDailyQuota('user_b', baseTime + 70_000).usedSec, 0);
    assert.equal(scheduler.getStats(baseTime + 70_000).activeLeases, 0);

    // Case B: User A takes slot, User C queues, A releases at +100s -> C promoted at +100s, claims at +130s
    const sA2 = scheduler.requestSlot('user_a', 'en', baseTime + 80_000);
    const qC = scheduler.requestSlot('user_c', 'en', baseTime + 85_000);
    assert.equal(sA2.status, 'granted');
    assert.equal(qC.status, 'queued');
    if (sA2.status === 'granted') {
      scheduler.release('user_a', { sessionId: sA2.lease.sessionId }, baseTime + 100_000);
    }
    // User C claims 30s later (+130s) -> 0s billed for the 30s unclaimed wait
    const claimedC = scheduler.pollQueue('user_c', undefined, baseTime + 130_000);
    assert.equal(claimedC.status, 'granted');
    assert.equal(scheduler.getDailyQuota('user_c', baseTime + 130_000).usedSec, 0);
    if (claimedC.status === 'granted') {
      assert.equal(claimedC.lease.claimedAt, baseTime + 130_000);
      // User C releases 20s after claiming (+150s) -> billed exactly 20s
      const relC = scheduler.release('user_c', { sessionId: claimedC.lease.sessionId }, baseTime + 150_000);
      assert.equal(relC.dailyQuota.usedSec, 20);
    }
  }

  // 10. Global concurrency cap on Live 1 sessions
  {
    const scheduler = new InMemoryLiveScheduler({
      maxConcurrentSessions: 1,
      maxConcurrentLive1Sessions: 2,
      maxDurationSec: 540,
      dailyQuotaSec: 540,
      heartbeatGraceSec: 75,
      queueEntryTtlSec: 45,
    });

    const u1 = scheduler.startLive1Session('l1_u1', 'fr', baseTime);
    const u2 = scheduler.startLive1Session('l1_u2', 'fr', baseTime + 1_000);
    const u3 = scheduler.startLive1Session('l1_u3', 'fr', baseTime + 2_000);
    assert.equal(u1.ok, true);
    assert.equal(u2.ok, true);
    assert.equal(u3.ok, false);
    if (!u3.ok) {
      assert.equal(u3.code, 'CONCURRENCY_LIMIT');
    }

    // After l1_u1's lease expires (+76s without heartbeat), l1_u3 can start
    const u3Retry = scheduler.startLive1Session('l1_u3', 'fr', baseTime + 76_000);
    assert.equal(u3Retry.ok, true);
  }

  console.log('✅ All Gemini Live Duplex scheduler tests passed.');
}

runLiveSchedulerTests();
