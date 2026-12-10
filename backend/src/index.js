// Server entry point: check secrets, start the timed jobs, listen.
// The routes live in app.js, the jobs in jobs.ts.
import { config, assertProdSecrets } from './config/index.js';

// Fail-fast on missing/weak secrets before we touch Express. Only runs in
// NODE_ENV=production — knex CLI and other tools can still import `config`
// for its DB connection without tripping this.
assertProdSecrets();

import app from './app.js';
import { jobs } from './jobs.ts';
import { pulseJob } from './platform/health-checks.ts';
import { createScheduler } from './platform/scheduler.ts';

// Pulse is told how the other jobs went (platform/pulse.ts), so it runs beside them.
const scheduler = createScheduler([...jobs, pulseJob(jobs, () => scheduler.status())]);
scheduler.start();

// Start server
app.listen(config.port, '0.0.0.0', () => {
  console.log(`WhoareYou API running on port ${config.port} (${config.env})`);
});
