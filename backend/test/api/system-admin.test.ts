// System administration: every household, the system's settings, e-mail (SMTP) and who may
// reach the app (the IP and country whitelists). Written against v1's routes before they
// moved to domain/auth/system.ts and system-settings.ts, so v1 and v2 get the same answers;
// the lock-out guard and the fixed password reset came with the move.
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  AccessSettings,
  MAIL_PASSWORD_MASK,
  MailSaved,
  MailSettings,
  MailTestResult,
  SystemHousehold,
  SystemHouseholdCreated,
  SystemHouseholdMember,
  SystemHouseholds,
  SystemPasswordResetDone,
  SystemSettings
} from '../../../shared/contracts/src/index.ts';
import { loadGeoDb, unloadGeoDb } from '../../src/platform/geoip.ts';
import { getSetting, setSetting } from '../../src/utils/settings.js';
import { writeGeoFixture } from '../geo-fixture.ts';
import { app, as, createFamily, db, trustNetworks, type Member } from './helpers.ts';

const PASSWORD = 'test-passord-123';

let ola: Member, kari: Member, per: Member;
let nordby: number;
let hansenUuid: string;

/** Ola is a system admin; Kari (his household's other member) and Per are not. */
beforeAll(async () => {
  trustNetworks();
  const family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
  nordby = family.tenantId;
  await db('users').where({ id: ola.id }).update({ is_system_admin: true });
  const other = await createFamily(['Per']);
  [per] = other.members as [Member];
  hansenUuid = (await db('tenants').where({ id: other.tenantId }).first('uuid')).uuid;
});

const KEYS = [
  'login_ip_whitelist',
  'login_country_whitelist',
  'smtp_host',
  'smtp_pass',
  'password_reset_enabled',
  'portal_enabled'
] as const;
const saved: Record<string, string | null> = {};
beforeAll(async () => {
  for (const key of KEYS) saved[key] = (await getSetting(key)) as string | null;
});
// Never leave a whitelist behind: it would shut out the files that run after this one.
afterEach(async () => {
  await setSetting('login_ip_whitelist', '');
  await setSetting('login_country_whitelist', '');
});
afterAll(async () => {
  // A setting that wasn't there goes away again: '' would read as «off» (portal_enabled)
  // in the files that run after this one.
  for (const key of KEYS) {
    if (saved[key] === null) await db('system_settings').where({ key }).delete();
    else await setSetting(key, saved[key]!);
  }
  await db.destroy();
});

const from = (ip: string) => ({ 'X-Forwarded-For': ip });

describe('who may use it', () => {
  const routes: [string, string][] = [
    ['get', '/api/auth/tenants'],
    ['get', '/api/system/settings'],
    ['put', '/api/system/settings'],
    ['get', '/api/system/smtp'],
    ['put', '/api/system/smtp'],
    ['post', '/api/system/smtp/test'],
    ['get', '/api/system/ip-security'],
    ['put', '/api/system/ip-security'],
    ['post', '/api/system/tenants'],
    ['get', `/api/system/tenants/x/members`],
    ['post', `/api/system/tenants/x/reset-password`],
    ['post', `/api/system/tenants/x/delete`]
  ];

  it('refuses a household admin who is not a system admin, and a member', async () => {
    for (const who of [per, kari]) {
      for (const [method, path] of routes) {
        const res = await (as(who) as unknown as Record<string, (p: string) => request.Test>)[method]!(path).send({});
        expect(res.status, `${method} ${path}`).toBe(403);
      }
    }
  });

  it('refuses without a login, except the registration status', async () => {
    await request(app).get('/api/system/settings').expect(401);
    const status = await request(app).get('/api/system/registration-status').expect(200);
    expect(status.body).toEqual({ enabled: expect.any(Boolean), password_reset: expect.any(Boolean) });
  });

  it('reads the flag from the database: taken away, it stops at once', async () => {
    await db('users').where({ id: ola.id }).update({ is_system_admin: false });
    try {
      // The token is the same; authenticate reads the flag for each request.
      await as(ola).get('/api/system/settings').expect(403);
    } finally {
      await db('users').where({ id: ola.id }).update({ is_system_admin: true });
    }
  });
});

describe('households', () => {
  it('lists every household with counts, and marks your own', async () => {
    const res = await as(ola).get('/api/auth/tenants').expect(200);
    const { tenants } = SystemHouseholds.extend({ tenants: SystemHousehold.strict().array() })
      .strict()
      .parse(res.body);
    const mine = tenants.find((t) => t.yours);
    expect(mine?.user_count).toBe(2);
    expect(mine?.contact_count).toBeGreaterThanOrEqual(2);
    const hansen = tenants.find((t) => t.uuid === hansenUuid);
    expect(hansen).toMatchObject({ yours: false, user_count: 1 });
    const names = tenants.map((t) => t.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
  });

  it('creates a household with an admin who can sign in, and one without login', async () => {
    const tag = Date.now();
    const res = await as(ola)
      .post('/api/system/tenants')
      .send({
        tenant_name: '  Familien Berg ',
        admin_first_name: 'Siri',
        admin_last_name: 'Berg',
        admin_email: `Siri-${tag}@Test.local`,
        admin_password: PASSWORD
      })
      .expect(201);
    const created = SystemHouseholdCreated.strict().parse(res.body);
    expect(created.tenant.name).toBe('Familien Berg');
    expect(created.admin.email).toBe(`siri-${tag}@test.local`);
    const siri = await db('users').where({ uuid: created.admin.uuid }).first();
    expect(siri).toMatchObject({ role: 'admin', is_active: 1, first_name: 'Siri' });
    const membership = await db('tenant_members').where({ user_id: siri.id }).first();
    expect(membership).toMatchObject({ tenant_id: siri.tenant_id, role: 'admin' });

    const login = await request(app)
      .post('/api/auth/login')
      .set(from(`10.77.0.${tag % 200}`))
      .send({ email: `siri-${tag}@test.local`, password: PASSWORD });
    expect(login.status).toBe(200);

    const bare = await as(ola)
      .post('/api/system/tenants')
      .send({ tenant_name: 'Uten innlogging', admin_first_name: 'Lars' })
      .expect(201);
    expect(bare.body.admin.email).toBeNull();
    expect(await db('users').where({ uuid: bare.body.admin.uuid }).first('is_active')).toEqual({ is_active: 0 });
  });

  it('refuses a missing name, an e-mail in use and a short password', async () => {
    await as(ola).post('/api/system/tenants').send({ tenant_name: ' ', admin_first_name: 'A' }).expect(400);
    await as(ola).post('/api/system/tenants').send({ tenant_name: 'X', admin_first_name: '' }).expect(400);
    const email = (await db('users').where({ id: per.id }).first('email')).email;
    await as(ola)
      .post('/api/system/tenants')
      .send({ tenant_name: 'X', admin_first_name: 'A', admin_email: email })
      .expect(409);
    await as(ola)
      .post('/api/system/tenants')
      .send({ tenant_name: 'X', admin_first_name: 'A', admin_email: `kort-${Date.now()}@test.local`, admin_password: 'kort' })
      .expect(400);
  });

  it('lists the accounts whose home a household is, admins first', async () => {
    const res = await as(ola).get(`/api/system/tenants/${hansenUuid}/members`).expect(200);
    const members = res.body.members.map((m: unknown) => SystemHouseholdMember.strict().parse(m));
    expect(members).toEqual([expect.objectContaining({ first_name: 'Per', role: 'admin', is_active: true })]);
    await as(ola).get('/api/system/tenants/no-such/members').expect(404);
  });

  it('gives one account a new password and signs it out everywhere', async () => {
    const before = await db('users').where({ id: per.id }).first('password_hash');
    await db('sessions').insert({
      uuid: `s-per-${Date.now()}`,
      user_id: per.id,
      refresh_token_hash: `h-${Date.now()}`,
      is_active: true,
      expires_at: new Date(Date.now() + 86_400_000)
    });
    const res = await as(ola)
      .post(`/api/system/tenants/${hansenUuid}/reset-password`)
      .send({ user_uuid: per.uuid, new_password: 'nytt-passord-456' })
      .expect(200);
    const done = SystemPasswordResetDone.strict().parse(res.body);
    expect(done.admins).toHaveLength(1);
    const after = await db('users').where({ id: per.id }).first('password_hash');
    expect(after.password_hash).not.toBe(before.password_hash);
    expect(await db('sessions').where({ user_id: per.id, is_active: true })).toHaveLength(0);

    // Someone in another household is not found there
    await as(ola)
      .post(`/api/system/tenants/${hansenUuid}/reset-password`)
      .send({ user_uuid: kari.uuid, new_password: 'nytt-passord-456' })
      .expect(404);
    await as(ola)
      .post(`/api/system/tenants/${hansenUuid}/reset-password`)
      .send({ user_uuid: per.uuid, new_password: 'kort' })
      .expect(400);
  });

  it('without an account, gives every active admin there the new password', async () => {
    const res = await as(ola)
      .post(`/api/system/tenants/${hansenUuid}/reset-password`)
      .send({ new_password: 'enda-et-passord-789' })
      .expect(200);
    expect(res.body.admins).toHaveLength(1);
  });

  it('deletes a household with your password, never your own', async () => {
    const made = await as(ola)
      .post('/api/system/tenants')
      .send({ tenant_name: 'Skal bort', admin_first_name: 'Borte', admin_email: `borte-${Date.now()}@test.local` })
      .expect(201);
    const uuid = made.body.tenant.uuid as string;

    const wrong = await as(ola).post(`/api/system/tenants/${uuid}/delete`).send({ admin_password: 'feil' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.fields).toHaveProperty('admin_password');
    await as(ola).post(`/api/system/tenants/${uuid}/delete`).send({}).expect(400);

    const own = (await db('tenants').where({ id: nordby }).first('uuid')).uuid;
    await as(ola).post(`/api/system/tenants/${own}/delete`).send({ admin_password: PASSWORD }).expect(400);

    await as(ola).post(`/api/system/tenants/${uuid}/delete`).send({ admin_password: PASSWORD }).expect(200);
    expect(await db('tenants').where({ uuid }).first()).toBeUndefined();
    expect(await db('users').where({ uuid: made.body.admin.uuid }).first()).toBeUndefined();
    await as(ola).post(`/api/system/tenants/${uuid}/delete`).send({ admin_password: PASSWORD }).expect(404);
  });
});

describe('system settings', () => {
  it('reads and saves only what is sent', async () => {
    await as(ola).put('/api/system/settings').send({ password_reset_enabled: true }).expect(200);
    const res = await as(ola).get('/api/system/settings').expect(200);
    const settings = SystemSettings.strict().parse(res.body);
    expect(settings.password_reset_enabled).toBe(true);
    const status = await request(app).get('/api/system/registration-status').expect(200);
    expect(status.body.password_reset).toBe(true);

    await as(ola).put('/api/system/settings').send({ password_reset_enabled: false, portal_enabled: false }).expect(200);
    expect((await as(ola).get('/api/system/settings')).body).toEqual({
      ...settings,
      password_reset_enabled: false,
      portal_enabled: false
    });
    await as(ola).put('/api/system/settings').send({ portal_enabled: 'ja' }).expect(400);
  });
});

describe('e-mail', () => {
  it('saves, masks the password, keeps it when the mask comes back, and clears', async () => {
    await as(ola).put('/api/system/smtp').send({ host: '' }).expect(200);
    const empty = MailSettings.strict().parse((await as(ola).get('/api/system/smtp').expect(200)).body);
    expect(empty).toMatchObject({ configured: false, host: '', port: 587, pass: '' });

    const save = await as(ola)
      .put('/api/system/smtp')
      .send({ host: ' smtp.example.com ', port: 465, secure: true, user: 'u', pass: 'hemmelig', from: 'WAY <a@b.no>', login_notify: false })
      .expect(200);
    expect(MailSaved.strict().parse(save.body).configured).toBe(true);
    const got = MailSettings.strict().parse((await as(ola).get('/api/system/smtp')).body);
    expect(got).toEqual({
      configured: true,
      host: 'smtp.example.com',
      port: 465,
      secure: true,
      user: 'u',
      pass: MAIL_PASSWORD_MASK,
      from: 'WAY <a@b.no>',
      login_notify: false
    });

    await as(ola).put('/api/system/smtp').send({ ...got, pass: MAIL_PASSWORD_MASK, port: 587 }).expect(200);
    expect(await getSetting('smtp_pass')).toBe('hemmelig');

    // login_notify alone leaves SMTP as it is
    await as(ola).put('/api/system/smtp').send({ login_notify: true }).expect(200);
    expect((await as(ola).get('/api/system/smtp')).body).toMatchObject({ configured: true, port: 587, login_notify: true });

    // A new host needs the password again: the saved one is never sent to an address just typed
    for (const pass of [MAIL_PASSWORD_MASK, '', undefined]) {
      const refused = await as(ola).put('/api/system/smtp').send({ ...got, host: 'smtp.evil.example', pass }).expect(400);
      expect(refused.body.fields).toHaveProperty('pass');
    }
    expect(await getSetting('smtp_host')).toBe('smtp.example.com');
    await as(ola).put('/api/system/smtp').send({ ...got, host: 'smtp2.example.com', pass: 'ny' }).expect(200);
    expect(await getSetting('smtp_pass')).toBe('ny');

    const cleared = await as(ola).put('/api/system/smtp').send({ host: '' }).expect(200);
    expect(cleared.body.configured).toBe(false);
    expect((await as(ola).get('/api/system/smtp')).body).toMatchObject({ configured: false, pass: '' });
  });

  it('a test without SMTP says so, with 200', async () => {
    await as(ola).put('/api/system/smtp').send({ host: '' }).expect(200);
    const res = await as(ola).post('/api/system/smtp/test').expect(200);
    expect(MailTestResult.strict().parse(res.body)).toEqual({ ok: false, error: 'SMTP not configured' });
  });
});

describe('who may reach the app', () => {
  // The country database is a small test file (test/geo-fixture.ts): 203.0.113.x is in the
  // US, 198.51.100.x in Sweden.
  beforeAll(async () => {
    expect(await loadGeoDb(writeGeoFixture(new Date('2026-12-01T02:00:00Z')))).toBe(true);
  });
  afterAll(() => unloadGeoDb());

  it('shows the settings, the address the request came from, its country and the database', async () => {
    const res = await as(ola).get('/api/system/ip-security').set(from('203.0.113.5')).expect(200);
    const access = AccessSettings.strict().parse(res.body);
    expect(access).toEqual({
      login_ip_whitelist: '',
      login_country_whitelist: '',
      client_ip: '203.0.113.5',
      client_country: 'US',
      geo_built: '2026-12-01T02:00:00.000Z'
    });
    const home = await as(ola).get('/api/system/ip-security').set(from('192.168.1.20')).expect(200);
    expect(home.body.client_country).toBe('LOCAL');
  });

  it('saves an IP whitelist that has your address, and it then applies to every request', async () => {
    await as(ola)
      .put('/api/system/ip-security')
      .set(from('203.0.113.5'))
      .send({ login_ip_whitelist: '203.0.113.0/24,  198.51.100.7' })
      .expect(200);
    expect(await getSetting('login_ip_whitelist')).toBe('203.0.113.0/24, 198.51.100.7');
    await as(kari).get('/api/auth/me').set(from('203.0.113.9')).expect(200);
    const blocked = await as(kari).get('/api/auth/me').set(from('192.0.2.1'));
    expect(blocked.status).toBe(403);
    expect(blocked.body.reason).toBe('ip_blocked');
    // An address on the list is a proxy's own when it passed on another and nobody named it
    await as(kari).get('/api/auth/me').set(from('192.0.2.1, 203.0.113.9')).expect(403);
    // Emptied, everyone is let in again (and only from inside the list could it be emptied)
    await as(ola).put('/api/system/ip-security').set(from('203.0.113.5')).send({ login_ip_whitelist: '' }).expect(200);
    await as(kari).get('/api/auth/me').set(from('192.0.2.1')).expect(200);
  });

  it('refuses an IP whitelist that would shut you out, and saves nothing', async () => {
    const res = await as(ola)
      .put('/api/system/ip-security')
      .set(from('203.0.113.5'))
      .send({ login_ip_whitelist: '198.51.100.0/24' });
    expect(res.status).toBe(409);
    expect(res.body.fields.login_ip_whitelist).toContain('203.0.113.5');
    expect(await getSetting('login_ip_whitelist', '')).toBe('');
  });

  it('refuses what is not an address or range, and codes that are not countries', async () => {
    const bad = await as(ola).put('/api/system/ip-security').send({ login_ip_whitelist: '203.0.113.0/40' });
    expect(bad.status).toBe(400);
    expect(bad.body.fields).toHaveProperty('login_ip_whitelist');
    const country = await as(ola).put('/api/system/ip-security').send({ login_country_whitelist: 'Norge' });
    expect(country.status).toBe(400);
    expect(country.body.fields).toHaveProperty('login_country_whitelist');
  });

  it('refuses a country whitelist while there is no country database, which would shut out everyone outside', async () => {
    unloadGeoDb();
    try {
      const res = await as(ola)
        .put('/api/system/ip-security')
        .set(from('192.168.1.20'))
        .send({ login_country_whitelist: 'NO' });
      expect(res.status).toBe(400);
      expect(res.body.fields.login_country_whitelist).toContain('country database');
      expect((await as(ola).get('/api/system/ip-security').expect(200)).body.geo_built).toBeNull();
    } finally {
      await loadGeoDb(writeGeoFixture());
    }
  });

  it('refuses a country whitelist without your country, and saves one with it', async () => {
    const out = await as(ola)
      .put('/api/system/ip-security')
      .set(from('198.51.100.77'))
      .send({ login_country_whitelist: 'no' });
    expect(out.status).toBe(409);
    expect(out.body.fields.login_country_whitelist).toContain('SE');

    await as(ola)
      .put('/api/system/ip-security')
      .set(from('198.51.100.77'))
      .send({ login_country_whitelist: 'no, se,NO' })
      .expect(200);
    expect(await getSetting('login_country_whitelist')).toBe('NO, SE');
    // It then applies to every request: Sweden in, the US out, the local network always in
    await as(kari).get('/api/auth/me').set(from('198.51.100.9')).expect(200);
    const blocked = await as(kari).get('/api/auth/me').set(from('203.0.113.9'));
    expect(blocked.status).toBe(403);
    expect(blocked.body.reason).toBe('country_blocked');
    await as(kari).get('/api/auth/me').set(from('192.168.1.30')).expect(200);
    // An address the database does not know is refused (fails closed)
    const unknown = await as(kari).get('/api/auth/me').set(from('5.5.5.5'));
    expect(unknown.status).toBe(403);
    expect(unknown.body.reason).toBe('geo_lookup_failed');
    // From the local network the country is never looked up, so it is always let in
    await as(ola).put('/api/system/ip-security').set(from('192.168.1.20')).send({ login_country_whitelist: 'DK' }).expect(200);
  });
});

it('an AI key made by a system admin gets nothing here', async () => {
  const made = await as(ola).post('/api/api-tokens').send({ name: 'Agent', scope: 'write', hours: 1 }).expect(201);
  await request(app).get('/api/system/settings').set('Authorization', `Bearer ${made.body.token}`).expect(403);
  await request(app).get('/api/auth/tenants').set('Authorization', `Bearer ${made.body.token}`).expect(403);
});
