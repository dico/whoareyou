// Hjem (draft 01) with the fake API on Saturday 5 December 2026: «Snart», reminders, the
// memory of the day and the timeline with «Nære | Alle»; writing a post with a mention and a
// photo; and a post written on a phone showing up on an open desktop without a reload.
import type { Page, Route } from '@playwright/test';
import { fakeApi, test, expect } from './fixtures.ts';
import { fakePosts, storeOf } from './posts.ts';

const NOW = new Date('2026-12-05T12:00:00+01:00');

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
});

/** Loads every photo now (they are lazy), so the screenshot has them all. */
async function loadPhotos(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      [...document.images].map((img) => {
        img.loading = 'eager';
        return img.decode().catch(() => undefined);
      })
    )
  );
}

for (const [device, width] of [
  ['phone', 390],
  ['desktop', 1440]
] as const) {
  test(`Hjem at ${device} width`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/v2/');
    await expect(page.getByText('Leif fyller 70')).toBeVisible();
    await expect(page.locator('[data-post="t-snow"]')).toBeVisible();
    await expect(page.getByText('Første skitur med Ella')).toBeVisible();
    await loadPhotos(page);
    await expect(page).toHaveScreenshot(`home-${device}-light.png`, { fullPage: true });
  });
}

test('Snart, reminders and the memory of the day', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/v2/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'God ettermiddag, Kari' })
  ).toBeVisible();

  const soon = page.getByRole('region', { name: 'Snart' });
  await expect(soon.getByRole('listitem')).toHaveCount(5);
  await expect(soon.getByRole('link', { name: /Leif fyller 70/ })).toContainText('Gave kjøpt');
  await expect(soon.getByRole('link', { name: /Ola fyller 40/ })).toContainText('Ingen gave ennå');
  await expect(soon.getByRole('link', { name: /Ola og Kari, 16 år/ })).toContainText('Bryllupsdag');
  await expect(soon.getByRole('link', { name: /Jul 2026/ })).toContainText('14 av 22 gaver klare');
  // A date of Ella's class, as in draft 01
  const party = soon.getByRole('link', { name: /Juleavslutning/ });
  await expect(party).toContainText('Ellas klasse, 3B · kl. 17:00');
  await expect(party).toContainText('Ta med kake');
  await expect(party).toHaveAttribute('href', '/v2/groups/g-class');
  await expect(soon.getByRole('link', { name: /Leif fyller 70/ })).toHaveAttribute(
    'href',
    '/v2/contacts/p-leif'
  );

  // Ticking a reminder off
  const done = page.waitForRequest(
    (r) => r.method() === 'PUT' && r.url().endsWith('/api/reminders/1')
  );
  await page.getByRole('button', { name: 'Merk «Ring Aud om juleselskapet» som gjort' }).click();
  expect((await done).postDataJSON()).toEqual({ is_completed: true });
  await expect(page.getByText('Ring Aud om juleselskapet')).toBeHidden();

  // One memory, the rest one tap away in Minner
  await expect(page.getByText('For 4 år siden')).toBeVisible();
  await expect(page.getByRole('link', { name: /6 til fra 2020–2025/ })).toHaveAttribute(
    'href',
    '/v2/memories'
  );
});

test('«Nære» folds posts about others into one line; «Alle» shows them', async ({ page }) => {
  await page.goto('/v2/');
  const posts = page.locator('[data-post]');
  await expect(posts).toHaveCount(2);
  await expect(page.locator('[data-post="t-snow"]')).toContainText('Kari med Ella og Ola');
  await expect(page.locator('[data-post="t-dinner"]')).toContainText('Ola om Leif');
  const note = page.getByText('2 innlegg om andre: Marte Haugen og Lars Ødegård');
  await expect(note).toBeVisible();

  await page.getByRole('button', { name: 'Vis', exact: true }).click();
  await expect(posts).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Alle', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.locator('[data-post="t-hall"]')).toContainText('Ola nevnte Marte Haugen');
  await expect(note).toBeHidden();
});

test('writing a post with a mention, a place and a photo', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/v2/');
  await page.getByRole('button', { name: 'Nytt innlegg' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nytt innlegg' });
  const text = sheet.getByRole('textbox', { name: 'Hva har skjedd?' });
  await text.pressSequentially('Skøytetur med @El');
  await sheet.getByRole('button', { name: /Ella Nordby/ }).click();
  await text.pressSequentially('på Dalgård');
  await expect(text).toHaveValue('Skøytetur med @Ella på Dalgård');
  await expect(sheet.getByRole('group', { name: 'Nevnt' })).toContainText('Ella');
  await sheet.getByRole('textbox', { name: /Sted/ }).fill('Dalgårdsbanen');
  await sheet
    .locator('input[type="file"]')
    .first()
    .setInputFiles({
      name: 'is.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        'base64'
      )
    });
  await expect(sheet.getByRole('button', { name: 'Fjern is.png' })).toBeVisible();

  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/api/posts'));
  const uploaded = page.waitForRequest(
    (r) => r.method() === 'POST' && /\/api\/posts\/[^/]+\/media$/.test(r.url())
  );
  await sheet.getByRole('button', { name: 'Del' }).click();
  expect((await sent).postDataJSON()).toEqual({
    body: 'Skøytetur med @[p-ella:Ella] på Dalgård',
    contact_uuids: ['p-ella'],
    place: 'Dalgårdsbanen',
    visibility: 'shared'
  });
  await uploaded;
  await expect(page.getByText('Innlegget er delt')).toBeVisible();
  await expect(sheet).toBeHidden();
  const mine = page.locator('[data-post]').first();
  await expect(mine).toContainText('Skøytetur med Ella på Dalgård');
  await expect(mine.getByRole('link', { name: 'Ella' }).first()).toHaveAttribute(
    'href',
    '/v2/contacts/p-ella'
  );
});

test('the + sheet opens the composer on Hjem', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/v2/contacts');
  await page.getByRole('button', { name: 'Legg til', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Legg til' })
    .getByRole('link', { name: 'Bilder' })
    .click();
  await expect(page.getByRole('dialog', { name: 'Nytt innlegg' })).toBeVisible();
  await expect(page).toHaveURL(/\/v2\/?$/);
});

test('a post written on a phone shows up on an open desktop without a reload', async ({
  page,
  context
}) => {
  // The desktop: its event stream is held open until the server has something to say.
  const streams: Route[] = [];
  await page.route('**/api/events', (route) => {
    streams.push(route);
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/v2/');
  await expect(page.locator('[data-post]')).toHaveCount(2);
  await page.evaluate(() => {
    (window as unknown as { stayed: boolean }).stayed = true;
  });

  // The phone, with the same server
  const phone = await context.newPage();
  await fakeApi(phone);
  const store = storeOf(page);
  if (store) await fakePosts(phone, store);
  await phone.clock.setFixedTime(NOW);
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.goto('/v2/?compose=post');
  await phone
    .getByRole('dialog', { name: 'Nytt innlegg' })
    .getByRole('textbox', { name: 'Hva har skjedd?' })
    .fill('Luciatog i barnehagen i morges');
  await phone.getByRole('button', { name: 'Del' }).click();
  await expect(phone.getByText('Innlegget er delt')).toBeVisible();

  // The server's message after a new post (backend events/subscribers/realtime.ts)
  await expect.poll(() => streams.length).toBeGreaterThan(0);
  for (const stream of streams.splice(0)) {
    await stream.fulfill({
      contentType: 'text/event-stream',
      body: 'data: {"type":"post.created","keys":[["posts"]]}\n\n'
    });
  }
  await expect(page.locator('[data-post]').first()).toContainText('Luciatog i barnehagen i morges');
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);
});
