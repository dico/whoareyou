// What you can do with a post once it is shared (fake API, Saturday 5 December 2026):
// comments in place, «Endre» in the composer, «Flytt», who sees it, turning a photo and
// tagging someone in it, a
// «?post=» link from a notification or search, files dropped on the timeline, and «Vis mer»
// on a long text.
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { storeOf } from './posts.ts';

const NOW = new Date('2026-12-05T12:00:00+01:00');

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width: 1440, height: 1000 });
});

const store = (page: Page) => {
  const s = storeOf(page);
  if (!s) throw new Error('no fake store');
  return s;
};

async function openMenu(page: Page, uuid: string) {
  await page
    .locator(`[data-post="${uuid}"]`)
    .getByRole('button', { name: 'Valg for innlegget' })
    .click();
  return page.getByRole('menu', { name: 'Valg for innlegget' });
}

test('comments open in place: read, write with Enter, and remove your own', async ({ page }) => {
  await page.goto('/');
  const card = page.locator('[data-post="t-snow"]');
  await card.getByRole('button', { name: '1 kommentar' }).click();
  const comments = card.getByRole('region', { name: 'Kommentarer' });
  await expect(comments).toContainText('Vinduet var min idé, bare så det er sagt.');
  await expect(comments.getByRole('link', { name: 'Ola' })).toHaveAttribute(
    'href',
    '/contacts/p-ola'
  );
  // Someone else's comment cannot be removed by a member
  await expect(comments.getByRole('button', { name: /Slett kommentaren/ })).toHaveCount(0);

  const field = comments.getByRole('textbox', { name: 'Skriv en kommentar' });
  await expect(field).toBeFocused();
  await field.fill('Neste gang bygger vi to!');
  await field.press('Enter');
  await expect(comments).toContainText('Neste gang bygger vi to!');
  await expect(field).toHaveValue('');
  await expect(card.getByRole('button', { name: '2 kommentarer' })).toBeVisible();

  await comments.getByRole('button', { name: 'Slett kommentaren fra Kari' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Slett' }).click();
  await expect(comments).not.toContainText('Neste gang bygger vi to!');
  await expect(card.getByRole('button', { name: '1 kommentar' })).toBeVisible();
});

test('«Endre» fills the composer and saves only what changed', async ({ page }) => {
  await page.goto('/');
  const menu = await openMenu(page, 't-snow');
  await expect(menu.getByRole('menuitem', { name: /Åpne i den gamle/ })).toHaveCount(0);
  await menu.getByRole('menuitem', { name: 'Endre' }).click();

  const sheet = page.getByRole('dialog', { name: 'Endre innlegget' });
  const text = sheet.getByRole('textbox', { name: 'Hva har skjedd?' });
  await expect(text).toHaveValue(/@Ola insisterte på at hulen måtte ha vindu\.$/);
  await expect(sheet.getByRole('textbox', { name: /Sted/ })).toHaveValue('Hytta, Oppdal');
  await expect(sheet.getByRole('list', { name: '5 valgt' })).toBeVisible();
  await expect(sheet.getByRole('group', { name: 'Personer i innlegget' })).toContainText(
    'Ella Nordby'
  );

  await text.press('End');
  await text.pressSequentially(' Med pipe!');
  // A photo out, saved when «Lagre» is pressed
  await sheet.getByRole('button', { name: 'Fjern snow-1.jpg' }).click();
  await expect(sheet.getByRole('list', { name: '4 valgt' })).toBeVisible();
  const saved = page.waitForRequest(
    (r) => r.method() === 'PUT' && r.url().endsWith('/api/posts/t-snow')
  );
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  expect((await saved).postDataJSON()).toEqual({
    body: 'Første ordentlige snøen i år! Ella bygde snøhule hele ettermiddagen, og @[p-ola:Ola] insisterte på at hulen måtte ha vindu. Med pipe!'
  });
  await expect(sheet).toBeHidden();
  await expect(page.getByText('Innlegget er endret')).toBeVisible();
  expect(store(page).removedMedia).toEqual([401]);
  await expect(page.locator('[data-post="t-snow"]')).toContainText('Med pipe!');
});

test('«Endre» asks before throwing changes away', async ({ page }) => {
  await page.goto('/');
  await (await openMenu(page, 't-dinner')).getByRole('menuitem', { name: 'Endre' }).click();
  const sheet = page.getByRole('dialog', { name: 'Endre innlegget' });
  // Nothing changed: closes without asking
  await sheet.getByRole('button', { name: 'Lukk' }).click();
  await expect(sheet).toBeHidden();

  await (await openMenu(page, 't-dinner')).getByRole('menuitem', { name: 'Endre' }).click();
  await sheet.getByRole('textbox', { name: 'Hva har skjedd?' }).fill('Ny tekst');
  await sheet.getByRole('button', { name: 'Lukk' }).click();
  await expect(page.getByRole('alertdialog', { name: 'Forkaste endringene?' })).toBeVisible();
});

test('who sees it changes at once from ⋯, with «Angre»', async ({ page }) => {
  await page.goto('/');
  const menu = await openMenu(page, 't-snow');
  await expect(menu.getByRole('menuitemradio', { name: /^Alle/ })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  await menu.getByRole('menuitemradio', { name: /^Foreldre/ }).click();
  await expect(page.getByText('Nå ser Foreldre innlegget')).toBeVisible();
  expect(store(page).changes).toEqual([
    { uuid: 't-snow', body: { visibility: 'circle', circle_uuid: 'c-parents' } }
  ]);
  await page.getByRole('button', { name: 'Angre' }).click();
  await expect.poll(() => store(page).changes.length).toBe(2);
  expect(store(page).changes[1]).toEqual({ uuid: 't-snow', body: { visibility: 'shared' } });
});

test('«Flytt» to a person, and back to the timeline', async ({ page }) => {
  await page.goto('/');
  await (await openMenu(page, 't-snow')).getByRole('menuitem', { name: 'Til en person …' }).click();
  const sheet = page.getByRole('dialog', { name: 'Flytt til en person' });
  await sheet.getByRole('combobox', { name: 'Person' }).fill('leif');
  await page.getByRole('option', { name: /Leif Nordby/ }).click();
  await sheet.getByRole('button', { name: 'Flytt' }).click();
  await expect(page.getByText('Flyttet til Leif Nordby')).toBeVisible();
  expect(store(page).changes).toEqual([{ uuid: 't-snow', body: { about_contact_uuid: 'p-leif' } }]);
  // The sheet closes first (slow under load): a click while it closes doesn't reach the menu
  await expect(sheet).toBeHidden();

  // Now about Leif: «Til tidslinjen» is offered. Under load the sheet hands focus back to
  // t-snow's ⋯ late, which can close a menu opened just before: open it again then.
  const menu = page.getByRole('menu', { name: 'Valg for innlegget' });
  await expect(async () => {
    if (!(await menu.isVisible())) await openMenu(page, 't-dinner');
    await expect(menu.getByRole('menuitem', { name: 'Til tidslinjen' })).toBeVisible({
      timeout: 2000
    });
  }).toPass({ timeout: 20000 });
  await menu.getByRole('menuitem', { name: 'Til tidslinjen' }).click();
  await expect(page.getByText('Flyttet til tidslinjen')).toBeVisible();
  expect(store(page).changes[1]).toEqual({
    uuid: 't-dinner',
    body: { about_contact_uuid: null, company_uuid: null }
  });
});

test('a photo is turned in the viewer', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-post="t-snow"]').getByRole('button', { name: 'Bilde 1 av 5' }).click();
  const viewer = page.getByRole('dialog', { name: 'Bilder' });
  await viewer.getByRole('button', { name: 'Roter' }).click();
  await expect.poll(() => store(page).rotated).toEqual([400]);
});

test('someone is tagged in a photo with a box, and the tag is removed again', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-post="t-snow"]').getByRole('button', { name: 'Bilde 1 av 5' }).click();
  const viewer = page.getByRole('dialog', { name: 'Bilder' });
  await viewer.getByRole('button', { name: 'Tagg', exact: true }).click();
  const photo = await viewer.locator('.slide.current img').boundingBox();
  if (!photo) throw new Error('no photo');
  await page.mouse.move(photo.x + photo.width * 0.2, photo.y + photo.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(photo.x + photo.width * 0.4, photo.y + photo.height * 0.6, { steps: 4 });
  await page.mouse.up();
  await viewer.getByRole('combobox', { name: 'Hvem eller hva er dette?' }).fill('ola');
  const sent = page.waitForRequest(
    (r) => r.method() === 'POST' && r.url().endsWith('/api/photo-tags')
  );
  await page.getByRole('option', { name: /Ola Nordby/ }).click();
  expect((await sent).postDataJSON()).toMatchObject({ media: 400, contact_uuid: 'p-ola' });
  await viewer.getByRole('button', { name: 'Ferdig' }).click();

  const tag = viewer.getByRole('button', { name: 'Ola Nordby' });
  await tag.click();
  await viewer.getByRole('button', { name: 'Fjern taggen' }).click();
  await expect(tag).toHaveCount(0);
  expect(store(page).tags).toEqual([]);
});

test('a photo in a post shown in a sheet opens on top of it, and the sheet comes back', async ({
  page
}) => {
  await page.goto('/memories');
  await page.getByRole('button', { name: 'Åpne innlegget' }).first().click();
  const sheet = page.getByRole('dialog', { name: /For 4 år siden/ });
  await sheet.getByRole('button', { name: /^Bilde 1 av/ }).click();
  const viewer = page.getByRole('dialog', { name: 'Bilder' });
  await expect(viewer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(sheet).toBeVisible();
});

test('«?post=» shows a post far down first, marked, with its comments', async ({ page }) => {
  await page.goto('/?post=g-trip');
  const first = page.locator('[data-post]').first();
  await expect(first).toHaveAttribute('data-post', 'g-trip');
  await expect(first).toHaveClass(/focused/);
  await expect(first.getByRole('region', { name: 'Kommentarer' })).toContainText(
    'Frosken fikk bli igjen i skogen'
  );
  // Its own comment can be removed
  await expect(first.getByRole('button', { name: 'Slett kommentaren fra Kari' })).toBeVisible();
});

test('«?post=» marks a post that is in the list where it is', async ({ page }) => {
  await page.goto('/?post=t-dinner');
  const card = page.locator('[data-post="t-dinner"]');
  await expect(card).toHaveClass(/focused/);
  await expect(page.locator('[data-post]').first()).toHaveAttribute('data-post', 't-snow');
});

test('files dropped on the timeline open the composer with them', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-post="t-snow"]')).toBeVisible();
  const transfer = await page.evaluateHandle(() => {
    const dt = new DataTransfer();
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"><rect width="4" height="3" fill="#9cc3e6"/></svg>';
    dt.items.add(new File([svg], 'is.svg', { type: 'image/svg+xml' }));
    return dt;
  });
  const feed = page.getByRole('feed');
  await feed.dispatchEvent('dragover', { dataTransfer: transfer });
  await expect(page.getByText('Slipp filene for å lage et innlegg')).toBeVisible();
  await feed.dispatchEvent('drop', { dataTransfer: transfer });
  const sheet = page.getByRole('dialog', { name: 'Nytt innlegg' });
  await expect(sheet.getByRole('list', { name: '1 valgt' })).toBeVisible();
});

test('a long text stops at seven lines with «Vis mer», on Hjem and on a person page', async ({
  page
}) => {
  const days = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag'];
  const body = [
    '@[p-ola:Ola] og Ella bygde snøhule hele uka:',
    ...days.map((day) => `På ${day} gravde de videre, og hulen ble litt større.`),
    'Og så raste taket.'
  ].join('\n');
  store(page).changes.push({ uuid: 't-snow', body: { body } });

  for (const [width, path] of [
    [1440, '/'],
    [390, '/contacts/p-ella']
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(path);
    const card = page.locator('[data-post="t-snow"]');
    const text = card.locator('#text-t-snow');
    const more = card.getByRole('button', { name: 'Vis mer' });
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    // The mention is still a link in the shortened text; the end is hidden
    await expect(text.getByRole('link', { name: 'Ola' })).toHaveAttribute(
      'href',
      '/contacts/p-ola'
    );
    const short = await text.evaluate((el) => el.clientHeight);
    expect(await text.evaluate((el) => el.scrollHeight)).toBeGreaterThan(short);

    await more.click();
    const less = card.getByRole('button', { name: 'Vis mindre' });
    await expect(less).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(() => text.evaluate((el) => el.clientHeight)).toBeGreaterThan(short);
    await less.click();
    await expect(more).toBeVisible();
  }

  // A short text has no button
  await page.goto('/');
  await expect(page.locator('[data-post="t-dinner"]')).toBeVisible();
  await expect(page.getByRole('feed').getByRole('button', { name: 'Vis mer' })).toHaveCount(1);
});
