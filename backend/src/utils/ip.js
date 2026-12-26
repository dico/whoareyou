import { config } from '../config/index.js';
import { db } from '../db.js';
import { getSetting } from './settings.js';
import { countryOf } from '../platform/geoip.ts';
import { unknownProxy } from '../http/client-ip.ts';

/**
 * The client's IP address: Express's `req.ip`, which `trust proxy` makes the address the
 * external proxy saw (http/client-ip.ts, set in app.js). Strip the IPv6-mapped IPv4 prefix
 * so downstream code works with bare dotted-quad strings.
 */
export function getClientIp(req) {
  return (req?.ip || '').replace(/^::ffff:/, '');
}

const throughUnknownProxy = unknownProxy(config.trustedProxies);
const WARN_EVERY_MS = 60 * 60 * 1000;
let warnedAt = 0;

/**
 * The client's address where it decides what the client may do: the whitelists, trusted
 * networks, a screen's or a key's address list. Empty, which is on no list and in no country,
 * when the request came through a proxy that TRUSTED_PROXIES doesn't name: the address is then
 * the proxy's own, and would make the whole internet the local network.
 */
export function networkIp(req) {
  if (!throughUnknownProxy(req?.socket?.remoteAddress, req?.headers?.['x-forwarded-for'])) return getClientIp(req);
  if (Date.now() - warnedAt > WARN_EVERY_MS) {
    warnedAt = Date.now();
    console.warn(`[client-ip] a request came through ${getClientIp(req)}, which TRUSTED_PROXIES does not name (docs/security-network.md)`);
  }
  return '';
}

/**
 * Check if an IP address is trusted for a specific user's tenant.
 * Reads from tenant's trusted_ip_ranges column, falls back to env var.
 */
export async function isTrustedIp(ip, userId) {
  // Get tenant's trusted ranges
  let tenantRanges = '';
  if (userId) {
    const user = await db('users')
      .join('tenants', 'users.tenant_id', 'tenants.id')
      .where('users.id', userId)
      .select('tenants.trusted_ip_ranges')
      .first();
    tenantRanges = user?.trusted_ip_ranges || '';
  }

  // Also check system-wide env var as fallback
  const envRanges = config.trustedIpRanges || '';
  const combined = [tenantRanges, envRanges].filter(Boolean).join(',');

  if (!combined) return false;

  return ipInRanges(ip, combined);
}

/**
 * Check if any trusted IP config exists for this user's tenant.
 */
export async function hasTrustedIpConfig(userId) {
  if (config.trustedIpRanges) return true;

  if (userId) {
    const user = await db('users')
      .join('tenants', 'users.tenant_id', 'tenants.id')
      .where('users.id', userId)
      .select('tenants.trusted_ip_ranges')
      .first();
    return !!(user?.trusted_ip_ranges);
  }

  return false;
}

export function ipInRanges(ip, rangesStr) {
  const ranges = rangesStr.split(',').map(r => r.trim()).filter(Boolean);
  if (!ranges.length) return false;

  // Normalize IPv6-mapped IPv4
  const normalizedIp = ip?.replace(/^::ffff:/, '') || '';

  for (const range of ranges) {
    if (range.includes('/')) {
      if (ipInCidr(normalizedIp, range)) return true;
    } else {
      if (normalizedIp === range) return true;
    }
  }

  return false;
}

function ipInCidr(ip, cidr) {
  const [rangeIp, bits] = cidr.split('/');
  const mask = ~(2 ** (32 - parseInt(bits)) - 1);
  return (ipToInt(ip) & mask) === (ipToInt(rangeIp) & mask);
}

function ipToInt(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4) return 0;
  return parts.reduce((sum, octet) => (sum << 8) + parseInt(octet), 0) >>> 0;
}

/**
 * Check if an IP is allowed to access the app at all.
 *
 * Applied globally to every API and upload request via the accessControl
 * middleware — NOT just login. If an admin configures a country whitelist
 * that says "only Norway", the intent is that the whole app is limited to
 * Norway, including signage tokens, portal guests, and authenticated users.
 *
 * Fails CLOSED when a country whitelist is configured but the country is
 * unknown (the country database is missing, or lacks the address) — the admin
 * clearly expressed intent to restrict access, and silently allowing
 * everyone defeats that. Local IPs (RFC 1918, loopback) always pass so the
 * admin can recover from the same-server console if the lookup breaks.
 *
 * Setting keys kept for backwards compatibility (`login_ip_whitelist` /
 * `login_country_whitelist`) — the scope is global now but the stored
 * values didn't need to change.
 *
 * Returns { allowed: true } or { allowed: false, reason: string }.
 */
export async function isAccessAllowed(ip) {
  return decideAccess(
    ip,
    {
      ipWhitelist: await getSetting('login_ip_whitelist', ''),
      countryWhitelist: await getSetting('login_country_whitelist', ''),
    },
    countryOf,
  );
}

/**
 * The rule itself, for any settings: isAccessAllowed uses the saved ones, and the system
 * settings (domain/auth/system-settings.ts) the ones about to be saved, to refuse a change
 * that would shut out the admin making it. `countryOf(ip)` gives an ISO code, 'LOCAL' for
 * the local network, or null when the lookup fails.
 */
export async function decideAccess(ip, { ipWhitelist, countryWhitelist }, countryOf) {
  const normalizedIp = ip?.replace(/^::ffff:/, '') || '';

  // 1. IP whitelist — if configured, IP must match; skip country check.
  if (ipWhitelist?.trim()) {
    if (!ipInRanges(normalizedIp, ipWhitelist)) {
      return { allowed: false, reason: 'ip_blocked' };
    }
    return { allowed: true };
  }

  // 2. Country whitelist.
  if (countryWhitelist?.trim()) {
    const country = await countryOf(normalizedIp);
    // Local / private IPs always pass — recovery path when the country lookup is
    // offline and as a convenience for development.
    if (country === 'LOCAL') return { allowed: true };
    if (country) {
      const allowed = countryWhitelist.split(',').map(c => c.trim().toUpperCase()).filter(Boolean);
      if (!allowed.includes(country.toUpperCase())) {
        return { allowed: false, reason: 'country_blocked', country };
      }
      return { allowed: true };
    }
    // Country unknown: fail closed. Admin must either get the country database
    // in place, clear the country whitelist, or reach the server from a local IP.
    return { allowed: false, reason: 'geo_lookup_failed' };
  }

  // Nothing configured — access unrestricted.
  return { allowed: true };
}

// Backwards-compatible alias. The old name was misleading because the check
// was only wired to login routes; it's now applied globally. Left in place
// so external callers (tests, scripts) keep working.
export const isLoginAllowed = isAccessAllowed;
