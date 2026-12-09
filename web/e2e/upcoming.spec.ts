// Kommer (/upcoming) with the fake API on Saturday 5 December 2026: hiding a birthday from the
// ⋯ menu («Aldri» for that person's birthday notifications, which Kommer follows), and
// «Angre».
import { test, expect } from './fixtures.ts';
import { UPCOMING } from './posts.ts';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

test('⋯ hides a birthday from Kommer and its notification, and «Angre» brings it back', async ({
  page
}) => {
  const sent: { method: string; path: string; body: unknown }[] = [];
  let muted = false;
  await page.route(
    (url) =>
      url.pathname === '/api/calendar/upcoming' ||
      url.pathname.startsWith('/api/notifications/overrides'),
    (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      if (path === '/api/calendar/upcoming') {
        const items = UPCOMING.items.filter(
          (i) => !(muted && i.kind === 'birthday' && i.person?.uuid === 'p-leif')
        );
        return route.fulfill({ json: { ...UPCOMING, items } });
      }
      sent.push({ method: request.method(), path, body: request.postDataJSON() as unknown });
      if (request.method() === 'GET') return route.fulfill({ json: { overrides: [] } });
      muted = request.method() === 'POST';
      return muted
        ? route.fulfill({ status: 201, json: { id: 7 } })
        : route.fulfill({ json: { message: 'Override removed' } });
    }
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/upcoming');

  const leif = page.getByRole('link', { name: /Leif fyller 70/ });
  await expect(leif).toBeVisible();
  // Only birthdays and yearly days have the menu
  await expect(page.getByRole('button', { name: /^Mer for / })).toHaveCount(3);
  await page.getByRole('button', { name: 'Mer for Leif fyller 70' }).click();
  await page.getByRole('menuitem', { name: /Skjul Leifs bursdag/ }).click();
  await expect(leif).toBeHidden();
  await expect(page.getByText('Leifs bursdag er skjult')).toBeVisible();
  expect(sent).toContainEqual({
    method: 'POST',
    path: '/api/notifications/overrides',
    body: { contact_uuid: 'p-leif', type: 'birthday', mode: 'never' }
  });

  await page.getByRole('button', { name: 'Angre' }).click();
  await expect(leif).toBeVisible();
  expect(sent).toContainEqual({
    method: 'DELETE',
    path: '/api/notifications/overrides/7',
    body: null
  });
});
