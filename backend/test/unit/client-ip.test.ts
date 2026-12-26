// req.ip is the address the external proxy saw (http/client-ip.ts): nginx in the container on
// loopback, then the external proxy, and never anything further left in X-Forwarded-For, which
// the client can write itself. supertest connects on loopback, as nginx does, and the header
// is what nginx would pass on: what came in, then the address nginx saw.
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { addressKey, trustProxy, unknownProxy } from '../../src/http/client-ip.ts';

function appWith(trustedProxies?: string) {
  const app = express();
  app.set('trust proxy', trustProxy(trustedProxies));
  app.get('/', (req, res) => {
    res.json({ ip: req.ip });
  });
  return app;
}
const ipOf = async (app: express.Express, forwardedFor?: string) => {
  const r = request(app).get('/');
  if (forwardedFor) void r.set('X-Forwarded-For', forwardedFor);
  return ((await r.expect(200)).body as { ip: string }).ip.replace(/^::ffff:/, '');
};

describe('with the external proxy named (TRUSTED_PROXIES)', () => {
  const app = appWith('192.168.1.210');

  it('is the address the external proxy saw', async () => {
    expect(await ipOf(app, '84.210.1.2, 192.168.1.210')).toBe('84.210.1.2');
    expect(await ipOf(app, '192.168.1.212, 192.168.1.210')).toBe('192.168.1.212');
  });

  it('never reads what the client put in X-Forwarded-For itself', async () => {
    expect(await ipOf(app, '192.168.1.50, 84.210.1.2, 192.168.1.210')).toBe('84.210.1.2');
    // A client on a private network, through the proxy, naming the home network
    expect(await ipOf(app, '192.168.1.50, 10.8.0.5, 192.168.1.210')).toBe('10.8.0.5');
  });

  it('is the client’s own address when it reaches the container directly', async () => {
    expect(await ipOf(app, '192.168.1.50, 192.168.1.77')).toBe('192.168.1.77');
    expect(await ipOf(app, '192.168.1.50, 10.8.0.5')).toBe('10.8.0.5');
  });

  it('is loopback with no header at all', async () => {
    expect(await ipOf(app)).toMatch(/^(127\.0\.0\.1|::1)$/);
  });

  it('takes ranges and several entries', async () => {
    const ranges = appWith('172.16.0.0/12, 192.168.1.210 ::1');
    expect(await ipOf(ranges, '192.168.1.50, 84.210.1.2, 172.20.0.1')).toBe('84.210.1.2');
    expect(await ipOf(ranges, '192.168.1.50, 192.168.1.77')).toBe('192.168.1.77');
  });
});

describe('without TRUSTED_PROXIES', () => {
  const app = appWith('');

  it('takes any private address as the external proxy, and reads one address past it only', async () => {
    expect(await ipOf(app, '84.210.1.2, 192.168.1.210')).toBe('84.210.1.2');
    expect(await ipOf(app, '192.168.1.50, 10.8.0.5, 192.168.1.210')).toBe('10.8.0.5');
  });

  it('is the address nginx saw when that is public', async () => {
    expect(await ipOf(app, '192.168.1.50, 84.210.1.2')).toBe('84.210.1.2');
  });
});

describe('a bad TRUSTED_PROXIES', () => {
  it.each(['nonsense', '192.168.1.0/33', '10.0.0.0/8/1', 'fd00::/129'])('stops the server: %s', (bad) => {
    expect(() => trustProxy(bad)).toThrow(/TRUSTED_PROXIES/);
  });
});

describe('unknownProxy: a request whose address is a proxy’s own', () => {
  const via = (trustedProxies: string, forwardedFor?: string, socket = '127.0.0.1') =>
    unknownProxy(trustedProxies)(socket, forwardedFor);

  it('is one through a proxy TRUSTED_PROXIES does not name, or a wrong one there', () => {
    expect(via('192.168.1.99', '84.210.1.2, 192.168.1.210')).toBe(true);
    expect(via('', '84.210.1.2, 203.0.113.9')).toBe(true);
    // The named proxy, passing on no address
    expect(via('192.168.1.210', '192.168.1.210')).toBe(true);
  });

  it('is not one through the named proxy, whatever the client wrote itself', () => {
    expect(via('192.168.1.210', '84.210.1.2, 192.168.1.210')).toBe(false);
    expect(via('192.168.1.210', '10.0.0.1, 84.210.1.2, ::ffff:192.168.1.210')).toBe(false);
  });

  it('is not one straight to the container, without a proxy, or past its nginx (dev)', () => {
    expect(via('192.168.1.210', '192.168.1.50')).toBe(false);
    expect(via('', '192.168.1.50')).toBe(false);
    expect(via('')).toBe(false);
    expect(via('192.168.1.210', '1.2.3.4, 5.6.7.8', '192.168.1.50')).toBe(false);
  });
});

describe('addressKey, what the rate limits count by', () => {
  it('is the address for IPv4, also written as IPv6', () => {
    expect(addressKey('84.210.1.2')).toBe('84.210.1.2');
    expect(addressKey('::ffff:84.210.1.2')).toBe('84.210.1.2');
    expect(addressKey(undefined)).toBe('unknown');
  });

  it('is the /64 for IPv6, however the address is written', () => {
    const key = addressKey('2001:db8:0:1::1');
    expect(key).toBe('2001:db8:0:1::/64');
    expect(addressKey('2001:0DB8:0000:0001:ffff:1:2:3')).toBe(key);
    expect(addressKey('2001:db8:0:2::1')).not.toBe(key);
    expect(addressKey('fe80::1%eth0')).toBe('fe80:0:0:0::/64');
  });
});
