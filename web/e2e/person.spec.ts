// A person's page (drafts 02 and 02b) with faked profiles: a child in the family and an
// acquaintance, at phone and desktop width, and the page for someone who is not there.
import { test, expect } from './fixtures.ts';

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
      await page.goto(`/v2/contacts/${uuid}`);
      await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
      await expect(page).toHaveScreenshot(`person-${who}-${device}-light.png`, {
        fullPage: true
      });
    });
  }
}

test('family: what they are to you, the family card and the timeline', async ({ page }) => {
  await page.goto('/v2/contacts/p-ella');
  await expect(page.getByText('Barn · 8 år · Trondheim')).toBeVisible();
  await expect(page.getByText('Fyller 9 om 118 dager')).toBeVisible();
  const family = page.getByRole('list', { name: 'Familie' });
  await expect(family.getByRole('link', { name: /Kari Nordby/ })).toBeVisible();
  await expect(family).toContainText('Besteforeldre');
  await expect(family).toContainText('Leif, Aud og Marit');
  await expect(page.getByRole('heading', { name: 'Siste fra tidslinjen' })).toBeVisible();
  // Family is always followed, and there is nothing to explain.
  await expect(page.getByRole('button', { name: 'Følg' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Slik kjenner dere hverandre' })).toHaveCount(0);
});

test('acquaintance: how you know each other, contact buttons and «Følg»', async ({ page }) => {
  await page.goto('/v2/contacts/p-marte');
  await expect(page.getByText('Forelder til Sofie · 3B, Lilleby skole')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Slik kjenner dere hverandre' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ring' })).toHaveAttribute('href', 'tel:91234567');
  await expect(page.getByRole('link', { name: 'SMS' })).toHaveAttribute('href', 'sms:91234567');
  // No nagging about a birthday nobody has entered.
  // (The edit sheet has a «Bursdag» field, but it is closed.)
  await expect(page.getByText('Bursdag', { exact: true }).filter({ visible: true })).toHaveCount(0);

  const followed = page.waitForRequest(
    (r) => r.method() === 'PUT' && r.url().endsWith('/api/contacts/p-marte')
  );
  await page.getByRole('button', { name: 'Følg' }).click();
  expect((await followed).postDataJSON()).toEqual({ is_favorite: true });
});

test('family: Tidslinje and Bilder tabs, and a post about them', async ({ page }) => {
  await page.goto('/v2/contacts/p-ella');
  const tabs = page.getByRole('navigation', { name: 'Om Ella Nordby' });
  await expect(tabs.getByRole('link')).toHaveText([
    'Oversikt',
    /^Tidslinje\s*48$/,
    /^Bilder\s*18$/
  ]);

  await tabs.getByRole('link', { name: /Tidslinje/ }).click();
  await expect(page).toHaveURL(/\/v2\/contacts\/p-ella\?tab=timeline$/);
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
  await expect(page.getByRole('list').getByRole('img')).toHaveCount(18);
});

test('acquaintance: no Bilder tab when there are no photos', async ({ page }) => {
  await page.goto('/v2/contacts/p-marte');
  const tabs = page.getByRole('navigation', { name: 'Om Marte Haugen' });
  await expect(tabs.getByRole('link')).toHaveText(['Oversikt', /^Tidslinje\s*4$/]);
});

test('the list opens a person, and back returns to the list', async ({ page }) => {
  await page.goto('/v2/contacts');
  await page.getByRole('link', { name: 'Ella Nordby' }).click();
  await expect(page).toHaveURL(/\/v2\/contacts\/p-ella$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Ella Nordby' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1, name: 'Personer' })).toBeVisible();
});

test('someone who is not there', async ({ page }) => {
  await page.goto('/v2/contacts/nobody');
  await expect(page.getByRole('heading', { level: 1, name: 'Fant ikke personen' })).toBeVisible();
});
