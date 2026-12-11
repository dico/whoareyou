import { describe, expect, it } from 'vitest';
import type { AddressDuplicateGroup, GroupMergeReport, MergeReport } from '#contracts';
import {
  addressMergePlan,
  addressMergeQuestion,
  copyText,
  groupMergeDetails,
  groupMergeQuestion,
  mergeDetails,
  mergeNames,
  mergeQuestion,
  relationSentence,
  suggestionReason,
  tabFrom
} from './cleanup.ts';

const kari = { uuid: 'k1', first_name: 'Kari', last_name: 'Nordby', avatar: null };
const kariN = { uuid: 'k2', first_name: 'Kari N.', last_name: 'Nordby', avatar: null };

const report: MergeReport = {
  keep: kariN,
  merge: kari,
  counts: [
    { area: 'posts', moved: 5, dropped: 0 },
    { area: 'fields', moved: 1, dropped: 1 },
    { area: 'relationships', moved: 2, dropped: 1 }
  ],
  between: 1,
  forgotten: 0,
  filled: ['nickname', 'birth_day'],
  differ: ['birth_year'],
  favorite: true,
  sensitive: false,
  visibility: null
};

describe('the merge question', () => {
  it('says what the one who goes has, and who they go into', () => {
    expect(mergeQuestion(report)).toBe(
      'Slå sammen Kari Nordby (5 innlegg, 2 felt, 3 relasjoner) inn i Kari N. Nordby?'
    );
    expect(mergeQuestion({ ...report, counts: [] })).toBe(
      'Slå sammen Kari Nordby inn i Kari N. Nordby?'
    );
  });

  it('lists each change, and always that the one who goes is put in the bin', () => {
    expect(mergeDetails(report)).toEqual([
      'Flyttes til Kari N. Nordby: 5 innlegg, 1 felt og 2 relasjoner.',
      'Har Kari N. Nordby allerede, så det slettes: 1 felt og 1 relasjon.',
      'Relasjonen mellom dem slettes.',
      'Fylles inn hos Kari N. Nordby, der det er tomt: kallenavn og fødselsdag.',
      'Ulikt hos de to, og Kari N. Nordby sitt beholdes: fødselsår.',
      'Kari N. Nordby blir fulgt, slik Kari Nordby var.',
      'Kari Nordby legges i papirkurven.'
    ]);
  });
});

describe('addresses', () => {
  const resident = (address_id: number, uuid: string, first_name: string) => ({
    address_id,
    uuid,
    first_name,
    last_name: 'Vik',
    moved_out_at: null
  });
  const group: AddressDuplicateGroup = {
    street: 'Storgata 1',
    postal_code: '0150',
    city: 'Oslo',
    addresses: [
      { id: 1, has_coords: false, contacts: [resident(1, 'a', 'Anne')], others: 0 },
      { id: 2, has_coords: true, contacts: [resident(2, 'b', 'Bjørn')], others: 1 },
      {
        id: 3,
        has_coords: false,
        contacts: [resident(3, 'a', 'Anne'), resident(3, 'c', 'Cato')],
        others: 0
      }
    ]
  };

  it('keeps the copy on the map, and knows who moves and who only loses a copy', () => {
    expect(addressMergePlan(group)).toEqual({
      keep: 2,
      merge: [1, 3],
      keptOnMap: true,
      moved: ['Anne Vik', 'Cato Vik'],
      dropped: [],
      hidden: 0
    });
    expect(
      addressMergePlan({
        ...group,
        addresses: group.addresses.map((a) => ({ ...a, has_coords: false }))
      })
    ).toMatchObject({
      keep: 1,
      merge: [2, 3],
      moved: ['Bjørn Vik', 'Cato Vik'],
      dropped: ['Anne Vik'],
      hidden: 1
    });
  });

  it('names who lives at each copy, and counts those you cannot see', () => {
    expect(copyText(group.addresses[1], 2)).toBe('Kopi 2 · på kartet: Bjørn Vik og 1 du ikke ser');
    expect(copyText({ id: 9, has_coords: false, contacts: [], others: 0 }, 1)).toBe(
      'Kopi 1: Ingen bor her'
    );
  });

  it('asks with the address and every change', () => {
    expect(addressMergeQuestion(group)).toEqual({
      title: 'Slå sammen 3 like adresser til én: Storgata 1, 0150 Oslo?',
      text: 'Kopien som er på kartet, beholdes. Flyttes dit: Anne Vik og Cato Vik. 2 kopier slettes.'
    });
  });
});

describe('words', () => {
  it('says relationships as sentences, and suggestions with v1’s reasons', () => {
    expect(relationSentence(kari, 'grandparent', kariN)).toBe(
      'Kari Nordby er besteforelder til Kari N. Nordby'
    );
    expect(suggestionReason('partner_children')).toBe('Partners barn kan også være dine barn');
    expect(suggestionReason('siblings')).toBe('Barn av samme forelder er søsken');
  });

  it('reads the tab from the URL, people when unknown', () => {
    expect(tabFrom('family')).toBe('family');
    expect(tabFrom(null)).toBe('people');
    expect(tabFrom('nope')).toBe('people');
  });
});

describe('merging two groups', () => {
  const kor = (uuid: string, name: string) => ({ uuid, name, logo: null });
  const groups: GroupMergeReport = {
    keep: kor('g1', 'Lilleby kor'),
    merge: kor('g2', 'Lilleby Kor'),
    counts: [
      { area: 'members', moved: 2, dropped: 0 },
      { area: 'posts', moved: 1, dropped: 1 }
    ],
    joined: 1,
    filled: ['logo'],
    differ: [],
    notes_joined: false,
    followed: false
  };

  it('counts a membership joined with one in the group that stays once', () => {
    expect(groupMergeQuestion(groups)).toBe(
      'Slå sammen «Lilleby Kor» (3 medlemskap, 2 innlegg) inn i «Lilleby kor»?'
    );
    expect(groupMergeQuestion({ ...groups, counts: [] })).toBe(
      'Slå sammen «Lilleby Kor» (1 medlemskap) inn i «Lilleby kor»?'
    );
  });

  it('says each thing it does', () => {
    expect(groupMergeDetails(groups)).toEqual([
      'Flyttes til gruppen som beholdes: 2 medlemskap og 1 innlegg.',
      '1 person var med i begge samtidig og får én tid i gruppen, fra den første starten.',
      'Fantes i begge, så det slettes: 1 innlegg.',
      'Fylles inn der det er tomt: logo.',
      'Den andre «Lilleby Kor» slettes.'
    ]);
  });
});

describe('mergeNames', () => {
  const p = (avatar: string | null, birth_year: number | null = null) => ({
    first_name: 'Caitlin',
    last_name: 'Letnes',
    avatar,
    birth_year
  });
  it('tells two with the same name apart by birth year, picture, or which is kept', () => {
    expect(mergeNames(p(null, 1990), p(null, 1992))).toEqual({
      keep: 'Caitlin Letnes (1990)',
      merge: 'Caitlin Letnes (1992)'
    });
    expect(mergeNames(p('/a.jpg'), p(null))).toEqual({
      keep: 'Caitlin Letnes (med bilde)',
      merge: 'Caitlin Letnes (uten bilde)'
    });
    expect(mergeNames(p(null), p(null))).toEqual({
      keep: 'Caitlin Letnes (beholdes)',
      merge: 'Caitlin Letnes (den andre)'
    });
    expect(mergeNames({ ...p(null), first_name: 'Kari' }, p(null))).toEqual({
      keep: 'Kari Letnes',
      merge: 'Caitlin Letnes'
    });
  });
});
