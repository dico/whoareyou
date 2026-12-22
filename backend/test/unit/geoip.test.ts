// The country of an address, from the local DB-IP file (platform/geoip.ts): a public address
// gives its country, the local network «LOCAL», and without the file nothing is known. The
// monthly update writes a checked file, and leaves the old one when the new is not out.
import { existsSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  countryCodeOf,
  countryOf,
  geoDbInfo,
  geoUrl,
  loadGeoDb,
  placeOf,
  unloadGeoDb,
  updateGeoDb
} from '../../src/platform/geoip.ts';
import { geoFixtureBytes, writeGeoFixture } from '../geo-fixture.ts';

let file: string;
beforeAll(() => {
  file = writeGeoFixture(new Date('2026-12-01T02:00:00Z'));
});
afterAll(() => rmSync(file, { force: true }));

describe('country of an address', () => {
  it('looks a public address up in the file', async () => {
    expect(await loadGeoDb(file)).toBe(true);
    expect(countryOf('81.2.3.4')).toBe('NO');
    expect(countryOf('8.8.8.8')).toBe('US');
    expect(countryOf('2001:db8::1')).toBe('SE');
    expect(countryOf('::ffff:81.2.3.4')).toBe('NO');
    expect(geoDbInfo()).toEqual({ ready: true, built: new Date('2026-12-01T02:00:00Z') });
  });

  it('says LOCAL for the local network, without looking', async () => {
    await loadGeoDb(file);
    for (const ip of ['192.168.1.20', '10.0.0.1', '127.0.0.1', '::1', 'fe80::1', '::ffff:192.168.1.2']) {
      expect(countryOf(ip)).toBe('LOCAL');
    }
    expect(placeOf('192.168.1.20')).toEqual({ local: true, country: null });
    expect(countryCodeOf('192.168.1.20')).toBeNull();
  });

  it('knows nothing of an address the file lacks, or what is not an address', async () => {
    await loadGeoDb(file);
    expect(countryOf('5.5.5.5')).toBeNull();
    expect(countryOf('')).toBeNull();
    expect(countryOf(null)).toBeNull();
    expect(countryOf('not an address')).toBeNull();
    expect(placeOf('5.5.5.5')).toEqual({ local: false, country: null });
  });

  it('without the file, every public address is unknown, and the local network still local', async () => {
    unloadGeoDb();
    expect(countryOf('81.2.3.4')).toBeNull();
    expect(countryOf('192.168.1.20')).toBe('LOCAL');
    expect(geoDbInfo()).toEqual({ ready: false, built: null });
    expect(await loadGeoDb(path.join(os.tmpdir(), 'no-such-geo-file.mmdb'))).toBe(false);
  });
});

describe('the monthly update', () => {
  const target = path.join(os.tmpdir(), `way-geo-update-${process.pid}`, 'country.mmdb');
  afterAll(() => rmSync(path.dirname(target), { recursive: true, force: true }));

  const answer = (months: Record<string, Buffer>) =>
    vi.fn(async (url: string | URL | Request) => {
      const hit = Object.entries(months).find(([m]) => String(url) === geoUrl(m));
      return hit ? new Response(gzipSync(hit[1])) : new Response('', { status: 404 });
    });

  it('fetches this month when there is no file, and then is fresh', async () => {
    unloadGeoDb();
    const fetchFn = answer({ '2027-01': geoFixtureBytes(new Date('2027-01-01T02:00:00Z')) });
    const now = new Date('2027-01-03T10:00:00Z');
    expect(await updateGeoDb(now, target, fetchFn as typeof fetch)).toBe('updated');
    expect(existsSync(target)).toBe(true);
    expect(countryOf('81.2.3.4')).toBe('NO');
    expect(await updateGeoDb(now, target, fetchFn as typeof fetch)).toBe('fresh');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('takes last month when this one is not out and there is nothing, and keeps the old file otherwise', async () => {
    rmSync(target, { force: true });
    unloadGeoDb();
    const fetchFn = answer({ '2027-01': geoFixtureBytes(new Date('2027-01-01T02:00:00Z')) });
    const now = new Date('2027-02-01T01:00:00Z');
    expect(await updateGeoDb(now, target, fetchFn as typeof fetch)).toBe('updated');
    expect(geoDbInfo().built?.toISOString().slice(0, 7)).toBe('2027-01');
    // February is still not out: the January file stays in use.
    expect(await updateGeoDb(now, target, fetchFn as typeof fetch)).toBe('not_published');
    expect(countryOf('8.8.8.8')).toBe('US');
  });

  it('refuses a file that is not a country database', async () => {
    unloadGeoDb();
    const fetchFn = vi.fn(async () => new Response(gzipSync(Buffer.from('not a database'))));
    await expect(updateGeoDb(new Date('2027-03-02T00:00:00Z'), `${target}.bad`, fetchFn as typeof fetch)).rejects.toThrow();
    expect(existsSync(`${target}.bad`)).toBe(false);
  });
});
