// People someone may not see (private, or sensitive outside sensitive mode) stay out of life
// events, reminders and the daily notifications, for the household's other members. And a
// book's cover can only delete the book's own cover file.
import fs from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../../src/config/index.js';
import { generateNotificationsForTenant } from '../../src/services/notification-generate.js';
import { as, createFamily, db, notificationsFor, type Family, type Member } from './helpers.ts';

let fam: Family;
let ola: Member, kari: Member;
let secret: string, delicate: string, open: string;
let moved: number, passedAway: number;
const ids: Record<string, { event: string; reminder: number }> = {};
const now = new Date();
const day = (year: number) =>
  `${year}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

beforeAll(async () => {
  fam = await createFamily(['Ola', 'Kari']);
  [ola, kari] = fam.members as [Member, Member];
  const types = (await as(ola).get('/api/life-events/types')).body.types as { id: number; name: string }[];
  moved = types.find((t) => t.name === 'moved')!.id;
  passedAway = types.find((t) => t.name === 'passed_away')!.id;
  const person = async (first_name: string, extra: Record<string, unknown> = {}) =>
    (
      await as(ola)
        .post('/api/contacts')
        .send({ first_name, last_name: 'Test', birth_day: now.getDate(), birth_month: now.getMonth() + 1, ...extra })
        .expect(201)
    ).body.contact.uuid as string;
  open = await person('Synlig');
  secret = await person('Hemmelig', { visibility: 'private' });
  delicate = await person('Skjermet');
  await as(ola).put('/api/notifications/prefs/birthday').send({ scope: 'all' }).expect(200);
  await as(kari).put('/api/notifications/prefs/birthday').send({ scope: 'all' }).expect(200);
  for (const [name, uuid] of Object.entries({ open, secret, delicate })) {
    const event = (
      await as(ola)
        .post('/api/life-events')
        .send({
          contact_uuid: uuid,
          event_type_id: moved,
          event_date: day(2020),
          description: `hendelse-${name}`,
          remind_annually: true,
          linked_contact_uuids: name === 'open' ? [secret] : [open]
        })
        .expect(201)
    ).body.uuid as string;
    const { reminder } = (
      await as(ola)
        .post('/api/reminders')
        .send({ title: `husk-${name}`, reminder_date: day(now.getFullYear()), contact_uuid: uuid })
        .expect(201)
    ).body;
    ids[name] = { event, reminder: reminder.id };
  }
  await db('contacts').where({ uuid: delicate }).update({ is_sensitive: true });
});

afterAll(async () => {
  await db.destroy();
});

describe('life events and reminders', () => {
  it('show another member only what is about people they may see', async () => {
    const events = (await as(kari).get('/api/life-events').expect(200)).body.events;
    expect(events.map((e: { description: string }) => e.description)).toEqual(['hendelse-open']);
    expect(events[0].linked_contacts).toEqual([]);
    const reminders = (await as(kari).get('/api/reminders').expect(200)).body.reminders;
    expect(reminders.map((r: { title: string }) => r.title)).toEqual(['husk-open']);
    for (const uuid of [secret, delicate]) {
      expect((await as(kari).get(`/api/life-events?contact_uuid=${uuid}`)).body.events).toEqual([]);
      expect((await as(kari).get(`/api/reminders?contact_uuid=${uuid}`)).body.reminders).toEqual([]);
    }
    const profile = JSON.stringify((await as(kari).get(`/api/contacts/${open}/profile`).expect(200)).body);
    expect(profile).toContain('hendelse-open');
    expect(profile).not.toMatch(/hendelse-(secret|delicate)/);
  });

  it('show the one who added a private person everything about them', async () => {
    const events = (await as(ola).get('/api/life-events').expect(200)).body.events;
    expect(events.map((e: { description: string }) => e.description).sort()).toEqual(['hendelse-open', 'hendelse-secret']);
    expect(events.find((e: { description: string }) => e.description === 'hendelse-open').linked_contacts).toHaveLength(1);
  });

  it('cannot be changed, deleted or added for people one may not see', async () => {
    for (const name of ['secret', 'delicate'] as const) {
      const { event, reminder } = ids[name]!;
      await as(kari).put(`/api/life-events/${event}`).send({ description: 'x' }).expect(404);
      await as(kari).delete(`/api/life-events/${event}`).expect(404);
      await as(kari).put(`/api/reminders/${reminder}`).send({ title: 'x' }).expect(404);
      await as(kari).delete(`/api/reminders/${reminder}`).expect(404);
      const contact_uuid = name === 'secret' ? secret : delicate;
      await as(kari)
        .post('/api/life-events')
        .send({ contact_uuid, event_type_id: passedAway, event_date: day(2020) })
        .expect(404);
      await as(kari).post('/api/reminders').send({ title: 'x', reminder_date: day(2030), contact_uuid }).expect(404);
    }
    expect((await db('contacts').where({ uuid: secret }).first()).deceased_date).toBeNull();
  });

  it('keep a hidden link when someone else changes who is in the event', async () => {
    await as(kari).put(`/api/life-events/${ids.open!.event}`).send({ linked_contact_uuids: [] }).expect(200);
    const events = (await as(ola).get('/api/life-events')).body.events;
    expect(events.find((e: { description: string }) => e.description === 'hendelse-open').linked_contacts).toHaveLength(1);
  });

  it('follow the permission to change people', async () => {
    const put = (scope: string) =>
      db('household_permissions')
        .insert({ tenant_id: fam.tenantId, role: 'member', action: 'contacts.edit', scope })
        .onConflict()
        .merge();
    await put('own');
    try {
      await as(kari).put(`/api/life-events/${ids.open!.event}`).send({ description: 'x' }).expect(403);
      await as(kari).delete(`/api/life-events/${ids.open!.event}`).expect(403);
    } finally {
      await db('household_permissions').where({ tenant_id: fam.tenantId }).del();
    }
  });
});

describe('counts', () => {
  it('of a label and a group leave out people one may not see', async () => {
    const group = (await as(ola).post('/api/companies').send({ name: 'Turlaget', type: 'club' }).expect(201)).body;
    const uuid = (group.company ?? group).uuid as string;
    const company = await db('companies').where({ uuid }).first('id');
    const [label] = await db('labels').insert({ tenant_id: fam.tenantId, name: 'Tur' });
    const people = await db('contacts').whereIn('uuid', [open, secret, delicate]).select('id');
    for (const { id } of people) {
      await db('contact_labels').insert({ contact_id: id, label_id: label });
      await db('contact_companies').insert({ contact_id: id, company_id: company.id, tenant_id: fam.tenantId });
    }
    const counts = async (m: Member) => {
      const labels = (await as(m).get('/api/labels').expect(200)).body.labels as { name: string; contact_count: number }[];
      const groups = (await as(m).get('/api/companies').expect(200)).body.companies as Record<string, unknown>[];
      const g = groups.find((c) => c.uuid === uuid)!;
      return [Number(labels.find((l) => l.name === 'Tur')!.contact_count), g.employee_count, g.total_member_count];
    };
    // Ola added the private one; the sensitive one shows only in sensitive mode
    expect(await counts(ola)).toEqual([2, 2, 2]);
    expect(await counts(kari)).toEqual([1, 1, 1]);
  });
});

describe('daily notifications', () => {
  it('tell the household about shared people only, and nobody about sensitive ones', async () => {
    await db('notifications').where({ tenant_id: fam.tenantId }).del();
    await generateNotificationsForTenant(fam.tenantId);
    const seen = async (m: Member) => JSON.stringify(await notificationsFor(m));
    const [olas, karis] = [await seen(ola), await seen(kari)];
    expect(karis).toContain('husk-open');
    expect(karis).toContain('Synlig');
    expect(karis).not.toMatch(/husk-(secret|delicate)|Hemmelig|Skjermet/);
    expect(karis).not.toContain(secret);
    expect(olas).toContain('husk-secret');
    expect(olas).toContain('Hemmelig');
    expect(olas).not.toMatch(/husk-delicate|Skjermet/);
  });
});

describe('book covers', () => {
  it('delete the book’s own cover file, and nothing outside its folder', async () => {
    const { book } = (await as(kari).post('/api/books').send({ title: 'Bok', contact_uuids: [open] }).expect(201)).body;
    const root = config.uploads.dir as string;
    const own = path.join(root, 'books', book.uuid);
    const victim = path.join(root, 'contacts', `offer-${book.uuid}.webp`);
    await fs.mkdir(own, { recursive: true });
    await fs.mkdir(path.dirname(victim), { recursive: true });
    await fs.writeFile(victim, 'bilde');
    await fs.writeFile(path.join(own, 'cover_1.webp'), 'omslag');
    const there = (file: string) => fs.access(file).then(() => true, () => false);
    const cover = async (coverImage: unknown) => {
      await as(kari).patch(`/api/books/${book.uuid}`).send({ layout_options: { theme: { coverImage } } }).expect(200);
      await as(kari).delete(`/api/books/${book.uuid}/cover`).expect(200);
    };
    try {
      await cover(`/uploads/books/${book.uuid}/../../contacts/${path.basename(victim)}`);
      await cover(`/uploads/books/${book.uuid}/cover_1.webp/../../../contacts/${path.basename(victim)}`);
      await cover({ startsWith: 1 });
      expect(await there(victim)).toBe(true);
      expect(await there(path.join(own, 'cover_1.webp'))).toBe(true);
      await cover(`/uploads/books/${book.uuid}/cover_1.webp`);
      expect(await there(path.join(own, 'cover_1.webp'))).toBe(false);
    } finally {
      await fs.rm(victim, { force: true });
      await fs.rm(own, { recursive: true, force: true });
    }
  });
});
