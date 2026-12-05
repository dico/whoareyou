// Run one timed job now, outside the schedule:
//   node src/run-job.ts notifications
//   docker exec whoareyou-app node src/run-job.ts notifications
// Without a name it lists the jobs. Exits non-zero if the job fails.
import { db } from './db.js';
import { jobs } from './jobs.ts';
import { createScheduler } from './platform/scheduler.ts';

const name = process.argv[2];
const scheduler = createScheduler(jobs);

try {
  if (!name) {
    console.log(`Jobs: ${jobs.map((j) => j.name).join(', ')}`);
  } else {
    await scheduler.run(name);
    if (scheduler.status()[name]?.lastError) process.exitCode = 1;
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
