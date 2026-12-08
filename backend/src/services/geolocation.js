import net from 'node:net';
import { getSetting } from '../utils/settings.js';
import { db } from '../db.js';

const CACHE_TTL_DAYS = 30;

// The local network: private IPv4 (RFC 1918), loopback, IPv6 unique-local and link-local.
// Only these pass the country whitelist without a lookup (utils/ip.js decideAccess).
const LOCAL = new net.BlockList();
LOCAL.addSubnet('10.0.0.0', 8, 'ipv4');
LOCAL.addSubnet('172.16.0.0', 12, 'ipv4');
LOCAL.addSubnet('192.168.0.0', 16, 'ipv4');
LOCAL.addSubnet('127.0.0.0', 8, 'ipv4');
LOCAL.addAddress('::1', 'ipv6');
LOCAL.addSubnet('fc00::', 7, 'ipv6');
LOCAL.addSubnet('fe80::', 10, 'ipv6');

/** An IPv4 address written as IPv6 (::ffff:10.0.0.1 or ::ffff:a00:1) as plain IPv4; else as given. */
function unmapped(ip) {
  const dotted = /^(?:0{0,4}:){0,5}:?ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (dotted) return dotted[1];
  const hex = /^(?:0{0,4}:){0,5}:?ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
  if (hex) {
    const [hi, lo] = [parseInt(hex[1], 16), parseInt(hex[2], 16)];
    return [hi >> 8, hi & 255, lo >> 8, lo & 255].join('.');
  }
  return ip;
}

/**
 * Whether the address is on the local network. Anything else, an empty or missing
 * address and anything that is not an address included, is not: the whitelist fails closed.
 */
export function isLocalIp(ip) {
  if (typeof ip !== 'string') return false;
  const address = unmapped(ip.trim().replace(/^\[(.*)\]$/, '$1').replace(/%.*$/, ''));
  const family = net.isIP(address);
  if (family === 4) return LOCAL.check(address, 'ipv4');
  if (family === 6) return LOCAL.check(address, 'ipv6');
  return false;
}

/**
 * Look up country code for an IP address using ipgeolocation.io.
 * Results are cached in database for 30 days.
 * Returns null if not configured or lookup fails.
 */
export async function getCountryForIp(ip) {
  const normalizedIp = ip?.replace(/^::ffff:/, '') || '';
  if (isLocalIp(normalizedIp)) return 'LOCAL';
  // No address: no country (the lookup would answer with the server's own).
  if (!net.isIP(normalizedIp)) return null;

  const apiKey = await getSetting('ipgeo_api_key');
  if (!apiKey) return null;

  // Check DB cache
  try {
    const cached = await db('ip_geo_cache').where({ ip: normalizedIp }).first();
    if (cached) {
      const age = Date.now() - new Date(cached.created_at).getTime();
      if (age < CACHE_TTL_DAYS * 24 * 60 * 60 * 1000) return cached.country_code;
      // Expired — delete and re-fetch
      await db('ip_geo_cache').where({ ip: normalizedIp }).del();
    }
  } catch {}

  return (await fetchAndCache(normalizedIp, apiKey))?.country_code || null;
}

/**
 * Full lookup — returns all fields. Used by test endpoint.
 */
export async function lookupIp(ip, apiKey) {
  const normalizedIp = ip?.replace(/^::ffff:/, '') || '';
  if (isLocalIp(normalizedIp)) return { country_code: 'LOCAL', country_name: 'Local network', ip: normalizedIp };
  if (!net.isIP(normalizedIp)) return null;

  // Check DB cache first
  try {
    const cached = await db('ip_geo_cache').where({ ip: normalizedIp }).first();
    if (cached) {
      return { ip: normalizedIp, country_code: cached.country_code, country_name: cached.country_name, city: cached.city, isp: cached.isp, cached: true };
    }
  } catch {}

  const result = await fetchAndCache(normalizedIp, apiKey);
  return result ? { ...result, cached: false } : null;
}

async function fetchAndCache(ip, apiKey) {
  try {
    const res = await fetch(`https://api.ipgeolocation.io/ipgeo?apiKey=${apiKey}&ip=${ip}`);
    const data = await res.json();
    if (!data.country_code2) return null;

    const record = {
      ip,
      country_code: data.country_code2,
      country_name: data.country_name || null,
      city: data.city || null,
      isp: data.isp || null,
      raw_data: JSON.stringify(data),
    };

    await db('ip_geo_cache').insert(record).catch(() => {});
    return record;
  } catch {
    return null;
  }
}
