// The timed jobs. platform/scheduler.ts runs them; index.js starts it.
// Run one by hand: node src/run-job.ts <name>
import { config } from './config/index.js';
import { db } from './db.js';
import { alertManyReads } from './domain/notifications/security-alerts.ts';
import { updateGeoDb } from './platform/geoip.ts';
import { cleanAccessLog } from './platform/access-log.ts';
import type { Job } from './platform/scheduler.ts';
import { generateNotificationsForTenant } from './services/notification-generate.js';
import { cleanupOldExports } from './routes/export.js';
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
    // A full export nobody downloaded, or left by a restart: the file holds the whole
    // household, unencrypted when no password is set. Gone within an hour and a half.
    name: 'exports.cleanup',
    everyMs: HOUR / 2,
    quiet: true,
    run: async () => {
      cleanupOldExports();
    }
  },
  {
    // The access log keeps 12 months (platform/access-log.ts, docs/security.md «Access log»).
    name: 'access-log.cleanup',
    everyMs: HOUR,
    quiet: true,
    run: async () => {
      await cleanAccessLog();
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
  },
  {
    // DB-IP's country database (platform/geoip.ts): a new month's file when it is out.
    // Also run once at start (index.js), so a new server has it within a minute.
    name: 'geoip.update',
    everyMs: 24 * HOUR,
    run: async () => {
      await updateGeoDb();
    }
  },
  {
    // Security alert: unusually many reads in the last hour by one account, AI key or portal
    // guest, from the access log (domain/notifications/security-alerts.ts, LIMITS.readsPerHour).
    name: 'security.reads',
    everyMs: 10 * 60 * 1000,
    quiet: true,
    run: async () => {
      await alertManyReads();
    }
  }
];
