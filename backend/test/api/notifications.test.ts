// domain/notifications: «Nære» decides with closeness.ts, the v2 list marks what is about
// others and leaves out what you cannot see, read marks and rules stay per user, and every
// change tells only that user (notification.changed).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { on, type AppEvent } from '../../src/events/bus.ts';
import { generateNotificationsForTenant } from '../../src/services/notification-generate.js';
import { tryCreateNotification } from '../../src/utils/notification-prefs.js';
import { as, createFamily, db, notificationsFor, settle, type Family, type Member } from './helpers.ts';

let fam: Family;
let ola: Member, kari: Member;
const now = new Date();
const today = { birth_day: now.getDate(), birth_month: now.getMonth() + 1 };

beforeAll(async () => {
  fam = await createFamily(['Ola', 'Kari']);
  [ola, kari] = fam.members as [Member, Member];
});

afterAll(async () => {
  await db.destroy();
});

async function person(by: Member, fields: Record<string, unknown>) {
  const res = await as(by).post('/api/contacts').send({ last_name: 'Test', ...fields });
  expect(res.status).toBe(201);
  return res.body.contact.uuid as string;
}

async function relate(contact: string, type: string, related: string) {
  const types = (await as(ola).get('/api/relationships/types').expect(200)).body.types as {
    id: number;
    name: string;
  }[];
  await as(ola)
    .post('/api/relationships')
    .send({
      contact_uuid: contact,
      related_contact_uuid: related,
      relationship_type_id: types.find((t) => t.name === type)?.id
    })
    .expect(201);
}

async function reset() {
  await db('notifications').where({ tenant_id: fam.tenantId }).del();
  await db('contacts')
    .where({ tenant_id: fam.tenantId })
    .whereNotIn(
      'uuid',
      fam.members.map((m) => m.contactUuid)
    )
    .update({ deleted_at: db.fn.now() });
}

/** Events sent while `work` runs. */
async function eventsOf(work: () => Promise<unknown>): Promise<AppEvent[]> {
  const seen: AppEvent[] = [];
  const off = on('*', (e) => {
    seen.push(e);
  });
  try {
    await work();
    await settle(100);
  } finally {
    off();
  }
  return seen;
}

const idOf = async (uuid: string) => (await db('contacts').where({ uuid }).first('id')).id as number;

describe('«Nære» for birthdays (closeness.ts)', () => {
  it('counts family through relationships, not only people you follow', async () => {
    await reset();
    // Kari's mother: family for Kari (and for Ola, through his spouse Kari).
    const gerd = await person(ola, { first_name: 'Gerd', ...today });
    await relate(kari.contactUuid, 'parent', gerd);
    await relate(ola.contactUuid, 'spouse', kari.contactUuid);
    await person(ola, { first_name: 'Kollega', ...today });

    await generateNotificationsForTenant(fam.tenantId);

    for (const m of [ola, kari]) {
      expect((await notificationsFor(m, 'birthday')).map((n) => n.title)).toEqual(['Gerd Test']);
    }
  });

  it('counts members of a group you follow', async () => {
    await reset();
    const coach = await person(ola, { first_name: 'Trener', ...today });
    const team = await as(ola).post('/api/companies').send({ name: 'Laget', type: 'team' }).expect(201);
    const teamUuid = team.body.company.uuid as string;
    await as(ola).post(`/api/companies/${teamUuid}/employees`).send({ contact_uuid: coach }).expect(201);
    await db('companies').where({ uuid: teamUuid }).update({ is_followed: true });

    await generateNotificationsForTenant(fam.tenantId);
    expect((await notificationsFor(kari, 'birthday')).map((n) => n.title)).toEqual(['Trener Test']);
    await db('companies').where({ uuid: teamUuid }).update({ is_followed: false });
  });

  it('only counts people the user can see', async () => {
    await reset();
    // Ola follows his own private contact; Kari cannot see it, so it is not close to her.
    await person(ola, { first_name: 'Privat', visibility: 'private', is_favorite: true, ...today });
    await generateNotificationsForTenant(fam.tenantId);
    expect((await notificationsFor(ola, 'birthday')).map((n) => n.title)).toEqual(['Privat Test']);
    expect(await notificationsFor(kari, 'birthday')).toEqual([]);
  });
});

describe('making a notification', () => {
  it('tells only the user who got it', async () => {
    await reset();
    const events = await eventsOf(() =>
      tryCreateNotification(kari.id, fam.tenantId, 'reminder', { title: 'Ring tannlegen', body: '', link: '/' })
    );
    expect(events.map((e) => [e.type, e.data])).toEqual([['notification.changed', { userId: kari.id }]]);
  });

  it('sends nothing when the rule says no', async () => {
    await as(kari).put('/api/notifications/prefs/reminder').send({ scope: 'none' }).expect(200);
    const events = await eventsOf(() =>
      tryCreateNotification(kari.id, fam.tenantId, 'reminder', { title: 'Stille', body: '', link: '/' })
    );
    expect(events).toEqual([]);
    await as(kari).put('/api/notifications/prefs/reminder').send({ scope: 'all' }).expect(200);
  });
});

describe('GET /api/notifications/feed', () => {
  it('marks what is about others, leaves out what you cannot see, and counts unread', async () => {
    await reset();
    await db('user_notification_prefs').where({ user_id: kari.id }).del();
    const gerd = await person(ola, { first_name: 'Gerd' });
    await relate(kari.contactUuid, 'parent', gerd);
    const kollega = await person(ola, { first_name: 'Kollega' });
    const secret = await person(ola, { first_name: 'Hemmelig', is_sensitive: true });

    const aboutGerd = await as(ola).post('/api/posts').send({ body: 'Middag hos Gerd', about_contact_uuid: gerd });
    const aboutKollega = await as(ola)
      .post('/api/posts')
      .send({ body: 'Avisartikkel', contact_uuids: [kollega] });
    const general = await as(ola).post('/api/posts').send({ body: 'Første snøen' });
    const privatePost = await as(ola).post('/api/posts').send({ body: 'Bare meg', visibility: 'private' });
    await settle();
    // A birthday about someone Kari can see only in sensitive mode, and a post she cannot see.
    const sensitiveBirthday = { title: 'Hemmelig Test', body: secret, link: `/contacts/${secret}` };
    const unseenPost = { title: 'Ola Test', body: `${privatePost.body.post.uuid}||Bare meg`, link: '/' };
    await db('user_notification_prefs').insert({
      user_id: kari.id,
      tenant_id: fam.tenantId,
      type: 'birthday',
      scope: 'all'
    });
    await tryCreateNotification(kari.id, fam.tenantId, 'birthday', sensitiveBirthday, {
      contactId: await idOf(secret)
    });
    await db('notifications').insert({ user_id: kari.id, tenant_id: fam.tenantId, type: 'family_post', ...unseenPost });
    await tryCreateNotification(kari.id, fam.tenantId, 'memory', { title: '5', body: '2||', link: '/memories' });

    const res = await as(kari).get('/api/notifications/feed').expect(200);
    type Item = { type: string; body: string; about_others: boolean };
    const items = res.body.notifications as Item[];
    const byBody = (start: string) => items.find((n) => n.body?.startsWith(start));

    expect(byBody(aboutGerd.body.post.uuid)?.about_others).toBe(false);
    expect(byBody(aboutKollega.body.post.uuid)?.about_others).toBe(true);
    expect(byBody(general.body.post.uuid)?.about_others).toBe(false);
    expect(items.find((n) => n.type === 'memory')).toMatchObject({ about_others: false });
    expect(byBody(secret)).toBeUndefined();
    expect(byBody(privatePost.body.post.uuid)).toBeUndefined();
    expect(res.body.notifications).toHaveLength(4);
    expect(res.body).toMatchObject({ unread: 3, unread_others: 1 });
  });

  it('is only the signed-in user’s', async () => {
    const res = await as(ola).get('/api/notifications/feed').expect(200);
    expect(res.body.notifications.every((n: { title: string }) => n.title !== 'Ola Test')).toBe(true);
  });
});

describe('reading', () => {
  /** Unread notifications, about anyone (none of these is about a person). */
  const unread = async (m: Member) => {
    const { body } = await as(m).get('/api/notifications/feed').expect(200);
    return (body.unread as number) + (body.unread_others as number);
  };

  it('marks some or all as read, for the user only, and tells only them', async () => {
    await reset();
    for (const title of ['En', 'To', 'Tre']) {
      await tryCreateNotification(kari.id, fam.tenantId, 'reminder', { title, body: '', link: '/' });
    }
    await tryCreateNotification(ola.id, fam.tenantId, 'reminder', { title: 'Olas', body: '', link: '/' });
    const mine = await db('notifications').where({ user_id: kari.id }).orderBy('id').select('id');

    const events = await eventsOf(() =>
      as(kari).post('/api/notifications/mark-read').send({ ids: [mine[0]?.id] }).expect(200)
    );
    expect(events.map((e) => [e.type, e.data])).toEqual([['notification.changed', { userId: kari.id }]]);
    expect(await unread(kari)).toBe(2);

    // Someone else's ids change nothing
    await as(ola).post('/api/notifications/mark-read').send({ ids: [mine[1]?.id] }).expect(200);
    expect(await unread(kari)).toBe(2);

    await as(kari).post('/api/notifications/mark-read').send({}).expect(200);
    expect(await unread(kari)).toBe(0);
    expect(await unread(ola)).toBe(1);
  });
});

describe('rules and overrides', () => {
  it('saves each channel, including push (v1 dropped it)', async () => {
    const res = await as(kari)
      .put('/api/notifications/prefs/memory')
      .send({ deliver_push: false, deliver_email: true })
      .expect(200);
    expect(res.body.pref).toEqual({
      type: 'memory',
      scope: 'all',
      deliver_app: true,
      deliver_email: true,
      deliver_push: false
    });
    const list = (await as(kari).get('/api/notifications/prefs').expect(200)).body;
    expect(list.prefs.find((p: { type: string }) => p.type === 'memory')).toEqual(res.body.pref);
    expect(list.meta.birthday).toEqual(['none', 'favorites', 'all']);
    // Ola's rules are his own
    const olas = (await as(ola).get('/api/notifications/prefs').expect(200)).body.prefs;
    expect(olas.find((p: { type: string }) => p.type === 'memory').deliver_push).toBe(true);
  });

  it('refuses unknown types and scopes', async () => {
    await as(kari).put('/api/notifications/prefs/nope').send({ scope: 'all' }).expect(400);
    const bad = await as(kari).put('/api/notifications/prefs/reminder').send({ scope: 'favorites' }).expect(400);
    expect(bad.body).toMatchObject({ code: 'validation', fields: { scope: expect.any(String) } });
  });

  it('adds, changes and removes an override, only for people the user can see', async () => {
    const mona = await person(ola, { first_name: 'Mona' });
    const first = await as(kari)
      .post('/api/notifications/overrides')
      .send({ contact_uuid: mona, type: 'birthday', mode: 'never' })
      .expect(201);
    const again = await as(kari)
      .post('/api/notifications/overrides')
      .send({ contact_uuid: mona, type: 'birthday', mode: 'always' })
      .expect(200);
    expect(again.body.id).toBe(first.body.id);
    const { overrides } = (await as(kari).get('/api/notifications/overrides').expect(200)).body;
    expect(overrides).toEqual([
      {
        id: first.body.id,
        type: 'birthday',
        mode: 'always',
        contact_uuid: mona,
        first_name: 'Mona',
        last_name: 'Test',
        avatar: null
      }
    ]);

    const olasSecret = await person(ola, { first_name: 'Skjult', visibility: 'private' });
    await as(kari)
      .post('/api/notifications/overrides')
      .send({ contact_uuid: olasSecret, type: 'birthday', mode: 'never' })
      .expect(404);

    // Someone else cannot remove it
    await as(ola).delete(`/api/notifications/overrides/${first.body.id}`).expect(404);
    await as(kari).delete(`/api/notifications/overrides/${first.body.id}`).expect(200);
    expect((await as(kari).get('/api/notifications/overrides').expect(200)).body.overrides).toEqual([]);
  });
});

describe('push devices', () => {
  const device = {
    endpoint: 'https://push.example.com/send/abc',
    keys: { p256dh: 'BPublicKey', auth: 'secret' }
  };

  it('subscribes once per browser and unsubscribes only the user’s own', async () => {
    await as(kari).post('/api/notifications/push/subscribe').send(device).expect(201);
    await as(kari).post('/api/notifications/push/subscribe').send(device).expect(200);
    await as(kari).post('/api/notifications/push/subscribe').send({ endpoint: 'http://x' }).expect(400);
    expect(await db('push_subscriptions').where({ user_id: kari.id }).count('id as n')).toEqual([{ n: 1 }]);

    await as(ola).post('/api/notifications/push/unsubscribe').send({ endpoint: device.endpoint }).expect(200);
    expect(await db('push_subscriptions').where({ user_id: kari.id }).count('id as n')).toEqual([{ n: 1 }]);
    await as(kari).post('/api/notifications/push/unsubscribe').send({ endpoint: device.endpoint }).expect(200);
    expect(await db('push_subscriptions').where({ user_id: kari.id }).count('id as n')).toEqual([{ n: 0 }]);
  });
});
