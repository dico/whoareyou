import { afterEach, describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import type { Request } from 'express';
import {
  LOG_EVERY_MS,
  QUIET_MS,
  limitKey,
  limitStatus,
  noteRefused,
  pathShape,
  resetRateWatch,
  setRateLog
} from '../../src/http/rate-watch.ts';

const SECRET = 'test-secret';
const req = (authorization?: string, ip = '192.168.1.50') =>
  ({ headers: authorization ? { authorization } : {}, ip }) as unknown as Request;

afterEach(() => {
  resetRateWatch();
  setRateLog((line) => console.warn(line));
});

describe('limitKey', () => {
  const key = limitKey(SECRET);

  it('counts a session’s access token by login, the rest by address', () => {
    const token = jwt.sign({ userId: 7, sid: 'abc', tenantId: 1 }, SECRET);
    expect(key(req(`Bearer ${token}`))).toBe('user:7');
    expect(key(req())).toBe('ip:192.168.1.50');
  });

  it('a made-up, foreign, expired or challenge token is just the address', () => {
    const forged = jwt.sign({ userId: 7, sid: 'abc' }, 'another-secret');
    const challenge = jwt.sign({ userId: 7, purpose: '2fa' }, SECRET);
    const media = jwt.sign({ userId: 7, sid: 'abc', purpose: 'media' }, SECRET);
    const expired = jwt.sign({ userId: 7, sid: 'abc', exp: 1 }, SECRET);
    for (const t of [forged, challenge, media, expired, 'way_abc', 'nonsense']) {
      expect(key(req(`Bearer ${t}`))).toBe('ip:192.168.1.50');
    }
  });
});

describe('pathShape', () => {
  it('folds ids, so one loop is one line', () => {
    expect(pathShape('/api/contacts/3f2a1c9e-1b2c-4d5e-8f90-123456789abc/photos/12?x=1')).toBe(
      '/api/contacts/:id/photos/:id'
    );
    expect(pathShape('/api/auth/me')).toBe('/api/auth/me');
  });
});

describe('refusals', () => {
  it('logs the first at once, then a line a minute with the paths asked for most', () => {
    const lines: string[] = [];
    setRateLog((line) => lines.push(line));
    const t0 = 1_000_000;
    noteRefused('api', 'user:7', '192.168.1.50', 'GET', '/api/auth/me', t0);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[rate-limit\] api: refused user:7 \(from 192\.168\.1\.50\) 1 times/);
    for (let i = 1; i < 300; i++) {
      noteRefused('api', 'user:7', '192.168.1.50', 'GET', `/api/contacts/${i}`, t0 + i * 100);
    }
    expect(lines).toHaveLength(1);
    noteRefused('api', 'user:7', '192.168.1.50', 'POST', '/api/auth/refresh', t0 + LOG_EVERY_MS);
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('300 times in 60s');
    expect(lines[1]).toContain('GET /api/contacts/:id ×299');
  });

  it('the status says whether anyone is refused now, per limiter, without who', () => {
    const t0 = 2_000_000;
    setRateLog(() => {});
    expect(limitStatus(t0)).toEqual({ ok: true, limited: [] });
    noteRefused('login', 'ip:203.0.113.9', '203.0.113.9', 'POST', '/api/auth/login', t0);
    noteRefused('api', 'user:7', '192.168.1.50', 'GET', '/api/posts', t0);
    noteRefused('api', 'user:8', '192.168.1.50', 'GET', '/api/posts', t0 + 1000);
    const now = limitStatus(t0 + 2000);
    expect(now.ok).toBe(false);
    expect(now.limited).toEqual([
      { limiter: 'login', clients: 1, refused: 1, since: new Date(t0).toISOString() },
      { limiter: 'api', clients: 2, refused: 2, since: new Date(t0).toISOString() }
    ]);
    expect(JSON.stringify(now)).not.toMatch(/user:|203\.0|192\.168/);
    // Quiet for two minutes: over
    expect(limitStatus(t0 + 1000 + QUIET_MS + 1)).toEqual({ ok: true, limited: [] });
  });
});
