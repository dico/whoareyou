import { afterEach, describe, expect, it, vi } from 'vitest';
import { eventFor, on, publish } from '../../src/events/bus.ts';
import { systemCtx } from '../../src/platform/ctx.ts';

const offs: (() => void)[] = [];
afterEach(() => {
  for (const off of offs.splice(0)) off();
  vi.restoreAllMocks();
});

const event = eventFor(systemCtx(7), 'v1.changed', { area: 'contacts' });

describe('event bus', () => {
  it('fills tenant, source and user from the ctx', () => {
    expect(event).toEqual({
      type: 'v1.changed',
      tenantId: 7,
      source: 'system',
      userId: null,
      data: { area: 'contacts' }
    });
  });

  it('delivers to subscribers of the type and of "*"', async () => {
    const seen: string[] = [];
    offs.push(on('v1.changed', (e) => void seen.push(`typed:${e.data.area}`)));
    offs.push(on('*', (e) => void seen.push(`all:${e.type}`)));
    await publish(event);
    expect(seen.sort()).toEqual(['all:v1.changed', 'typed:contacts']);
  });

  it('keeps going when one subscriber fails, and logs it', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ok = vi.fn();
    offs.push(on('*', () => Promise.reject(new Error('push service down'))));
    offs.push(on('*', ok));
    await expect(publish(event)).resolves.toBeUndefined();
    expect(ok).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledOnce();
  });

  it('stops delivering after unsubscribe', async () => {
    const handler = vi.fn();
    const off = on('v1.changed', handler);
    off();
    await publish(event);
    expect(handler).not.toHaveBeenCalled();
  });
});
