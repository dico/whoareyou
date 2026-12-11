// The eye by ⋯ on an occasion (secret.svelte.ts; the owner's spec, 10 Dec 2026): «Vis» the first
// time, where only the household's gifts are blurred; the eye goes round Vis → Uskarpt → Skjul;
// «Uskarpt» blurs every recipient, «Skjul» leaves no gift, idea or price on the page at all (not
// even blurred) and takes the household's own rows away, and the level is kept over a reload.
// The three levels are in ⋯ too. With screenshots of each level at desktop and phone width (in
// the test's output folder).
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { fakeGifts, PLANNING } from './gifts.ts';

// The first visit to a page compiles it in a fresh Vite, which can take a while.
const FIRST = { timeout: 20_000 };
const GIFTS = ['Lego Minecraft Grotten', 'Strikkesett for barn', 'Kokebok: Norsk jul', 'Ullsokker'];

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
  await fakeGifts(page);
  // The browser's print draws the paper without a dialog.
  await page.addInitScript(() => {
    window.print = () => void window.dispatchEvent(new Event('beforeprint'));
  });
});

/** The eye: its name says what a press does, its title the level now. */
const eye = (page: Page) =>
  page.getByRole('button', {
    name: /^(Vis gavene \(bare|Gjør alle gavene uskarpe|Skjul gavene helt)/
  });
const levelIs = (page: Page, level: 'vises' | 'uskarpt' | 'skjult', options = {}) =>
  expect(eye(page)).toHaveAttribute('title', new RegExp(`nå: ${level}`), options);

/** ⋯ (a sheet on a phone): one of the three levels. */
async function choose(page: Page, level: 'Vis gavene' | 'Gjør uskarpt' | 'Skjul gavene') {
  await page.getByRole('button', { name: 'Flere valg', exact: true }).click();
  await page.getByRole('menuitemradio', { name: new RegExp(`^${level}`) }).click();
}

const shot = (page: Page, name: string, fullPage = true) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage });

test('desktop: «Vis» the first time, the eye goes round the three, kept on reload', async ({
  page
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/events/e-jul26');
  await expect(page.getByRole('heading', { level: 1, name: 'Jul 2026' })).toBeVisible(FIRST);

  // «Vis»: nobody here is in the household, so every gift is readable.
  await levelIs(page, 'vises');
  for (const name of GIFTS) await expect(page.getByText(name).first()).toBeVisible();
  await expect(page.locator('.veil')).toHaveCount(0);
  await shot(page, 'level-show-desktop');

  // The eye: «Uskarpt», every recipient's gift there, blurred, with «Vis» on it.
  await eye(page).click();
  await levelIs(page, 'uskarpt');
  for (const name of GIFTS) await expect(page.locator('.veil', { hasText: name })).toHaveCount(1);
  const showAud = page.getByRole('button', { name: 'Skjult gave til Aud Nordby. Vis' });
  await expect(showAud).toBeVisible();
  await page.getByRole('button', { name: 'Åpne Jonas Berg' }).locator('.n').click();
  await expect(page.locator('.detail .veil', { hasText: 'Lego Minecraft Grotten' })).toHaveCount(1);
  await shot(page, 'level-blur-desktop');
  await page.getByRole('button', { name: 'Flere valg', exact: true }).click();
  await shot(page, 'level-menu-desktop', false);
  await page.keyboard.press('Escape');

  // «Vis» on one shows that one only.
  await showAud.click();
  await expect(page.locator('.veil', { hasText: 'Kokebok: Norsk jul' })).toHaveCount(0);
  await expect(page.getByText('Kokebok: Norsk jul')).toBeVisible();
  await expect(page.locator('.veil', { hasText: 'Ullsokker' })).toHaveCount(1);

  // A reload: still «Uskarpt», and what was shown is blurred again.
  await page.reload();
  await levelIs(page, 'uskarpt', FIRST);
  await expect(page.locator('.veil', { hasText: 'Kokebok: Norsk jul' })).toHaveCount(1);

  // The eye again: «Skjul», no gift, count or price in the page at all, only «Skjult».
  await eye(page).click();
  await levelIs(page, 'skjult');
  await page.getByRole('button', { name: 'Åpne Jonas Berg' }).click();
  for (const name of GIFTS) await expect(page.getByText(name)).toHaveCount(0);
  const main = page.locator('main');
  for (const text of ['gaver:', 'Ingen gave ennå', '399', '249'])
    await expect(main).not.toContainText(text);
  await expect(page.getByRole('button', { name: /Vis$/ })).toHaveCount(0);
  await shot(page, 'level-hide-desktop');

  // A new gift can still be added, and a toast says it is there without its name.
  const idea = page
    .getByRole('combobox', { name: 'Legg til produkt (søk eller lim inn lenke)' })
    .first();
  await idea.fill('Bok om fugler');
  await idea.press('Enter');
  await expect(page.getByText('Gaven til Jonas er lagt til')).toBeVisible();
  await expect(page.locator('main').getByText('Bok om fugler')).toHaveCount(0);

  // Kept over a reload.
  await page.reload();
  await levelIs(page, 'skjult', FIRST);
  for (const name of GIFTS) await expect(page.getByText(name)).toHaveCount(0);

  // On paper the gifts are «Skjult gave».
  await page.getByRole('button', { name: 'Flere valg', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Skriv ut' }).click();
  const paper = page.locator('.gift-print');
  await expect(paper).toContainText('Skjult gave');
  await expect(paper).not.toContainText('Lego Minecraft Grotten');
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

  // The eye a third time: back to «Vis», kept over a reload.
  await eye(page).click();
  await levelIs(page, 'vises');
  for (const name of GIFTS) await expect(page.getByText(name).first()).toBeVisible();
  await page.reload();
  await levelIs(page, 'vises', FIRST);
  await expect(page.getByText('Kokebok: Norsk jul')).toBeVisible();
});

test('phone: the three levels in ⋯ and the row sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/gifts/events/e-jul26');
  await levelIs(page, 'vises', FIRST);
  // The name opens the row.
  const row = page.getByRole('button', { name: 'Åpne Jonas Berg' }).locator('.n');
  const sheet = page.getByRole('dialog', { name: 'Jonas Berg' });
  await row.click();
  await expect(sheet.getByText('Lego Minecraft Grotten')).toBeVisible();
  await shot(page, 'level-show-phone-sheet', false);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await choose(page, 'Gjør uskarpt');
  await levelIs(page, 'uskarpt');
  await shot(page, 'level-blur-phone', false);
  await row.click();
  await expect(sheet.locator('.veil', { hasText: 'Lego Minecraft Grotten' })).toHaveCount(1);
  await shot(page, 'level-blur-phone-sheet', false);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await choose(page, 'Skjul gavene');
  await levelIs(page, 'skjult');
  await shot(page, 'level-hide-phone', false);
  await row.click();
  await expect(sheet.getByText('Skjult. Trykk på øyet øverst')).toBeVisible();
  for (const name of GIFTS) await expect(page.getByText(name)).toHaveCount(0);
  await shot(page, 'level-hide-phone-sheet', false);
});

test('the household: only its rows blurred at «Vis», all at «Uskarpt», gone at «Skjul»', async ({
  page
}) => {
  // Leif is in the household (a child without a login): his row has the lock.
  const plan = structuredClone(PLANNING);
  const leif = plan.recipients.find((r) => r.key === 'v:c:p-leif');
  if (leif) (leif as { hidden_from: string | null }).hidden_from = 'Leif';
  await page.route(
    (url) => url.pathname === '/api/gifts/planning',
    (route) => route.fulfill({ json: plan })
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/events/e-jul26');
  await levelIs(page, 'vises', FIRST);

  // «Vis»: Leif's gift, what it cost and how far it has come are blurred; Aud's are not.
  const row = page.locator('[id="plan-row-v:c:p-leif"]');
  const aud = page.locator('[id="plan-row-v:c:p-aud"]');
  await expect(row.locator('.veil', { hasText: 'Ullsokker' })).toHaveCount(1);
  await expect(row.locator('.budget.veiled')).toHaveCount(1);
  await expect(row.locator('.status.veiled')).toHaveCount(1);
  await expect(aud.locator('.veil')).toHaveCount(0);
  await expect(aud.locator('.budget.veiled')).toHaveCount(0);
  await shot(page, 'level-household-show-desktop', false);

  // «Uskarpt»: Aud's gift too (her budget and status stay: only the household's are veiled).
  await eye(page).click();
  await levelIs(page, 'uskarpt');
  await expect(aud.locator('.veil', { hasText: 'Kokebok: Norsk jul' })).toHaveCount(1);
  await expect(row.locator('.veil', { hasText: 'Ullsokker' })).toHaveCount(1);

  // «Skjul»: everything hidden, and Leif's row gone.
  await eye(page).click();
  await levelIs(page, 'skjult');
  await expect(row).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Åpne Leif Nordby' })).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('Leif');
  await shot(page, 'level-household-hide-desktop', false);

  // «Vis» again: Leif blurred, Aud readable.
  await eye(page).click();
  await levelIs(page, 'vises');
  await expect(row.locator('.veil', { hasText: 'Ullsokker' })).toHaveCount(1);
  await expect(aud.locator('.veil')).toHaveCount(0);
});

test('the household: its budget and step are blurred also before there is a gift', async ({
  page
}) => {
  // Leif is in the household, with nothing written down for him yet.
  const plan = structuredClone(PLANNING);
  const leif = plan.recipients.find((r) => r.key === 'v:c:p-leif') as
    { hidden_from: string | null; gifts: unknown[] } | undefined;
  if (leif) Object.assign(leif, { hidden_from: 'Leif', gifts: [] });
  await page.route(
    (url) => url.pathname === '/api/gifts/planning',
    (route) => route.fulfill({ json: plan })
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/events/e-jul26');
  await levelIs(page, 'vises', FIRST);

  const row = page.locator('[id="plan-row-v:c:p-leif"]');
  await expect(row.locator('.budget.veiled')).toHaveCount(1);
  await expect(row.locator('.status.veiled')).toHaveCount(1);
  await expect(row.locator('.veil', { hasText: 'Ingen gave ennå' })).toHaveCount(1);
  await shot(page, 'level-household-empty-desktop', false);

  // «Vis» on the gift cell shows the row.
  await row.getByRole('button', { name: /Vis$/ }).click();
  await expect(row.locator('.budget.veiled')).toHaveCount(0);
  await expect(row.getByText('Ingen gave ennå')).toBeVisible();
});
