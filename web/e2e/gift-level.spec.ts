// The eye by ⋯ on an occasion (secret.svelte.ts): «Uskarpt» the first time on a device,
// «Skjul gavene» leaves no gift, idea or price on the page at all (not even blurred), «Vis
// gavene» shows them, and the level is kept over a reload. With screenshots of each level at
// desktop and phone width (in the test's output folder).
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { fakeGifts } from './gifts.ts';

// The first visit to a page compiles it in a fresh Vite, which can take a while.
const FIRST = { timeout: 20_000 };
const GIFTS = ['Lego Minecraft Grotten', 'Strikkesett for barn', 'Kokebok: Norsk jul', 'Ullsokker'];

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
  await fakeGifts(page, [], { firstTime: true });
  // The browser's print draws the paper without a dialog.
  await page.addInitScript(() => {
    window.print = () => void window.dispatchEvent(new Event('beforeprint'));
  });
});

const eye = (page: Page) => page.getByRole('button', { name: /^Hvor mye av gavene som vises/ });

/** The eye's menu (a sheet on a phone): one of the three levels. */
async function choose(page: Page, level: 'Vis gavene' | 'Gjør uskarpt' | 'Skjul gavene') {
  await eye(page).click();
  await page.getByRole('menuitemradio', { name: new RegExp(`^${level}`) }).click();
}

const shot = (page: Page, name: string, fullPage = true) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage });

test('desktop: «Uskarpt» the first time, «Skjul» leaves nothing, «Vis» shows, kept on reload', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/events/e-jul26');
  await expect(page.getByRole('heading', { level: 1, name: 'Jul 2026' })).toBeVisible(FIRST);

  // «Uskarpt»: every recipient's gift is there, blurred, with «Vis» on it.
  await expect(eye(page)).toHaveAccessibleName(/uskarpt/);
  for (const name of GIFTS) await expect(page.locator('.veil', { hasText: name })).toHaveCount(1);
  const showAud = page.getByRole('button', { name: 'Skjult gave til Aud Nordby. Vis' });
  await expect(showAud).toBeVisible();
  await page.getByRole('button', { name: 'Åpne Jonas Berg' }).locator('.n').click();
  await expect(page.locator('.detail .veil', { hasText: 'Lego Minecraft Grotten' })).toHaveCount(1);
  await shot(page, 'level-blur-desktop');
  await eye(page).click();
  await shot(page, 'level-menu-desktop', false);
  await page.keyboard.press('Escape');

  // «Vis» on one shows that one only.
  await showAud.click();
  await expect(page.locator('.veil', { hasText: 'Kokebok: Norsk jul' })).toHaveCount(0);
  await expect(page.getByText('Kokebok: Norsk jul')).toBeVisible();
  await expect(page.locator('.veil', { hasText: 'Ullsokker' })).toHaveCount(1);

  // A reload: still «Uskarpt», and what was shown is blurred again.
  await page.reload();
  await expect(eye(page)).toHaveAccessibleName(/uskarpt/, FIRST);
  await expect(page.locator('.veil', { hasText: 'Kokebok: Norsk jul' })).toHaveCount(1);

  // «Skjul»: no gift, idea, count or price in the page at all, only «Skjult».
  await choose(page, 'Skjul gavene');
  await expect(eye(page)).toHaveAccessibleName(/skjult/);
  await page.getByRole('button', { name: 'Åpne Jonas Berg' }).click();
  for (const name of GIFTS) await expect(page.getByText(name)).toHaveCount(0);
  const main = page.locator('main');
  for (const text of ['1 idé:', 'idéer:', 'Ingen idé ennå', '399', '249'])
    await expect(main).not.toContainText(text);
  await expect(page.getByRole('button', { name: /Vis$/ })).toHaveCount(0);
  await shot(page, 'level-hide-desktop');

  // A new idea can still be written, and a toast says it is there without its name.
  const idea = page.getByRole('combobox', { name: 'Ny idé eller lenke' }).first();
  await idea.fill('Bok om fugler');
  await idea.press('Enter');
  await expect(page.getByText('Idéen til Jonas er lagt til')).toBeVisible();
  await expect(page.locator('main').getByText('Bok om fugler')).toHaveCount(0);

  // Kept over a reload.
  await page.reload();
  await expect(eye(page)).toHaveAccessibleName(/skjult/, FIRST);
  for (const name of GIFTS) await expect(page.getByText(name)).toHaveCount(0);

  // On paper the gifts are «Skjult gave».
  await page.getByRole('button', { name: 'Flere valg' }).click();
  await page.getByRole('menuitem', { name: 'Skriv ut' }).click();
  const paper = page.locator('.gift-print');
  await expect(paper).toContainText('Skjult gave');
  await expect(paper).not.toContainText('Lego Minecraft Grotten');
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

  // «Vis»: everything readable, and kept over a reload made right away.
  await choose(page, 'Vis gavene');
  await expect(eye(page)).toHaveAccessibleName(/vises/);
  for (const name of GIFTS) await expect(page.getByText(name).first()).toBeVisible();
  await expect(page.locator('.veil')).toHaveCount(0);
  await shot(page, 'level-show-desktop');
  await page.reload();
  await expect(eye(page)).toHaveAccessibleName(/vises/, FIRST);
  await expect(page.getByText('Kokebok: Norsk jul')).toBeVisible();
});

test('phone: the three levels in the row sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/gifts/events/e-jul26');
  await expect(eye(page)).toHaveAccessibleName(/uskarpt/, FIRST);
  await shot(page, 'level-blur-phone', false);
  // The name opens the row (the middle of it is the blurred gift's «Vis»).
  const row = page.getByRole('button', { name: 'Åpne Jonas Berg' }).locator('.n');
  const sheet = page.getByRole('dialog', { name: 'Jonas Berg' });
  await row.click();
  await expect(sheet.locator('.veil', { hasText: 'Lego Minecraft Grotten' })).toHaveCount(1);
  await shot(page, 'level-blur-phone-sheet', false);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await choose(page, 'Skjul gavene');
  await expect(eye(page)).toHaveAccessibleName(/skjult/);
  await shot(page, 'level-hide-phone', false);
  await row.click();
  await expect(sheet.getByText('Skjult. Velg «Vis gavene»')).toBeVisible();
  for (const name of GIFTS) await expect(page.getByText(name)).toHaveCount(0);
  await shot(page, 'level-hide-phone-sheet', false);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await choose(page, 'Vis gavene');
  await row.click();
  await expect(sheet.getByText('Lego Minecraft Grotten')).toBeVisible();
  await shot(page, 'level-show-phone-sheet', false);
});
