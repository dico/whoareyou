// Circles and labels as v2's settings pages use them (v1's routes): making, changing and
// deleting them, and the answers read with strict contracts, so a field the API adds but
// the contract lacks fails here. The composer's list of circles is the same data.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Circle,
  CircleCandidates,
  CircleCreated,
  CircleMember,
  Circles,
  GroupFromLabelCreated,
  Label,
  LabelPeople,
  LabelPerson,
  Labels,
  LabelSaved,
  MyCircles
} from '../../../shared/contracts/src/index.ts';
import { as, createFamily, db, type Member } from './helpers.ts';

let ola: Member, kari: Member;

beforeAll(async () => {
  const fam = await createFamily(['Ola', 'Kari']);
  [ola, kari] = fam.members as [Member, Member];
});

afterAll(async () => {
  await db.destroy();
});

const strictCircles = Circles.extend({
  circles: Circle.extend({ members: CircleMember.strict().array() }).strict().array()
}).strict();
const strictMine = MyCircles.extend({ circles: MyCircles.shape.circles.element.strict().array() }).strict();
const strictCreated = CircleCreated.extend({ circle: CircleCreated.shape.circle.strict() }).strict();
const strictLabels = Labels.extend({ labels: Label.strict().array() }).strict();
const strictPeople = LabelPeople.extend({ contacts: LabelPerson.strict().array() });

const names = (list: { first_name: string }[]) => list.map((m) => m.first_name).sort();

describe('circles', () => {
  it('are made, changed and deleted by admins, and the composer offers the same', async () => {
    const made = strictCreated.parse(
      (await as(ola).post('/api/circles').send({ name: 'Foreldre', user_uuids: [ola.uuid, kari.uuid] }).expect(201)).body
    );
    await as(ola).post('/api/circles').send({ name: 'Foreldre', user_uuids: [] }).expect(409);
    await as(ola)
      .post('/api/posts')
      .send({ body: 'Bare for foreldrene', visibility: 'circle', circle_uuid: made.circle.uuid })
      .expect(201);

    const all = strictCircles.parse((await as(ola).get('/api/circles').expect(200)).body);
    expect(all.circles.map((c) => [c.name, c.post_count, names(c.members)])).toEqual([
      ['Foreldre', 1, ['Kari', 'Ola']]
    ]);
    expect(strictMine.parse((await as(kari).get('/api/circles/mine').expect(200)).body).circles).toEqual([
      { uuid: made.circle.uuid, name: 'Foreldre' }
    ]);

    // Kari is taken out: the circle is gone from her list of who may see a post
    await as(ola)
      .put(`/api/circles/${made.circle.uuid}`)
      .send({ name: 'Foreldre 3B', user_uuids: [ola.uuid] })
      .expect(200);
    expect(strictMine.parse((await as(kari).get('/api/circles/mine').expect(200)).body).circles).toEqual([]);
    expect(strictMine.parse((await as(ola).get('/api/circles/mine').expect(200)).body).circles).toEqual([
      { uuid: made.circle.uuid, name: 'Foreldre 3B' }
    ]);

    await as(kari).get('/api/circles').expect(403);

    // Deleting it makes its posts private to the one who wrote them
    await as(ola).delete(`/api/circles/${made.circle.uuid}`).expect(200);
    expect(strictCircles.parse((await as(ola).get('/api/circles').expect(200)).body).circles).toEqual([]);
    const left = await db('posts').where({ body: 'Bare for foreldrene' }).first('visibility', 'circle_id');
    expect(left).toEqual({ visibility: 'private', circle_id: null });
  });

  it('can have the members who log in', async () => {
    const { members } = CircleCandidates.parse((await as(ola).get('/api/auth/members').expect(200)).body);
    expect(names(members)).toEqual(['Kari', 'Ola']);
    expect(members.every((m) => m.email)).toBe(true);
  });
});

describe('labels', () => {
  it('are made, given to people, moved, renamed, deleted and made into a group', async () => {
    const person = async (first_name: string) =>
      (await as(ola).post('/api/contacts').send({ first_name, last_name: 'Nabo' }).expect(201)).body.contact
        .uuid as string;
    const per = await person('Per');
    const pia = await person('Pia');

    const naboer = LabelSaved.parse(
      (await as(ola).post('/api/labels').send({ name: 'Naboer', color: '#34C759' }).expect(201)).body
    ).label;
    const venner = LabelSaved.parse(
      (await as(ola).post('/api/labels').send({ name: 'Venner', color: '#FF9500' }).expect(201)).body
    ).label;
    await as(ola).post('/api/labels').send({ name: 'Naboer', color: '#34C759' }).expect(409);

    await as(ola).post(`/api/labels/${naboer.id}/contacts`).send({ contact_uuid: per }).expect(201);
    await as(ola).post(`/api/labels/${naboer.id}/contacts`).send({ contact_uuid: pia }).expect(201);

    // Move Pia: copy to Venner, then take her off Naboer
    await as(ola).post(`/api/labels/${venner.id}/contacts/batch`).send({ contact_uuids: [pia] }).expect(200);
    await as(ola).post(`/api/labels/${naboer.id}/contacts/batch-remove`).send({ contact_uuids: [pia] }).expect(200);

    const labels = strictLabels.parse((await as(ola).get('/api/labels').expect(200)).body).labels;
    expect(labels.map((l) => [l.name, l.color, l.category, l.contact_count])).toEqual([
      ['Naboer', '#34C759', 'group', 1],
      ['Venner', '#FF9500', 'group', 1]
    ]);
    const people = strictPeople.parse((await as(kari).get(`/api/labels/${venner.id}/contacts`).expect(200)).body);
    expect(people.label.name).toBe('Venner');
    expect(people.contacts).toEqual([{ uuid: pia, first_name: 'Pia', last_name: 'Nabo', avatar: null }]);

    const renamed = LabelSaved.parse(
      (await as(ola).put(`/api/labels/${naboer.id}`).send({ name: 'Nabolaget', color: '#5AC8FA' }).expect(200)).body
    ).label;
    expect([renamed.name, renamed.color]).toEqual(['Nabolaget', '#5AC8FA']);

    const group = GroupFromLabelCreated.parse(
      (
        await as(ola)
          .post('/api/companies/import-from-label')
          .send({ label_id: naboer.id, type: 'other', delete_label: true })
          .expect(201)
      ).body
    );
    const page = (await as(ola).get(`/api/companies/${group.uuid}/page`).expect(200)).body as {
      group: { name: string };
    };
    expect(page.group.name).toBe('Nabolaget');

    await as(ola).delete(`/api/labels/${venner.id}`).expect(200);
    expect(strictLabels.parse((await as(ola).get('/api/labels').expect(200)).body).labels).toEqual([]);
  });
});
