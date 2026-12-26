// «Glemt passordet?»: the link by e-mail (to the app's /reset-password#<token>) and the new
// password (domain/auth/password-reset.ts, through v1's routes).
import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const mails = vi.hoisted(() => [] as { to: string; text: string; html: string }[]);
vi.mock('../../src/services/email.js', async (original) => ({
  ...(await original<typeof import('../../src/services/email.js')>()),
  sendEmail: vi.fn(async (mail: { to: string; text: string; html: string }) => {
    mails.push(mail);
    return true;
  })
}));

import { getSetting, setSetting } from '../../src/utils/settings.js';
import { app, createFamily, db, trustNetworks, type Member } from './helpers.ts';

let ola: Member;
let email: string;
let before: string | null;

beforeAll(async () => {
  trustNetworks();
  const family = await createFamily(['Ola']);
  [ola] = family.members as [Member];
  email = (await db('users').where({ id: ola.id }).first('email')).email;
  before = (await getSetting('password_reset_enabled')) as string | null;
});

afterAll(async () => {
  await setSetting('password_reset_enabled', before ?? 'false');
  await db.destroy();
});

// Login, reset and forgot share a limit per address; each request comes from its own.
let seq = 0;
const fresh = () => ({ 'X-Forwarded-For': `10.66.0.${++seq}` });
const forgot = (body: object) => request(app).post('/api/auth/forgot-password').set(fresh()).send(body);
const reset = (body: object) => request(app).post('/api/auth/reset-password').set(fresh()).send(body);
const login = (password: string) =>
  request(app).post('/api/auth/login').set({ 'X-Forwarded-For': '192.168.77.1' }).send({ email, password });

/** The token in the last e-mail's link. */
function tokenFromMail(): string {
  const link = /https?:\/\/[^/\s]+\/reset-password#([0-9a-f]+)/.exec(mails.at(-1)?.text ?? '');
  if (!link) throw new Error(`no link in ${mails.at(-1)?.text}`);
  return link[1]!;
}

describe('forgot password', () => {
  it('is refused while the system setting is off', async () => {
    await setSetting('password_reset_enabled', 'false');
    await forgot({ email }).expect(403);
  });

  it('answers the same for an unknown address, and sends nothing', async () => {
    await setSetting('password_reset_enabled', 'true');
    mails.length = 0;
    const res = await forgot({ email: 'ingen@test.local' }).expect(200);
    expect(res.body.message).toMatch(/If an account/);
    expect(mails).toHaveLength(0);
  });

  it('sends a link to v2’s page with the token after #, which works once', async () => {
    mails.length = 0;
    await forgot({ email: `  ${email.toUpperCase()} ` }).expect(200);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.to).toBe(email);
    const token = tokenFromMail();
    const row = await db('users').where({ id: ola.id }).first('reset_token_hash', 'reset_token_expires');
    expect(row.reset_token_hash).toBe(crypto.createHash('sha256').update(token).digest('hex'));

    await db('sessions').insert({
      uuid: `s-reset-${Date.now()}`,
      user_id: ola.id,
      refresh_token_hash: `h-${Date.now()}`,
      is_active: true,
      expires_at: new Date(Date.now() + 86_400_000)
    });

    await reset({ token, password: 'kort' }).expect(400);
    await reset({ token, password: 'helt-nytt-passord' }).expect(200);
    expect(await db('sessions').where({ user_id: ola.id, is_active: true })).toHaveLength(0);
    expect((await login('helt-nytt-passord')).status).toBe(200);

    const again = await reset({ token, password: 'enda-et-passord' });
    expect(again.status).toBe(400);
    expect(again.body.fields).toHaveProperty('token');
  });

  it('refuses an expired link and an unknown one', async () => {
    mails.length = 0;
    await forgot({ email }).expect(200);
    const token = tokenFromMail();
    await db('users').where({ id: ola.id }).update({ reset_token_expires: new Date(Date.now() - 1000) });
    await reset({ token, password: 'helt-nytt-passord-2' }).expect(400);
    await reset({ token: 'feil', password: 'helt-nytt-passord-2' }).expect(400);
    await reset({ password: 'helt-nytt-passord-2' }).expect(400);
  });
});
