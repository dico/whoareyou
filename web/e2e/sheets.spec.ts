// Sheets never scroll sideways, and fields never lie on top of each other: fields side by
// side share the row and stack when it is narrow (FieldRow). Each sheet is opened at phone
// width and on a desktop, where a sheet is 440 px wide.
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { fakeGifts } from './gifts.ts';

const FIRST = { timeout: 20_000 };

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
  await fakeGifts(page, []);
});

/** Opens a sheet from the person page's ⋯ menu. */
const fromPersonMenu = (item: string) => async (page: Page) => {
  await page.goto('/v2/contacts/p-marte');
  await page.getByRole('button', { name: 'Flere valg for Marte Haugen' }).click(FIRST);
  await page
    .getByRole('menuitem', { name: item })
    .or(page.getByRole('dialog').getByRole('button', { name: item, exact: true }))
    .click();
};

/** Opens a sheet with a button on a page. */
const fromButton = (path: string, button: string) => async (page: Page) => {
  await page.goto(path);
  await page.getByRole('button', { name: button }).first().click(FIRST);
};

const SHEETS: [string, (page: Page) => Promise<void>][] = [
  ['person', fromPersonMenu('Rediger')],
  ['contact field', fromPersonMenu('Legg til telefon, e-post …')],
  ['address', fromPersonMenu('Legg til adresse')],
  ['relation', fromPersonMenu('Legg til relasjon')],
  ['post', fromPersonMenu('Nytt innlegg')],
  ['life event', fromPersonMenu('Legg til livshendelse')],
  ['reminder', fromPersonMenu('Legg til påminnelse')],
  ['labels', fromPersonMenu('Merkelapper')],
  ['gift', (page) => page.goto('/v2/gifts/events/e-jul26?add=gift').then(() => undefined)],
  ['occasion', fromButton('/v2/gifts/events', 'Ny anledning')],
  ['wish', fromButton('/v2/gifts/wishlists', 'Legg til ønske for Ola Nordby')],
  ['wishlist link', fromButton('/v2/gifts/wishlists', 'Del')],
  ['product', fromButton('/v2/gifts/products', 'Nytt produkt')]
];

/** What is wrong in the open sheet: anything that scrolls sideways, and fields that overlap. */
async function problems(page: Page) {
  const sheet = page.getByRole('dialog').last();
  await expect(sheet).toBeVisible();
  return sheet.evaluate((d) => {
    const found: string[] = [];
    for (const e of d.querySelectorAll<HTMLElement>('*')) {
      const x = getComputedStyle(e).overflowX;
      if ((x === 'auto' || x === 'scroll') && e.scrollWidth > e.clientWidth + 1) {
        found.push(`scrolls sideways: ${e.className}`);
      }
    }
    const box = d.getBoundingClientRect();
    const fields = [...d.querySelectorAll<HTMLElement>('.field')];
    for (const [i, a] of fields.entries()) {
      const r = a.getBoundingClientRect();
      const name = a.querySelector('label')?.textContent?.trim() ?? '?';
      if (r.right > box.right + 1) found.push(`${name} goes past the edge`);
      for (const b of fields.slice(i + 1)) {
        const s = b.getBoundingClientRect();
        if (
          r.left < s.right - 1 &&
          s.left < r.right - 1 &&
          r.top < s.bottom - 1 &&
          s.top < r.bottom - 1
        ) {
          found.push(`${name} overlaps ${b.querySelector('label')?.textContent?.trim() ?? '?'}`);
        }
      }
    }
    return found;
  });
}

for (const [device, width, height] of [
  ['phone', 390, 844],
  ['desktop', 1280, 900]
] as const) {
  test.describe(device, () => {
    for (const [name, open] of SHEETS) {
      test(`the ${name} sheet fits`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await open(page);
        expect(await problems(page)).toEqual([]);
      });
    }

    test('«Rediger person»: the name side by side, the birthday on one line', async ({ page }) => {
      await page.setViewportSize({ width, height });
      await fromPersonMenu('Rediger')(page);
      const sheet = page.getByRole('dialog').last();
      // The sheet slides in, so measure until it is still.
      const y = async (label: string, exact = false) =>
        (await sheet.getByLabel(label, { exact }).boundingBox())?.y ?? 0;
      const gap = async () => (await y('Etternavn')) - (await y('Fornavn'));
      // At phone width the names stack; on a desktop they share a line. The birthday's day,
      // month and year share a line on both.
      if (device === 'phone') await expect.poll(gap).toBeGreaterThan(20);
      else await expect.poll(async () => Math.abs(await gap())).toBeLessThan(1);
      await expect
        .poll(async () => Math.abs((await y('År', true)) - (await y('Dag'))))
        .toBeLessThan(1);
      await expect(page).toHaveScreenshot(`sheet-person-${device}-light.png`);
    });
  });
}
