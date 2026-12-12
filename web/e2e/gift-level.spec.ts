// The eye by ⋯ on an occasion (secret.svelte.ts, docs/gifts.md «Blurring»): it is about the
// household's gifts only. Everyone else's gifts show at every level. «Uskarpt» the first time
// (the household blurred with «Vis»); the eye goes round Vis → Uskarpt → Skjul; «Skjul» takes
// the household's rows away; the level is kept over a reload. The three levels are in ⋯ too.
// With screenshots of each level at desktop and phone width (in the test's output folder).
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { fakeGifts, PLANNING } from './gifts.ts';

// The first visit to a page compiles it in a fresh Vite, which can take a while.
const FIRST = { timeout: 20_000 };
/** The gifts for people outside the household (Leif is made the household's below). */
const OTHERS = ['Lego Minecraft Grotten', 'Strikkesett for barn', 'Kokebok: Norsk jul'];

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
  await fakeGifts(page);
  // The browser's print draws the paper without a dialog.
  await page.addInitScript(() => {
    window.print = () => void window.dispatchEvent(new Event('beforeprint'));
  });
});

/** Leif is in the household (a child without a login): his row has the lock. */
async function leifInHousehold(page: Page, gifts?: unknown[]) {
  const plan = structuredClone(PLANNING);
  const leif = plan.recipients.find((r) => r.key === 'v:c:p-leif') as
    { hidden_from: string | null; gifts: unknown[] } | undefined;
  if (leif) Object.assign(leif, { hidden_from: 'Leif', ...(gifts ? { gifts } : {}) });
  await page.route(
    (url) => url.pathname === '/api/gifts/planning',
    (route) => route.fulfill({ json: plan })
  );
}

/** The eye: its name says what a press does, its title the level now. */
const eye = (page: Page) =>
  page.getByRole('button', {
    name: /^(Vis husstandens gaver|Gjør husstandens gaver uskarpe|Skjul husstandens gaver helt)$/
  });
const levelIs = (page: Page, level: 'vises' | 'uskarpe' | 'skjult', options = {}) =>
  expect(eye(page)).toHaveAttribute('title', new RegExp(`nå: ${level}`), options);

/** ⋯ (a sheet on a phone): one of the three levels. */
async function choose(page: Page, level: 'Vis dem' | 'Gjør uskarpe' | 'Skjul dem') {
  await page.getByRole('button', { name: 'Flere valg', exact: true }).click();
  await page.getByRole('menuitemradio', { name: new RegExp(`^${level}`) }).click();
}

const shot = (page: Page, name: string, fullPage = true) =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage });

/** Everyone outside the household is readable, never blurred. */
async function othersShow(page: Page) {
  for (const name of OTHERS) {
    await expect(page.getByText(name).first()).toBeVisible();
    await expect(page.locator('.veil', { hasText: name })).toHaveCount(0);
  }
}

test('desktop: «Uskarpt» the first time, only the household veiled, the eye goes round', async ({
  page
}) => {
  await leifInHousehold(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/events/e-jul26');
  await expect(page.getByRole('heading', { level: 1, name: 'Jul 2026' })).toBeVisible(FIRST);
  const leif = page.locator('[id="plan-row-v:c:p-leif"]');

  // «Uskarpt»: Leif's gift, what it cost and how far it has come are blurred; nobody else's.
  await levelIs(page, 'uskarpe');
  await othersShow(page);
  await expect(leif.locator('.veil', { hasText: 'Ullsokker' })).toHaveCount(1);
  await expect(leif.locator('.budget.veiled')).toHaveCount(1);
  await expect(leif.locator('.status.veiled')).toHaveCount(1);
  await expect(page.locator('[id="plan-row-v:c:p-aud"] .budget.veiled')).toHaveCount(0);
  await shot(page, 'level-blur-desktop');
  await page.getByRole('button', { name: 'Flere valg', exact: true }).click();
  await shot(page, 'level-menu-desktop', false);
  await page.keyboard.press('Escape');

  // On paper Leif's gift is «Skjult gave», the others are there.
  await page.getByRole('button', { name: 'Flere valg', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Skriv ut' }).click();
  const paper = page.locator('.gift-print');
  await expect(paper).toContainText('Skjult gave');
  await expect(paper).toContainText('Kokebok: Norsk jul');
  await expect(paper).not.toContainText('Ullsokker');
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));

  // «Vis» on Leif shows him; a reload blurs him again.
  await leif.getByRole('button', { name: 'Skjult gave til Leif Nordby. Vis' }).click();
  await expect(leif.locator('.veil')).toHaveCount(0);
  await page.reload();
  await levelIs(page, 'uskarpe', FIRST);
  await expect(leif.locator('.veil', { hasText: 'Ullsokker' })).toHaveCount(1);

  // The eye: «Skjul», Leif's row gone, everyone else as before.
  await eye(page).click();
  await levelIs(page, 'skjult');
  await expect(leif).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('Leif');
  await othersShow(page);
  await shot(page, 'level-hide-desktop');

  // The eye again: «Vis», Leif readable too, kept over a reload.
  await eye(page).click();
  await levelIs(page, 'vises');
  await expect(leif.getByText('Ullsokker')).toBeVisible();
  await expect(page.locator('.veil')).toHaveCount(0);
  await othersShow(page);
  await page.reload();
  await levelIs(page, 'vises', FIRST);
  await expect(leif.getByText('Ullsokker')).toBeVisible();
});

test('phone: the three levels in ⋯ and the row sheet', async ({ page }) => {
  await leifInHousehold(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/gifts/events/e-jul26');
  await levelIs(page, 'uskarpe', FIRST);
  const jonas = page.getByRole('button', { name: 'Åpne Jonas Berg' }).locator('.n');
  const jonasSheet = page.getByRole('dialog', { name: 'Jonas Berg' });
  const leif = page.getByRole('button', { name: 'Åpne Leif Nordby' }).locator('.n');
  const leifSheet = page.getByRole('dialog', { name: 'Leif Nordby' });

  // «Uskarpt»: Jonas readable, Leif blurred.
  await shot(page, 'level-blur-phone', false);
  await jonas.click();
  await expect(jonasSheet.getByText('Lego Minecraft Grotten')).toBeVisible();
  await expect(jonasSheet.locator('.veil')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(jonasSheet).toBeHidden();
  await leif.click();
  await expect(leifSheet.locator('.veil', { hasText: 'Ullsokker' })).toHaveCount(1);
  await shot(page, 'level-blur-phone-sheet', false);
  await page.keyboard.press('Escape');
  await expect(leifSheet).toBeHidden();

  // «Skjul»: Leif gone, Jonas readable.
  await choose(page, 'Skjul dem');
  await levelIs(page, 'skjult');
  await shot(page, 'level-hide-phone', false);
  await expect(page.getByRole('button', { name: 'Åpne Leif Nordby' })).toHaveCount(0);
  await jonas.click();
  await expect(jonasSheet.getByText('Lego Minecraft Grotten')).toBeVisible();
  await page.keyboard.press('Escape');

  // «Vis»: Leif readable.
  await choose(page, 'Vis dem');
  await levelIs(page, 'vises');
  await leif.click();
  await expect(leifSheet.getByText('Ullsokker')).toBeVisible();
  await expect(leifSheet.locator('.veil')).toHaveCount(0);
});

test('the household: its budget and step are blurred also before there is a gift', async ({
  page
}) => {
  // Leif is in the household, with nothing written down for him yet.
  await leifInHousehold(page, []);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/gifts/events/e-jul26');
  await levelIs(page, 'uskarpe', FIRST);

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
