// Kretser and Merkelapper under Innstillinger (admins), with v1's routes faked (./labels.ts):
// pictures at phone and desktop width; a circle made, changed and deleted, and the composer
// offering the same circles; labels given to people, moved to another label, renamed, made
// into a group and deleted; and a member seeing neither.
import { ME, test, expect } from './fixtures.ts';
import { fakeCirclesAndLabels } from './labels.ts';

const WIDTHS = [
  ['phone', 390],
  ['desktop', 1440]
] as const;

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

for (const [device, width] of WIDTHS) {
  test(`circles at ${device} width`, async ({ page }) => {
    await fakeCirclesAndLabels(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/v2/settings/circles');
    await expect(page.getByText('Kari, Ola · 4 innlegg')).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveScreenshot(`settings-circles-${device}-light.png`, { fullPage: true });
  });

  test(`labels at ${device} width`, async ({ page }) => {
    await fakeCirclesAndLabels(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/v2/settings/labels');
    await expect(page.getByRole('link', { name: /Julekort/ })).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveScreenshot(`settings-labels-${device}-light.png`, { fullPage: true });
  });

  test(`a label at ${device} width`, async ({ page }) => {
    await fakeCirclesAndLabels(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/v2/settings/labels?label=2');
    await expect(page.getByRole('link', { name: 'Mona Strand' })).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveScreenshot(`settings-label-${device}-light.png`, { fullPage: true });
  });
}

test('a circle is made, changed and deleted, and the composer offers the same', async ({
  page
}) => {
  const api = await fakeCirclesAndLabels(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/v2/settings/circles');

  await page.getByRole('button', { name: 'Ny krets' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ny krets' });
  await sheet.getByRole('textbox', { name: 'Navn' }).fill('Besteforeldre');
  // Ella does not log in, so she cannot be in a circle
  await expect(sheet.getByRole('switch', { name: /Ella Nordby/ })).toBeDisabled();
  await sheet.getByRole('switch', { name: 'Kari Nordby' }).check();
  await sheet.getByRole('switch', { name: 'Ola Nordby' }).check();
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet).toBeHidden();
  expect(api.sent).toContainEqual({
    method: 'POST',
    path: '/api/circles',
    body: { name: 'Besteforeldre', user_uuids: [ME.user.uuid, 'u-ola'] }
  });
  await expect(page.getByText('Kari, Ola · 0 innlegg')).toBeVisible();

  // A name that is taken
  await page.getByRole('button', { name: 'Ny krets' }).click();
  await sheet.getByRole('textbox', { name: 'Navn' }).fill('Foreldre');
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(sheet.getByText('Det finnes allerede en krets med dette navnet.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Avbryt' }).click();

  // Ola leaves Foreldre
  const parents = page.locator('.wrap', { hasText: 'Foreldre' }).filter({ hasText: '4 innlegg' });
  await parents.getByRole('button', { name: 'Rediger' }).click();
  const edit = page.getByRole('dialog', { name: 'Rediger krets' });
  await expect(edit.getByRole('switch', { name: 'Ola Nordby' })).toBeChecked();
  await edit.getByRole('switch', { name: 'Ola Nordby' }).uncheck();
  await edit.getByRole('button', { name: 'Lagre' }).click();
  await expect(page.getByText('Kari · 4 innlegg')).toBeVisible();

  // The composer offers the circles Kari is in
  await page.goto('/v2/?compose=post');
  const composer = page.getByRole('dialog', { name: 'Nytt innlegg' });
  await composer.getByRole('button', { name: 'Hvem ser innlegget: Alle' }).click();
  const audience = composer.getByRole('menu', { name: 'Hvem ser innlegget' });
  await expect(audience.getByRole('menuitemradio', { name: /^Besteforeldre/ })).toBeVisible();
  await expect(audience.getByRole('menuitemradio', { name: /^Foreldre/ })).toBeVisible();

  // Deleting: its posts become «Bare meg»
  await page.goto('/v2/settings/circles');
  await page
    .locator('.wrap', { hasText: 'Besteforeldre' })
    .getByRole('button', { name: 'Slett' })
    .click();
  const ask = page.getByRole('alertdialog', { name: 'Slett krets' });
  await expect(ask).toContainText('0 innlegg blir endret til «Bare meg»');
  await ask.getByRole('button', { name: 'Slett' }).click();
  await expect(page.getByText('Besteforeldre')).toBeHidden();
  expect(api.circles.map((c) => c.name)).toEqual(['Foreldre']);
});

test('labels: made, given to people, moved, renamed, made into a group and deleted', async ({
  page
}) => {
  // A long walk through five pages
  test.slow();
  const api = await fakeCirclesAndLabels(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/v2/settings/labels');
  const rows = page.getByRole('list', { name: 'Merkelapper' }).getByRole('link');
  await expect(rows).toHaveText([
    /Fotball\s*1 person\s*Interesse/,
    /Julekort\s*3 personer/,
    /Naboer\s*2 personer/
  ]);

  // A new label opens empty; someone is added and taken off again
  await page.getByRole('button', { name: 'Ny merkelapp' }).click();
  const sheet = page.getByRole('dialog', { name: 'Ny merkelapp' });
  await sheet.getByRole('textbox', { name: 'Navn' }).fill('Klassen');
  await sheet.getByRole('radio', { name: 'Grønn' }).check();
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  await expect(page).toHaveURL(/\/v2\/settings\/labels\?label=4$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Klassen' })).toBeVisible();
  await expect(page.getByText('Ingen kontakter med denne merkelappen')).toBeVisible();
  await page.getByRole('combobox', { name: 'Legg til person' }).fill('marte');
  await page.getByRole('option', { name: /Marte Haugen/ }).click();
  await expect(page.getByRole('link', { name: 'Marte Haugen' })).toBeVisible();
  await page.getByRole('button', { name: 'Fjern Marte Haugen fra merkelappen' }).click();
  await expect(page.getByRole('link', { name: 'Marte Haugen' })).toBeHidden();
  expect(api.sent.slice(0, 3)).toEqual([
    { method: 'POST', path: '/api/labels', body: { name: 'Klassen', color: '#34C759' } },
    { method: 'POST', path: '/api/labels/4/contacts', body: { contact_uuid: 'p-marte' } },
    {
      method: 'POST',
      path: '/api/labels/4/contacts/batch-remove',
      body: { contact_uuids: ['p-marte'] }
    }
  ]);

  // Move two from Julekort to Naboer; Mona stays
  await page.goto('/v2/settings/labels?label=2');
  await page.getByRole('button', { name: 'Flere valg' }).click();
  await page.getByRole('menuitem', { name: 'Flytt eller kopier' }).click();
  const move = page.getByRole('dialog', { name: 'Flytt eller kopier fra Julekort' });
  await move.getByRole('combobox', { name: 'Til merkelapp' }).selectOption({ label: 'Naboer' });
  await expect(
    move.getByRole('group', { name: 'Hva skal skje' }).getByRole('button', { name: 'Flytt' })
  ).toHaveAttribute('aria-pressed', 'true');
  await move.getByRole('switch', { name: 'Mona Strand' }).uncheck();
  await move.locator('footer').getByRole('button', { name: 'Flytt' }).click();
  await expect(move).toBeHidden();
  await expect(page.getByText('2 flyttet til Naboer')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Mona Strand' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Leif Nordby' })).toBeHidden();
  expect(api.labels.find((l) => l.name === 'Naboer')?.people).toEqual([
    'p-marte',
    'p-sofie',
    'p-leif',
    'p-marit'
  ]);

  // Rename and recolour Naboer, then make it a group (and drop the label)
  await page.goto('/v2/settings/labels?label=1');
  await page.getByRole('button', { name: 'Rediger' }).click();
  const edit = page.getByRole('dialog', { name: 'Endre merkelapp' });
  await expect(edit.getByRole('radio', { name: 'Grønn' })).toBeChecked();
  await edit.getByRole('textbox', { name: 'Navn' }).fill('Nabolaget');
  await edit.getByRole('radio', { name: 'Turkis' }).check();
  await edit.getByRole('button', { name: 'Lagre' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Nabolaget' })).toBeVisible();
  expect(api.sent).toContainEqual({
    method: 'PUT',
    path: '/api/labels/1',
    body: { name: 'Nabolaget', color: '#5AC8FA' }
  });

  await page.getByRole('button', { name: 'Flere valg' }).click();
  await page.getByRole('menuitem', { name: 'Konverter til gruppe' }).click();
  const group = page.getByRole('dialog', { name: 'Konverter til gruppe' });
  await group.getByRole('combobox', { name: 'Gruppetype' }).selectOption({ label: 'Klubb' });
  await group.getByRole('switch', { name: 'Slett merkelapp etter konvertering' }).check();
  await group.locator('footer').getByRole('button', { name: 'Konverter til gruppe' }).click();
  await expect(page).toHaveURL(/\/v2\/groups\/g-new$/);
  expect(api.sent).toContainEqual({
    method: 'POST',
    path: '/api/companies/import-from-label',
    body: { label_id: 1, type: 'club', delete_label: true }
  });

  // Deleting a label leaves the people
  await page.goto('/v2/settings/labels?label=3');
  await page.getByRole('button', { name: 'Flere valg' }).click();
  await page.getByRole('menuitem', { name: 'Slett' }).click();
  const ask = page.getByRole('alertdialog', { name: 'Slette merkelappen?' });
  await expect(ask).toContainText('Kontakter slettes ikke.');
  await ask.getByRole('button', { name: 'Slett' }).click();
  await expect(page).toHaveURL(/\/v2\/settings\/labels$/);
  await expect(page.getByRole('link', { name: /Fotball/ })).toBeHidden();
});

test('a member sees neither circles nor labels to change', async ({ page }) => {
  await fakeCirclesAndLabels(page);
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ json: { user: { ...ME.user, role: 'member' } } })
  );
  await page.goto('/v2/settings/circles');
  await expect(page.getByText('Kretser endres av de som styrer familien')).toBeVisible();
  await page.goto('/v2/settings/labels');
  await expect(page.getByText('Merkelapper endres av de som styrer familien')).toBeVisible();
});
