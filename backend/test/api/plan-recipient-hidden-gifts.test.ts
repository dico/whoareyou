// Removing someone from an occasion's list (DELETE /api/gifts/recipients/:uuid) deletes only the
// gifts and ideas the caller may see. Someone else's private idea stays, loses the row, and is
// still for the same people (docs/v2-plan.md §10).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { as, createFamily, db, type Family, type Member } from './helpers.ts';

let family: Family;
let ola: Member;
let kari: Member;

beforeAll(async () => {
  family = await createFamily(['Ola', 'Kari']);
  [ola, kari] = family.members as [Member, Member];
});

afterAll(async () => {
  await db.destroy();
});

const orderNamed = async (title: string) =>
  (await db('gift_orders').where({ title, tenant_id: family.tenantId }).first('id', 'recipient_id')) as
    | { id: number; recipient_id: number | null }
    | undefined;

describe('removing a recipient from the list', () => {
  it('deletes the caller’s gifts and keeps those they may not see', async () => {
    const marte = (await as(ola).post('/api/contacts').send({ first_name: 'Marte', last_name: 'Test' }).expect(201)).body
      .contact.uuid as string;
    const event = (
      await as(ola)
        .post('/api/gifts/events')
        .send({ name: 'Jul', event_type: 'christmas', event_date: '2030-12-24' })
        .expect(201)
    ).body.uuid as string;
    const [row] = (
      await as(ola)
        .post(`/api/gifts/events/${event}/recipients`)
        .send({ recipients: [{ contact_uuids: [marte] }] })
        .expect(201)
    ).body.uuids as [string];

    const onRow = { event_uuid: event, plan_recipient_uuid: row, recipient_uuids: [marte], order_type: 'outgoing' };
    await as(ola).post('/api/gifts/orders').send({ title: 'Olas gave', visibility: 'shared', ...onRow }).expect(201);
    await as(kari).post('/api/gifts/orders').send({ title: 'Karis idé', visibility: 'private', ...onRow }).expect(201);
    const karis = await orderNamed('Karis idé');
    expect(karis?.recipient_id).not.toBeNull();

    await as(ola).delete(`/api/gifts/recipients/${row}`).expect(200);

    expect(await orderNamed('Olas gave')).toBeUndefined();
    const kept = await orderNamed('Karis idé');
    expect(kept).toMatchObject({ id: karis?.id, recipient_id: null });
    const people = (await db('gift_order_participants')
      .join('contacts', 'contacts.id', 'gift_order_participants.contact_id')
      .where({ order_id: karis?.id, role: 'recipient' })
      .pluck('contacts.uuid')) as string[];
    expect(people).toEqual([marte]);
  });
});
