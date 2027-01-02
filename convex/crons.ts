import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();

// Runs once a day; omitting minuteUTC lets Convex spread execution off the top of the hour.
crons.daily(
  'billing daily lifecycle',
  { hourUTC: 7 },
  internal.billing.runDailyLifecycle
);

// Every 15 minutes: re-verify pending provider payments server-to-server
// so a lost webhook never leaves a paid learner without access (PAY-05).
crons.interval(
  'payment reconciliation',
  { minutes: 15 },
  internal.actions.payments.reconcilePendingPayments
);

// Every 2 minutes: evict expired Gemini Live Duplex leases & stale queue entries
// so disconnected tabs never leak concurrency slots.
crons.interval(
  'live duplex lease cleanup',
  { minutes: 2 },
  internal.liveScheduler.cleanupExpired
);

// Every 2 minutes: reap expired AI quota reservations from crashed/abandoned requests
// so activeStreams and reserved tokens never leak.
crons.interval(
  'ai quota reservation reaper',
  { minutes: 2 },
  internal.aiQuotas.reapExpiredReservations
);

export default crons;
