// The country of an IP address: the one helper every caller uses (the IP and country
// whitelists, the audit log, login history, sessions, export_log and the security alerts;
// docs/security-network.md «Country lookups»).
//
// - Looked up in DB-IP's free «IP to Country Lite» database (CC BY 4.0, https://db-ip.com),
//   read from a file on this server, so no address is ever sent out.
// - The file is fetched by the `geoip.update` job (jobs.ts): at start when it is missing, then
//   each day it checks whether DB-IP has published a newer month. It lives in the uploads
//   volume (`.geoip/`), so it survives a new image; /uploads never serves it (uploads-access.js
//   refuses any folder but its own, and dot paths).
// - The local network (isLocalIp) is «LOCAL» without a lookup. Without the file, every other
//   address is unknown (null), and the country whitelist refuses it (utils/ip.js decideAccess).
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Reader, type CountryResponse } from 'mmdb-lib';
import { config } from '../config/index.js';

/** Where the file is: GEOIP_FILE, or `.geoip/` in the uploads folder. */
export function geoFile(): string {
  return process.env.GEOIP_FILE || path.join(config.uploads.dir, '.geoip', 'dbip-country-lite.mmdb');
}

/** DB-IP's monthly file: «2026-12». */
export const geoUrl = (month: string) => `https://download.db-ip.com/free/dbip-country-lite-${month}.mmdb.gz`;

// ---- The local network ----

// Private IPv4 (RFC 1918), loopback, IPv6 unique-local and link-local. Only these pass the
// country whitelist without a lookup (utils/ip.js decideAccess).
const LOCAL = new net.BlockList();
LOCAL.addSubnet('10.0.0.0', 8, 'ipv4');
LOCAL.addSubnet('172.16.0.0', 12, 'ipv4');
LOCAL.addSubnet('192.168.0.0', 16, 'ipv4');
LOCAL.addSubnet('127.0.0.0', 8, 'ipv4');
LOCAL.addAddress('::1', 'ipv6');
LOCAL.addSubnet('fc00::', 7, 'ipv6');
LOCAL.addSubnet('fe80::', 10, 'ipv6');

/** An IPv4 address written as IPv6 (::ffff:10.0.0.1 or ::ffff:a00:1) as plain IPv4; else as given. */
function unmapped(ip: string): string {
  const dotted = /^(?:0{0,4}:){0,5}:?ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (dotted) return dotted[1]!;
  const hex = /^(?:0{0,4}:){0,5}:?ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
  if (hex) {
    const [hi, lo] = [parseInt(hex[1]!, 16), parseInt(hex[2]!, 16)];
    return [hi >> 8, hi & 255, lo >> 8, lo & 255].join('.');
  }
  return ip;
}

/** «[::ffff:84.1.2.3]» or «fe80::1%eth0» → the bare address. */
function bare(ip: string): string {
  return unmapped(ip.trim().replace(/^\[(.*)\]$/, '$1').replace(/%.*$/, ''));
}

/**
 * Whether the address is on the local network. Anything else, an empty or missing
 * address and anything that is not an address included, is not: the whitelist fails closed.
 */
export function isLocalIp(ip: unknown): boolean {
  if (typeof ip !== 'string') return false;
  const address = bare(ip);
  const family = net.isIP(address);
  if (family === 4) return LOCAL.check(address, 'ipv4');
  if (family === 6) return LOCAL.check(address, 'ipv6');
  return false;
}

// ---- The database ----

type Db = { reader: Reader<CountryResponse>; built: Date };
let db: Db | null = null;
/** When the file was last looked for, so a missing file is not read on every request. */
let triedAt = 0;
const RETRY_MS = 60_000;

/** Reads a database from bytes. Throws when it is not a country database. */
function open(bytes: Buffer): Db {
  const reader = new Reader<CountryResponse>(bytes);
  if (!/country/i.test(reader.metadata.databaseType)) {
    throw new Error(`Not a country database: ${reader.metadata.databaseType}`);
  }
  return { reader, built: new Date(reader.metadata.buildEpoch) };
}

/**
 * Loads the file (or the one given, for tests). Synchronous callers get null until it is
 * loaded; a missing file is looked for again after a minute. Returns whether one is loaded.
 */
export async function loadGeoDb(file = geoFile()): Promise<boolean> {
  triedAt = Date.now();
  try {
    db = open(await readFile(file));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error(`[geoip] could not read ${file}:`, err instanceof Error ? err.message : err);
    }
    db = null;
  }
  return db !== null;
}

/** For tests: no database, as on a server where the file never came. */
export function unloadGeoDb(): void {
  db = null;
  triedAt = Date.now();
}

function current(): Db | null {
  if (!db && Date.now() - triedAt > RETRY_MS) void loadGeoDb();
  return db;
}

/** Whether countries can be looked up, and how new the database is. */
export function geoDbInfo(): { ready: boolean; built: Date | null } {
  const d = current();
  return { ready: d !== null, built: d?.built ?? null };
}

/**
 * The country of an address: an ISO code («NO»), 'LOCAL' for the local network, or null
 * when it is not known (no address, no database, or an address the database lacks).
 */
export function countryOf(ip: unknown): string | null {
  if (typeof ip !== 'string' || !ip) return null;
  if (isLocalIp(ip)) return 'LOCAL';
  const address = bare(ip);
  if (!net.isIP(address)) return null;
  const d = current();
  if (!d) return null;
  try {
    const found = d.reader.get(address);
    const code = found?.country?.iso_code ?? found?.registered_country?.iso_code;
    return code && /^[A-Z]{2}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** For lists that show where something came from: the local network, a country, or unknown. */
export function placeOf(ip: unknown): { local: boolean; country: string | null } {
  const code = countryOf(ip);
  return code === 'LOCAL' ? { local: true, country: null } : { local: false, country: code };
}

/** Only a two-letter code (no 'LOCAL'), for columns that hold one (export_log, sessions). */
export function countryCodeOf(ip: unknown): string | null {
  const code = countryOf(ip);
  return code && code !== 'LOCAL' ? code : null;
}

// ---- Keeping it up to date ----

const month = (d: Date) => d.toISOString().slice(0, 7);
const MAX_BYTES = 64 * 1024 * 1024;

type Fetch = typeof fetch;

/** One month's file, checked, or null when DB-IP has not published it (404). */
async function download(m: string, fetchFn: Fetch): Promise<Buffer | null> {
  const res = await fetchFn(geoUrl(m), { signal: AbortSignal.timeout(120_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`DB-IP answered ${res.status} for ${m}`);
  const gz = Buffer.from(await res.arrayBuffer());
  const bytes = gunzipSync(gz, { maxOutputLength: MAX_BYTES });
  const checked = open(bytes);
  if (checked.reader.get('8.8.8.8')?.country?.iso_code !== 'US') throw new Error(`The ${m} file does not look right`);
  return bytes;
}

/**
 * The `geoip.update` job: fetches this month's file when the one here is older (or missing),
 * and last month's when this month's is not out yet and there is none. Written next to the
 * old one and renamed, so a failed download leaves the old file in use.
 * Returns what it did, for the log.
 */
export async function updateGeoDb(
  now = new Date(),
  file = geoFile(),
  fetchFn: Fetch = fetch
): Promise<'fresh' | 'updated' | 'not_published'> {
  if (!db) await loadGeoDb(file);
  const want = month(now);
  if (db && month(db.built) >= want) return 'fresh';
  const lastMonth = month(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15)));
  let bytes = await download(want, fetchFn);
  if (!bytes && !db) bytes = await download(lastMonth, fetchFn);
  if (!bytes) return 'not_published';
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.download`;
  await writeFile(tmp, bytes);
  await rename(tmp, file);
  db = open(bytes);
  console.info(`[geoip] country database from ${db.built.toISOString().slice(0, 10)} in use`);
  return 'updated';
}
