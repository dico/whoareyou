// A tiny country database in DB-IP's format (MaxMind DB, IPv6 tree with IPv4 under ::/96), so
// the tests read a real file through the same reader as the server, without DB-IP's 8 MB one.
// Spec: https://maxmind.github.io/MaxMind-DB/
import { writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

/** What the fixture knows. Everything else is not in it. */
export const GEO_FIXTURE: readonly { prefix: string; country: string }[] = [
  { prefix: '81.0.0.0/8', country: 'NO' },
  { prefix: '8.8.8.0/24', country: 'US' },
  { prefix: '203.0.113.0/24', country: 'US' },
  { prefix: '198.51.100.0/24', country: 'SE' },
  { prefix: '2001:db8::/32', country: 'SE' }
];

const bitsOf = (bytes: number[]) => bytes.flatMap((b) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => (b >> i) & 1));

function ipv6Bytes(address: string): number[] {
  const [head = '', tail = ''] = address.split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const groups = [...h, ...Array<string>(8 - h.length - t.length).fill('0'), ...t];
  return groups.flatMap((g) => {
    const v = parseInt(g, 16);
    return [v >> 8, v & 255];
  });
}

function prefixBits(prefix: string): number[] {
  const [address = '', len = '0'] = prefix.split('/');
  if (net.isIPv4(address)) {
    return bitsOf([...Array<number>(12).fill(0), ...address.split('.').map(Number)]).slice(0, 96 + Number(len));
  }
  return bitsOf(ipv6Bytes(address)).slice(0, Number(len));
}

// ---- The data format ----

const str = (s: string) => {
  const b = Buffer.from(s, 'utf8');
  if (b.length >= 29) throw new Error('only short strings');
  return Buffer.concat([Buffer.from([0x40 | b.length]), b]);
};
const map = (entries: [string, Buffer][]) =>
  Buffer.concat([Buffer.from([0xe0 | entries.length]), ...entries.flatMap(([k, v]) => [str(k), v])]);
const bytesOf = (n: number) => {
  const out: number[] = [];
  for (let v = n; v > 0; v = Math.floor(v / 256)) out.unshift(v % 256);
  return out;
};
/** uint16 (5) or uint32 (6). */
const uint = (type: 5 | 6, n: number) => {
  const b = bytesOf(n);
  return Buffer.from([(type << 5) | b.length, ...b]);
};
/** uint64: an extended type (9 - 7). */
const uint64 = (n: number) => {
  const b = bytesOf(n);
  return Buffer.from([b.length, 2, ...b]);
};
/** An array: an extended type (11 - 7). */
const array = (items: Buffer[]) => Buffer.concat([Buffer.from([items.length, 4]), ...items]);

type Rec = { node: number } | { data: number } | null;

/** The database as bytes. `built`: its build date (metadata build_epoch). */
export function geoFixtureBytes(built = new Date()): Buffer {
  const nodes: [Rec, Rec][] = [[null, null]];
  const data: Buffer[] = [];
  let dataSize = 0;
  for (const { prefix, country } of GEO_FIXTURE) {
    const record = map([['country', map([['iso_code', str(country)]])]]);
    const offset = dataSize;
    data.push(record);
    dataSize += record.length;
    const bits = prefixBits(prefix);
    let n = 0;
    bits.forEach((bit, i) => {
      const side = bit as 0 | 1;
      if (i === bits.length - 1) {
        nodes[n]![side] = { data: offset };
        return;
      }
      let next = nodes[n]![side];
      if (!next || !('node' in next)) {
        nodes.push([null, null]);
        next = { node: nodes.length - 1 };
        nodes[n]![side] = next;
      }
      n = next.node;
    });
  }
  const count = nodes.length;
  const value = (r: Rec) => (r === null ? count : 'node' in r ? r.node : count + 16 + r.data);
  const tree = Buffer.alloc(count * 6);
  nodes.forEach(([left, right], i) => {
    tree.writeUIntBE(value(left), i * 6, 3);
    tree.writeUIntBE(value(right), i * 6 + 3, 3);
  });
  const metadata = map([
    ['node_count', uint(6, count)],
    ['record_size', uint(5, 24)],
    ['ip_version', uint(5, 6)],
    ['database_type', str('DBIP-Country-Lite')],
    ['languages', array([str('en')])],
    ['binary_format_major_version', uint(5, 2)],
    ['binary_format_minor_version', uint(5, 0)],
    ['build_epoch', uint64(Math.floor(built.getTime() / 1000))],
    ['description', map([['en', str('Test')]])]
  ]);
  return Buffer.concat([
    tree,
    Buffer.alloc(16),
    ...data,
    Buffer.from([0xab, 0xcd, 0xef]),
    Buffer.from('MaxMind.com', 'latin1'),
    metadata
  ]);
}

/** The fixture written to a temporary file; returns its path. */
export function writeGeoFixture(built = new Date()): string {
  const file = path.join(os.tmpdir(), `way-geo-${process.pid}-${Date.now()}.mmdb`);
  writeFileSync(file, geoFixtureBytes(built));
  return file;
}
