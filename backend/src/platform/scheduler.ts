// The one place for timed jobs (docs/v2-plan.md §4.2, §5.2: no setInterval
// elsewhere in the backend). The jobs themselves are listed in src/jobs.ts.
//
// - A run that is still going when the next tick comes is skipped, not doubled.
// - Every run is logged with its duration; a failure is logged and the job
//   runs again at the next tick.
// - One job can be run by hand: node src/run-job.ts <name>

export type Job = {
  /** Short and stable, e.g. "notifications". Used in logs and by run-job. */
  readonly name: string;
  readonly everyMs: number;
  readonly run: () => Promise<void>;
  /** Not logged when it goes well (a job that runs every few minutes). */
  readonly quiet?: boolean;
};

export type JobStatus = {
  running: boolean;
  lastStartedAt: Date | null;
  lastMs: number | null;
  lastError: string | null;
};

type Log = Pick<Console, 'info' | 'warn' | 'error'>;

export type Scheduler = {
  start(): void;
  stop(): void;
  /** Runs a job now. false if it was already running. */
  run(name: string): Promise<boolean>;
  status(): Record<string, JobStatus>;
};

export function createScheduler(jobs: readonly Job[], log: Log = console): Scheduler {
  const byName = new Map(jobs.map((job) => [job.name, job]));
  if (byName.size !== jobs.length) throw new Error('Two jobs have the same name');

  const state = new Map<string, JobStatus>(
    jobs.map((job) => [
      job.name,
      { running: false, lastStartedAt: null, lastMs: null, lastError: null }
    ])
  );
  let timers: ReturnType<typeof setInterval>[] = [];

  async function run(name: string): Promise<boolean> {
    const job = byName.get(name);
    const st = state.get(name);
    if (!job || !st) {
      throw new Error(`Unknown job "${name}". Jobs: ${[...byName.keys()].join(', ')}`);
    }
    if (st.running) {
      log.warn(`[jobs] ${name} is still running; skipped this run`);
      return false;
    }
    st.running = true;
    st.lastStartedAt = new Date();
    const started = performance.now();
    try {
      await job.run();
      st.lastError = null;
      st.lastMs = Math.round(performance.now() - started);
      if (!job.quiet) log.info(`[jobs] ${name} done in ${st.lastMs} ms`);
    } catch (err) {
      st.lastMs = Math.round(performance.now() - started);
      st.lastError = err instanceof Error ? err.message : String(err);
      log.error(`[jobs] ${name} failed after ${st.lastMs} ms:`, err);
    } finally {
      st.running = false;
    }
    return true;
  }

  return {
    start() {
      if (timers.length) return;
      timers = jobs.map((job) => setInterval(() => void run(job.name), job.everyMs));
    },
    stop() {
      for (const t of timers) clearInterval(t);
      timers = [];
    },
    run,
    status() {
      return Object.fromEntries([...state].map(([name, st]) => [name, { ...st }]));
    }
  };
}
