// The timed jobs. platform/scheduler.ts runs them; index.js starts it.
// Run one by hand: node src/run-job.ts <name>
import { config } from './config/index.js';
import { db } from './db.js';
import type { Job } from './platform/scheduler.ts';
import { generateNotificationsForTenant } from './services/notification-generate.js';
import { cleanExpiredSessions } from './utils/session.js';

const HOUR = 60 * 60 * 1000;

export const jobs: readonly Job[] = [
  {
    name: 'sessions.cleanup',
    everyMs: config.session.cleanupIntervalMs,
    run: async () => {
      await cleanExpiredSessions();
    }
  },
  {
    // Birthday, reminder, anniversary and memory notifications, then the email
    // digest. Idempotent: each type checks whether it already ran today, so
    // hourly is enough (the digest has its own 60-minute throttle per user).
    // One tenant failing does not stop the others.
    name: 'notifications',
    everyMs: HOUR,
    run: async () => {
      const tenants: { id: number }[] = await db('tenants').select('id');
      const failed: number[] = [];
      for (const { id } of tenants) {
        try {
          await generateNotificationsForTenant(id);
        } catch (err) {
          failed.push(id);
          console.error(`[jobs] notifications failed for tenant ${id}:`, err);
        }
      }
      if (failed.length) {
        throw new Error(`${failed.length} of ${tenants.length} tenants failed`);
      }
    }
  }
];
