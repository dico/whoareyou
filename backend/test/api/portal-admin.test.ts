// The family portal's admin API (/api/portal-admin, domain/portal): household admins only;
// guests with the people they see; share links whose token is only after `#`; and devices
// that can be signed out, also when a guest is deactivated (docs/portal.md «Admin»).
import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PortalAdminGuest,
  PortalAdminGuests,
  PortalAdminLink,
  PortalAdminLinkCreated,
  PortalAdminLinks,
  PortalAdminPerson,
  PortalAdminSession,
  PortalAdminSessions,
  PortalAdminSettings
} from '../../../shared/contracts/src/index.ts';
import { config } from '../../src/config/index.js';
import { as, createFamily, db, type Family, type Member } from './helpers.ts';

let family: Family;
let admin: Member;
let member: Member;
let other: Member;
let ella: string;
let nora: string;

const strictGuests = PortalAdminGuests.extend({
  guests: PortalAdminGuest.extend({
    linked_contact: PortalAdminPerson.strict().nullable(),
    contacts: PortalAdminPerson.strict().array()
  })
    .strict()
    .array()
}).strict();

beforeAll(async () => {
  config.portal.enabled = true;
  family = await createFamily(['Mor', 'Far']);
  [admin, member] = family.members as [Member, Member];
  [other] = (await createFamily(['Annen'])).members as [Member];
  ella = (await as(admin).post('/api/contacts').send({ first_name: 'Ella' }).expect(201)).body.contact.uuid;
  nora = (await as(admin).post('/api/contacts').send({ first_name: 'Nora' }).expect(201)).body.contact.uuid;
});

afterAll(async () => {
  config.portal.enabled = false;
  await db.destroy();
});

async function guestsOf(m: Member) {
  return strictGuests.parse((await as(m).get('/api/portal-admin/guests').expect(200)).body).guests;
}

/** A signed-in device for the guest, as the portal's sign-in makes one. */
async function deviceFor(guestUuid: string): Promise<string> {
  const guest = await db('portal_guests').where({ uuid: guestUuid }).first();
  const uuid = crypto.randomUUID();
  await db('portal_sessions').insert({
    uuid,
    portal_guest_id: guest.id,
    refresh_token_hash: crypto.randomBytes(32).toString('hex'),
    device_label: 'iPad',
    ip_address: '10.0.0.9',
    is_active: true,
    expires_at: new Date(Date.now() + 86_400_000)
  });
  return uuid;
}

describe('portal admin', () => {
  it('is for the household’s admins only', async () => {
    await as(member).get('/api/portal-admin/guests').expect(403);
    await as(member).post('/api/portal-admin/guests').send({ display_name: 'X' }).expect(403);
    await as(member).get('/api/portal-admin/sessions').expect(403);
    await as(member).post('/api/portal-admin/links').send({ contact_uuids: [ella] }).expect(403);
  });

  it('tells whether the portal is on', async () => {
    const off = PortalAdminSettings.strict().parse((await as(admin).get('/api/portal-admin/settings').expect(200)).body);
    expect(off).toEqual({ enabled: false, available: true });
    await as(admin).put('/api/auth/tenant/security').send({ portal_enabled: true }).expect(200);
    const on = (await as(admin).get('/api/portal-admin/settings').expect(200)).body;
    expect(on.enabled).toBe(true);
  });

  it('makes a guest, lists them with whom they see, and never sends the password', async () => {
    const email = `besta-${family.tenantId}@test.local`;
    const res = await as(admin)
      .post('/api/portal-admin/guests')
      .send({ display_name: 'Besta', email, password: 'hemmelig-1', linked_contact_uuid: nora, contact_uuids: [ella] })
      .expect(201);
    const [guest] = (await guestsOf(admin)).filter((g) => g.uuid === res.body.uuid);
    expect(guest).toMatchObject({
      display_name: 'Besta',
      email,
      has_password: true,
      from_link: false,
      is_active: true,
      active_sessions: 0,
      linked_contact: { uuid: nora, name: 'Nora' },
      contacts: [{ uuid: ella, name: 'Ella' }]
    });
    expect(JSON.stringify(await guestsOf(admin))).not.toMatch(/password_hash|\$2[aby]\$/);
    // «Hva kan gjesten gjøre»: posts and comments on, the rest off, and only what is sent changes
    expect(guest?.rights).toEqual({ can_post: true, see_wishlists: false, edit_own_wishes: false, see_tree: false });
    await as(admin)
      .put(`/api/portal-admin/guests/${res.body.uuid}`)
      .send({ rights: { see_tree: true, can_post: false } })
      .expect(200);
    const [changed] = (await guestsOf(admin)).filter((g) => g.uuid === res.body.uuid);
    expect(changed?.rights).toEqual({ can_post: false, see_wishlists: false, edit_own_wishes: false, see_tree: true });
    await as(admin)
      .put(`/api/portal-admin/guests/${res.body.uuid}`)
      .send({ rights: { see_tree: 'ja' } })
      .expect(400);
    await as(member).put(`/api/portal-admin/guests/${res.body.uuid}`).send({ rights: { see_tree: false } }).expect(403);
    // Another household sees none of it
    expect(await guestsOf(other)).toEqual([]);
  });

  it('refuses a bad e-mail, a password without one, a taken one and someone else’s people', async () => {
    await as(admin).post('/api/portal-admin/guests').send({ display_name: 'A', email: 'ikke-epost' }).expect(400);
    await as(admin).post('/api/portal-admin/guests').send({ display_name: 'A', password: 'hemmelig-1' }).expect(400);
    await as(admin)
      .post('/api/portal-admin/guests')
      .send({ display_name: 'A', email: `besta-${family.tenantId}@test.local` })
      .expect(409);
    await as(other).post('/api/portal-admin/guests').send({ display_name: 'A', contact_uuids: [ella] }).expect(400);
  });

  it('changes a guest: name, password, people, link', async () => {
    const { uuid } = (
      await as(admin).post('/api/portal-admin/guests').send({ display_name: 'Tante', contact_uuids: [ella] }).expect(201)
    ).body;
    // A password needs an e-mail
    await as(admin).put(`/api/portal-admin/guests/${uuid}`).send({ password: 'nytt-passord' }).expect(400);
    await as(admin)
      .put(`/api/portal-admin/guests/${uuid}`)
      .send({
        display_name: 'Tante Berit',
        email: `berit-${family.tenantId}@test.local`,
        password: 'nytt-passord',
        contact_uuids: [ella, nora],
        notifications_enabled: true
      })
      .expect(200);
    let [guest] = (await guestsOf(admin)).filter((g) => g.uuid === uuid);
    expect(guest).toMatchObject({ display_name: 'Tante Berit', has_password: true, notifications_enabled: true });
    expect(guest?.contacts.map((c) => c.name)).toEqual(['Ella', 'Nora']);

    await as(admin).put(`/api/portal-admin/guests/${uuid}/contacts`).send({ contact_uuids: [nora] }).expect(200);
    await as(admin).put(`/api/portal-admin/guests/${uuid}`).send({ linked_contact_uuid: ella }).expect(200);
    [guest] = (await guestsOf(admin)).filter((g) => g.uuid === uuid);
    expect(guest?.contacts.map((c) => c.name)).toEqual(['Nora']);
    expect(guest?.linked_contact?.uuid).toBe(ella);

    await as(other).put(`/api/portal-admin/guests/${uuid}`).send({ display_name: 'X' }).expect(404);
  });

  it('gives a share link whose token is after #, kept only as a hash', async () => {
    const res = await as(admin)
      .post('/api/portal-admin/links')
      .send({ label: 'Til tantene', contact_uuids: [ella], expires_days: 30 })
      .expect(201);
    const created = PortalAdminLinkCreated.strict().parse(res.body);
    const match = /^https?:\/\/[^/]+\/portal\/s#([A-Za-z0-9_-]{64})$/.exec(created.url);
    expect(match).not.toBeNull();
    const token = match![1]!;
    const row = await db('portal_share_links').where({ uuid: created.uuid }).first();
    expect(row.token_hash).toBe(crypto.createHash('sha256').update(token).digest('hex'));

    const links = PortalAdminLinks.extend({
      links: PortalAdminLink.extend({ contacts: PortalAdminPerson.strict().array() }).strict().array()
    })
      .strict()
      .parse((await as(admin).get('/api/portal-admin/links').expect(200)).body).links;
    const link = links.find((l) => l.uuid === created.uuid);
    expect(link).toMatchObject({ label: 'Til tantene', guest: null, contacts: [{ uuid: ella }] });
    expect(link?.expires_at).not.toBeNull();
    expect(JSON.stringify(links)).not.toContain(token);

    // The link points at the page the admin is on.
    const here = await as(admin)
      .post('/api/portal-admin/links')
      .set('Origin', 'https://familien.example')
      .send({ label: 'Her', contact_uuids: [ella] })
      .expect(201);
    expect(here.body.url).toMatch(/^https:\/\/familien\.example\/portal\/s#/);

    await as(admin).post('/api/portal-admin/links').send({ label: 'Tom' }).expect(400);
    await as(admin).delete(`/api/portal-admin/links/${created.uuid}`).expect(200);
    const after = (await as(admin).get('/api/portal-admin/links').expect(200)).body.links as { uuid: string }[];
    expect(after.map((l) => l.uuid)).not.toContain(created.uuid);
  });

  it('lists devices and signs one out; another household cannot', async () => {
    const { uuid } = (
      await as(admin).post('/api/portal-admin/guests').send({ display_name: 'Morfar', contact_uuids: [ella] }).expect(201)
    ).body;
    const device = await deviceFor(uuid);
    const sessions = PortalAdminSessions.extend({ sessions: PortalAdminSession.strict().array() })
      .strict()
      .parse((await as(admin).get('/api/portal-admin/sessions').expect(200)).body).sessions;
    expect(sessions.find((s) => s.uuid === device)).toMatchObject({
      guest: { uuid, name: 'Morfar' },
      device_label: 'iPad',
      ip_address: '10.0.0.9'
    });
    expect((await guestsOf(admin)).find((g) => g.uuid === uuid)?.active_sessions).toBe(1);

    await as(other).delete(`/api/portal-admin/sessions/${device}`).expect(404);
    await as(admin).delete(`/api/portal-admin/sessions/${device}`).expect(200);
    const left = (await as(admin).get('/api/portal-admin/sessions').expect(200)).body.sessions as { uuid: string }[];
    expect(left.map((s) => s.uuid)).not.toContain(device);
  });

  it('deactivating a guest signs out all their devices', async () => {
    const { uuid } = (
      await as(admin).post('/api/portal-admin/guests').send({ display_name: 'Mormor', contact_uuids: [ella] }).expect(201)
    ).body;
    await deviceFor(uuid);
    await deviceFor(uuid);
    await as(admin).put(`/api/portal-admin/guests/${uuid}`).send({ is_active: false }).expect(200);
    const guest = await db('portal_guests').where({ uuid }).first();
    const live = await db('portal_sessions').where({ portal_guest_id: guest.id, is_active: true });
    expect(live).toHaveLength(0);
    expect((await guestsOf(admin)).find((g) => g.uuid === uuid)).toMatchObject({ is_active: false, active_sessions: 0 });

    await as(admin).delete(`/api/portal-admin/guests/${uuid}`).expect(200);
    expect((await guestsOf(admin)).find((g) => g.uuid === uuid)).toBeUndefined();
  });

  it('a new password signs out all their devices', async () => {
    const { uuid } = (
      await as(admin)
        .post('/api/portal-admin/guests')
        .send({ display_name: 'Farmor', email: `farmor-${Date.now()}@test.local`, contact_uuids: [ella] })
        .expect(201)
    ).body;
    await deviceFor(uuid);
    await as(admin).put(`/api/portal-admin/guests/${uuid}`).send({ password: 'nytt-passord-123' }).expect(200);
    expect((await guestsOf(admin)).find((g) => g.uuid === uuid)?.active_sessions).toBe(0);
  });
});
