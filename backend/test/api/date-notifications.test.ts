// Current behaviour of the hourly job's birthday notifications (v1, December 2026).
// The job moves to platform/scheduler in phase 1; these pin what it produces.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateNotificationsForTenant } from '../../src/services/notification-generate.js';
import { as, createFamily, db, notificationsFor, type Family, type Member } from './helpers.ts';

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

async function contact(fields: Record<string, unknown>) {
  const res = await as(ola).post('/api/contacts').send({ last_name: 'Test', ...fields });
  expect(res.status).toBe(201);
  const uuid = res.body.contact.uuid as string;
  // is_favorite and deceased_date are set the way the app stores them.
  const extra: Record<string, unknown> = {};
  if (fields.is_favorite !== undefined) extra.is_favorite = fields.is_favorite;
  if (fields.deceased_date !== undefined) extra.deceased_date = fields.deceased_date;
  if (Object.keys(extra).length) await db('contacts').where({ uuid }).update(extra);
  return uuid;
}

async function reset() {
  await db('notifications').where({ tenant_id: fam.tenantId }).del();
  await db('contacts')
    .where({ tenant_id: fam.tenantId })
    .whereNotIn('uuid', fam.members.map((m) => m.contactUuid))
    .update({ deleted_at: db.fn.now() });
}

describe('birthday', () => {
  it('notifies every member about a favourite with a birthday today, once per day', async () => {
    await reset();
    const uuid = await contact({ first_name: 'Mats', ...today, birth_year: 1986, is_favorite: true });

    await generateNotificationsForTenant(fam.tenantId);
    await generateNotificationsForTenant(fam.tenantId);

    // The body carries the age when the birth year is known: «Gratulér Mats med 40-årsdagen!»
    const age = now.getFullYear() - 1986;
    for (const m of [ola, kari]) {
      expect(await notificationsFor(m, 'birthday')).toEqual([
        { type: 'birthday', title: 'Mats Test', body: `${uuid}|${age}`, link: `/contacts/${uuid}` }
      ]);
    }
  });

  it('has just the uuid in the body when the birth year is unknown', async () => {
    await reset();
    const uuid = await contact({ first_name: 'Mats', ...today, is_favorite: true });
    await generateNotificationsForTenant(fam.tenantId);
    await generateNotificationsForTenant(fam.tenantId);
    expect((await notificationsFor(ola, 'birthday')).map((n) => n.body)).toEqual([uuid]);
  });

  it('skips people who are not favourites (default scope "favorites")', async () => {
    await reset();
    await contact({ first_name: 'Kollega', ...today });
    await generateNotificationsForTenant(fam.tenantId);
    expect(await notificationsFor(ola, 'birthday')).toEqual([]);
  });

  it('includes everyone when the scope is "all"', async () => {
    await reset();
    await as(kari).put('/api/notifications/prefs/birthday').send({ scope: 'all' }).expect(200);
    await contact({ first_name: 'Kollega', ...today });
    await generateNotificationsForTenant(fam.tenantId);
    expect(await notificationsFor(kari, 'birthday')).toHaveLength(1);
    expect(await notificationsFor(ola, 'birthday')).toEqual([]);
    await as(kari).put('/api/notifications/prefs/birthday').send({ scope: 'favorites' }).expect(200);
  });

  it('skips people who have died', async () => {
    await reset();
    await contact({ first_name: 'Oldefar', ...today, is_favorite: true, deceased_date: '2004-05-01' });
    await generateNotificationsForTenant(fam.tenantId);
    expect(await notificationsFor(ola, 'birthday')).toEqual([]);
  });
});
