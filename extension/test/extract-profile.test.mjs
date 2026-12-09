// extractLinkedIn() and extractFacebook() on saved pages modelled on LinkedIn's and Facebook's
// own markup (test/fixtures/*.html, written by hand: nothing here was fetched from either
// site, and no request leaves the browser). page.evaluate sends each function's source to the
// page the same way chrome.scripting.executeScript({ func }) does, so this also proves they
// are self-contained. Each page is served at a made-up address on the real host via
// page.route.
//
// Run: node --test extension/test/extract-profile.test.mjs   (uses playwright-core from web/node_modules)
// Set CHROME_PATH to a Chrome/Chromium binary if Playwright's own browser is not installed.

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extractFacebook, extractLinkedIn } from '../extract-profile.js';

const require = createRequire(new URL('../../web/package.json', import.meta.url));
const { chromium } = require('playwright-core');

let browser;
let page;

before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
  page = await browser.newPage();
});
after(async () => browser?.close());

const fixture = (name) => readFile(new URL(`fixtures/${name}`, import.meta.url), 'utf8');

/** Serves `html` at `url` (everything else is a 404, so nothing goes out) and runs `fn`. */
async function read(fn, url, html) {
  await page.unroute('**/*');
  await page.route('**/*', (route) =>
    route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
      : route.fulfill({ status: 404, body: '' })
  );
  await page.goto(url);
  return page.evaluate(fn);
}

test('LinkedIn profile (Norwegian): top card, jobs with a company of two roles, education', async () => {
  const p = await read(
    extractLinkedIn,
    'https://www.linkedin.com/in/marte-haugen-4b1a2c/?miniProfileUrn=urn%3Ali%3Afs#x',
    await fixture('linkedin-profile-nb.html')
  );
  assert.equal(p.v, 1);
  assert.equal(p.kind, 'profile');
  assert.equal(p.source, 'linkedin');
  assert.equal(p.url, 'https://www.linkedin.com/in/marte-haugen-4b1a2c/');
  assert.equal(p.name, 'Marte Haugen');
  assert.equal(p.headline, 'Prosjektleder i Fosen IKT | Digitalisering i kommunene');
  assert.equal(p.location, 'Trondheim, Trøndelag, Norge');
  // og:image is LinkedIn's grey shape; the top card has the real picture
  assert.match(p.photo_url, /^https:\/\/media\.licdn\.com\/dms\/image\/.*profile-displayphoto/);
  assert.equal(p.hometown, null);
  assert.equal(p.birthday, null);
  assert.deepEqual(p.family, []);
  assert.deepEqual(p.jobs, [
    {
      company: 'Fosen IKT',
      title: 'Prosjektleder',
      start: { year: 2021, month: 3 },
      end: null,
      current: true
    },
    {
      company: 'NAV',
      title: 'Seniorrådgiver',
      start: { year: 2019, month: 8 },
      end: { year: 2021, month: 2 },
      current: false
    },
    {
      company: 'NAV',
      title: 'Rådgiver',
      start: { year: 2017, month: 1 },
      end: { year: 2019, month: 7 },
      current: false
    },
    {
      company: 'Trondheim kommune',
      title: 'Sommervikar',
      start: { year: 2014, month: null },
      end: { year: 2016, month: null },
      current: false
    }
  ]);
  assert.deepEqual(p.education, [
    {
      school: 'NTNU Norges teknisk-naturvitenskapelige universitet',
      degree: 'Master, Industriell økonomi',
      start_year: 2011,
      end_year: 2016
    },
    { school: 'Strinda videregående skole', degree: null, start_year: 2008, end_year: 2011 }
  ]);
});

test('LinkedIn /details/experience/ (English): the whole list, the name from the title', async () => {
  const p = await read(
    extractLinkedIn,
    'https://www.linkedin.com/in/lars-%C3%B8deg%C3%A5rd/details/experience/',
    await fixture('linkedin-details-experience-en.html')
  );
  assert.equal(p.url, 'https://www.linkedin.com/in/lars-%C3%B8deg%C3%A5rd/');
  assert.equal(p.name, 'Lars Ødegård');
  assert.equal(p.photo_url, null);
  assert.equal(p.location, null);
  assert.deepEqual(p.education, []);
  assert.deepEqual(
    p.jobs.map((j) => [j.company, j.title, j.start, j.end, j.current]),
    [
      ['Byåsen IL', 'Head Coach', { year: 2022, month: 9 }, null, true],
      ['Kahoot!', 'Software Engineer', { year: 2018, month: 6 }, { year: 2022, month: 8 }, false],
      ['Equinor', 'Intern', { year: 2017, month: 6 }, { year: 2017, month: 8 }, false]
    ]
  );
});

test('LinkedIn: a page with nothing on it still gives the address and the title’s name', async () => {
  const p = await read(
    extractLinkedIn,
    'https://no.linkedin.com/in/kari-nordmann/details/education/',
    '<!doctype html><html><head><title>(12) Kari Nordmann | LinkedIn</title></head><body><main></main></body></html>'
  );
  assert.equal(p.url, 'https://www.linkedin.com/in/kari-nordmann/');
  assert.equal(p.name, 'Kari Nordmann');
  assert.deepEqual(p.jobs, []);
  assert.deepEqual(p.education, []);
});

test('LinkedIn without the doubled texts (a newer layout): the lines as they are shown', async () => {
  const p = await read(
    extractLinkedIn,
    'https://www.linkedin.com/in/per-hansen/',
    `<!doctype html><html><head><title>Per Hansen | LinkedIn</title></head><body><main>
       <section><h1>Per Hansen</h1><div class="text-body-medium">Lærer</div></section>
       <section><h2>Erfaring</h2><ul>
         <li><div><p>Lærer</p><p>Lilleby skole · Heltid</p><p>aug. 2015 – nå · 9 år 5 mnd</p></div></li>
       </ul></section>
       <section><h2>Utdanning</h2><ul>
         <li><div><p>Høgskolen i Sør-Trøndelag</p><p>Bachelor, Lærerutdanning</p><p>2011 – 2015</p></div></li>
       </ul></section>
     </main></body></html>`
  );
  assert.equal(p.name, 'Per Hansen');
  assert.equal(p.headline, 'Lærer');
  assert.deepEqual(p.jobs, [
    { company: 'Lilleby skole', title: 'Lærer', start: { year: 2015, month: 8 }, end: null, current: true }
  ]);
  assert.deepEqual(p.education, [
    { school: 'Høgskolen i Sør-Trøndelag', degree: 'Bachelor, Lærerutdanning', start_year: 2011, end_year: 2015 }
  ]);
});

test('LinkedIn as it reads on the screen (newer layout): top card, jobs, education, contact info', async () => {
  const p = await read(
    extractLinkedIn,
    'https://www.linkedin.com/in/marianne-husby-861970232/overlay/contact-info/',
    await fixture('linkedin-profile-plain-nb.html')
  );
  assert.equal(p.url, 'https://www.linkedin.com/in/marianne-husby-861970232/');
  assert.equal(p.name, 'Marianne Husby');
  assert.equal(p.headline, 'Markedsansvarlig i Rissa Kraftlag SA');
  assert.equal(p.location, 'Rissa, Trøndelag, Norge');
  assert.match(p.photo_url, /profile-displayphoto/);
  assert.deepEqual(p.jobs, [
    { company: 'Rissa Kraftlag SA', title: 'Markedsansvarlig', start: { year: 2022, month: 3 }, end: null, current: true },
    // One month only: began and ended then
    {
      company: 'Rissa Kraftlag SA',
      title: 'Kundebehandler',
      start: { year: 2022, month: 4 },
      end: { year: 2022, month: 4 },
      current: false
    },
    {
      company: 'FOSEN RENOVASJON IKS',
      title: 'Kundebehandler',
      start: { year: 2009, month: 1 },
      end: { year: 2019, month: 7 },
      current: false
    },
    { company: 'Fosen IKT', title: 'Rådgiver', start: { year: 2005, month: 1 }, end: { year: 2008, month: 12 }, current: false },
    { company: 'Fosen IKT', title: 'Lærling', start: { year: 2002, month: 11 }, end: { year: 2004, month: 12 }, current: false }
  ]);
  assert.deepEqual(p.education, [
    { school: 'NTNU', degree: 'Bachelor, Økonomi og administrasjon', start_year: 2000, end_year: 2003 },
    { school: 'Rissa videregående skole', degree: null, start_year: 1996, end_year: 1999 }
  ]);
  assert.deepEqual(p.phones, [{ value: '97505537', label: 'privat' }]);
  assert.deepEqual(p.emails, ['marianne@example.no']);
  assert.deepEqual(p.birthday, { day: 9, month: 1, year: null });
});

test('Facebook (Norwegian): «Personlig informasjon», education, and the open «Familiemedlemmer»', async () => {
  const p = await read(
    extractFacebook,
    'https://www.facebook.com/christine.andresen/?locale=nb_NO',
    await fixture('facebook-profile-nb.html')
  );
  assert.equal(p.source, 'facebook');
  assert.equal(p.url, 'https://www.facebook.com/christine.andresen');
  assert.equal(p.name, 'Christine Andresen');
  assert.equal(p.headline, null);
  assert.match(p.photo_url, /^https:\/\/scontent-arn2-1\.xx\.fbcdn\.net\/v\/t39\.30808-1\/christine_n\.jpg\?/);
  assert.equal(p.location, 'Myking, Hordaland, Norway');
  assert.equal(p.hometown, 'Bergen, Hordaland');
  assert.deepEqual(p.birthday, { day: 9, month: 1, year: null });
  assert.deepEqual(p.education, [
    { school: 'Garnes VGS', degree: null, start_year: null, end_year: 1996 }
  ]);
  assert.deepEqual(p.jobs, []);
  assert.equal(p.family_count, 11);
  assert.deepEqual(p.family, [
    { name: 'Kiara Andresen', relation: 'Datter', url: 'https://www.facebook.com/kiara.andresen' },
    {
      name: 'Jonas Andresen',
      relation: 'Sønn',
      url: 'https://www.facebook.com/profile.php?id=100012345678901'
    },
    { name: 'Robert Andresen', relation: 'Bror', url: 'https://www.facebook.com/robert.andresen.7' },
    { name: 'Åse Andresen', relation: 'Mor', url: 'https://www.facebook.com/aase.andresen' },
    {
      name: 'Emma Lie',
      relation: 'Niese',
      url: 'https://www.facebook.com/profile.php?id=100099887766'
    },
    { name: 'Eirik Lunde', relation: 'Fetter', url: 'https://www.facebook.com/eirik.lunde' },
    { name: 'Ingrid Lunde', relation: 'Kusine', url: 'https://www.facebook.com/ingrid.lunde.3' }
  ]);
});

test('Facebook with «Familiemedlemmer» closed: no names, only how many', async () => {
  const html = (await fixture('facebook-profile-nb.html')).replace(
    /<!--DIALOG-->[\s\S]*<!--\/DIALOG-->/,
    ''
  );
  const p = await read(extractFacebook, 'https://www.facebook.com/christine.andresen', html);
  assert.equal(p.name, 'Christine Andresen');
  assert.deepEqual(p.family, []);
  assert.equal(p.family_count, 11);
  // A post on the page («Bor i Oslo nå», «Fra turen i går», «3. mars») is never read
  assert.equal(p.location, 'Myking, Hordaland, Norway');
  assert.equal(p.hometown, 'Bergen, Hordaland');
  assert.deepEqual(p.birthday, { day: 9, month: 1, year: null });
});

const HARALD_FAMILY = [
  { name: 'Grazyna Maria Andresen', relation: 'Gift med', url: 'https://www.facebook.com/grazyna.andresen' },
  { name: 'Roger Andresen', relation: 'Sønn', url: 'https://www.facebook.com/roger.andresen.3' },
  { name: 'Robert Andresen', relation: 'Sønn', url: 'https://www.facebook.com/robert.andresen.7' },
  { name: 'Lillian Andresen', relation: 'Søster', url: 'https://www.facebook.com/lillian.andresen' },
  { name: 'Inger Anita Andresen', relation: 'Niese', url: 'https://www.facebook.com/profile.php?id=100023456789' },
  { name: 'Mette Astrid Andresen', relation: 'Kusine', url: 'https://www.facebook.com/mette.astrid.andresen' },
  { name: 'Unni Rørvik Davidsen', relation: 'Kusine', url: 'https://www.facebook.com/unni.davidsen' },
  { name: 'Ørjan', relation: 'Barnebarn', url: null },
  { name: 'Maja', relation: 'Barnebarn', url: null },
  { name: 'Tommy H. Andresen', relation: 'Nevø', url: 'https://www.facebook.com/tommy.h.andresen' }
];

test('Facebook «Personlig informasjon»: name, job with its dates, «Gift med» on its own line, the family window', async () => {
  const p = await read(
    extractFacebook,
    'https://www.facebook.com/harald.andresen.5',
    await fixture('facebook-personal-nb.html')
  );
  assert.equal(p.name, 'Harald Andresen');
  assert.equal(p.url, 'https://www.facebook.com/harald.andresen.5');
  assert.equal(p.location, 'Vemundstad, Sor-Trondelag, Norway');
  assert.equal(p.hometown, 'Vemundstad, Sor-Trondelag, Norway');
  assert.equal(p.birthday, null);
  assert.deepEqual(p.jobs, [
    {
      company: 'Forfatter lokalhistoriker',
      title: null,
      start: { year: 2015, month: 1 },
      end: null,
      current: true
    }
  ]);
  assert.deepEqual(p.education, [
    { school: 'Bakketun Folkehøgskole', degree: null, start_year: null, end_year: null }
  ]);
  assert.equal(p.family_count, 9);
  assert.deepEqual(p.family, HARALD_FAMILY);
});

test('Facebook with no name heading at all: the largest text is the name', async () => {
  const html = (await fixture('facebook-personal-nb.html')).replace(
    /<h1 style="display: contents">(.*?)<\/h1>/,
    '<div>$1</div>'
  );
  const p = await read(extractFacebook, 'https://www.facebook.com/harald.andresen.5', html);
  assert.equal(p.name, 'Harald Andresen');
  assert.deepEqual(p.family, HARALD_FAMILY);
});

test('Facebook after moving there from the feed: the hidden page before it is passed over', async () => {
  // Facebook keeps the feed in the document (hidden) and the tab title can be just «(1) Facebook»
  const html = (await fixture('facebook-profile-nb.html'))
    .replace(/<title>[^<]*<\/title>/, '<title>(1) Facebook</title>')
    .replace(/<meta property="og:[^>]*>/g, '')
    .replace(
      '<body>',
      '<body><div style="display:none"><div role="main"><h1>Nyhetsfeed</h1><div><span>Bor her: Oslo</span></div></div></div>'
    )
    .replace(
      '<span class="x193iq5w" dir="auto">Singel</span>',
      '<span class="x193iq5w" dir="auto">Gift med <a href="https://www.facebook.com/per.hansen.4?__cft__[0]=AZ" role="link"><span>Per Hansen</span></a></span><span dir="auto">Siden 23. august 1997</span>'
    )
    .replace(/<!--DIALOG-->[\s\S]*<!--\/DIALOG-->/, '');
  const p = await read(extractFacebook, 'https://www.facebook.com/christine.andresen/', html);
  assert.equal(p.name, 'Christine Andresen');
  assert.equal(p.location, 'Myking, Hordaland, Norway');
  assert.equal(p.hometown, 'Bergen, Hordaland');
  assert.equal(p.family_count, 11);
  assert.deepEqual(p.birthday, { day: 9, month: 1, year: null });
  // «Gift med» in the intro comes along even with «Familiemedlemmer» closed
  assert.deepEqual(p.family, [
    { name: 'Per Hansen', relation: 'Gift med', url: 'https://www.facebook.com/per.hansen.4' }
  ]);
});

test('Facebook profile.php?id= (English «About»): work, studies, birthday, family list', async () => {
  const p = await read(
    extractFacebook,
    'https://m.facebook.com/profile.php?id=100004&sk=about_family&__tn__=x',
    await fixture('facebook-about-en.html')
  );
  assert.equal(p.url, 'https://www.facebook.com/profile.php?id=100004');
  assert.equal(p.name, 'Ola Nordby');
  assert.match(p.photo_url, /^https:\/\/scontent\.fosl3-1\.fna\.fbcdn\.net\/v\/t39\.30808-1\/ola_n\.jpg/);
  assert.equal(p.location, 'Trondheim, Norway');
  assert.equal(p.hometown, 'Steinkjer');
  assert.deepEqual(p.birthday, { day: 3, month: 3, year: 1985 });
  assert.deepEqual(p.jobs, [
    { company: 'Fosen IKT', title: null, start: null, end: null, current: true },
    { company: 'Lilleby skole', title: 'Teacher', start: null, end: null, current: false }
  ]);
  assert.deepEqual(p.education, [
    { school: 'NTNU', degree: 'Computer Science', start_year: null, end_year: null },
    { school: 'Strinda videregående skole', degree: null, start_year: null, end_year: 2005 }
  ]);
  assert.equal(p.family_count, 3);
  assert.deepEqual(p.family, [
    { name: 'Kari Nordby', relation: 'Married to', url: 'https://www.facebook.com/kari.nordby' },
    { name: 'Ella Nordby', relation: 'Daughter', url: 'https://www.facebook.com/ella.nordby' },
    { name: 'Leif Nordby', relation: 'Father', url: 'https://www.facebook.com/leif.nordby.9' },
    {
      name: 'Per Nordby',
      relation: 'Brother-in-law',
      url: 'https://www.facebook.com/profile.php?id=100055'
    }
  ]);
});

test('Facebook birthdays as they are written, Norwegian and English', async () => {
  const cases = [
    ['9. januar', { day: 9, month: 1, year: null }],
    ['9. januar 1980', { day: 9, month: 1, year: 1980 }],
    ['31. des.', { day: 31, month: 12, year: null }],
    ['January 9', { day: 9, month: 1, year: null }],
    ['January 9, 1980', { day: 9, month: 1, year: 1980 }],
    ['Født 3. mai 1990', { day: 3, month: 5, year: 1990 }],
    ['Singel', null],
    ['40. januar', null]
  ];
  for (const [text, want] of cases) {
    const p = await read(
      extractFacebook,
      'https://www.facebook.com/someone',
      `<!doctype html><html><head><title>Someone | Facebook</title></head><body><div role="main"><h1>Someone</h1><div><span>${text}</span></div></div></body></html>`
    );
    assert.deepEqual(p.birthday, want, `«${text}»`);
  }
});
