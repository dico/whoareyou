// Enhetsregisteret's units as a group's fields (domain/groups/brreg.ts): the register's
// capitals as words, the right address for a main unit and a sub-unit, links with https://,
// and what says a unit is gone. The samples are the register's own JSON, cut down.
import { describe, expect, it } from 'vitest';
import { asWords, checkOrgNumber, isOrgNumber, toBrregUnit } from '../../src/domain/groups/brreg.ts';

const main = {
  organisasjonsnummer: '913560825',
  navn: 'AKROBATEN - BARNEHAGE AS',
  organisasjonsform: { kode: 'AS', beskrivelse: 'Aksjeselskap' },
  naeringskode1: { kode: '85.100', beskrivelse: 'Førskoleundervisning og drift av barnehager' },
  forretningsadresse: {
    adresse: ['Stadsbygd'],
    postnummer: '7105',
    poststed: 'STADSBYGD',
    kommune: 'INDRE FOSEN',
    landkode: 'NO',
    land: 'Norge'
  },
  postadresse: { adresse: ['Postboks 9'], postnummer: '7105', poststed: 'STADSBYGD', landkode: 'NO' },
  hjemmeside: 'akrobat1.barnehage.no/',
  epostadresse: 'Ida@Akrobaten-Barnehage.no',
  telefon: '99 25 22 70',
  antallAnsatte: 22,
  stiftelsesdato: '2014-04-08',
  konkurs: false,
  underAvvikling: false,
  underTvangsavviklingEllerTvangsopplosning: false
};

const sub = {
  organisasjonsnummer: '913721047',
  navn: 'AKROBATEN - BARNEHAGE AS',
  organisasjonsform: { kode: 'BEDR', beskrivelse: 'Underenhet til næringsdrivende og offentlig forvaltning' },
  naeringskode1: { beskrivelse: 'Førskoleundervisning og drift av barnehager' },
  beliggenhetsadresse: { adresse: ['Handelsbakken 11'], postnummer: '7105', poststed: 'STADSBYGD', landkode: 'NO' },
  overordnetEnhet: '913560825',
  oppstartsdato: '2014-04-08',
  mobil: '992 52 270'
};

describe('toBrregUnit', () => {
  it('a main unit: its business address, words for the capitals, the site as a link', () => {
    expect(toBrregUnit(main, 'main')).toEqual({
      org_number: '913560825',
      name: 'Akrobaten - Barnehage AS',
      kind: 'main',
      form: 'Aksjeselskap',
      form_code: 'AS',
      industry: 'Førskoleundervisning og drift av barnehager',
      address: 'Stadsbygd, 7105 Stadsbygd',
      place: 'Stadsbygd',
      website: 'https://akrobat1.barnehage.no',
      email: 'ida@akrobaten-barnehage.no',
      phone: '99 25 22 70',
      employees: 22,
      founded: '2014-04-08',
      parent: null,
      deleted: null,
      bankrupt: false,
      winding_up: false
    });
  });

  it('a sub-unit: where it is, its main unit, the mobile when there is no phone', () => {
    expect(toBrregUnit(sub, 'sub')).toMatchObject({
      kind: 'sub',
      address: 'Handelsbakken 11, 7105 Stadsbygd',
      parent: { org_number: '913560825', name: null },
      phone: '992 52 270',
      founded: '2014-04-08',
      website: null,
      email: null,
      employees: null
    });
  });

  it('the postal address when that is all; another country is named', () => {
    const unit = toBrregUnit(
      { ...main, forretningsadresse: undefined, postadresse: { adresse: ['Box 12'], poststed: 'STOCKHOLM', landkode: 'SE', land: 'Sverige' } },
      'main'
    );
    expect(unit.address).toBe('Box 12, Stockholm, Sverige');
  });

  it('says when a unit is deleted, bankrupt or being wound up', () => {
    expect(toBrregUnit({ organisasjonsnummer: '913560825', navn: 'X AS', slettedato: '2020-03-12' }, 'main')).toMatchObject({
      deleted: '2020-03-12',
      bankrupt: false
    });
    expect(toBrregUnit({ ...main, konkurs: true, underAvvikling: true }, 'main')).toMatchObject({
      bankrupt: true,
      winding_up: true
    });
    expect(toBrregUnit({ ...sub, nedleggelsesdato: '2021-01-01' }, 'sub').deleted).toBe('2021-01-01');
  });

  it('takes nothing for granted in what comes back', () => {
    expect(toBrregUnit(null, 'main')).toMatchObject({ name: '', address: null, phone: null, employees: null });
    expect(toBrregUnit({ navn: 42, antallAnsatte: 'mange', forretningsadresse: 'x' }, 'main')).toMatchObject({
      name: '',
      employees: null,
      address: null
    });
  });
});

describe('asWords', () => {
  it('writes capitals as words, keeps forms and small words, leaves mixed case alone', () => {
    expect(asWords('AKROBATEN - BARNEHAGE AS')).toBe('Akrobaten - Barnehage AS');
    expect(asWords('INDRE FOSEN')).toBe('Indre Fosen');
    expect(asWords('MO I RANA')).toBe('Mo i Rana');
    expect(asWords('RØROS SKI- OG IDRETTSLAG IL')).toBe('Røros Ski- og Idrettslag IL');
    expect(asWords('BYGG-SERVICE (NORGE) AS')).toBe('Bygg-Service (Norge) AS');
    expect(asWords('Handelsbakken 11')).toBe('Handelsbakken 11');
  });
});

describe('org numbers', () => {
  it('checks the mod 11 digit', () => {
    expect(isOrgNumber('913560825')).toBe(true);
    expect(isOrgNumber('913721047')).toBe(true);
    expect(isOrgNumber('913560826')).toBe(false);
    expect(isOrgNumber('12345')).toBe(false);
    expect(checkOrgNumber('913 560 825')).toBe('913560825');
    expect(() => checkOrgNumber('12345')).toThrow('must be 9 digits');
    expect(() => checkOrgNumber('913560826')).toThrow('check digit');
  });
});
