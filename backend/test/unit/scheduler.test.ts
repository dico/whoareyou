import { afterEach, describe, expect, it, vi } from 'vitest';
import { createScheduler, type Job } from '../../src/platform/scheduler.ts';

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

function job(name: string, run: () => Promise<void>, everyMs = 1000): Job {
  return { name, everyMs, run };
}

describe('scheduler', () => {
  it('runs a job by name and logs how long it took', async () => {
    const run = vi.fn(async () => {});
    const s = createScheduler([job('a', run)], log);
    expect(await s.run('a')).toBe(true);
    expect(run).toHaveBeenCalledOnce();
    expect(log.info).toHaveBeenCalledWith(expect.stringMatching(/^\[jobs\] a done in \d+ ms$/));
    expect(s.status().a).toMatchObject({ running: false, lastError: null });
  });

  it('skips a run while the previous one is still going', async () => {
    let finish = () => {};
    const run = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const s = createScheduler([job('slow', run)], log);
    const first = s.run('slow');
    expect(await s.run('slow')).toBe(false);
    expect(log.warn).toHaveBeenCalledOnce();
    finish();
    expect(await first).toBe(true);
    expect(run).toHaveBeenCalledOnce();
  });

  it('logs a failure, remembers it, and runs again next time', async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error('db gone')).mockResolvedValue(undefined);
    const s = createScheduler([job('flaky', run)], log);
    await s.run('flaky');
    expect(log.error).toHaveBeenCalledOnce();
    expect(s.status().flaky?.lastError).toBe('db gone');
    await s.run('flaky');
    expect(s.status().flaky?.lastError).toBeNull();
  });

  it('runs jobs on their interval once started, and not after stop', async () => {
    vi.useFakeTimers();
    const run = vi.fn(async () => {});
    const s = createScheduler([job('tick', run, 1000)], log);
    s.start();
    s.start(); // a second start does not double the timers
    await vi.advanceTimersByTimeAsync(3000);
    expect(run).toHaveBeenCalledTimes(3);
    s.stop();
    await vi.advanceTimersByTimeAsync(3000);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('names the jobs when asked for one that does not exist', async () => {
    const s = createScheduler([job('a', async () => {}), job('b', async () => {})], log);
    await expect(s.run('c')).rejects.toThrow('Unknown job "c". Jobs: a, b');
  });

  it('refuses two jobs with the same name', () => {
    expect(() =>
      createScheduler([job('a', async () => {}), job('a', async () => {})], log)
    ).toThrow();
  });
});
