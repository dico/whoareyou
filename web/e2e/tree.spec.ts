// The family tree (draft 05) and editing people, with the faked Nordby family: pictures at
// phone and desktop width, adding a parent from a placeholder, from the panel and from the
// right-click menu, and editing a person on a phone. «Ferdig når» for phase 3.
import { test, expect } from './fixtures.ts';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

const JONAS = '/tree?person=p-jonas-n';
/** A card in the tree (not the person button in the toolbar). */
const node = (page: import('@playwright/test').Page, name: string) =>
  page
    .getByRole('group', { name: 'Slektstre' })
    .getByRole('button', { name: new RegExp(`^(Du |Midten )?${name}`) });

for (const theme of ['light', 'dark'] as const) {
  for (const [device, width, height] of [
    ['phone', 390, 844],
    ['desktop', 1440, 900]
  ] as const) {
    if (theme === 'dark' && device === 'phone') continue;
    test.describe(theme, () => {
      test.use({ theme });
      test(`tree at ${device} width`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.goto(JONAS);
        await node(page, 'Per Nordby').click();
        await expect(page.getByRole('complementary', { name: 'Valgt person' })).toContainText(
          'Forelder til Jonas · 42 år'
        );
        await expect(page).toHaveScreenshot(`tree-${device}-${theme}.png`);
      });
    });
  }
}

test('what each person is to the one in the middle', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(JONAS);
  await expect(node(page, 'Leif Nordby')).toContainText('Besteforelder · 77');
  await expect(node(page, 'Johan Nordby')).toContainText('Oldeforelder · † 2004');
  await expect(node(page, 'Hanne Lie')).toContainText('Onkel/Tante · 38');
  await expect(node(page, 'Mia Moe')).toContainText('Fetter/Kusine · 10');
  await expect(node(page, 'Kari Nordby')).toContainText('Partner til Ola');
  await expect(page.getByRole('button', { name: 'Auds foreldre' })).toBeVisible();
  // «Rediger» off: no placeholders.
  await page.getByRole('button', { name: 'Rediger', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Auds foreldre' })).toHaveCount(0);
});

test('views and generations are kept in the URL', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(JONAS);
  await page.getByRole('link', { name: 'Aner' }).click();
  await expect(page).toHaveURL(/view=ancestors/);
  await expect(node(page, 'Hanne Lie')).toHaveCount(0);
  await page.getByRole('button', { name: 'Færre generasjoner' }).click();
  await expect(page).toHaveURL(/up=2/);
  await expect(node(page, 'Johan Nordby')).toHaveCount(0);
});

test('up and down are set on their own in the box between − and +', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(JONAS);
  await page.getByRole('button', { name: '3 opp og ned' }).click();
  await page.getByRole('button', { name: 'Færre generasjoner ned' }).click();
  await page.getByRole('button', { name: 'Færre generasjoner ned' }).click();
  await expect(page).toHaveURL(/up=3&down=1/);
  await expect(page.getByRole('button', { name: '3 opp · 1 ned' })).toBeVisible();
});

for (const [device, width] of [
  ['phone', 390],
  ['desktop', 1440]
] as const) {
  test(`adds a parent from a placeholder (${device})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(JONAS);
    await page.getByRole('button', { name: 'Auds foreldre' }).click();

    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText('Legg til forelder');
    await sheet.getByRole('combobox', { name: 'Person', exact: true }).fill('Gunhild Berg');
    await sheet.getByRole('option', { name: 'Ny person: Gunhild Berg' }).click();

    const created = page.waitForRequest(
      (r) => r.method() === 'POST' && r.url().endsWith('/api/contacts')
    );
    const linked = page.waitForRequest(
      (r) => r.method() === 'POST' && r.url().endsWith('/api/relationships')
    );
    await sheet.getByRole('button', { name: 'Legg til', exact: true }).click();
    expect((await created).postDataJSON()).toMatchObject({
      first_name: 'Gunhild',
      last_name: 'Berg'
    });
    // «Gunhild is Aud's parent»: stored as (Aud, Gunhild, parent).
    expect((await linked).postDataJSON()).toMatchObject({
      contact_uuid: 'p-aud',
      type: 'parent'
    });
    await expect(node(page, 'Gunhild Berg')).toBeVisible();
    await expect(node(page, 'Gunhild Berg')).toContainText('Oldeforelder');
  });
}

test('adds a parent from the panel, choosing someone who is there', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/tree?person=p-marte&view=network');
  const panel = page.getByRole('complementary', { name: 'Valgt person' });
  await panel.getByRole('button', { name: 'Forelder' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('combobox', { name: 'Person', exact: true }).fill('randi');
  await sheet.getByRole('option', { name: /Randi Lie/ }).click();
  const linked = page.waitForRequest(
    (r) => r.method() === 'POST' && r.url().endsWith('/api/relationships')
  );
  await sheet.getByRole('button', { name: 'Legg til', exact: true }).click();
  expect((await linked).postDataJSON()).toEqual({
    contact_uuid: 'p-marte',
    related_contact_uuid: 'p-randi',
    type: 'parent'
  });
  await expect(panel).toContainText('Randi');
});

test('the mouse wheel zooms around the pointer, and the page does not scroll', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(JONAS);
  await expect(node(page, 'Per Nordby')).toBeVisible();
  const canvas = page.getByRole('group', { name: 'Slektstre' });
  const box = (await canvas.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  const view = () =>
    canvas.locator('.stage').evaluate((el) => {
      const m = new DOMMatrix(getComputedStyle(el).transform);
      return { scale: m.a, x: m.e, y: m.f };
    });
  // How far the page and everything around the tree has scrolled, and whether the last wheel
  // event was kept from scrolling it.
  const around = () =>
    page.evaluate(() => {
      let scrolled = window.scrollY;
      const tree = document.querySelector('[role="group"][aria-label="Slektstre"]');
      for (let el = tree; el; el = el.parentElement) scrolled += el.scrollTop;
      return { scrolled, prevented: (window as { wheelPrevented?: boolean }).wheelPrevented };
    });
  await page.evaluate(() =>
    window.addEventListener('wheel', (e) => {
      (window as { wheelPrevented?: boolean }).wheelPrevented = e.defaultPrevented;
    })
  );

  const at = { x: box.width / 3, y: box.height / 3 };
  await page.mouse.move(box.x + at.x, box.y + at.y);
  const before = await view();
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => (await view()).scale).toBeGreaterThan(before.scale);
  const after = await view();
  // The spot under the pointer stays under it
  expect((at.x - after.x) / after.scale).toBeCloseTo((at.x - before.x) / before.scale, 0);
  expect((at.y - after.y) / after.scale).toBeCloseTo((at.y - before.y) / before.scale, 0);
  expect(await around()).toEqual({ scrolled: 0, prevented: true });

  // Two fingers sideways on a trackpad move the drawing instead
  await page.mouse.wheel(40, 10);
  await expect.poll(async () => (await view()).x).toBeLessThan(after.x);
  expect((await view()).scale).toBe(after.scale);
  expect(await around()).toEqual({ scrolled: 0, prevented: true });

  // The buttons still zoom
  await page.getByRole('button', { name: 'Zoom ut' }).first().click();
  await expect.poll(async () => (await view()).scale).toBeLessThan(after.scale);
});

test('right-click opens the same actions', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(JONAS);
  await node(page, 'Line Nordby').click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'Line Nordby' });
  await expect(menu.getByRole('menuitem', { name: 'Sentrer på Line' })).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Sentrer på Line' }).click();
  await expect(page).toHaveURL(/person=p-line/);
  await expect(node(page, 'Line Nordby')).toContainText('Midten');
});

test('find someone, and filter out the dead', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(JONAS);
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Vis døde' }).click();
  await expect(node(page, 'Johan Nordby')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Filter/ })).toContainText('1');

  await page.getByRole('button', { name: 'Finn i treet' }).click();
  await page.getByRole('combobox', { name: 'Hvem leter du etter?' }).fill('osk');
  await page.getByRole('option', { name: /Oskar Moe/ }).click();
  await expect(page.getByRole('complementary', { name: 'Valgt person' })).toContainText(
    'Oskar Moe'
  );
});

test('find, open and edit a person on the phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/contacts');
  await page.getByRole('searchbox', { name: 'Søk på navn, gruppe, relasjon' }).fill('ella');
  // The search goes into the URL first; a click before that would be replaced by it.
  await expect(page).toHaveURL(/\?q=ella$/);
  await page.getByRole('link', { name: 'Ella Nordby' }).click();
  await expect(page).toHaveURL(/\/contacts\/p-ella$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Ella Nordby' })).toBeVisible();

  await page.getByRole('button', { name: 'Flere valg for Ella Nordby' }).click();
  // On a phone the ⋯ menu is a sheet.
  await page.getByRole('dialog').getByRole('button', { name: 'Rediger' }).click();
  const sheet = page.getByRole('dialog', { name: 'Rediger Ella Nordby' });
  await sheet.getByRole('textbox', { name: 'Kallenavn' }).fill('Ellemor');

  const saved = page.waitForRequest(
    (r) => r.method() === 'PUT' && r.url().endsWith('/api/contacts/p-ella')
  );
  await sheet.getByRole('button', { name: 'Lagre' }).click();
  expect((await saved).postDataJSON()).toMatchObject({ first_name: 'Ella', nickname: 'Ellemor' });
  await expect(page.getByText('Lagret')).toBeVisible();
  await expect(sheet).toBeHidden();
});
