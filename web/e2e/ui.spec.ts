// The style guide in pictures (plan §4.6): each section, and the frame around it, at phone,
// tablet and desktop width, light and dark. A changed component shows up as a changed PNG.
import { test, expect } from './fixtures.ts';

const WIDTHS = { phone: 390, tablet: 900, desktop: 1440 } as const;

// The phone's bottom bar has Gaver in November and December (nav.ts): the pictures show the
// rest of the year.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-06-15T12:00:00+02:00'));
});
const SECTIONS = [
  'colours',
  'buttons',
  'people',
  'cards',
  'choices',
  'states',
  'forms',
  'canvas',
  'map',
  'tiles',
  'overlays',
  'photos',
  'table'
];

for (const theme of ['light', 'dark'] as const) {
  test.describe(`${theme}`, () => {
    test.use({ theme });

    for (const [device, width] of Object.entries(WIDTHS)) {
      test(`frame at ${device} width`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto('/v2/_ui');
        await expect(page.getByRole('heading', { name: 'Stilguide' })).toBeVisible();
        await expect(page).toHaveScreenshot(`frame-${device}-${theme}.png`);
      });
    }

    for (const device of ['phone', 'desktop'] as const) {
      test(`sections at ${device} width`, async ({ page }) => {
        await page.setViewportSize({ width: WIDTHS[device], height: 900 });
        await page.goto('/v2/_ui');
        for (const section of SECTIONS) {
          const element = page.locator(`[data-section="${section}"]`);
          await element.scrollIntoViewIfNeeded();
          await expect(element).toHaveScreenshot(`${section}-${device}-${theme}.png`);
        }
      });
    }
  });
}

test.describe('open overlays', () => {
  test('sheet on a phone and on a desktop', async ({ page }) => {
    for (const [device, width] of [
      ['phone', 390],
      ['desktop', 1440]
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/v2/_ui');
      await page.getByRole('button', { name: 'Åpne ark' }).click();
      const sheet = page.getByRole('dialog', { name: 'Rediger Kari' });
      await expect(sheet).toBeVisible();
      await expect(page).toHaveScreenshot(`sheet-${device}-light.png`);
    }
  });

  test('add sheet from the + on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto('/v2/_ui');
    await page
      .getByRole('navigation', { name: 'Hovedmeny' })
      .getByRole('button', { name: 'Legg til' })
      .click();
    await expect(page.getByRole('dialog', { name: 'Legg til' })).toBeVisible();
    await expect(page).toHaveScreenshot('add-phone-light.png');
  });

  test('the list of a select on a desktop looks like a menu', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/v2/_ui');
    const select = page.getByRole('combobox', { name: 'Relasjon' });
    await select.scrollIntoViewIfNeeded();
    await select.click();
    await expect(page.getByRole('option', { name: 'Søsken' })).toBeVisible();
    await expect(page).toHaveScreenshot('select-desktop-light.png');
    await page.keyboard.press('Escape');
  });

  test('menu and search on a desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/v2/_ui');
    await page.getByRole('button', { name: 'Meny' }).click();
    await expect(page.getByRole('menu', { name: 'Valg for Jonas' })).toBeVisible();
    await expect(page).toHaveScreenshot('menu-desktop-light.png');
    await page.keyboard.press('Escape');

    await page.keyboard.press('Control+k');
    await page
      .getByRole('combobox', { name: 'Søk etter personer, grupper og innlegg' })
      .fill('jon');
    await expect(page.getByRole('option', { name: /Jonatan Lien/ })).toBeVisible();
    await expect(page).toHaveScreenshot('search-desktop-light.png');
  });
});
