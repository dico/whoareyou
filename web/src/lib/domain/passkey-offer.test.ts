import { describe, expect, it } from 'vitest';
import {
  browserAndSystem,
  offerSnoozed,
  passkeyName,
  snoozeUntil,
  SNOOZE_DAYS
} from './passkey-offer.ts';

const UA = {
  chromeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  edgeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  safariIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  chromeIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  safariMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  firefoxLinux: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  samsungAndroid:
    'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36'
};

describe('browserAndSystem', () => {
  it('names the browser and the device', () => {
    expect(browserAndSystem(UA.chromeWindows)).toEqual({ browser: 'Chrome', system: 'Windows' });
    expect(browserAndSystem(UA.edgeWindows)).toEqual({ browser: 'Edge', system: 'Windows' });
    expect(browserAndSystem(UA.safariIphone)).toEqual({ browser: 'Safari', system: 'iPhone' });
    expect(browserAndSystem(UA.chromeIphone)).toEqual({ browser: 'Chrome', system: 'iPhone' });
    expect(browserAndSystem(UA.firefoxLinux)).toEqual({ browser: 'Firefox', system: 'Linux' });
    expect(browserAndSystem(UA.samsungAndroid)).toEqual({
      browser: 'Samsung Internet',
      system: 'Android'
    });
  });

  it('tells an iPad that asks for the desktop site from a Mac by the touch screen', () => {
    expect(browserAndSystem(UA.safariMac).system).toBe('Mac');
    expect(browserAndSystem(UA.safariMac, 5).system).toBe('iPad');
  });

  it('says null for what it does not know', () => {
    expect(browserAndSystem('curl/8.0')).toEqual({ browser: null, system: null });
  });
});

describe('passkeyName', () => {
  it('is «browser på device», or what is known', () => {
    expect(passkeyName(UA.chromeWindows)).toBe('Chrome på Windows');
    expect(passkeyName('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('Windows');
  });
});

describe('the «Ikke nå» wait', () => {
  const now = new Date('2026-12-08T12:00:00Z');

  it('waits until the stored date, and for good with v1’s «never»', () => {
    expect(offerSnoozed(null, now)).toBe(false);
    expect(offerSnoozed('never', now)).toBe(true);
    expect(offerSnoozed('2026-12-09T00:00:00Z', now)).toBe(true);
    expect(offerSnoozed('2026-12-01T00:00:00Z', now)).toBe(false);
    expect(offerSnoozed('not a date', now)).toBe(false);
  });

  it('snoozes for 30 days', () => {
    const until = new Date(snoozeUntil(now));
    expect(Math.round((until.getTime() - now.getTime()) / 86_400_000)).toBe(SNOOZE_DAYS);
    expect(offerSnoozed(snoozeUntil(now), new Date('2027-01-06T12:00:00Z'))).toBe(true);
    expect(offerSnoozed(snoozeUntil(now), new Date('2027-01-08T12:00:00Z'))).toBe(false);
  });
});
