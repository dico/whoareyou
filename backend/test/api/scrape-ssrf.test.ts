// The link preview (GET /api/posts/link-preview) and the shop page reader
// (GET /api/gifts/products/scrape) fetch pages for the user, so they must never reach into
// the local network: they use platform/remote-image.ts, which checks the DNS answer on
// every connection and every redirect, and only allows ports 80 and 443.
// Nothing goes out: DNS and the HTTP client are replaced by a fake internet below.
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type Page = { status: number; headers: Record<string, string>; body: string };
const fake = vi.hoisted(() => ({
  dns: new Map<string, string>(),
  pages: new Map<string, Page>(),
  /** host=address of every connection made */
  connected: [] as string[]
}));

vi.mock('node:dns', async (original) => {
  const actual = await original<typeof import('node:dns')>();
  const lookup = (
    host: string,
    opts: { all?: boolean },
    cb: (err: Error | null, address?: unknown, family?: number) => void
  ) => {
    const address = fake.dns.get(host);
    if (!address) return cb(Object.assign(new Error(`ENOTFOUND ${host}`), { code: 'ENOTFOUND' }));
    const family = address.includes(':') ? 6 : 4;
    return opts.all ? cb(null, [{ address, family }]) : cb(null, address, family);
  };
  return { ...actual, lookup, default: { ...actual, lookup } };
});

async function fakeClient(original: () => Promise<object>) {
  const actual = await original();
  const { EventEmitter } = await import('node:events');
  const { Readable } = await import('node:stream');
  const { isIP } = await import('node:net');
  const get = (url: URL, options: { lookup: (...a: unknown[]) => void }, cb: (res: unknown) => void) => {
    const req = new EventEmitter();
    setImmediate(() => {
      const connect = (address: string) => {
        fake.connected.push(`${url.hostname}=${address}`);
        const page = fake.pages.get(url.href);
        const res = Object.assign(Readable.from(page ? [Buffer.from(page.body)] : []), {
          statusCode: page?.status ?? 404,
          headers: page?.headers ?? {}
        });
        cb(res);
      };
      const host = url.hostname.replace(/^\[|\]$/g, '');
      if (isIP(host)) return connect(host);
      options.lookup(host, {}, (err: Error | null, address: string) => (err ? req.emit('error', err) : connect(address)));
    });
    return req;
  };
  const client = { ...actual, get };
  return { ...client, default: client };
}
vi.mock('node:http', (original) => fakeClient(original as () => Promise<object>));
vi.mock('node:https', (original) => fakeClient(original as () => Promise<object>));

import { allowedUrl, isPublicAddress } from '../../src/platform/remote-image.ts';
import { as, createFamily, db, type Member } from './helpers.ts';

let ola: Member;

beforeAll(async () => {
  [ola] = (await createFamily(['Ola'])).members as [Member];
  fake.dns.set('shop.example.com', '93.184.216.34');
  fake.dns.set('inside.example.com', '10.0.0.5');
  fake.dns.set('nat64.example.com', '64:ff9b::a00:5');
  fake.dns.set('nat64-local.example.com', '64:ff9b:1::a00:5');
  const html = (title: string) => ({
    status: 200,
    headers: { 'content-type': 'text/html' },
    body: `<html><head><meta property="og:title" content="${title}"></head></html>`
  });
  fake.pages.set('https://shop.example.com/sykkel', html('Rosa sykkel'));
  fake.pages.set('https://shop.example.com/videre', { status: 302, headers: { location: 'http://inside.example.com/admin' }, body: '' });
  fake.pages.set('https://shop.example.com/til-ip', { status: 301, headers: { location: 'http://169.254.169.254/latest' }, body: '' });
  fake.pages.set('https://shop.example.com/til-port', { status: 302, headers: { location: 'https://shop.example.com:8443/x' }, body: '' });
  fake.pages.set('http://inside.example.com/admin', html('Hemmelig ruter'));
});

afterAll(async () => {
  await db.destroy();
});

beforeEach(() => {
  fake.connected.length = 0;
});

const scrape = (url: string) => as(ola).get('/api/gifts/products/scrape').query({ url });
const preview = (url: string) => as(ola).get('/api/posts/link-preview').query({ url });

describe.each([
  ['the shop page reader', scrape],
  ['the link preview', preview]
])('%s', (_name, read) => {
  it('reads a public page', async () => {
    const res = await read('https://shop.example.com/sykkel').expect(200);
    expect(res.body.title).toBe('Rosa sykkel');
    expect(fake.connected).toEqual(['shop.example.com=93.184.216.34']);
  });

  it('refuses a name that points inside, before connecting', async () => {
    await read('https://inside.example.com/admin').expect(400);
    expect(fake.connected).toEqual([]);
  });

  it('refuses a redirect inside, by name or by address', async () => {
    await read('https://shop.example.com/videre').expect(400);
    await read('https://shop.example.com/til-ip').expect(400);
    expect(fake.connected).toEqual(['shop.example.com=93.184.216.34', 'shop.example.com=93.184.216.34']);
  });

  it('refuses ports other than 80 and 443, also after a redirect', async () => {
    await read('https://shop.example.com:8443/x').expect(400);
    await read('http://shop.example.com:22/').expect(400);
    await read('https://shop.example.com/til-port').expect(400);
    expect(fake.connected).toEqual(['shop.example.com=93.184.216.34']);
  });

  it('refuses NAT64 addresses (an IPv4 address behind an IPv6 prefix)', async () => {
    await read('https://nat64.example.com/').expect(400);
    await read('https://nat64-local.example.com/').expect(400);
    expect(fake.connected).toEqual([]);
  });
});

describe('the address rules', () => {
  it('know NAT64 prefixes and the web’s ports', () => {
    expect(isPublicAddress('64:ff9b::a00:5')).toBe(false);
    expect(isPublicAddress('64:ff9b:1::1')).toBe(false);
    expect(allowedUrl('https://example.com:443/a').hostname).toBe('example.com');
    expect(allowedUrl('http://example.com:80/a').hostname).toBe('example.com');
    expect(() => allowedUrl('http://example.com:8080/a')).toThrow('URL not allowed');
    expect(() => allowedUrl('https://example.com:6379/')).toThrow('URL not allowed');
  });
});
