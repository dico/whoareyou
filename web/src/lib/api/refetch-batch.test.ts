import { afterEach, describe, expect, it, vi } from 'vitest';
import { BATCH_MS, OWN_ECHO_MS, isOwnEcho, markOwnWrites, refetcher } from './refetch-batch.ts';

afterEach(() => {
  vi.useRealTimers();
});

describe('realtime refetches', () => {
  it('refetches each key once when many come close together (a save of many steps)', () => {
    vi.useFakeTimers();
    const invalidateQueries = vi.fn(async () => {});
    const refetch = refetcher({ invalidateQueries });
    for (let i = 0; i < 12; i++) refetch.keys([['contacts'], ['addresses']]);
    refetch.keys([['contacts', 'upcoming']]);
    expect(invalidateQueries).not.toHaveBeenCalled();
    vi.advanceTimersByTime(BATCH_MS);
    expect(invalidateQueries.mock.calls).toEqual([
      [{ queryKey: ['contacts'] }],
      [{ queryKey: ['addresses'] }],
      [{ queryKey: ['contacts', 'upcoming'] }]
    ]);
  });

  it('refetches everything once when it was asked to, whatever keys came too', () => {
    vi.useFakeTimers();
    const invalidateQueries = vi.fn(async () => {});
    const refetch = refetcher({ invalidateQueries });
    refetch.keys([['contacts']]);
    refetch.all();
    vi.advanceTimersByTime(BATCH_MS);
    expect(invalidateQueries.mock.calls).toEqual([[]]);
  });
  it('a tab that is not shown only marks the queries stale (refetched when shown again)', () => {
    vi.useFakeTimers();
    const invalidateQueries = vi.fn(async () => {});
    const refetch = refetcher({ invalidateQueries }, () => true);
    refetch.keys([['relationships']]);
    vi.advanceTimersByTime(BATCH_MS);
    refetch.all();
    vi.advanceTimersByTime(BATCH_MS);
    expect(invalidateQueries.mock.calls).toEqual([
      [{ queryKey: ['relationships'], refetchType: 'none' }],
      [{ refetchType: 'none' }]
    ]);
  });

  it('leaves alone the echo of its own write, and only for a while', () => {
    vi.useFakeTimers();
    const invalidateQueries = vi.fn(async () => {});
    const refetch = refetcher({ invalidateQueries }, () => false);
    markOwnWrites([['contacts'], ['relationships']]);
    expect(isOwnEcho(['contacts', 'abc', 'profile'])).toBe(true);
    expect(isOwnEcho(['addresses'])).toBe(false);
    refetch.keys([['contacts', 'abc'], ['relationships']], true);
    vi.advanceTimersByTime(BATCH_MS);
    expect(invalidateQueries).not.toHaveBeenCalled();
    // The same keys changed in another tab or on another device: refetched at once.
    refetch.keys([['relationships']]);
    vi.advanceTimersByTime(BATCH_MS);
    expect(invalidateQueries.mock.calls).toEqual([[{ queryKey: ['relationships'] }]]);
    invalidateQueries.mockClear();
    vi.advanceTimersByTime(OWN_ECHO_MS);
    refetch.keys([['relationships']], true);
    vi.advanceTimersByTime(BATCH_MS);
    expect(invalidateQueries.mock.calls).toEqual([[{ queryKey: ['relationships'] }]]);
  });
});
