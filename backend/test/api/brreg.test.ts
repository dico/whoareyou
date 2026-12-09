// «Hent fra Brønnøysund» (domain/groups/brreg.ts) through the routes, with the register
// faked: no call leaves the test. Search by name (sub-units after their main unit, with its
// name), look up an org number (a main unit, else a sub-unit), a bad org number is refused
// before anything is sent, and a register that does not answer is `upstream`, not a 500.
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { BrregSearch, BrregUnit } from '../../../shared/contracts/src/index.ts';
import { clearBrregCache } from '../../src/domain/groups/brreg.ts';
import { app, as, createFamily, type Member } from './helpers.ts';

const MAIN = {
  organisasjonsnummer: '913560825',
  navn: 'AKROBATEN - BARNEHAGE AS',
  organisasjonsform: { kode: 'AS', beskrivelse: 'Aksjeselskap' },
  naeringskode1: { beskrivelse: 'Førskoleundervisning og drift av barnehager' },
  forretningsadresse: { adresse: ['Stadsbygd'], postnummer: '7105', poststed: 'STADSBYGD', landkode: 'NO' },
  hjemmeside: 'akrobat1.barnehage.no/',
  telefon: '99 25 22 70',
  konkurs: false,
  underAvvikling: false
};
const SUB = {
  organisasjonsnummer: '913721047',
  navn: 'AKROBATEN - BARNEHAGE AS',
  organisasjonsform: { kode: 'BEDR', beskrivelse: 'Underenhet til næringsdrivende og offentlig forvaltning' },
  beliggenhetsadresse: { adresse: ['Handelsbakken 11'], postnummer: '7105', poststed: 'STADSBYGD', landkode: 'NO' },
  overordnetEnhet: '913560825'
};
/** A sub-unit whose main unit is not among the hits: its name is asked for. */
const OTHER_SUB = {
  organisasjonsnummer: '915317367',
  navn: 'AKROBAT AS',
  beliggenhetsadresse: { adresse: ['Strandveien 6A'], postnummer: '3050', poststed: 'MJØNDALEN' },
  overordnetEnhet: '917696918'
};
const OTHER_MAIN = { organisasjonsnummer: '917696918', navn: 'AKROBAT DESIGN AS' };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** What the fake register is asked, as paths after /api. */
const asked: string[] = [];
let down = false;

const fakeFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  expect(url.origin).toBe('https://data.brreg.no');
  expect(new Headers(init?.headers).get('User-Agent')).toBe('WhoareYou');
  const path = url.pathname.replace('/enhetsregisteret/api', '') + url.search;
  asked.push(path);
  if (down) throw new TypeError('fetch failed');
  if (url.pathname.endsWith('/enheter') && url.searchParams.get('navn')) return json({ _embedded: { enheter: [MAIN] } });
  if (url.pathname.endsWith('/underenheter')) return json({ _embedded: { underenheter: [SUB, OTHER_SUB] } });
  if (url.pathname.endsWith('/enheter') && url.searchParams.get('organisasjonsnummer')) {
    return json({ _embedded: { enheter: [OTHER_MAIN, MAIN].filter((u) => url.searchParams.get('organisasjonsnummer')!.includes(u.organisasjonsnummer)) } });
  }
  if (url.pathname.endsWith('/enheter/913560825')) return json(MAIN);
  if (url.pathname.endsWith('/underenheter/913721047')) return json(SUB);
  if (url.pathname.endsWith('/enheter/971526920')) return json({ status: 500 }, 500);
  return json({ feilmelding: 'Ikke funnet' }, 404);
});

let ola: Member;

beforeAll(async () => {
  ola = (await createFamily(['Ola'])).members[0]!;
  vi.stubGlobal('fetch', fakeFetch);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  asked.length = 0;
  down = false;
  clearBrregCache();
});

describe('GET /api/companies/brreg/search', () => {
  it('finds main units and sub-units by name, each sub-unit after its main unit, with its name', async () => {
    const res = await as(ola).get('/api/companies/brreg/search').query({ q: 'Akrobaten barnehage' }).expect(200);
    const { units } = BrregSearch.strict().parse(res.body);
    expect(units.map((u) => [u.org_number, u.kind, u.parent?.name ?? null])).toEqual([
      ['913560825', 'main', null],
      ['913721047', 'sub', 'Akrobaten - Barnehage AS'],
      ['915317367', 'sub', 'Akrobat Design AS']
    ]);
    expect(units[1]).toMatchObject({ address: 'Handelsbakken 11, 7105 Stadsbygd', place: 'Stadsbygd' });
    // Only the name searched for (and the main units' numbers) went out
    expect(asked).toEqual([
      '/enheter?navn=Akrobaten%20barnehage&size=10',
      '/underenheter?navn=Akrobaten%20barnehage&size=10',
      '/enheter?organisasjonsnummer=917696918&size=1'
    ]);
  });

  it('keeps an answer for a while', async () => {
    await as(ola).get('/api/companies/brreg/search').query({ q: 'Akrobaten' }).expect(200);
    await as(ola).get('/api/companies/brreg/search').query({ q: 'Akrobaten' }).expect(200);
    expect(asked.filter((p) => p.startsWith('/enheter?navn='))).toHaveLength(1);
  });

  it('wants a name of two letters or more', async () => {
    const res = await as(ola).get('/api/companies/brreg/search').query({ q: ' a ' }).expect(400);
    expect(res.body).toMatchObject({ code: 'validation', fields: { q: expect.any(String) } });
    expect(asked).toEqual([]);
  });

  it('a register that does not answer is upstream', async () => {
    down = true;
    const res = await as(ola).get('/api/companies/brreg/search').query({ q: 'Akrobaten' }).expect(502);
    expect(res.body.code).toBe('upstream');
  });

  it('is for signed-in members only', async () => {
    await request(app).get('/api/companies/brreg/search?q=Akrobaten').expect(401);
    expect(asked).toEqual([]);
  });
});

describe('GET /api/companies/brreg/units/:orgNumber', () => {
  it('looks up a main unit', async () => {
    const res = await as(ola).get('/api/companies/brreg/units/913%20560%20825').expect(200);
    expect(BrregUnit.strict().parse(res.body)).toMatchObject({
      org_number: '913560825',
      name: 'Akrobaten - Barnehage AS',
      kind: 'main',
      website: 'https://akrobat1.barnehage.no',
      phone: '99 25 22 70',
      parent: null
    });
    expect(asked).toEqual(['/enheter/913560825']);
  });

  it('a sub-unit when there is no main unit with the number, with its main unit’s name', async () => {
    const res = await as(ola).get('/api/companies/brreg/units/913721047').expect(200);
    expect(BrregUnit.parse(res.body)).toMatchObject({
      kind: 'sub',
      address: 'Handelsbakken 11, 7105 Stadsbygd',
      parent: { org_number: '913560825', name: 'Akrobaten - Barnehage AS' }
    });
  });

  it('404 when the register has neither', async () => {
    const res = await as(ola).get('/api/companies/brreg/units/974760673').expect(404);
    expect(res.body.code).toBe('not_found');
    expect(asked).toEqual(['/enheter/974760673', '/underenheter/974760673']);
  });

  it('refuses a bad org number without asking the register', async () => {
    let res = await as(ola).get('/api/companies/brreg/units/12345').expect(400);
    expect(res.body.code).toBe('validation');
    res = await as(ola).get('/api/companies/brreg/units/913560826').expect(400);
    expect(res.body.fields).toHaveProperty('org_number');
    expect(asked).toEqual([]);
  });

  it('the register failing or not answering is upstream', async () => {
    let res = await as(ola).get('/api/companies/brreg/units/971526920').expect(502);
    expect(res.body.code).toBe('upstream');
    down = true;
    res = await as(ola).get('/api/companies/brreg/units/913560825').expect(502);
    expect(res.body.code).toBe('upstream');
  });

  it('v1’s «Slå opp» answers as before, from the same lookup', async () => {
    const res = await as(ola).get('/api/companies/brreg/913560825').expect(200);
    expect(res.body).toEqual({
      name: 'Akrobaten - Barnehage AS',
      org_number: '913560825',
      industry: 'Førskoleundervisning og drift av barnehager',
      address: 'Stadsbygd, 7105 Stadsbygd',
      website: 'https://akrobat1.barnehage.no',
      employees: null,
      founded: null
    });
  });
});
