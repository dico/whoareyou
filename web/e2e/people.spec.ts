// The person list (draft 06) with a faked family: pictures at each width, and that search,
// filters and «Følg» work and end up in the URL.
import { DIRECTORY, test, expect } from './fixtures.ts';

const WIDTHS = { phone: 390, tablet: 900, desktop: 1440 } as const;

test.beforeEach(async ({ page }) => {
  // Birthdays and «I går» depend on the day.
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

for (const theme of ['light', 'dark'] as const) {
  test.describe(theme, () => {
    test.use({ theme });

    for (const [device, width] of Object.entries(WIDTHS)) {
      if (theme === 'dark' && device === 'tablet') continue;
      test(`list at ${device} width`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto('/contacts');
        await expect(page.getByRole('link', { name: 'Ola Nordby' })).toBeVisible();
        await expect(page).toHaveScreenshot(`contacts-${device}-${theme}.png`);
      });
    }
  });
}

test('rows say how you know each person', async ({ page }) => {
  await page.goto('/contacts');
  const marte = page.getByRole('listitem').filter({ hasText: 'Marte Haugen' });
  await expect(marte).toContainText('Forelder til Sofie · 3B, Lilleby skole');
  await expect(page.getByRole('listitem').filter({ hasText: 'Ola Nordby' })).toContainText(
    '40 år 12. des.'
  );
  await expect(page.getByRole('listitem').filter({ hasText: 'Marit Nordby' })).toContainText(
    '1925–2015'
  );
});

test('search filters at once and is kept in the URL', async ({ page }) => {
  await page.goto('/contacts');
  await page.getByRole('searchbox', { name: 'Søk på navn, gruppe, relasjon' }).fill('odegard');
  await expect(page.getByRole('link', { name: 'Jonas Berg' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Lars Ødegård' })).toBeVisible();
  await expect(page).toHaveURL(/\?q=odegard$/);

  await page.reload();
  await expect(page.getByRole('searchbox', { name: 'Søk på navn, gruppe, relasjon' })).toHaveValue(
    'odegard'
  );
  await expect(page.getByRole('link', { name: 'Ola Nordby' })).toHaveCount(0);
});

test('Familie, groups and the back button', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/contacts');

  await page.getByRole('link', { name: 'Familie 4' }).click();
  await expect(page).toHaveURL(/\?show=family$/);
  await expect(page.getByRole('link', { name: 'Lise Aune' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Leif Nordby' })).toBeVisible();

  await page.getByRole('link', { name: 'Alle 10' }).click();
  await page
    .getByRole('complementary')
    .getByRole('link', { name: /Byåsen J2018/ })
    .click();
  await expect(page).toHaveURL(/\?group=g-team$/);
  await expect(page.getByRole('link', { name: 'Ella Nordby' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ola Nordby' })).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL(/\/contacts$/);
  await expect(page.getByRole('link', { name: 'Ola Nordby' })).toBeVisible();
});

test('many groups: the 8 largest, «Vis alle», and the side column scrolls by itself', async ({
  page
}) => {
  const groups = Array.from({ length: 20 }, (_, i) => ({
    uuid: `g-extra-${i}`,
    name: `Gruppe ${String(i + 1).padStart(2, '0')}`,
    type: 'other',
    is_followed: false
  }));
  await page.route('**/api/contacts/directory', (route) =>
    route.fulfill({ json: { ...DIRECTORY, groups: [...DIRECTORY.groups, ...groups] } })
  );
  await page.setViewportSize({ width: 1440, height: 700 });
  await page.goto('/contacts');
  const side = page.getByRole('complementary').filter({ hasText: 'Mangler' });
  await expect(side.getByRole('link', { name: /Byåsen J2018/ })).toBeVisible();
  await expect(side.getByRole('link', { name: /Gruppe 20/ })).toHaveCount(0);
  await expect(side.getByRole('link', { name: 'Alle grupper' })).toHaveAttribute(
    'href',
    /\/groups$/
  );

  await side.getByRole('button', { name: 'Vis alle (23)' }).click();
  await expect(side.getByRole('link', { name: /Gruppe 20/ })).toBeAttached();
  // Taller than the screen: the column scrolls on its own, so the last row can be reached.
  const scrolls = await side.evaluate((el) => el.scrollHeight > el.clientHeight);
  expect(scrolls).toBe(true);
  await side.getByRole('link', { name: /Profilbilde/ }).scrollIntoViewIfNeeded();
  await expect(side.getByRole('button', { name: 'Vis færre' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('contacts-many-groups.png') });
});

test('«Følg» shows at once, with undo', async ({ page }) => {
  await page.goto('/contacts');
  const star = page.getByRole('button', { name: 'Følg Jonas Berg' });
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Følger nå Jonas Berg')).toBeVisible();

  await page.getByRole('link', { name: 'Følger 2' }).click();
  await expect(page.getByRole('link', { name: 'Jonas Berg' })).toBeVisible();

  await page.getByRole('button', { name: 'Angre' }).click();
  await expect(page.getByRole('link', { name: 'Jonas Berg' })).toHaveCount(0);
});

test('a family member is always followed', async ({ page }) => {
  await page.goto('/contacts');
  await expect(
    page.getByRole('img', { name: 'Ola Nordby er i familien og følges alltid' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Følg Ola Nordby' })).toHaveCount(0);
});
