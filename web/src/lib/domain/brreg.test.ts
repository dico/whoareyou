import { describe, expect, it } from 'vitest';
import type { BrregUnit } from '#contracts';
import { brregPatch, brregRows, orgNumberText, tickedByDefault } from './brreg.ts';

const unit: BrregUnit = {
  org_number: '913721047',
  name: 'Akrobaten - Barnehage AS',
  kind: 'sub',
  form: 'Underenhet til næringsdrivende og offentlig forvaltning',
  form_code: 'BEDR',
  industry: 'Førskoleundervisning og drift av barnehager',
  address: 'Handelsbakken 11, 7105 Stadsbygd',
  place: 'Stadsbygd',
  website: 'https://akrobat1.barnehage.no',
  email: 'ida@akrobaten-barnehage.no',
  phone: '99 25 22 70',
  employees: 22,
  founded: '2014-04-08',
  parent: { org_number: '913560825', name: 'Akrobaten - Barnehage AS' },
  deleted: null,
  bankrupt: false,
  winding_up: false
};

describe('brregRows', () => {
  it('new fields are ticked, a different name is not, the same in other words is left out', () => {
    const rows = brregRows(
      {
        name: 'Akrobaten barnehage',
        org_number: null,
        address: 'handelsbakken 11 7105 STADSBYGD',
        website: 'http://www.akrobat1.barnehage.no/',
        phone: '+47 99252270',
        email: ''
      },
      unit
    );
    expect(rows.map((r) => [r.key, r.state, tickedByDefault(r)])).toEqual([
      ['org_number', 'new', true],
      ['name', 'differs', false],
      ['address', 'same', false],
      ['industry', 'new', true],
      ['website', 'same', false],
      ['email', 'new', true],
      ['phone', 'same', false]
    ]);
  });

  it('a different org number is ticked: picking the unit is the choice', () => {
    const [org] = brregRows({ name: 'X', org_number: '913560825' }, unit);
    expect(org).toMatchObject({ key: 'org_number', state: 'differs', now: '913560825' });
    expect(tickedByDefault(org)).toBe(true);
  });

  it('leaves out what the register does not have', () => {
    const rows = brregRows({ name: 'X' }, { ...unit, website: null, email: null, phone: null });
    expect(rows.map((r) => r.key)).toEqual(['org_number', 'name', 'address', 'industry']);
  });
});

describe('brregPatch', () => {
  it('saves only the ticked rows that change something', () => {
    const rows = brregRows({ name: 'Akrobaten barnehage', address: 'Gamle veien 1' }, unit);
    const ticked = (r: { key: string }) => r.key !== 'email';
    expect(brregPatch(rows, ticked)).toEqual({
      org_number: '913721047',
      name: 'Akrobaten - Barnehage AS',
      address: 'Handelsbakken 11, 7105 Stadsbygd',
      industry: 'Førskoleundervisning og drift av barnehager',
      website: 'https://akrobat1.barnehage.no',
      phone: '99 25 22 70'
    });
  });
});

it('writes an org number in threes', () => {
  expect(orgNumberText('913721047')).toBe('913 721 047');
  expect(orgNumberText('12')).toBe('12');
});
