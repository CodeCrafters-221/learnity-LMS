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

export default crons;
