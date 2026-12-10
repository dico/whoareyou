import { describe, expect, it, vi } from 'vitest';
import { eventOf, sendChecks, sendTest, type Check } from '../../src/platform/pulse.ts';

const cfg = { url: 'https://pulse.test/api/app-events', key: 'pae_x', from: 'env' as const };

const ok: Check = { key: 'database', name: 'Databasen', ok: true };
const jobDown: Check = {
  key: 'job.notifications',
  name: 'Varsler',
  ok: false,
  title: '«Varsler» feilet',
  causedBy: 'database'
};
const dbDown: Check = { key: 'database', name: 'Databasen', ok: false, severity: 'critical', title: 'Nede' };

const reply = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('Pulse app events', () => {
  it('sends a fine check as resolved, and says how often it comes', () => {
    expect(eventOf(ok)).toEqual({
      key: 'database',
      name: 'Databasen',
      status: 'resolved',
      expect_every_minutes: 5
    });
    expect(eventOf(jobDown)).toMatchObject({
      status: 'firing',
      severity: 'warning',
      title: '«Varsler» feilet',
      caused_by: 'database'
    });
  });

  it('sends the cause before what follows from it, with the key', async () => {
    const fetchFn = vi.fn(async () => reply(202));
    const result = await sendChecks(cfg, [jobDown, dbDown], fetchFn as typeof fetch);
    expect(result).toEqual({ sent: 2, stopped: null });
    const keys = fetchFn.mock.calls.map((call) => JSON.parse(String((call as unknown as [string, RequestInit])[1].body)).key);
    expect(keys).toEqual(['database', 'job.notifications']);
    const init = (fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer pae_x');
  });

  it('stops when Pulse refuses the key, or cannot be reached', async () => {
    const refused = vi.fn(async () => reply(401));
    expect(await sendChecks(cfg, [ok, jobDown], refused as typeof fetch)).toEqual({ sent: 0, stopped: 'refused' });
    expect(refused).toHaveBeenCalledOnce();
    const down = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    expect(await sendChecks(cfg, [ok], down as typeof fetch)).toEqual({ sent: 0, stopped: 'unreachable' });
  });

  it('tests through /test, and passes on Pulse’s note', async () => {
    const fetchFn = vi.fn(async () => reply(200, { note: 'No rule covers this app' }));
    expect(await sendTest(cfg, fetchFn as typeof fetch)).toEqual({ ok: true, note: 'No rule covers this app' });
    expect((fetchFn.mock.calls[0] as unknown as [string])[0]).toBe('https://pulse.test/api/app-events/test');
    expect(await sendTest(null, fetchFn as typeof fetch)).toEqual({ ok: false, reason: 'not_configured' });
  });
});
