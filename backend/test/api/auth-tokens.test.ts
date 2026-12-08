// Only a live session's access token gets past authenticate. The same JWT secret also
// signs the login challenges and portal tokens; before this check the challenge you get
// after the password alone worked as a full login and skipped 2FA.
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../src/config/index.js';
import { app, as, createFamily, db, type Member } from './helpers.ts';

let ola: Member;

beforeAll(async () => {
  const fam = await createFamily(['Ola']);
  ola = fam.members[0]!;
});

const me = (token: string) =>
  request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);

describe('authenticate', () => {
  it('lets a live session in', async () => {
    expect((await as(ola).get('/api/auth/me')).status).toBe(200);
  });

  it.each(['2fa', '2fa_setup_required', 'email_code'])(
    'refuses a login challenge (%s) as an access token',
    async (purpose) => {
      const challenge = jwt.sign({ userId: ola.id, purpose }, config.jwt.secret, {
        expiresIn: '5m'
      });
      expect((await me(challenge)).status).toBe(401);
    }
  );

  it('refuses a token without a session', async () => {
    const bare = jwt.sign({ userId: ola.id }, config.jwt.secret, { expiresIn: '5m' });
    expect((await me(bare)).status).toBe(401);
  });

  it('refuses a portal token', async () => {
    const portal = jwt.sign(
      { userId: ola.id, type: 'portal', sid: 'x' },
      config.jwt.secret,
      { expiresIn: '5m' }
    );
    expect((await me(portal)).status).toBe(401);
  });

  it('stops a revoked session at once', async () => {
    const { sid } = jwt.decode(ola.token) as { sid: string };
    await db('sessions').where({ uuid: sid }).update({ is_active: false });
    expect((await me(ola.token)).status).toBe(401);
    await db('sessions').where({ uuid: sid }).update({ is_active: true });
  });

  it('refuses a session that belongs to someone else', async () => {
    const { sid } = jwt.decode(ola.token) as { sid: string };
    const forged = jwt.sign({ userId: ola.id + 100000, sid }, config.jwt.secret, {
      expiresIn: '5m'
    });
    expect((await me(forged)).status).toBe(401);
  });
});
