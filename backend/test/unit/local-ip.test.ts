// Which addresses count as the local network, and so pass the country whitelist without a
// lookup. Only private, loopback and link-local ranges; never a missing address.
import { describe, expect, it } from 'vitest';
import { isLocalIp } from '../../src/services/geolocation.js';

describe('isLocalIp', () => {
  it.each([
    '10.0.0.1',
    '10.255.255.255',
    '172.16.0.1',
    '172.31.255.254',
    '192.168.1.210',
    '127.0.0.1',
    '127.8.9.10',
    '::1',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    'fe80::1%eth0',
    '::ffff:192.168.1.10',
    '::ffff:172.20.0.1',
    '::ffff:a00:1',
    '0:0:0:0:0:ffff:10.1.2.3'
  ])('%s is local', (ip) => {
    expect(isLocalIp(ip)).toBe(true);
  });

  it.each([
    '172.15.255.255',
    '172.32.0.1',
    '172.217.20.46',
    '192.169.0.1',
    '11.0.0.1',
    '8.8.8.8',
    '100.64.0.1',
    '::ffff:172.217.20.46',
    '::ffff:808:808',
    '2001:4860:4860::8888',
    'fec0::1',
    '10.0.0.1.evil.example',
    'localhost',
    '',
    ' ',
    undefined,
    null
  ])('%s is not local', (ip) => {
    expect(isLocalIp(ip as string)).toBe(false);
  });
});
