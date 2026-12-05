// Varsler with a faked feed: pictures on a phone and a desktop, «Nære | Alle», opening one
// marks it read, «Merk alle som lest», and a new notification arriving by itself.
import type { Page, Route } from '@playwright/test';
import { test, expect } from './fixtures.ts';

const WIDTHS = { phone: 390, desktop: 1440 } as const;

const item = (
  id: number,
  type: string,
  title: string,
  body: string,
  link: string | null,
  created_at: string,
  extra: { is_read?: boolean; about_others?: boolean } = {}
) => ({
  id,
  type,
  title,
  body,
  link,
  is_read: false,
  about_others: false,
  created_at: new Date(created_at).toISOString(),
  ...extra
});

const FEED = [
  item(
    7,
    'family_post',
    'Ola Nordby',
    'post-1||Første snøen i Fjordgata, Ella bygde snømann før frokost',
    '/contacts/p-ola?post=post-1',
    '2026-12-05T10:15:00+01:00'
  ),
  item(8, 'birthday', 'Lars Ødegård', 'p-lars', '/contacts/p-lars', '2026-12-05T07:00:00+01:00', {
    about_others: true
  }),
  item(6, 'birthday', 'Leif Nordby', 'p-leif', '/contacts/p-leif', '2026-12-05T07:00:00+01:00'),
  item(
    5,
    'family_comment',
    'Ola Nordby',
    'post-2|Så fin tur!',
    '/contacts/p-ella?post=post-2',
    '2026-12-04T19:40:00+01:00',
    { is_read: true }
  ),
  item(
    4,
    'anniversary',
    'Ola Nordby',
    'p-ola|married|12',
    '/contacts/p-ola',
    '2026-12-04T07:00:00+01:00',
    { is_read: true }
  ),
  item(3, 'memory', '3', '2||post-3', '/memories', '2026-12-02T07:00:00+01:00', { is_read: true }),
  item(
    2,
    'family_post',
    'Marte Haugen',
    'post-4||Klassefest på fredag',
    '/contacts/p-marte?post=post-4',
    '2026-12-01T16:00:00+01:00',
    { is_read: true, about_others: true }
  )
];

type Feed = { notifications: typeof FEED; unread: number; unread_others: number };

/** Answers the feed and mark-read like the server, and hands out the stream to push on. */
async function fakeNotifications(page: Page) {
  const state = { items: structuredClone(FEED), marked: [] as unknown[] };
  const feed = (): Feed => ({
    notifications: state.items,
    unread: state.items.filter((n) => !n.is_read && !n.about_others).length,
    unread_others: state.items.filter((n) => !n.is_read && n.about_others).length
  });
  await page.route('**/api/notifications/feed*', (route) => route.fulfill({ json: feed() }));
  await page.route('**/api/notifications/mark-read', (route) => {
    const body = route.request().postDataJSON() as { ids?: number[] };
    state.marked.push(body);
    for (const n of state.items) if (!body.ids || body.ids.includes(n.id)) n.is_read = true;
    return route.fulfill({ json: { success: true } });
  });
  // The event stream: held open until the test pushes a message on it.
  let stream: Route | undefined;
  await page.route('**/api/events', (route) => {
    stream = route;
  });
  const push = async (keys: string[][]) => {
    await expect.poll(() => stream !== undefined).toBe(true);
    const message = JSON.stringify({ type: 'notification.changed', keys });
    await stream?.fulfill({
      status: 200,
      headers: { 'content-type': 'text/event-stream' },
      body: `data: ${message}\n\n`
    });
    stream = undefined;
  };
  return { state, push };
}

test.beforeEach(async ({ page }) => {
  // «I dag», «I går» and times of day depend on the day.
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

for (const theme of ['light', 'dark'] as const) {
  test.describe(theme, () => {
    test.use({ theme });

    for (const [device, width] of Object.entries(WIDTHS)) {
      test(`list at ${device} width`, async ({ page }) => {
        await fakeNotifications(page);
        await page.setViewportSize({ width, height: 900 });
        await page.goto('/v2/notifications');
        await expect(page.getByText('Gratulér Leif Nordby med dagen!')).toBeVisible();
        await expect(page).toHaveScreenshot(`notifications-${device}-${theme}.png`);
      });
    }
  });
}

test('«Nære» first, the rest one tap away', async ({ page }) => {
  await fakeNotifications(page);
  await page.goto('/v2/notifications');
  await expect(page.getByText('Gratulér Leif Nordby med dagen!')).toBeVisible();
  await expect(page.getByText('Gratulér Lars Ødegård med dagen!')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'I går' })).toBeVisible();

  await expect(page.getByText('2 varsler om andre')).toBeVisible();
  await page.getByRole('link', { name: 'Vis' }).click();
  await expect(page).toHaveURL(/\/v2\/notifications\?show=all$/);
  await expect(page.getByText('Gratulér Lars Ødegård med dagen!')).toBeVisible();
  await expect(page.getByText('Marte Haugen: Klassefest på fredag')).toBeVisible();
});

test('opening one marks it read and goes where it points', async ({ page }) => {
  const { state } = await fakeNotifications(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/v2/notifications');
  await expect(page.getByRole('link', { name: 'Varsler 2' })).toBeVisible();

  await page.getByRole('link', { name: /Gratulér Leif Nordby med dagen!/ }).click();
  await expect(page).toHaveURL(/\/v2\/contacts\/p-leif$/);
  await expect.poll(() => state.marked).toEqual([{ ids: [6] }]);
  await expect(page.getByRole('link', { name: 'Varsler 1' })).toBeVisible();
});

test('«Merk alle som lest» clears the dots and the count', async ({ page }) => {
  const { state } = await fakeNotifications(page);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/v2/notifications');
  const unread = page.getByRole('listitem').filter({ hasText: 'Ulest' });
  await expect(unread).toHaveCount(2);

  const markAll = page.getByRole('button', { name: 'Merk alle som lest' });
  await markAll.click();
  await expect(unread).toHaveCount(0);
  await expect(markAll).toBeDisabled();
  await expect.poll(() => state.marked).toEqual([{}]);
});

test('a new notification shows up by itself', async ({ page }) => {
  const { state, push } = await fakeNotifications(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/v2/notifications');
  await expect(page.getByRole('link', { name: 'Varsler 2' })).toBeVisible();

  state.items.unshift(
    item(
      9,
      'family_comment',
      'Ola Nordby',
      'post-1|Den ble stor!',
      '/contacts/p-ola?post=post-1',
      '2026-12-05T11:55:00+01:00'
    )
  );
  await push([['notifications']]);
  await expect(page.getByText('Ola Nordby kommenterte: Den ble stor!')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Varsler 3' })).toBeVisible();
});
