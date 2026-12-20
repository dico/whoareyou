import { describe, expect, it } from 'vitest';
import type { GiftCard, GiftFamilyPerson, GiftParticipant, RecipientMember } from '#contracts';
import {
  byGiver,
  byRecipient,
  familyFromText,
  giftLabel,
  giftShop,
  giftTitle,
  giftValuesFor,
  giftSummary,
  giverless,
  householdGivers,
  noGiver,
  normalName,
  parseLine,
  stepSaves
} from './gift-plan.ts';

const kari: GiftFamilyPerson = {
  uuid: 'k',
  first_name: 'Kari',
  last_name: 'Nordby',
  avatar: null,
  adult: true
};
const ola: GiftFamilyPerson = { ...kari, uuid: 'o', first_name: 'Ola' };
const ella: GiftFamilyPerson = { ...kari, uuid: 'e', first_name: 'Ella', adult: false };
const family = [kari, ola, ella];

const to = (p: GiftFamilyPerson): GiftParticipant => ({
  type: 'contact',
  uuid: p.uuid,
  first_name: p.first_name,
  last_name: p.last_name,
  avatar: null
});

function got(uuid: string, title: string, extra: Partial<GiftCard> = {}): GiftCard {
  return {
    uuid,
    title,
    status: 'given',
    order_type: 'incoming',
    price: null,
    image: null,
    product_uuid: null,
    amount: false,
    event_uuid: 'e1',
    from_wishlist: false,
    ours: false,
    notes: null,
    visibility: 'shared',
    giver_name: null,
    shop: null,
    givers: [],
    recipients: [],
    ...extra
  };
}

describe('«Fått» as a note', () => {
  it('reads «giver: gift, gift», and nothing without a colon or gifts', () => {
    expect(parseLine('Mormor og morfar: ullgenser, bok ')).toEqual({
      who: 'Mormor og morfar',
      items: ['ullgenser', 'bok']
    });
    expect(parseLine('ullgenser')).toBeNull();
    expect(parseLine('Mormor:  ')).toBeNull();
  });

  it('«og», «&» and «+» are the same name', () => {
    expect(normalName('Mormor og Morfar')).toBe(normalName('mormor & morfar'));
    expect(normalName('Mormor+morfar')).toBe('mormor & morfar');
  });

  it('«oss» is the grown-ups, «alle» everyone, and an unknown name nobody', () => {
    expect(familyFromText('oss', family)).toEqual(['k', 'o']);
    expect(familyFromText('Ella og Ola', family)).toEqual(['e', 'o']);
    expect(familyFromText('alle', family)).toEqual(['k', 'o', 'e']);
    expect(familyFromText('Tante Berit', family)).toBeNull();
  });

  it('per recipient: the grown-ups together first, then each one, a line per giver', () => {
    const received = [
      got('3', 'Bok', { recipients: [to(ella)], giver_name: 'Mormor' }),
      got('2', 'Ullgenser', { recipients: [to(ella)], giver_name: 'mormor' }),
      got('1', 'Vin', { recipients: [to(kari), to(ola)], giver_name: 'Naboen' })
    ];
    const sections = byRecipient(received, family);
    expect(sections.map((s) => s.key)).toEqual(['r:k,o', 'r:k', 'r:o', 'r:e']);
    expect(sections[0]?.lines.map((l) => l.label)).toEqual(['Naboen']);
    const ellas = sections[3]?.lines ?? [];
    expect(ellas).toHaveLength(1);
    expect(ellas[0]?.gifts.map((g) => g.title)).toEqual(['Ullgenser', 'Bok']);
    expect(ellas[0]?.linked).toBe(false);
  });

  it('per giver: a section per giver, a line per who got it', () => {
    const received = [
      got('2', 'Sokker', { recipients: [to(ola)], giver_name: 'Mormor' }),
      got('1', 'Bok', { recipients: [to(ella)], giver_name: 'Mormor' })
    ];
    const sections = byGiver(received, family);
    expect(sections).toHaveLength(1);
    expect(sections[0]?.lines.map((l) => l.gifts[0]?.title)).toEqual(['Bok', 'Sokker']);
  });
});

describe('«Fra»: the whole household', () => {
  const contact = (uuid: string, first_name: string): RecipientMember => ({
    type: 'contact',
    uuid,
    first_name,
    last_name: null,
    avatar: null,
    notes: null
  });

  it('gives a new gift from everyone at home but the one it is for', () => {
    const forElla = giftValuesFor({ uuid: 'r1', members: [contact('e', 'Ella')] }, 'e1', family);
    expect(forElla.giver_uuids).toEqual(['k', 'o']);
    expect(forElla.recipient_uuids).toEqual(['e']);
    const forMormor = giftValuesFor(
      { uuid: null, members: [contact('m', 'Mormor')] },
      'e1',
      family
    );
    expect(forMormor.giver_uuids).toEqual(['k', 'o', 'e']);
    expect(householdGivers(family, ['k', 'o', 'e'])).toEqual([]);
  });

  it('finds the gifts that say nobody gave them', () => {
    const mine = { ...got('a', 'Bok'), order_type: 'outgoing' as const };
    const gifts = [
      mine,
      { ...mine, uuid: 'b', givers: [to(kari)] },
      { ...mine, uuid: 'c', giver_name: 'Mormor' },
      { ...mine, uuid: 'f', event_uuid: 'e2' }
    ];
    expect(giverless({ gifts }, 'e1').map((g) => g.uuid)).toEqual(['a']);
    expect(noGiver(mine)).toBe(true);
  });
});

describe('a recipient’s gifts on «Gitt»', () => {
  const mine = (uuid: string, title: string, extra: Partial<GiftCard> = {}) => ({
    ...got(uuid, title),
    order_type: 'outgoing' as const,
    status: 'idea' as const,
    ...extra
  });

  it('says the gift, or how many and which', () => {
    expect(giftSummary({ gifts: [] }).text).toBe('');
    expect(giftSummary({ gifts: [mine('a', 'Bok')] }).text).toBe('Bok');
    const two = giftSummary({ gifts: [mine('a', 'Bok'), mine('b', 'Sokker')] });
    expect(two.first?.uuid).toBe('a');
    expect(two.text).toContain('Bok, Sokker');
  });

  it('moves every gift, or only those behind; a loose one joins the occasion and row', () => {
    const r = {
      uuid: 'row',
      gifts: [
        mine('a', 'Bok'),
        mine('b', 'Sokker', { status: 'purchased' }),
        mine('c', 'Lue', { event_uuid: null })
      ]
    };
    expect(stepSaves(r, 'e1', 'reserved', true)).toEqual([
      { uuid: 'a', values: { status: 'reserved' } },
      {
        uuid: 'c',
        values: { status: 'reserved', event_uuid: 'e1', plan_recipient_uuid: 'row' }
      }
    ]);
    expect(stepSaves(r, 'e1', 'idea').map((s) => s.uuid)).toEqual(['b']);
  });
});

describe('a shop link saved as the title', () => {
  const url = 'https://www.europris.no/p-ledlykt-3-stk-m-sotet-glass-wood-base-212170';
  it('shows the name in the address, and the shop', () => {
    expect(giftTitle({ title: url, image: null })).toBe('Ledlykt 3 stk m sotet glass wood base');
    expect(giftShop({ title: url, shop: null })).toBe('europris.no');
    expect(giftTitle({ title: 'Lego', image: null })).toBe('Lego');
    expect(giftShop({ title: 'Lego', shop: 'xxl.no' })).toBe('xxl.no');
  });
});

describe('an amount (money, a gift card)', () => {
  it('is shown with what it was, and other gifts as they are', () => {
    const money = { title: 'Penger', image: null, amount: true, price: '1000.00' };
    expect(giftLabel(money).replace(/\s/g, ' ')).toBe('Penger (1 000 kr)');
    expect(giftLabel({ ...money, price: null })).toBe('Penger');
    expect(giftLabel({ ...money, amount: false })).toBe('Penger');
  });
});
