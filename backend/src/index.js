// Server entry point: check secrets, start the timed jobs, listen.
// The routes live in app.js.
import { config, assertProdSecrets } from './config/index.js';

// Fail-fast on missing/weak secrets before we touch Express. Only runs in
// NODE_ENV=production — knex CLI and other tools can still import `config`
// for its DB connection without tripping this.
assertProdSecrets();

import app from './app.js';
import { db } from './db.js';
import { cleanExpiredSessions } from './utils/session.js';
import { generateNotificationsForTenant } from './services/notification-generate.js';

// Session cleanup (hourly)
setInterval(() => {
  cleanExpiredSessions().catch(() => {});
}, config.session.cleanupIntervalMs);

// Notification cron — runs every hour for all tenants.
// Generates birthday/reminder/anniversary/memory notifications and kicks off
// the email digest. Idempotent: each type has a per-day dedup check.
// Hourly is sufficient: date-driven notifications only need to fire once per
// day, and the email digest has its own 60-minute per-user throttle.
async function runNotificationCron() {
  try {
    const tenants = await db('tenants').select('id');
    for (const tenant of tenants) {
      await generateNotificationsForTenant(tenant.id);
    }
  } catch (err) {
    console.error('Notification cron error:', err.message);
  }
}
setInterval(() => runNotificationCron(), 60 * 60 * 1000);

// Start server
app.listen(config.port, '0.0.0.0', () => {
  console.log(`WhoareYou API running on port ${config.port} (${config.env})`);
});
