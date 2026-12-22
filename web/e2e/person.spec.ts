// A person's page (draft 02, reworked 8 December) with faked profiles: a child in the family
// and an acquaintance, at phone and desktop width, and the page for someone who is not there.
// The timeline is the page; «Om», Familie and Gaver sit beside it on a computer, and under
// the «Om» tab on a phone.
import { test, expect } from './fixtures.ts';
import { basicProfile } from './profiles.ts';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

for (const [who, uuid, name] of [
  ['family', 'p-ella', 'Ella Nordby'],
  ['acquaintance', 'p-marte', 'Marte Haugen']
] as const) {
  for (const [device, width] of [
    ['phone', 390],
    ['desktop', 1440]
  ] as const) {
    test(`${who} at ${device} width`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(`/contacts/${uuid}`);
      await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
      await expect(page.locator('[data-post]').first()).toBeVisible();
      await expect(page).toHaveScreenshot(`person-${who}-${device}-light.png`, {
        fullPage: true
      });
    });
  }
}

test('family: the timeline with a milestone, and Om and Familie beside it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/contacts/p-ella');
  await expect(page.getByText('Barn · 8 år · Trondheim')).toBeVisible();
  await expect(page.getByText('Fyller 9 om 118 dager')).toBeVisible();
  // The timeline is the page: the prompt, the post, and the move as a milestone after it.
  await expect(page.getByRole('button', { name: 'Skriv noe om Ella …' })).toBeVisible();
  await expect(page.locator('[data-post="t-snow"]')).toBeVisible();
  const moved = page.getByRole('button', { name: 'Åpne Flyttet sammen med Jakob' });
  await expect(moved).toContainText('1. august 2024 · Til Trondheim');
  await moved.click();
  const sheet = page.getByRole('dialog', { name: 'Endre livshendelse' });
  // The kinds are a grid of icons, one radio each (d45b5a8)
  await expect(
    sheet.getByRole('group', { name: 'Hendelsestype' }).getByRole('radio', { name: 'Flyttet' })
  ).toBeChecked();
  await sheet.getByRole('button', { name: 'Avbryt' }).click();

  const side = page.getByRole('complementary', { name: 'Om Ella' });
  await expect(side.getByRole('heading', { name: 'Om Ella' })).toBeVisible();
  await expect(side).toContainText('Liker');
  await expect(side).toContainText('Dinosaurer');
  await expect(side).toContainText('Klassen');
  await expect(side.getByRole('link', { name: 'Lilleby skole' })).toBeVisible();
  await expect(side).toContainText('Allergisk mot nøtter');
  const family = side.getByRole('list', { name: 'Familie' });
  await expect(family.getByRole('link', { name: /Kari Nordby/ })).toBeVisible();
  await expect(family).toContainText('Besteforeldre');
  await expect(family).toContainText('Leif, Aud og Marit');
  // ⋯ on a relative: change the relationship in the sheet, or remove it (asked first).
  await family.getByRole('button', { name: 'Valg for relasjonen til Kari Nordby' }).click();
  await page.getByRole('menuitem', { name: 'Endre relasjon' }).click();
  const relationSheet = page.getByRole('dialog', { name: /relasjon/i });
  await expect(relationSheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(relationSheet).toBeHidden();
  await family.getByRole('button', { name: 'Valg for relasjonen til Kari Nordby' }).click();
  await page.getByRole('menuitem', { name: 'Fjern relasjonen' }).click();
  const confirm = page.getByRole('alertdialog').or(page.getByRole('dialog', { name: /Fjerne/ }));
  await expect(confirm).toContainText('Fjerne relasjonen mellom Ella og Kari?');
  await confirm.getByRole('button', { name: 'Avbryt' }).click();
  // Who lives there, as faces under «Bor»; the rest behind «Vis husstand og adresser».
  const faces = side.getByRole('list', { name: 'Bor sammen med' });
  await expect(faces.getByRole('link')).toHaveCount(2);
  await expect(faces.getByRole('link', { name: 'Jakob', exact: true })).toBeVisible();
  await side.getByRole('button', { name: 'Vis husstand og adresser' }).click();
  await expect(side.getByRole('button', { name: 'Legg til adresse' })).toBeVisible();

  // Family is always followed, and there is no «Oversikt» any more.
  await expect(page.getByRole('button', { name: 'Følg' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Oversikt' })).toHaveCount(0);
});

test('a reminder shows while it is active, and is marked done', async ({ page }) => {
  await page.goto('/contacts/p-ella');
  await expect(page.getByRole('button', { name: /Kjøp skøyter · om 2 dager/ })).toBeVisible();
  await expect(page.getByText('Påmelding til skirenn')).toHaveCount(0);
  const done = page.waitForRequest(
    (r) => r.method() === 'PUT' && r.url().endsWith('/api/reminders/1')
  );
  await page.getByRole('button', { name: 'Marker «Kjøp skøyter» som gjort' }).click();
  expect((await done).postDataJSON()).toEqual({ is_completed: true });
});

test('acquaintance: Om with groups and contact info, contact buttons and «Følg»', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/contacts/p-marte');
  await expect(page.getByText('Forelder til Sofie i 3B, Lilleby skole')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ring' })).toHaveAttribute('href', 'tel:91234567');
  await expect(page.getByRole('link', { name: 'SMS' })).toHaveAttribute('href', 'sms:91234567');
  // Only Tidslinje: no tabs on a computer.
  await expect(page.getByRole('navigation', { name: 'Om Marte Haugen' })).toHaveCount(0);

  const side = page.getByRole('complementary', { name: 'Om Marte' });
  await expect(side).toContainText('Skole');
  await expect(side).toContainText('3B, Lilleby skole · Forelder');
  await expect(side).toContainText('Grupper');
  await expect(side).toContainText('Byåsen J2018 · Lagleder');
  await expect(side).toContainText('Møttes på foreldremøtet i 1. klasse');
  const info = side.getByRole('list', { name: 'Kontaktinfo' });
  await expect(info.getByRole('link', { name: 'facebook.com/marte.haugen' })).toHaveAttribute(
    'href',
    'https://www.facebook.com/marte.haugen'
  );
  await expect(info.getByRole('link', { name: 'marte@example.com' })).toHaveAttribute(
    'href',
    'mailto:marte@example.com'
  );
  // No nagging about a birthday nobody has entered.
  await expect(page.getByText('Bursdag', { exact: true }).filter({ visible: true })).toHaveCount(0);

  const followed = page.waitForRequest(
    (r) => r.method() === 'PUT' && r.url().endsWith('/api/contacts/p-marte')
  );
  await page.getByRole('button', { name: 'Følg' }).click();
  expect((await followed).postDataJSON()).toEqual({ is_favorite: true });
});

test('contact info: a pasted link is recognised, Enter saves it, and the guess can be changed', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/contacts/p-marte');
  const side = page.getByRole('complementary', { name: 'Om Marte' });
  const quick = side.getByRole('textbox', { name: 'Legg til kontaktinfo' });

  // The field is behind «+ Legg til kontaktinfo» (3696152)
  await side.getByRole('button', { name: 'Legg til kontaktinfo' }).click();
  await quick.fill('instagram.com/marte');
  await expect(side.getByRole('button', { name: 'Instagram' })).toBeVisible();
  let saved = page.waitForRequest(
    (r) => r.method() === 'POST' && r.url().endsWith('/api/contacts/p-marte/fields')
  );
  await quick.press('Enter');
  expect((await saved).postDataJSON()).toEqual({
    field_type_id: 5,
    value: 'https://instagram.com/marte'
  });
  // Saved, the field folds away again behind «+ Legg til kontaktinfo»
  await expect(quick).toBeHidden();
  const info = side.getByRole('list', { name: 'Kontaktinfo' });
  await expect(info.getByRole('link', { name: 'instagram.com/marte' })).toBeVisible();

  // A web site that is really her LinkedIn: the guess is changed before saving.
  await side.getByRole('button', { name: 'Legg til kontaktinfo' }).click();
  await quick.fill('haugen.no/cv');
  await side.getByRole('button', { name: 'Nettside' }).click();
  await page.getByRole('menuitemradio', { name: 'LinkedIn' }).click();
  saved = page.waitForRequest(
    (r) => r.method() === 'POST' && r.url().endsWith('/api/contacts/p-marte/fields')
  );
  await quick.press('Enter');
  expect((await saved).postDataJSON()).toEqual({ field_type_id: 6, value: 'https://haugen.no/cv' });

  // ⋯ on a field has «Slett», asked first (11 Dec 2026)
  await info
    .getByRole('button', { name: /^Flere valg for/ })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Slett' }).click();
  const removed = page.waitForRequest(
    (r) => r.method() === 'DELETE' && /\/api\/contacts\/p-marte\/fields\/\d+$/.test(r.url())
  );
  await page.getByRole('alertdialog').getByRole('button', { name: 'Slett' }).click();
  await removed;
});

test('family: Tidslinje and Bilder tabs, a photo shown large, and a post about them', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/contacts/p-ella');
  const tabs = page.getByRole('navigation', { name: 'Om Ella Nordby' });
  await expect(tabs.getByRole('link')).toHaveText([/^Tidslinje\s*48$/, /^Bilder\s*18$/]);
  await expect(page.locator('[data-post]')).toHaveCount(1);
  await expect(page.locator('[data-post="t-snow"]')).toContainText('Kari med Ella og Ola');
  // A person's timeline shows everything about them: no «Nære | Alle»
  await expect(page.getByRole('group', { name: 'Vis' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Innlegg', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Nytt innlegg' });
  // «Kari Nordby → Ella»: the post is about her
  await expect(sheet.getByText('Kari Nordby til Ella')).toBeVisible();
  const text = sheet.getByRole('textbox', { name: 'Hva har skjedd?' });
  await expect(text).toHaveAttribute('placeholder', /^Hva har skjedd med Ella\?/);
  await text.fill('Mistet den første tanna!');
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/api/posts'));
  await sheet.getByRole('button', { name: 'Del' }).click();
  expect((await sent).postDataJSON()).toMatchObject({
    body: 'Mistet den første tanna!',
    about_contact_uuid: 'p-ella'
  });
  await expect(page.locator('[data-post]').first()).toContainText('Mistet den første tanna!');

  await tabs.getByRole('link', { name: /Bilder/ }).click();
  await expect(page).toHaveURL(/\/contacts\/p-ella\?tab=photos$/);
  const photos = page.getByRole('main').getByRole('button', { name: /^Bilde \d+ av 18$/ });
  await expect(photos).toHaveCount(18);
  await photos.nth(2).click();
  const viewer = page.getByRole('dialog', { name: 'Bilder' });
  await expect(viewer.getByText('Bilde 3 av 18', { exact: true })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(viewer.getByText('Bilde 4 av 18', { exact: true })).toBeVisible();
});

test('the profile picture opens large, and another can be made the profile picture', async ({
  page
}) => {
  await page.goto('/contacts/p-ella');
  await page.getByRole('button', { name: 'Profilbildene til Ella Nordby' }).click();
  const viewer = page.getByRole('dialog', { name: 'Profilbilde' });
  await expect(viewer.getByText('Gjeldende profilbilde')).toBeVisible();
  await expect(viewer.getByText('Bilde 1 av 2', { exact: true })).toBeVisible();
  await expect(viewer.getByRole('button', { name: 'Last opp nytt' })).toBeVisible();
  await viewer.getByRole('button', { name: 'Neste' }).click();
  await expect(viewer.getByText('Bilde 2 av 2', { exact: true })).toBeVisible();
  const primary = page.waitForRequest(
    (r) => r.method() === 'PUT' && r.url().endsWith('/api/contacts/p-ella/photos/2/primary')
  );
  await viewer.getByRole('button', { name: 'Sett som profilbilde' }).click();
  await primary;
});

test('phone: Tidslinje, Om and Bilder as tabs, and Om holds the cards', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/contacts/p-marte');
  const tabs = page.getByRole('navigation', { name: 'Om Marte Haugen' });
  await expect(tabs.getByRole('link')).toHaveText([/^Tidslinje\s*4$/, 'Om']);
  await expect(page.getByRole('heading', { name: 'Om Marte' })).toHaveCount(0);
  await tabs.getByRole('link', { name: 'Om' }).click();
  await expect(page).toHaveURL(/\/contacts\/p-marte\?tab=about$/);
  await expect(page.getByRole('heading', { name: 'Om Marte' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Legg til kontaktinfo' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Familie' })).toBeVisible();
});

test('the list opens a person, and back returns to the list', async ({ page }) => {
  await page.goto('/contacts');
  await page.getByRole('link', { name: 'Ella Nordby' }).click();
  await expect(page).toHaveURL(/\/contacts\/p-ella$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Ella Nordby' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Personer' })).toBeVisible();
});

test('someone who is not there', async ({ page }) => {
  await page.goto('/contacts/nobody');
  await expect(page.getByRole('heading', { level: 1, name: 'Fant ikke personen' })).toBeVisible();
});

test('«Bor» without an address: the parents’ address one click away, and the children offered on theirs', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const home = {
    address_id: 7,
    street: 'Hofstadbakken 50',
    postal_code: '7194',
    city: 'Brandsfjord'
  };
  const child = {
    ...basicProfile({
      uuid: 'p-amalie',
      first_name: 'Amalie',
      last_name: 'Viken',
      birth_year: 2014
    }),
    family_homes: [
      { uuid: 'p-siv', first_name: 'Siv-Anita', type: 'parent', address: home },
      { uuid: 'p-kjetil', first_name: 'Kjetil', type: 'parent', address: home }
    ]
  };
  const parent = {
    ...basicProfile({
      uuid: 'p-siv',
      first_name: 'Siv-Anita',
      last_name: 'Viken',
      birth_year: 1980
    }),
    addresses: [
      {
        ...home,
        link_id: 70,
        street2: null,
        country: null,
        latitude: null,
        longitude: null,
        label: null,
        is_primary: true,
        moved_in_at: null,
        moved_out_at: null
      }
    ],
    family_homes: [
      { uuid: 'p-amalie', first_name: 'Amalie', type: 'child', address: null },
      { uuid: 'p-fredrik', first_name: 'Fredrik', type: 'child', address: null },
      { uuid: 'p-kjetil', first_name: 'Kjetil', type: 'spouse', address: home }
    ]
  };
  await page.route('**/api/contacts/p-amalie/profile', (route) => route.fulfill({ json: child }));
  await page.route('**/api/contacts/p-siv/profile', (route) => route.fulfill({ json: parent }));
  const linked: unknown[] = [];
  await page.route('**/api/addresses/link', (route) => {
    linked.push(route.request().postDataJSON());
    return route.fulfill({ status: 201, json: { message: 'Linked' } });
  });

  await page.goto('/contacts/p-amalie');
  const side = page.getByRole('complementary', { name: 'Om Amalie' });
  await expect(side).toContainText('Ingen adresse');
  await expect(side.getByRole('button', { name: 'Legg til adresse' })).toBeVisible();
  await side.getByRole('button', { name: /Samme adresse som Siv-Anita og Kjetil/ }).click();
  await expect(page.getByText('Amalie bor nå i Hofstadbakken 50, 7194 Brandsfjord')).toBeVisible();
  expect(linked).toEqual([{ contact_uuid: 'p-amalie', address_id: 7 }]);

  await page.goto('/contacts/p-siv');
  const about = page.getByRole('complementary', { name: 'Om Siv-Anita' });
  await expect(about).toContainText('Bor også her?');
  // Kjetil lives there already: only the children are offered.
  await expect(about.getByRole('button', { name: /bor også her/ })).toHaveCount(2);
  await about.getByRole('button', { name: 'Fredrik bor også her' }).click();
  await expect(page.getByText('Fredrik bor nå i Hofstadbakken 50, 7194 Brandsfjord')).toBeVisible();
  expect(linked.at(-1)).toEqual({ contact_uuid: 'p-fredrik', address_id: 7 });
});

test('the address sheet: two main homes, and the old one ended from today', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const stay = (link_id: number, street: string, postal_code: string, city: string) => ({
    link_id,
    address_id: link_id + 100,
    street,
    street2: null,
    postal_code,
    city,
    country: null,
    latitude: null,
    longitude: null,
    label: 'Home',
    is_primary: true,
    moved_in_at: null,
    moved_out_at: null
  });
  const elise = {
    ...basicProfile({
      uuid: 'p-elise',
      first_name: 'Elise',
      last_name: 'Tetlimo',
      birth_year: 1950
    }),
    addresses: [
      stay(12, 'Stadsbygd 2', '7105', 'Stadsbygd'),
      stay(11, 'Leksvik 1', '7120', 'Leksvik')
    ]
  };
  await page.route('**/api/contacts/p-elise/profile', (route) => route.fulfill({ json: elise }));
  const sent: unknown[] = [];
  await page.route('**/api/addresses/residents/*', (route) => {
    sent.push([route.request().url().split('/').at(-1), route.request().postDataJSON()]);
    return route.fulfill({ json: { message: 'Resident updated' } });
  });

  await page.goto('/contacts/p-elise');
  const about = page.getByRole('complementary', { name: 'Om Elise' });
  await about.getByRole('button', { name: 'Vis husstand og adresser' }).click();
  await about.getByRole('button', { name: /Leksvik 1/ }).click();

  const sheet = page.getByRole('dialog', { name: 'Adresser for Elise' });
  // Both are current; the first is the main home, the other can become it or be ended
  await expect(sheet.getByRole('button', { name: /Stadsbygd 2.*Hovedadresse/ })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Gjør til hovedadresse' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Flyttet herfra' }).click();
  await expect(sheet.getByLabel('Når flyttet Elise herfra?')).toHaveValue('2026-12-05');
  await sheet.getByRole('button', { name: 'Flyttet herfra' }).click();
  await expect(page.getByText('Elise flyttet fra Leksvik 1')).toBeVisible();
  expect(sent).toEqual([['11', { moved_out_at: '2026-12-05' }]]);
});
