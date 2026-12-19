import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();

// Runs once a day; omitting minuteUTC lets Convex spread execution off the top of the hour.
crons.daily(
  'billing daily lifecycle',
  { hourUTC: 7 },
  internal.billing.runDailyLifecycle
);

export default crons;
