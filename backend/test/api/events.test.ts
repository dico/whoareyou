import crypto from 'node:crypto';
// GET /api/events (SSE): who gets which message, and when the stream ends.
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RealtimeMessage } from '../../../shared/contracts/src/index.ts';
import { tryCreateNotification } from '../../src/utils/notification-prefs.js';
import { app, as, createFamily, db, settle, type Member } from './helpers.ts';

let server: Server;
let base: string;
let ola: Member, kari: Member, stranger: Member;

beforeAll(async () => {
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const fam = await createFamily(['Ola', 'Kari']);
  [ola, kari] = fam.members as [Member, Member];
  [stranger] = (await createFamily(['Fremmed'])).members as [Member];
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await db.destroy();
});

/** Streams still open when a test fails; closed in afterAll. */
const open: { close(): void }[] = [];

async function openStream(token: string) {
  const abort = new AbortController();
  const res = await fetch(`${base}/api/events`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: abort.signal
  });
  const messages: RealtimeMessage[] = [];
  const state = { raw: '', ended: false };
  const ended = (async () => {
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        state.raw += value;
        buffer += value;
        let end: number;
        while ((end = buffer.indexOf('\n\n')) >= 0) {
          for (const line of buffer.slice(0, end).split('\n')) {
            if (line.startsWith('data: ')) {
              messages.push(RealtimeMessage.parse(JSON.parse(line.slice(6))));
            }
          }
          buffer = buffer.slice(end + 2);
        }
      }
    } catch {
      // aborted by close()
    }
    state.ended = true;
  })();
  const stream = {
    res,
    messages,
    state,
    ended,
    close: () => abort.abort(),
    async waitFor(count: number, ms = 3000) {
      const until = Date.now() + ms;
      while (messages.length < count && Date.now() < until) await settle(20);
      return messages;
    }
  };
  open.push(stream);
  return stream;
}

afterAll(() => {
  for (const s of open) s.close();
});

describe('GET /api/events', () => {
  it('refuses requests without a login, in the common error format', async () => {
    const res = await fetch(`${base}/api/events`);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Authentication required', code: 'unauthorized' });
  });

  it('opens an unbuffered event stream that starts with hello', async () => {
    const s = await openStream(ola.token);
    expect(s.res.status).toBe(200);
    expect(s.res.headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
    expect(s.res.headers.get('x-accel-buffering')).toBe('no');
    expect(s.res.headers.get('cache-control')).toContain('no-cache');
    expect(await s.waitFor(1)).toEqual([{ type: 'hello', keys: [] }]);
    expect(s.state.raw.startsWith('retry: 5000\n\n')).toBe(true);
    s.close();
  });

  it('tells the family, and only the family, when something changed', async () => {
    const olaStream = await openStream(ola.token);
    const strangerStream = await openStream(stranger.token);
    await olaStream.waitFor(1);
    await strangerStream.waitFor(1);

    // A failed write sends nothing
    await as(kari).post('/api/contacts').send({}).expect(400);
    // A write through a service sends its own event, once (not also v1.changed)
    await as(kari).post('/api/contacts').send({ first_name: 'Ny', last_name: 'Person' }).expect(201);
    // A v1 route without a service yet goes through the bridge
    await as(kari).post('/api/labels').send({ name: 'Nabo' }).expect(201);

    expect(await olaStream.waitFor(3)).toEqual([
      { type: 'hello', keys: [] },
      { type: 'contact.created', keys: [['contacts']] },
      { type: 'v1.changed', keys: [['labels']] }
    ]);
    await settle(200);
    expect(olaStream.messages).toHaveLength(3);
    expect(strangerStream.messages).toEqual([{ type: 'hello', keys: [] }]);
    olaStream.close();
    strangerStream.close();
  });

  it('tells only the user who got a notification, on each of their devices', async () => {
    const tenantId = (await db('users').where({ id: kari.id }).first('tenant_id')).tenant_id as number;
    const karisPhone = await openStream(kari.token);
    const karisLaptop = await openStream(kari.token);
    const olaStream = await openStream(ola.token);
    await Promise.all([karisPhone.waitFor(1), karisLaptop.waitFor(1), olaStream.waitFor(1)]);

    await tryCreateNotification(kari.id, tenantId, 'reminder', { title: 'Ring tannlegen', body: '', link: '/' });
    await as(kari).post('/api/notifications/mark-read').send({}).expect(200);

    const expected = [
      { type: 'hello', keys: [] },
      { type: 'notification.changed', keys: [['notifications'], ['contacts', 'upcoming']] },
      { type: 'notification.changed', keys: [['notifications'], ['contacts', 'upcoming']] }
    ];
    expect(await karisPhone.waitFor(3)).toEqual(expected);
    expect(await karisLaptop.waitFor(3)).toEqual(expected);
    await settle(200);
    expect(olaStream.messages).toEqual([{ type: 'hello', keys: [] }]);
    for (const s of [karisPhone, karisLaptop, olaStream]) s.close();
  });

  it('ends the stream when the access token expires', async () => {
    const user = await db('users').where({ id: ola.id }).first();
    const sid = crypto.randomUUID();
    await db('sessions').insert({
      uuid: sid,
      user_id: user.id,
      refresh_token_hash: `test-${sid}`,
      is_active: true,
      expires_at: new Date(Date.now() + 86_400_000)
    });
    const shortLived = jwt.sign(
      { userId: user.id, tenantId: user.tenant_id, homeTenantId: user.tenant_id, sid },
      process.env.JWT_SECRET!,
      { expiresIn: 2 }
    );
    const s = await openStream(shortLived);
    await s.waitFor(1);
    await Promise.race([s.ended, settle(5000)]);
    expect(s.state.ended).toBe(true);
  });
});
