// The household: its name, members (with and without login), invitations, roles,
// trusted networks, the household's sessions, and the bin for people and posts.
// Written against v1's routes before the code moved to domain/auth, domain/contacts
// and domain/posts, so the behaviour stays the same for v1 and v2.
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HouseholdInvited,
  HouseholdMembers,
  HouseholdSecurity,
  HouseholdSession,
  HouseholdSessions,
  MemberAccount,
  TrashedContact,
  TrashedContacts,
  TrashedPost,
  TrashedPosts
} from '../../../shared/contracts/src/index.ts';
import { on, type AppEvent } from '../../src/events/bus.ts';
import { generateAccessToken } from '../../src/utils/session.js';
import { app, as, createFamily, db, trustNetworks, type Member } from './helpers.ts';

const PASSWORD = 'test-passord-123';

let ola: Member, kari: Member, per: Member;
let nordby: number, persHome: number;

beforeAll(async () => {
  trustNetworks();
  const family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
  nordby = family.tenantId;
  const other = await createFamily(['Per']);
  [per] = other.members as [Member];
  persHome = other.tenantId;
});

afterAll(async () => {
  await db.destroy();
});

/** Events sent while a test runs (not those of the families made before it). */
const seen: AppEvent[] = [];
const stop = on('*', (event) => {
  seen.push(event);
});
beforeEach(() => {
  seen.length = 0;
});
afterAll(() => stop());
const events = () => seen.map((e) => [e.type, e.data]);

// Invitations, member edits, login and registration share a limit of 20 requests per
// 15 minutes per address (app.js). Behind the loopback proxy the address is taken from
// X-Forwarded-For, so each of those requests here comes from an address of its own.
let addressSeq = 0;
function freshAddress() {
  addressSeq += 1;
  return { 'X-Forwarded-For': `10.88.${Math.floor(addressSeq / 200)}.${(addressSeq % 200) + 1}` };
}
const invite = (by: Member, body: object) => as(by).post('/api/auth/invite').set(freshAddress()).send(body);
const editMember = (by: Member, uuid: string, body: object) =>
  as(by).put(`/api/auth/members/${uuid}`).set(freshAddress()).send(body);

/** A member signed in with a real session row, as after a login. */
async function withSession(member: Member, label = 'Test'): Promise<{ token: string; sessionId: string }> {
  const user = await db('users').where({ id: member.id }).first();
  const sessionId = crypto.randomUUID();
  await db('sessions').insert({
    uuid: sessionId,
    user_id: member.id,
    refresh_token_hash: `test-${sessionId}`,
    device_label: label,
    ip_address: '127.0.0.1',
    is_active: true,
    expires_at: new Date(Date.now() + 86_400_000)
  });
  return { token: generateAccessToken(user, sessionId), sessionId };
}

const tag = () => `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

describe('registration', () => {
  it('is refused when the system setting is missing: off unless a system admin turns it on', async () => {
    await db('system_settings').where({ key: 'registration_enabled' }).del();
    // Past the one-minute settings cache, so the missing row is read.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 2 * 60_000);
    try {
      await request(app)
        .post('/api/auth/register')
        .set(freshAddress())
        .send({ email: `ny-${tag()}@test.local`, password: PASSWORD, first_name: 'Ny', last_name: 'Test' })
        .expect(403);
      const status = await request(app).get('/api/system/registration-status').expect(200);
      expect(status.body.enabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the household name', () => {
  it('is changed by an admin, trimmed, and never empty', async () => {
    await as(ola).put('/api/auth/tenant').send({ name: '  Familien Nordby  ' }).expect(200);
    const me = await as(kari).get('/api/auth/me').expect(200);
    expect(me.body.user.tenant_name).toBe('Familien Nordby');
    await as(ola).put('/api/auth/tenant').send({ name: '   ' }).expect(400);
  });

  it('is refused for members', async () => {
    await as(kari).put('/api/auth/tenant').send({ name: 'Karis familie' }).expect(403);
    const me = await as(ola).get('/api/auth/me').expect(200);
    expect(me.body.user.tenant_name).toBe('Familien Nordby');
  });
});

describe('members', () => {
  it('are listed for admins with role, login and the linked person', async () => {
    const res = await as(ola).get('/api/auth/members').expect(200);
    const byUuid = new Map(res.body.members.map((m: { uuid: string }) => [m.uuid, m]));
    expect(byUuid.get(ola.uuid)).toMatchObject({ role: 'admin', linked_contact_uuid: ola.contactUuid });
    expect(byUuid.get(kari.uuid)).toMatchObject({
      role: 'member',
      first_name: 'Kari',
      linked_contact_uuid: kari.contactUuid
    });
    expect(Boolean((byUuid.get(kari.uuid) as { is_active: unknown }).is_active)).toBe(true);
    expect(byUuid.has(per.uuid)).toBe(false);
  });

  it('are not listed for members', async () => {
    await as(kari).get('/api/auth/members').expect(403);
  });
});

describe('inviting', () => {
  it('adds a member with login, who can then sign in', async () => {
    const email = `siri-${tag()}@test.local`;
    const res = await invite(ola, {
      first_name: ' Siri ',
      last_name: 'Nordby',
      email,
      password: 'siri-passord-1',
      role: 'member'
    }).expect(201);
    expect(res.body.member).toMatchObject({
      email,
      first_name: 'Siri',
      last_name: 'Nordby',
      role: 'member',
      is_active: true
    });

    const members = (await as(ola).get('/api/auth/members').expect(200)).body.members;
    const siri = members.find((m: { uuid: string }) => m.uuid === res.body.member.uuid);
    expect(siri.linked_contact_uuid).toBeTruthy();

    const login = await request(app)
      .post('/api/auth/login')
      .set(freshAddress())
      .send({ email, password: 'siri-passord-1' })
      .expect(200);
    expect(login.body.token).toBeTruthy();
  });

  it('adds a child without login, with a person of their own', async () => {
    const res = await invite(ola, { first_name: 'Lille', last_name: 'Nordby', login_enabled: false }).expect(201);
    expect(res.body.member).toMatchObject({ email: null, first_name: 'Lille', is_active: false });

    const household = (await as(kari).get('/api/auth/household').expect(200)).body.members;
    const lille = household.find((m: { uuid: string }) => m.uuid === res.body.member.uuid);
    expect(lille.linked_contact_uuid).toBeTruthy();
    const person = await as(kari).get(`/api/contacts/${lille.linked_contact_uuid}`).expect(200);
    expect(person.body.contact.first_name).toBe('Lille');
  });

  it('is refused for members, for a taken e-mail, and without an e-mail when they can sign in', async () => {
    await invite(kari, { first_name: 'Ny', last_name: 'Test', email: `ny-${tag()}@test.local` }).expect(403);
    const taken = (await db('users').where({ id: kari.id }).first('email')).email;
    await invite(ola, { first_name: 'Ny', last_name: 'Test', email: taken }).expect(409);
    await invite(ola, { first_name: 'Ny', last_name: 'Test' }).expect(400);
    await invite(ola, { first_name: 'Ny', email: `ny-${tag()}@test.local` }).expect(400);
  });
});

describe('changing a member', () => {
  it('is refused for members', async () => {
    await editMember(kari, ola.uuid, { role: 'member' }).expect(403);
    await editMember(kari, kari.uuid, { role: 'admin' }).expect(403);
  });

  it('cannot deactivate yourself, and the only admin cannot step down', async () => {
    await editMember(ola, ola.uuid, { is_active: false }).expect(400);
    const res = await editMember(ola, ola.uuid, { role: 'member' }).expect(400);
    expect(res.body.error).toBe('Cannot demote the only administrator');
    expect((await db('users').where({ id: ola.id }).first('role')).role).toBe('admin');
  });

  it('changes the role; with another admin you may step down', async () => {
    await editMember(ola, kari.uuid, { role: 'admin' }).expect(200);
    const members = (await as(ola).get('/api/auth/members').expect(200)).body.members;
    expect(members.find((m: { uuid: string }) => m.uuid === kari.uuid).role).toBe('admin');

    await editMember(kari, kari.uuid, { role: 'member' }).expect(200);
    await as(kari).get('/api/auth/members').expect(403);
  });

  it('deactivating stops their access at once and ends their sessions; activating lets them sign in again', async () => {
    const { sessionId } = await withSession(kari);
    await editMember(ola, kari.uuid, { is_active: false }).expect(200);
    await as(kari).get('/api/auth/me').expect(401);
    expect((await db('sessions').where({ uuid: sessionId }).first('is_active')).is_active).toBeFalsy();
    await editMember(ola, kari.uuid, { is_active: true }).expect(200);
    // The old sessions stay ended: turning login on again does not bring them back.
    await as(kari).get('/api/auth/me').expect(401);
    kari.token = (await withSession(kari)).token;
    await as(kari).get('/api/auth/me').expect(200);
  });

  it('cannot reach a member of another household', async () => {
    await editMember(ola, per.uuid, { role: 'member' }).expect(404);
    await editMember(per, kari.uuid, { is_active: false }).expect(404);
  });

  it('links the member to a person', async () => {
    const alias = (await as(ola).post('/api/contacts').send({ first_name: 'Kari', last_name: 'Alias' }).expect(201)).body
      .contact.uuid;
    await editMember(ola, kari.uuid, { linked_contact_uuid: alias }).expect(200);
    let members = (await as(ola).get('/api/auth/members').expect(200)).body.members;
    expect(members.find((m: { uuid: string }) => m.uuid === kari.uuid).linked_contact_uuid).toBe(alias);

    await editMember(ola, kari.uuid, { linked_contact_uuid: kari.contactUuid }).expect(200);
    members = (await as(ola).get('/api/auth/members').expect(200)).body.members;
    expect(members.find((m: { uuid: string }) => m.uuid === kari.uuid).linked_contact_uuid).toBe(kari.contactUuid);
  });

  it('a new password signs them out everywhere', async () => {
    const { sessionId } = await withSession(kari);
    await editMember(ola, kari.uuid, { password: 'kort' }).expect(400);
    await editMember(ola, kari.uuid, { password: 'nytt-passord-1' }).expect(200);
    expect((await db('sessions').where({ uuid: sessionId }).first('is_active')).is_active).toBeFalsy();
    // Every session is ended, the fixture's too, so her old token no longer gets in.
    await as(kari).get('/api/auth/me').expect(401);
    kari.token = (await withSession(kari)).token;
  });

  it('an admin’s own new e-mail and password need their password here too, and a member’s do not', async () => {
    const email = async (id: number) => (await db('users').where({ id }).first('email')).email as string;
    const mine = await email(ola.id);
    for (const body of [{ email: `ny-${mine}` }, { password: 'nytt-passord-2' }]) {
      for (const admin_password of [undefined, 'feil-passord']) {
        const res = await editMember(ola, ola.uuid, { ...body, admin_password }).expect(400);
        expect(res.body.fields).toHaveProperty('admin_password');
      }
    }
    // What a form sends unchanged is no change
    await editMember(ola, ola.uuid, { first_name: 'Ola', email: mine }).expect(200);
    await editMember(ola, ola.uuid, { email: `ny-${mine}`, admin_password: PASSWORD }).expect(200);
    expect(await email(ola.id)).toBe(`ny-${mine}`);
    await db('users').where({ id: ola.id }).update({ email: mine });

    const karis = await email(kari.id);
    await db('users').where({ id: kari.id }).update({ reset_token_hash: 'z'.repeat(64) });
    await editMember(ola, kari.uuid, { email: `ny-${karis}` }).expect(200);
    const row = await db('users').where({ id: kari.id }).first('email', 'reset_token_hash');
    expect(row).toMatchObject({ email: `ny-${karis}`, reset_token_hash: null });
    await db('users').where({ id: kari.id }).update({ email: karis });
  });

  it('resetting two-factor needs the admin’s own password', async () => {
    await db('users').where({ id: kari.id }).update({ totp_enabled: true, totp_secret: 'x' });
    await editMember(ola, kari.uuid, { reset_2fa: true }).expect(400);
    await editMember(ola, kari.uuid, { reset_2fa: true, admin_password: 'feil-passord' }).expect(401);
    expect((await db('users').where({ id: kari.id }).first('totp_enabled')).totp_enabled).toBeTruthy();
    await editMember(ola, kari.uuid, { reset_2fa: true, admin_password: PASSWORD }).expect(200);
    const after = await db('users').where({ id: kari.id }).first('totp_enabled', 'totp_secret');
    expect(after.totp_enabled).toBeFalsy();
    expect(after.totp_secret).toBeNull();
  });
});

describe('sessions in the household', () => {
  it('lists every member’s devices for admins only', async () => {
    const mine = await withSession(ola, 'Olas PC');
    const karis = await withSession(kari, 'Karis telefon');
    const res = await request(app)
      .get('/api/auth/tenant-sessions')
      .set('Authorization', `Bearer ${mine.token}`)
      .expect(200);
    const byUuid = new Map(res.body.sessions.map((s: { uuid: string }) => [s.uuid, s]));
    expect(byUuid.get(mine.sessionId)).toMatchObject({ device_label: 'Olas PC', is_current: true });
    expect(byUuid.get(karis.sessionId)).toMatchObject({
      device_label: 'Karis telefon',
      is_current: false,
      user: { first_name: 'Kari', contact_uuid: kari.contactUuid }
    });
    await as(kari).get('/api/auth/tenant-sessions').expect(403);
  });

  it('ends another member’s session, but not your own, and not in another household', async () => {
    const mine = await withSession(ola);
    const karis = await withSession(kari);
    const pers = await withSession(per);
    const asMine = (r: request.Test) => r.set('Authorization', `Bearer ${mine.token}`);

    await as(kari).delete(`/api/auth/tenant-sessions/${mine.sessionId}`).expect(403);
    await asMine(request(app).delete(`/api/auth/tenant-sessions/${mine.sessionId}`)).expect(400);
    await asMine(request(app).delete(`/api/auth/tenant-sessions/${pers.sessionId}`)).expect(404);
    await asMine(request(app).delete(`/api/auth/tenant-sessions/${karis.sessionId}`)).expect(200);

    expect((await db('sessions').where({ uuid: karis.sessionId }).first('is_active')).is_active).toBeFalsy();
    expect((await db('sessions').where({ uuid: pers.sessionId }).first('is_active')).is_active).toBeTruthy();
  });
});

describe('trusted networks', () => {
  it('are read and saved by admins, and refused for members', async () => {
    await as(ola).get('/api/auth/tenant/security').expect(200, { trusted_ip_ranges: '' });
    await as(ola).put('/api/auth/tenant/security').send({ trusted_ip_ranges: '192.168.1.0/24, 10.0.0.5' }).expect(200);
    await as(ola).get('/api/auth/tenant/security').expect(200, { trusted_ip_ranges: '192.168.1.0/24, 10.0.0.5' });
    await as(kari).get('/api/auth/tenant/security').expect(403);
    await as(kari).put('/api/auth/tenant/security').send({ trusted_ip_ranges: '' }).expect(403);

    await as(ola).put('/api/auth/tenant/security').send({ trusted_ip_ranges: '' }).expect(200);
    await as(ola).get('/api/auth/tenant/security').expect(200, { trusted_ip_ranges: '' });
  });
});

describe('the bin', () => {
  let liv: Member, tor: Member;

  beforeAll(async () => {
    [liv, tor] = (await createFamily(['Liv', 'Tor'])).members as [Member, Member];
  });

  async function binnedPerson(by: Member, first_name: string, extra: object = {}): Promise<string> {
    const uuid = (await as(by).post('/api/contacts').send({ first_name, last_name: 'Test', ...extra }).expect(201)).body
      .contact.uuid as string;
    await as(by).delete(`/api/contacts/${uuid}`).expect(200);
    return uuid;
  }

  it('lists deleted people and gives them back', async () => {
    const uuid = await binnedPerson(liv, 'Glemt');
    await as(liv).get(`/api/contacts/${uuid}`).expect(404);

    const bin = (await as(liv).get('/api/contacts/tools/trash').expect(200)).body.contacts;
    expect(bin).toContainEqual(expect.objectContaining({ uuid, first_name: 'Glemt', last_name: 'Test' }));
    expect(bin.find((c: { uuid: string }) => c.uuid === uuid).deleted_at).toBeTruthy();

    await as(liv).post(`/api/contacts/tools/restore/${uuid}`).expect(200);
    await as(liv).get(`/api/contacts/${uuid}`).expect(200);
    await as(liv).post(`/api/contacts/tools/restore/${uuid}`).expect(404);
    const after = (await as(liv).get('/api/contacts/tools/trash').expect(200)).body.contacts;
    expect(after.map((c: { uuid: string }) => c.uuid)).not.toContain(uuid);
  });

  it('lists deleted posts and gives them back', async () => {
    const post = (await as(liv).post('/api/posts').send({ body: 'Et innlegg som ble slettet' }).expect(201)).body.post;
    await as(liv).delete(`/api/posts/${post.uuid}`).expect(200);

    const bin = (await as(liv).get('/api/posts/trash').expect(200)).body.posts;
    const found = bin.find((p: { uuid: string }) => p.uuid === post.uuid);
    expect(found).toMatchObject({ body: 'Et innlegg som ble slettet' });
    expect(Number(found.media_count)).toBe(0);

    await as(liv).post(`/api/posts/restore/${post.uuid}`).expect(200);
    const after = (await as(liv).get('/api/posts/trash').expect(200)).body.posts;
    expect(after.map((p: { uuid: string }) => p.uuid)).not.toContain(post.uuid);
  });

  it('deletes a person for good, with their fields and links, but not the posts or addresses', async () => {
    const uuid = (await as(liv).post('/api/contacts').send({ first_name: 'Borte', last_name: 'Test' }).expect(201)).body
      .contact.uuid as string;
    const id = (await db('contacts').where({ uuid }).first('id')).id as number;

    const fieldTypes = (await as(liv).get('/api/contacts/field-types/list').expect(200)).body.types as {
      id: number;
      name: string;
    }[];
    const phone = fieldTypes.find((f) => f.name === 'phone') ?? fieldTypes[0];
    await as(liv).post(`/api/contacts/${uuid}/fields`).send({ field_type_id: phone?.id, value: '99 88 77 66' }).expect(201);
    const friend = (await db('relationship_types').where({ name: 'friend' }).first('id')).id as number;
    await as(liv)
      .post('/api/relationships')
      .send({ contact_uuid: uuid, related_contact_uuid: tor.contactUuid, relationship_type_id: friend })
      .expect(201);
    const address = (
      await as(liv).post('/api/addresses').send({ contact_uuid: uuid, street: 'Storgata 1', city: 'Trondheim' }).expect(201)
    ).body;
    const group = (await as(liv).post('/api/companies').send({ name: `Lag ${tag()}`, type: 'team' }).expect(201)).body;
    const groupUuid = group.company.uuid as string;
    await as(liv).post(`/api/companies/${groupUuid}/employees`).send({ contact_uuid: uuid }).expect(201);
    const label = (await as(liv).post('/api/labels').send({ name: `Merke ${tag()}` }).expect(201)).body.label;
    await as(liv).post(`/api/labels/${label.id}/contacts`).send({ contact_uuid: uuid }).expect(201);
    const post = (
      await as(liv).post('/api/posts').send({ body: 'Tur med Borte', contact_uuids: [uuid] }).expect(201)
    ).body.post;

    await as(liv).delete(`/api/contacts/${uuid}`).expect(200);
    await as(liv).delete(`/api/contacts/tools/permanent/${tor.contactUuid}`).expect(404); // not in the bin
    await as(tor).delete(`/api/contacts/tools/permanent/${uuid}`).expect(403); // clean-up is for admins
    await as(liv).delete(`/api/contacts/tools/permanent/${uuid}`).expect(200);

    expect(await db('contacts').where({ id }).first()).toBeUndefined();
    for (const table of ['contact_fields', 'contact_photos', 'contact_labels', 'contact_companies', 'contact_addresses']) {
      expect(await db(table).where({ contact_id: id }), table).toEqual([]);
    }
    expect(await db('relationships').where({ contact_id: id }).orWhere({ related_contact_id: id })).toEqual([]);
    expect(await db('post_contacts').where({ contact_id: id })).toEqual([]);
    expect(await db('posts').where({ uuid: post.uuid }).first()).toBeTruthy();
    expect(await db('addresses').where({ id: address.address.id }).first()).toBeTruthy();
    await as(liv).get(`/api/contacts/${tor.contactUuid}`).expect(200);
  });

  it('deletes a post for good', async () => {
    const post = (await as(liv).post('/api/posts').send({ body: 'Borte for godt' }).expect(201)).body.post;
    await as(liv).delete(`/api/posts/permanent/${post.uuid}`).expect(404); // not in the bin
    await as(liv).delete(`/api/posts/${post.uuid}`).expect(200);
    await as(liv).delete(`/api/posts/permanent/${post.uuid}`).expect(200);
    expect(await db('posts').where({ uuid: post.uuid }).first()).toBeUndefined();
  });

  it('empties the people in the bin', async () => {
    await binnedPerson(liv, 'En');
    await binnedPerson(liv, 'To');
    const before = (await as(liv).get('/api/contacts/tools/trash').expect(200)).body.contacts.length as number;
    expect(before).toBeGreaterThanOrEqual(2);
    const res = await as(liv).delete('/api/contacts/tools/empty-trash').expect(200);
    expect(res.body.message).toBe(`${before} contacts permanently deleted`);
    await as(liv).get('/api/contacts/tools/trash').expect(200, { contacts: [] });
  });

  it('is the household’s own', async () => {
    const uuid = await binnedPerson(liv, 'Privat');
    const perBin = (await as(per).get('/api/contacts/tools/trash').expect(200)).body.contacts;
    expect(perBin.map((c: { uuid: string }) => c.uuid)).not.toContain(uuid);
    await as(per).post(`/api/contacts/tools/restore/${uuid}`).expect(404);
    await as(per).delete(`/api/contacts/tools/permanent/${uuid}`).expect(404);
    await as(liv).post(`/api/contacts/tools/restore/${uuid}`).expect(200);
  });
});

// ── What moved into the services: contracts, events and the tightenings ──

describe('the answers match the contracts', () => {
  it('members, an invitation, trusted networks and sessions', async () => {
    HouseholdMembers.extend({ members: MemberAccount.strict().array() })
      .strict()
      .parse((await as(ola).get('/api/auth/members').expect(200)).body);
    const invited = await invite(ola, { first_name: 'Kontrakt', last_name: 'Test', login_enabled: false }).expect(201);
    HouseholdInvited.extend({ member: HouseholdInvited.shape.member.strict() }).strict().parse(invited.body);
    HouseholdSecurity.strict().parse((await as(ola).get('/api/auth/tenant/security').expect(200)).body);
    const mine = await withSession(ola);
    const sessions = await request(app)
      .get('/api/auth/tenant-sessions')
      .set('Authorization', `Bearer ${mine.token}`)
      .expect(200);
    HouseholdSessions.extend({
      sessions: HouseholdSession.extend({ user: HouseholdSession.shape.user.strict() }).strict().array()
    })
      .strict()
      .parse(sessions.body);
  });

  it('the bin', async () => {
    const person = (await as(ola).post('/api/contacts').send({ first_name: 'Kontrakt' }).expect(201)).body.contact.uuid;
    await as(ola).delete(`/api/contacts/${person}`).expect(200);
    const post = (await as(ola).post('/api/posts').send({ body: 'Kontrakt' }).expect(201)).body.post.uuid;
    await as(ola).delete(`/api/posts/${post}`).expect(200);
    TrashedContacts.extend({ contacts: TrashedContact.strict().array() })
      .strict()
      .parse((await as(ola).get('/api/contacts/tools/trash').expect(200)).body);
    TrashedPosts.extend({ posts: TrashedPost.strict().array() })
      .strict()
      .parse((await as(ola).get('/api/posts/trash').expect(200)).body);
  });
});

describe('who hears about a change', () => {
  it('the whole household, when it is renamed', async () => {
    await as(ola).put('/api/auth/tenant').send({ name: 'Familien Nordby' }).expect(200);
    expect(events()).toEqual([['household.changed', {}]]);
  });

  it('the household and the member’s own screens, when an admin changes a member', async () => {
    await editMember(ola, kari.uuid, { first_name: 'Kari' }).expect(200);
    expect(events()).toEqual([
      ['household.changed', {}],
      ['account.changed', { userId: kari.id }]
    ]);
  });

  it('the member whose session an admin ended', async () => {
    const mine = await withSession(ola);
    const karis = await withSession(kari);
    await request(app)
      .delete(`/api/auth/tenant-sessions/${karis.sessionId}`)
      .set('Authorization', `Bearer ${mine.token}`)
      .expect(200);
    expect(events()).toEqual([
      ['household.changed', {}],
      ['account.changed', { userId: kari.id }]
    ]);
  });

  it('everyone, when a person comes back from the bin or is deleted for good', async () => {
    const uuid = (await as(ola).post('/api/contacts').send({ first_name: 'Hendelse' }).expect(201)).body.contact.uuid;
    await as(ola).delete(`/api/contacts/${uuid}`).expect(200);
    seen.length = 0;
    await as(ola).post(`/api/contacts/tools/restore/${uuid}`).expect(200);
    expect(events()).toEqual([['contact.restored', { uuid }]]);
    await as(ola).delete(`/api/contacts/${uuid}`).expect(200);
    seen.length = 0;
    await as(ola).delete(`/api/contacts/tools/permanent/${uuid}`).expect(200);
    expect(events()).toEqual([['contact.purged', { uuid }]]);
  });
});

describe('stricter than v1', () => {
  it('trusted networks must be addresses or IPv4 ranges', async () => {
    for (const bad of ['hjemme', '10.0.0.0/33', 'fe80::/10', '192.168.1.0/24/8', '1.2.3/8']) {
      const res = await as(ola)
        .put('/api/auth/tenant/security')
        .send({ trusted_ip_ranges: `10.0.0.1, ${bad}` })
        .expect(400);
      expect(res.body.fields.trusted_ip_ranges).toContain(bad);
    }
    await as(ola).get('/api/auth/tenant/security').expect(200, { trusted_ip_ranges: '' });
    await as(ola).put('/api/auth/tenant/security').send({ trusted_ip_ranges: '10.0.0.0/8, 2001:db8::1' }).expect(200);
    await as(ola).get('/api/auth/tenant/security').expect(200, { trusted_ip_ranges: '10.0.0.0/8, 2001:db8::1' });
    await as(ola).put('/api/auth/tenant/security').send({ trusted_ip_ranges: '' }).expect(200);
  });

  it('a member is linked only to a person the admin can see, who is nobody else’s', async () => {
    await editMember(ola, kari.uuid, { linked_contact_uuid: 'finnes-ikke' }).expect(404);
    await editMember(ola, kari.uuid, { linked_contact_uuid: ola.contactUuid }).expect(409);
    const secret = (
      await as(kari).post('/api/contacts').send({ first_name: 'Hemmelig', visibility: 'private' }).expect(201)
    ).body.contact.uuid;
    await editMember(ola, kari.uuid, { linked_contact_uuid: secret }).expect(404);
    const members = (await as(ola).get('/api/auth/members').expect(200)).body.members;
    expect(members.find((m: { uuid: string }) => m.uuid === kari.uuid).linked_contact_uuid).toBe(kari.contactUuid);
  });

  it('a name cannot be emptied, and an e-mail must be one', async () => {
    await editMember(ola, kari.uuid, { first_name: '  ' }).expect(400);
    await editMember(ola, kari.uuid, { last_name: '' }).expect(400);
    await editMember(ola, kari.uuid, { email: 'ikke-en-adresse' }).expect(400);
    await invite(ola, { first_name: 'Ny', last_name: 'Test', email: 'ikke-en-adresse' }).expect(400);
    expect((await db('users').where({ id: kari.id }).first('first_name')).first_name).toBe('Kari');
  });

  it('a new role is kept on the membership too, which the household switcher shows', async () => {
    const role = async () => (await db('tenant_members').where({ user_id: kari.id, tenant_id: nordby }).first('role')).role;
    await editMember(ola, kari.uuid, { role: 'admin' }).expect(200);
    expect(await role()).toBe('admin');
    await editMember(ola, kari.uuid, { role: 'member' }).expect(200);
    expect(await role()).toBe('member');
  });

  it('a person who is already there becomes a member without login, without a copy', async () => {
    const child = (
      await as(ola).post('/api/contacts').send({ first_name: 'Emma', last_name: 'Nordby', birth_year: 2019 }).expect(201)
    ).body.contact.uuid;
    const emmas = async () =>
      Number((await db('contacts').where({ tenant_id: nordby, first_name: 'Emma' }).count('id as n').first())?.n);
    const before = await emmas();
    const res = await invite(ola, { login_enabled: false, contact_uuid: child }).expect(201);
    expect(res.body.member).toMatchObject({ first_name: 'Emma', last_name: 'Nordby', email: null, is_active: false });
    expect(await emmas()).toBe(before);
    const members = (await as(ola).get('/api/auth/members').expect(200)).body.members;
    expect(members.find((m: { uuid: string }) => m.uuid === res.body.member.uuid).linked_contact_uuid).toBe(child);
    await invite(ola, { login_enabled: false, contact_uuid: child }).expect(409);
  });

  it('the bin shows nobody you could not see before, and no sensitive posts outside sensitive mode', async () => {
    const [liv, tor] = (await createFamily(['Liv', 'Tor'])).members as [Member, Member];
    // Clean-up is for admins unless they let members (domain/auth/permissions.ts); the bin
    // still shows only what the member could see.
    await as(tor).get('/api/contacts/tools/trash').expect(403);
    await as(liv).put('/api/auth/permissions').send({ role: 'member', action: 'cleanup', scope: 'all' }).expect(200);
    const secret = (
      await as(liv).post('/api/contacts').send({ first_name: 'Privat', visibility: 'private' }).expect(201)
    ).body.contact.uuid;
    await as(liv).delete(`/api/contacts/${secret}`).expect(200);
    const torsBin = (await as(tor).get('/api/contacts/tools/trash').expect(200)).body.contacts;
    expect(torsBin.map((c: { uuid: string }) => c.uuid)).not.toContain(secret);
    await as(tor).post(`/api/contacts/tools/restore/${secret}`).expect(404);
    await as(tor).delete(`/api/contacts/tools/permanent/${secret}`).expect(404);
    await as(tor).delete('/api/contacts/tools/empty-trash').expect(200);
    const livsBin = (await as(liv).get('/api/contacts/tools/trash').expect(200)).body.contacts;
    expect(livsBin.map((c: { uuid: string }) => c.uuid)).toContain(secret);

    const sensitive = (await as(liv).post('/api/posts').send({ body: 'Legetime', is_sensitive: true }).expect(201)).body
      .post.uuid;
    await as(liv).delete(`/api/posts/${sensitive}`).expect(200);
    const posts = (await as(liv).get('/api/posts/trash').expect(200)).body.posts;
    expect(posts.map((p: { uuid: string }) => p.uuid)).not.toContain(sensitive);
  });

  it('the posts in the bin are emptied at once (v1 deleted them one by one)', async () => {
    const [liv] = (await createFamily(['Liv'])).members as [Member];
    for (const body of ['En', 'To']) {
      const uuid = (await as(liv).post('/api/posts').send({ body }).expect(201)).body.post.uuid;
      await as(liv).delete(`/api/posts/${uuid}`).expect(200);
    }
    const res = await as(liv).delete('/api/posts/trash').expect(200);
    expect(res.body.message).toBe('2 posts permanently deleted');
    await as(liv).get('/api/posts/trash').expect(200, { posts: [] });
  });
});

describe('invitations by link', () => {
  const tokenOf = (link: string) => link.slice(link.indexOf('#') + 1);
  const lookup = (token: string) => request(app).post('/api/auth/invitation').set(freshAddress()).send({ token });
  const accept = (token: string, password: string) =>
    request(app).post('/api/auth/invitation/accept').set(freshAddress()).send({ token, password });
  const resend = (by: Member, uuid: string, body: object = {}) =>
    as(by).post(`/api/auth/members/${uuid}/invitation`).set(freshAddress()).send(body);
  const withdraw = (by: Member, uuid: string) => as(by).delete(`/api/auth/members/${uuid}/invitation`);
  const listed = async (uuid: string) =>
    (await as(ola).get('/api/auth/members').expect(200)).body.members.find((m: { uuid: string }) => m.uuid === uuid);

  it('lets the member in only when they have chosen a password', async () => {
    const email = `sigrid-${tag()}@test.local`;
    const res = await invite(ola, {
      first_name: 'Sigrid',
      last_name: 'Nordby',
      email,
      by_link: true,
      expires_in_days: 30
    }).expect(201);
    HouseholdInvited.extend({ member: HouseholdInvited.shape.member.strict() }).strict().parse(res.body);
    expect(res.body.invite_link).toMatch(/^https?:\/\/[^/]+\/invite#[\w-]{40,}$/);
    expect(res.body.email_sent).toBe(false); // no SMTP in the tests
    expect(res.body.member).toMatchObject({ email, is_active: false });
    const uuid = res.body.member.uuid as string;
    const token = tokenOf(res.body.invite_link);
    expect(await db('invitations').where({ token_hash: token }).first()).toBeUndefined(); // only the hash is kept

    const pending = (await listed(uuid)).invitation;
    expect(pending.status).toBe('pending');
    const days = (new Date(pending.expires_at).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThan(30.1);

    await request(app)
      .post('/api/auth/login')
      .set(freshAddress())
      .send({ email, password: 'hva-som-helst-1' })
      .expect(401);
    const info = await lookup(token).expect(200);
    expect(info.body).toMatchObject({ status: 'pending', household: 'Familien Nordby', email, first_name: 'Sigrid' });

    await accept(token, 'kort').expect(400);
    const signedIn = await accept(token, 'sigrids-passord-1').expect(200);
    expect(signedIn.body.user).toMatchObject({ uuid, email });
    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${signedIn.body.token}`)
      .expect(200);
    expect(me.body.user.tenant_name).toBe('Familien Nordby');

    await accept(token, 'sigrids-passord-2').expect(409);
    expect((await lookup(token).expect(200)).body).toMatchObject({ status: 'accepted', email: null });
    expect(await listed(uuid)).toMatchObject({ is_active: true, invitation: null });
    await request(app)
      .post('/api/auth/login')
      .set(freshAddress())
      .send({ email, password: 'sigrids-passord-1' })
      .expect(200);
  });

  it('lasts as long as the admin chose, and a new link replaces the old one', async () => {
    const res = await invite(ola, {
      first_name: 'Ivar',
      last_name: 'Nordby',
      email: `ivar-${tag()}@test.local`,
      by_link: true,
      expires_in_days: 1
    }).expect(201);
    const uuid = res.body.member.uuid as string;
    const old = tokenOf(res.body.invite_link);
    const userId = (await db('users').where({ uuid }).first('id')).id as number;
    await db('invitations').where({ user_id: userId }).update({ expires_at: new Date(Date.now() - 1000) });
    expect((await lookup(old).expect(200)).body.status).toBe('expired');
    expect((await accept(old, 'ivars-passord-1').expect(409)).body.error).toBe('The invitation has expired');
    expect((await listed(uuid)).invitation.status).toBe('expired');

    const again = await resend(ola, uuid, { expires_in_days: null }).expect(200);
    expect(again.body).toMatchObject({ expires_at: null, email_sent: false });
    await lookup(old).expect(404);
    const fresh = tokenOf(again.body.invite_link);
    expect((await lookup(fresh).expect(200)).body).toMatchObject({ status: 'pending', expires_at: null });
    await accept(fresh, 'ivars-passord-1').expect(200);
    await resend(ola, uuid).expect(409);
  });

  it('can be withdrawn and sent again, by admins of the household only', async () => {
    const res = await invite(ola, {
      first_name: 'Rolf',
      last_name: 'Nordby',
      email: `rolf-${tag()}@test.local`,
      by_link: true
    }).expect(201);
    const uuid = res.body.member.uuid as string;
    const token = tokenOf(res.body.invite_link);
    const days = (new Date((await listed(uuid)).invitation.expires_at).getTime() - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(7); // a week when the admin does not choose

    await resend(kari, uuid).expect(403);
    await withdraw(kari, uuid).expect(403);
    await withdraw(per, uuid).expect(404);
    await withdraw(ola, uuid).expect(200);
    expect((await lookup(token).expect(200)).body).toMatchObject({ status: 'revoked', email: null });
    expect((await accept(token, 'rolfs-passord-1').expect(409)).body.error).toBe('The invitation has been withdrawn');
    expect((await listed(uuid)).invitation.status).toBe('revoked');

    const again = await resend(ola, uuid).expect(200);
    await accept(tokenOf(again.body.invite_link), 'rolfs-passord-1').expect(200);
  });

  it('knows no link it did not make', async () => {
    await lookup('finnes-ikke').expect(404);
    await accept('finnes-ikke', 'et-langt-passord').expect(404);
    await withdraw(ola, kari.uuid).expect(404); // invited the v1 way: no link
  });
});

describe('each household has its own role', () => {
  let away: string;

  beforeAll(async () => {
    // Kari is in Per's household too, as a member there.
    await db('tenant_members').insert({ user_id: kari.id, tenant_id: persHome, role: 'member' });
    const tenant = (await db('tenants').where({ id: persHome }).first('uuid')).uuid as string;
    away = (await as(kari).post('/api/auth/switch-tenant').send({ tenant_uuid: tenant }).expect(200)).body.token;
  });
  const asAway = (r: request.Test) => r.set('Authorization', `Bearer ${away}`);

  it('an admin there promotes a member whose home is elsewhere, but changes nothing else', async () => {
    await asAway(request(app).get('/api/auth/members')).expect(403);
    await editMember(per, kari.uuid, { role: 'admin' }).expect(200);
    await editMember(per, kari.uuid, { first_name: 'Karianne' }).expect(403);
    await editMember(per, kari.uuid, { is_active: false }).expect(403);

    const there = (await as(per).get('/api/auth/members').expect(200)).body.members;
    expect(there.find((m: { uuid: string }) => m.uuid === kari.uuid)).toMatchObject({
      role: 'admin',
      managed_here: false
    });
    await asAway(request(app).get('/api/auth/members')).expect(200);
    expect((await asAway(request(app).get('/api/auth/me')).expect(200)).body.user.role).toBe('admin');
  });

  it('is still a member at home, and the household switcher shows both', async () => {
    expect((await as(kari).get('/api/auth/me').expect(200)).body.user.role).toBe('member');
    await as(kari).get('/api/auth/members').expect(403);
    const tenants = (await as(kari).get('/api/auth/my-tenants').expect(200)).body.tenants;
    expect(tenants.map((t: { role: string }) => t.role).sort()).toEqual(['admin', 'member']);
    expect((await db('users').where({ id: kari.id }).first('role')).role).toBe('member');
  });

  it('may step down there while another admin is left', async () => {
    await asAway(
      request(app).put(`/api/auth/members/${kari.uuid}`).set(freshAddress()).send({ role: 'member' })
    ).expect(200);
    await asAway(request(app).get('/api/auth/members')).expect(403);
    const res = await editMember(per, per.uuid, { role: 'member' }).expect(400);
    expect(res.body.error).toBe('Cannot demote the only administrator');
  });
});
