// A push subscription's address comes from the browser, so the server only calls it as any
// address a user gives (platform/remote-image.ts): never into the local network, by address
// or by a name that points inside. Nothing goes out: DNS and the HTTPS client are fakes.
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({
  dns: { 'push.example.com': '93.184.216.34', 'inside.example.com': '10.0.0.5' } as Record<string, string>,
  status: 201,
  connected: [] as string[]
}));

vi.mock('node:dns', async (original) => {
  const actual = await original<typeof import('node:dns')>();
  const lookup = (host: string, _opts: object, cb: (err: Error | null, a?: unknown) => void) => {
    const address = fake.dns[host];
    return address ? cb(null, [{ address, family: 4 }]) : cb(new Error(`ENOTFOUND ${host}`));
  };
  return { ...actual, lookup, default: { ...actual, lookup } };
});
vi.mock('node:https', async (original) => {
  const actual = await original<typeof import('node:https')>();
  const { EventEmitter } = await import('node:events');
  const { Readable } = await import('node:stream');
  const send = (url: URL, options: { lookup: (...a: unknown[]) => void }, cb: (res: unknown) => void) => {
    const req = Object.assign(new EventEmitter(), {
      end: () =>
        options.lookup(url.hostname, {}, (err: Error | null, address: string) => {
          if (err) return req.emit('error', err);
          fake.connected.push(`${url.hostname}=${address}`);
          cb(Object.assign(Readable.from([]), { statusCode: fake.status, headers: {} }));
        })
    });
    return req;
  };
  const client = { ...actual, request: send };
  return { ...client, default: client };
});

import { sendPushToUser } from '../../src/services/notification-push.js';
import { as, createFamily, db, type Member } from './helpers.ts';

let ola: Member;
let tenantId: number;
/** Keys a browser could have made: a P-256 point and 16 bytes. */
const ecdh = crypto.createECDH('prime256v1');
ecdh.generateKeys();
const keys = { p256dh: ecdh.getPublicKey('base64url'), auth: crypto.randomBytes(16).toString('base64url') };
const rows = () => db('push_subscriptions').where({ user_id: ola.id });
const push = async () => {
  fake.connected.length = 0;
  return (await sendPushToUser(ola.id, tenantId, { title: 'Hei' })) as number;
};

beforeAll(async () => {
  const family = await createFamily(['Ola']);
  tenantId = family.tenantId;
  [ola] = family.members as [Member];
});
afterAll(async () => {
  await db.destroy();
});

describe('push to an address the browser gave', () => {
  it('reaches a push service on the internet, and drops a device it says is gone', async () => {
    await as(ola)
      .post('/api/notifications/push/subscribe')
      .send({ endpoint: 'https://push.example.com/send/abc', keys })
      .expect(201);
    expect(await push()).toBe(1);
    expect(fake.connected).toEqual(['push.example.com=93.184.216.34']);
    fake.status = 410;
    expect(await push()).toBe(0);
    expect(await rows()).toEqual([]);
    fake.status = 201;
  });

  it.each(['https://10.0.0.5/x', 'https://localhost/x', 'https://[::1]/x', 'https://push.example.com:8443/x'])(
    'refuses to save %s',
    async (endpoint) => {
      await as(ola).post('/api/notifications/push/subscribe').send({ endpoint, keys }).expect(400);
    }
  );

  it('never connects inside, by a name that points there or an address saved before', async () => {
    for (const endpoint of ['https://inside.example.com/x', 'https://192.168.1.1/x', 'http://push.example.com/x']) {
      await rows().del();
      await db('push_subscriptions').insert({ user_id: ola.id, tenant_id: tenantId, endpoint, ...keys });
      expect(await push()).toBe(0);
      expect(fake.connected).toEqual([]);
    }
  });
});
