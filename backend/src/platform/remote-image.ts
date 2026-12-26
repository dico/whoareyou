// A picture from another site, fetched by the server: one dragged in from Facebook onto a
// profile picture or a logo. The browser cannot fetch it itself (CORS), so v2 asks
// GET /api/media/remote-image and goes on as with a file from the desktop (crop, upload).
//
// The server must never be a way into the local network (SSRF): only http(s), only public
// addresses, checked on every connection (the DNS answer itself, so a name that points
// inside, or changes to point inside after a first check, is refused), every redirect checked
// the same way, a size limit and a time limit. What comes back must be a picture by its bytes,
// not by what the other server says it is.
import { lookup, type LookupAddress, type LookupAllOptions } from 'node:dns';
import http, { type IncomingMessage } from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import { AppError } from './errors.ts';

/** The largest picture fetched (v1's uploads stop at 10 MB too). */
export const REMOTE_IMAGE_MAX = 10 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const MAX_HOPS = 4;
/** A page instead of a picture: read this much of it, looking for og:image. */
const PAGE_MAX = 1024 * 1024;

// Everything that is not the public internet (RFC 6890 and friends). IPv4 and IPv6 are kept
// apart: an IPv4-mapped IPv6 address (::ffff:10.0.0.1) is checked as the IPv4 address it is.
const inside4 = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4]
] as const) {
  inside4.addSubnet(net, bits, 'ipv4');
}
const inside6 = new BlockList();
for (const [net, bits] of [
  ['::', 96],
  ['::ffff:0:0:0', 96],
  // NAT64: an IPv4 address (perhaps a private one) behind an IPv6 prefix
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48],
  ['100::', 64],
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8]
] as const) {
  inside6.addSubnet(net, bits, 'ipv6');
}

/** The IPv4 address inside an IPv4-mapped IPv6 address (::ffff:a.b.c.d or ::ffff:7f00:1). */
function mappedIpv4(address: string): string | null {
  const m = /^(?:0{0,4}:){0,5}:?ffff:(.+)$/i.exec(address);
  if (!m?.[1]) return null;
  if (isIP(m[1]) === 4) return m[1];
  const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(m[1]);
  if (!hex?.[1] || !hex[2]) return null;
  const hi = parseInt(hex[1], 16);
  const lo = parseInt(hex[2], 16);
  return [hi >> 8, hi & 255, lo >> 8, lo & 255].join('.');
}

/** True for an address on the public internet; false for loopback, private, link-local … */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !inside4.check(address, 'ipv4');
  if (family !== 6) return false;
  const v4 = mappedIpv4(address);
  if (v4) return !inside4.check(v4, 'ipv4');
  return !inside6.check(address, 'ipv6');
}

/** A web address the server may fetch, or a 400. */
export function allowedUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AppError('Invalid URL', 400);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new AppError('Invalid URL scheme', 400);
  if (url.username || url.password) throw new AppError('URL not allowed', 400);
  // Only the web's own ports (URL leaves out the scheme's default): no other services
  if (url.port && url.port !== '80' && url.port !== '443') throw new AppError('URL not allowed', 400);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) ? !isPublicAddress(host) : !host.includes('.') || /\.(local|internal|localhost)$/i.test(host)) {
    throw new AppError('URL not allowed', 400);
  }
  return url;
}

class Blocked extends Error {}

/** dns.lookup that refuses names pointing inside: checked when the connection is made. */
function publicLookup(
  hostname: string,
  options: object,
  callback: (err: Error | null, address: string | LookupAddress[], family?: number) => void
) {
  const opts = options as LookupAllOptions;
  lookup(hostname, { ...opts, all: true }, (err, addresses) => {
    if (err) return callback(err, '');
    if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(new Blocked('URL not allowed'), '');
    }
    if (opts.all) return callback(null, addresses);
    const [first] = addresses as [LookupAddress];
    return callback(null, first.address, first.family);
  });
}

type Fetched = { status: number; location: string | null; type: string; body: Buffer };

type GetOptions = { pageOnly?: boolean; userAgent?: string };

/**
 * One request, without following redirects. A picture is read whole up to REMOTE_IMAGE_MAX
 * (more is a 413); a page only as far as PAGE_MAX, which holds its head. With `pageOnly`
 * anything is read as a page.
 */
function getOnce(url: URL, signal: AbortSignal, options: GetOptions = {}): Promise<Fetched> {
  return new Promise((done, fail) => {
    const client = url.protocol === 'https:' ? https : http;
    const req = client.get(
      url,
      {
        lookup: publicLookup as never,
        signal,
        headers: {
          'User-Agent': options.userAgent ?? 'Mozilla/5.0 (compatible; WhoareYou PRM)',
          Accept: options.pageOnly
            ? 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5'
            : 'image/avif,image/webp,image/png,image/jpeg,image/gif,text/html;q=0.5'
        }
      },
      (res: IncomingMessage) => {
        const status = res.statusCode ?? 0;
        const location = typeof res.headers.location === 'string' ? res.headers.location : null;
        const type = String(res.headers['content-type'] ?? '').toLowerCase();
        if (status >= 300 && status < 400) {
          res.resume();
          return done({ status, location, type, body: Buffer.alloc(0) });
        }
        const page = options.pageOnly || type.startsWith('text/html');
        const max = page ? PAGE_MAX : REMOTE_IMAGE_MAX;
        if (!page && Number(res.headers['content-length'] ?? 0) > max) {
          res.destroy();
          return fail(new AppError('The picture is too large', 413));
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          chunks.push(chunk);
          if (size <= max) return;
          res.destroy();
          if (page) done({ status, location, type, body: Buffer.concat(chunks).subarray(0, max) });
          else fail(new AppError('The picture is too large', 413));
        });
        res.on('end', () => done({ status, location, type, body: Buffer.concat(chunks) }));
        res.on('error', fail);
      }
    );
    req.on('error', fail);
  });
}

/** The picture's type by its first bytes, or null when it is not one a browser can crop. */
export function sniffImage(bytes: Uint8Array): string | null {
  const at = (i: number, ...values: number[]) => values.every((v, j) => bytes[i + j] === v);
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  if (at(4, 0x66, 0x74, 0x79, 0x70) && (at(8, 0x61, 0x76, 0x69, 0x66) || at(8, 0x61, 0x76, 0x69, 0x73))) {
    return 'image/avif';
  }
  return null;
}

/** og:image (or twitter:image) in a page, made absolute. */
export function pageImage(html: string, base: URL): string | null {
  const tag = (name: string) =>
    new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']+)["']`, 'i').exec(html)?.[1] ??
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${name}["']`, 'i').exec(html)?.[1];
  const found = tag('og:image') ?? tag('og:image:url') ?? tag('twitter:image');
  if (!found) return null;
  try {
    return new URL(found.replace(/&amp;/g, '&'), base).href;
  } catch {
    return null;
  }
}

/**
 * Fetches the picture at `raw`: follows a few redirects, and a page's og:image once (a link to
 * a Facebook photo rather than the photo itself). Answers with the bytes and their type.
 */
export async function fetchRemoteImage(raw: string): Promise<{ type: string; body: Buffer }> {
  let url = allowedUrl(raw);
  let followedPage = false;
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      const res = await getOnce(url, signal);
      if (res.status >= 300 && res.status < 400 && res.location) {
        url = allowedUrl(new URL(res.location, url).href);
        continue;
      }
      if (res.status !== 200) throw new AppError('Could not fetch the picture', 502);
      const type = sniffImage(res.body);
      if (type) return { type, body: res.body };
      if (!followedPage && res.type.startsWith('text/html')) {
        const image = pageImage(res.body.toString('utf8'), url);
        if (!image) break;
        followedPage = true;
        url = allowedUrl(image);
        continue;
      }
      break;
    }
  } catch (err) {
    throw fetchError(err, 'Could not fetch the picture');
  }
  throw new AppError('Not a picture', 422);
}

/** An error while fetching, as the AppError to answer with. */
function fetchError(err: unknown, message: string): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof Blocked || (err as { cause?: unknown }).cause instanceof Blocked) {
    return new AppError('URL not allowed', 400);
  }
  return new AppError(message, 502);
}

/**
 * A page from another site, for a link preview or a shop's product page (v1's scrapers):
 * the same rules as a picture (public addresses only, on every connection and every
 * redirect, ports 80 and 443, the time limit), and read only as far as PAGE_MAX.
 * A refused address is a 400; any other failure a 502.
 */
export async function fetchPublicPage(raw: string, userAgent?: string): Promise<{ url: URL; status: number; html: string }> {
  let url = allowedUrl(raw);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      const res = await getOnce(url, signal, { pageOnly: true, userAgent });
      if (res.status >= 300 && res.status < 400 && res.location) {
        url = allowedUrl(new URL(res.location, url).href);
        continue;
      }
      return { url, status: res.status, html: res.body.toString('utf8') };
    }
  } catch (err) {
    throw fetchError(err, 'Could not fetch the page');
  }
  throw new AppError('Too many redirects', 502);
}

/**
 * Posts to an address a user gave (a browser's push service), by the same rules: public
 * addresses only, checked on the connection, https, no redirects, the time limit. Only the
 * status comes back; what the other server says is not read.
 */
export async function postPublic(raw: string, headers: http.OutgoingHttpHeaders, body: Buffer | null): Promise<number> {
  const url = allowedUrl(raw);
  if (url.protocol !== 'https:') throw new AppError('Invalid URL scheme', 400);
  try {
    return await new Promise<number>((done, fail) => {
      const req = https.request(
        url,
        { method: 'POST', headers, lookup: publicLookup as never, signal: AbortSignal.timeout(TIMEOUT_MS) },
        (res) => {
          done(res.statusCode ?? 0);
          res.on('error', () => {});
          res.destroy();
        }
      );
      req.on('error', fail);
      req.end(body ?? undefined);
    });
  } catch (err) {
    throw fetchError(err, 'Could not reach the push service');
  }
}
