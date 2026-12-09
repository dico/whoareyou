import { describe, expect, it } from 'vitest';
import { msUntilExpiry } from './auth.ts';
import { ApiError, errorFrom, filenameFrom } from './client.ts';
import { createSseParser } from './sse.ts';
import { photosDay } from './queries/posts.ts';

describe('createSseParser', () => {
  it('yields the data of each complete message and skips comments and retry', () => {
    const got: string[] = [];
    const push = createSseParser((d) => got.push(d));
    push('retry: 5000\n\ndata: {"type":"hello","keys":[]}\n\n: ping\n\n');
    expect(got).toEqual(['{"type":"hello","keys":[]}']);
  });

  it('waits for the rest of a message split across chunks', () => {
    const got: string[] = [];
    const push = createSseParser((d) => got.push(d));
    push('data: {"type":"v1.ch');
    push('anged","keys":[["contacts"]]}\n');
    expect(got).toEqual([]);
    push('\n');
    expect(got).toEqual(['{"type":"v1.changed","keys":[["contacts"]]}']);
  });

  it('joins multi-line data and accepts CRLF', () => {
    const got: string[] = [];
    createSseParser((d) => got.push(d))('data: a\r\ndata:b\r\n\r\n');
    expect(got).toEqual(['a\nb']);
  });
});

describe('msUntilExpiry', () => {
  const tokenWith = (payload: object) =>
    `x.${btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.y`;

  it('reads exp from the JWT payload', () => {
    expect(msUntilExpiry(tokenWith({ exp: 1000 }), 400_000)).toBe(600_000);
  });

  it('treats an unreadable token as expired', () => {
    expect(msUntilExpiry('not-a-jwt')).toBe(0);
    expect(msUntilExpiry(tokenWith({ sub: 1 }))).toBe(0);
  });
});

describe('errorFrom', () => {
  it('reads message, code and fields', () => {
    const err = errorFrom(400, {
      error: 'Sjekk skjemaet',
      code: 'validation',
      fields: { email: 'Ugyldig' }
    });
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 400,
      message: 'Sjekk skjemaet',
      code: 'validation',
      fields: { email: 'Ugyldig' }
    });
  });

  it('accepts v1 bodies without a code, and anything else', () => {
    expect(errorFrom(429, { error: 'Too many requests' })).toMatchObject({
      message: 'Too many requests',
      code: undefined
    });
    expect(errorFrom(502, '<html>Bad gateway</html>').message).toBe('HTTP 502');
  });
});

describe('filenameFrom', () => {
  it('reads the name the server gives a download', () => {
    expect(filenameFrom('attachment; filename="whoareyou-export-2026-12-08.zip.enc"', 'x')).toBe(
      'whoareyou-export-2026-12-08.zip.enc'
    );
    expect(filenameFrom("attachment; filename*=UTF-8''sikkerhetskopi%20jul.zip", 'x')).toBe(
      'sikkerhetskopi jul.zip'
    );
  });

  it('falls back when there is no name', () => {
    expect(filenameFrom(null, 'export.zip')).toBe('export.zip');
    expect(filenameFrom('attachment', 'export.zip')).toBe('export.zip');
  });
});

describe('photosDay', () => {
  const today = '2026-12-05';

  it('takes the day more than half the photos share, else the middle one', () => {
    expect(photosDay(['2026-11-20', '2026-11-20', '2026-10-01'], today)).toBe('2026-11-20');
    expect(photosDay(['2026-11-20', '2026-10-01', '2026-09-01', '2026-11-02'], today)).toBe(
      '2026-11-02'
    );
  });

  it('gives no day without dates, or when it is today', () => {
    expect(photosDay([], today)).toBeNull();
    expect(photosDay([today, today, '2026-11-20'], today)).toBeNull();
  });
});
