// Who the client is (req.ip), for the trusted network (no 2FA at home, 365-day sessions), the
// login rate limits, the IP and country whitelists and the audit log (docs/security-network.md,
// «Client IP»).
//
// The chain in front of node: the client → the external proxy (Nginx Proxy Manager, which
// adds the address it saw to X-Forwarded-For) → nginx in the container (adds the external
// proxy's address) → node, on loopback. Only the address the external proxy saw counts. Any
// X-Forwarded-For the client sent itself sits further left and is never read, and a client
// that reaches the container's port directly (on the LAN) is not the external proxy, so its
// own address is the one used.
//
// TRUSTED_PROXIES is the external proxy's address as the container sees it (comma or space
// separated addresses or CIDR ranges; for Nginx Proxy Manager on the same host, the host's
// LAN address). Unset, any private address counts as the external proxy: requests through it
// are right, but a client on a private network that reaches the container's port directly
// can still name its own address.
import net from 'node:net';

const LOOPBACK = ['127.0.0.0/8', '::1/128'];
const PRIVATE = [...LOOPBACK, '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '169.254.0.0/16', 'fc00::/7', 'fe80::/10'];

const bareAddress = (address: string) => address.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');

function blockList(entries: string[], name: string): net.BlockList {
  const list = new net.BlockList();
  for (const entry of entries) {
    const [address = '', bits, ...rest] = entry.split('/');
    const version = net.isIP(address);
    const prefix = Number(bits);
    const max = version === 6 ? 128 : 32;
    if (!version || rest.length || (bits !== undefined && !(Number.isInteger(prefix) && prefix >= 0 && prefix <= max))) {
      throw new Error(`${name}: not an address or a range: ${entry}`);
    }
    const type = version === 6 ? 'ipv6' : 'ipv4';
    if (bits === undefined) list.addAddress(address, type);
    else list.addSubnet(address, prefix, type);
  }
  return list;
}

function contains(list: net.BlockList, address: string): boolean {
  const bare = bareAddress(address);
  const version = net.isIP(bare);
  return version ? list.check(bare, version === 6 ? 'ipv6' : 'ipv4') : false;
}

/**
 * Express's `trust proxy`: may the address at hop `i` say who sent the request to it?
 * Hop 0 (the socket) must be loopback (the container's nginx); hop 1 (the address nginx saw)
 * must be the external proxy; no hop further left is ever trusted. So req.ip is the address
 * the external proxy saw, or, without it, the address nginx saw. Throws on a bad list, so a
 * mistake stops the server instead of trusting the wrong addresses.
 */
export function trustProxy(trustedProxies = ''): (address: string, hop: number) => boolean {
  const entries = trustedProxies.split(/[\s,]+/).filter(Boolean);
  const loopback = blockList(LOOPBACK, 'loopback');
  const outer = entries.length ? blockList(entries, 'TRUSTED_PROXIES') : blockList(PRIVATE, 'private');
  return (address, hop) => (hop === 0 ? contains(loopback, address) : hop === 1 && contains(outer, address));
}

/**
 * Did the request come through a proxy that is not in TRUSTED_PROXIES? Then req.ip is that
 * proxy's address, a private one, for everyone on the internet, and must not count as the
 * local network. Seen from nginx in the container:
 * - the address nginx saw is not the external proxy, yet it passed on an address of its own
 *   (another proxy, or a client that writes the header itself);
 * - or it is the named external proxy, and it passed on none.
 */
export function unknownProxy(trustedProxies = ''): (socket: string | undefined, forwardedFor: string | undefined) => boolean {
  const trusted = trustProxy(trustedProxies);
  const named = trustedProxies.trim() !== '';
  return (socket, forwardedFor) => {
    if (!trusted(socket ?? '', 0)) return false;
    const hops = (forwardedFor ?? '').split(',').map((h) => h.trim()).filter(Boolean);
    const last = hops.at(-1);
    if (!last) return false;
    return trusted(last, 1) ? named && hops.length === 1 : hops.length > 1;
  };
}

/**
 * What the rate limits count an address by. One customer gets a whole IPv6 /64 and can use a
 * new address in it for every request, so an IPv6 address counts as its /64.
 */
export function addressKey(ip: string | undefined): string {
  const bare = bareAddress(ip ?? '').replace(/%.*$/, '');
  if (net.isIP(bare) !== 6) return bare || 'unknown';
  // The URL parser writes every IPv6 address the same way: lower case, hex groups, one «::»
  const [head = '', tail] = new URL(`http://[${bare}]`).hostname.slice(1, -1).split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
  return `${groups.slice(0, 4).join(':')}::/64`;
}
