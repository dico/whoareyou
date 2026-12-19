// Hjem (draft 01) with the fake API on Saturday 5 December 2026: «Snart», reminders, the
// memory of the day and the timeline with «Nære | Alle»; the composer (v1's layout in v2's
// look) in pictures, writing a post with a mention, who sees it, the day, a place and a
// photo, the «@» list above a phone's keyboard, a post sent again after the network failed,
// and asking before written text is thrown away; and a post written on a phone showing up on
// an open desktop without a reload.
import type { Page, Route } from '@playwright/test';
import { fakeApi, test, expect } from './fixtures.ts';
import { fakePosts, storeOf } from './posts.ts';

const NOW = new Date('2026-12-05T12:00:00+01:00');

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
});

/** A photo to attach: a gradient, so the preview looks like a picture. */
function photo(name: string, from: string, to: string) {
  return {
    name: `${name}.svg`,
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/></svg>`
    )
  };
}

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
    await page.goto('/');
    await expect(page.getByText('Leif fyller 70')).toBeVisible();
    await expect(page.locator('[data-post="t-snow"]')).toBeVisible();
    await expect(page.getByText('Første skitur med Ella')).toBeVisible();
    await loadPhotos(page);
    await expect(page).toHaveScreenshot(`home-${device}-light.png`, { fullPage: true });
  });
}

test('Snart, reminders and the memory of the day', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'God ettermiddag, Kari' })
  ).toBeVisible();

  const soon = page.getByRole('region', { name: 'Snart' });
  // The first four, and the rest under «Se alle» (Kommer)
  await expect(soon.getByRole('listitem')).toHaveCount(4);
  await expect(soon.getByRole('link', { name: 'Se alle (5)' })).toHaveAttribute(
    'href',
    '/upcoming'
  );
  await expect(soon.getByRole('link', { name: /Leif fyller 70/ })).toContainText('Gave kjøpt');
  await expect(soon.getByRole('link', { name: /Ola fyller 40/ })).toContainText('Ingen gave ennå');
  await expect(soon.getByRole('link', { name: /Ola og Kari, 16 år/ })).toContainText('Bryllupsdag');
  await expect(soon.getByRole('link', { name: /Jul 2026/ })).toHaveCount(0);
  // A date of Ella's class, as in draft 01
  const party = soon.getByRole('link', { name: /Juleavslutning/ });
  await expect(party).toContainText('Ellas klasse, 3B · kl. 17:00');
  await expect(party).toContainText('Ta med kake');
  await expect(party).toHaveAttribute('href', '/groups/g-class');
  await expect(soon.getByRole('link', { name: /Leif fyller 70/ })).toHaveAttribute(
    'href',
    '/contacts/p-leif'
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
    '/memories'
  );
});

test('«Nære» folds posts about others into one line; «Alle» shows them', async ({ page }) => {
  await page.goto('/');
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

for (const theme of ['light', 'dark'] as const) {
  test.describe(`the composer, ${theme}`, () => {
    test.use({ theme });

    for (const [device, width, height] of [
      ['phone', 390, 844],
      ['desktop', 1440, 900]
    ] as const) {
      test(`at ${device} width`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.goto('/');
        await expect(page.locator('[data-post="t-snow"]')).toBeVisible();
        await expect(page.getByText('Første skitur med Ella')).toBeVisible();
        await loadPhotos(page);
        await page
          .getByRole('button', { name: 'Hva har skjedd? Skriv @ for å nevne noen' })
          .click();
        const sheet = page.getByRole('dialog', { name: 'Nytt innlegg' });
        const text = sheet.getByRole('textbox', { name: 'Hva har skjedd?' });
        await text.pressSequentially('Skøytetur med @El');
        await sheet.getByRole('button', { name: /Ella Nordby/ }).click();
        await text.pressSequentially('på Dalgård. Kaldt, men helt nydelig!');
        await sheet
          .locator('input[type="file"]')
          .first()
          .setInputFiles([photo('is', '#9cc3e6', '#3f6fa0'), photo('kakao', '#e8c39e', '#8a5a3c')]);
        await sheet.getByRole('button', { name: 'Legg til sted' }).click();
        await sheet.getByRole('textbox', { name: /Sted/ }).fill('Dalgårdsbanen');
        await expect(sheet.getByRole('list', { name: '2 valgt' })).toBeVisible();
        await expect(page).toHaveScreenshot(`composer-${device}-${theme}.png`);
      });
    }
  });
}

test('who sees it opens as a menu inside the composer on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?compose=post');
  const sheet = page.getByRole('dialog', { name: 'Nytt innlegg' });
  // «Del» is at the top on a phone, where the keyboard cannot cover it
  await expect(sheet.locator('header').getByRole('button', { name: 'Del' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Hvem ser innlegget: Alle' }).click();
  const menu = sheet.getByRole('menu', { name: 'Hvem ser innlegget' });
  await expect(menu.getByRole('menuitemradio')).toHaveCount(4);
  await expect(menu.getByRole('menuitemradio', { name: /^Alle/ })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  await expect(page).toHaveScreenshot('composer-audience-phone-light.png');
  await menu.getByRole('menuitemradio', { name: /^Foreldre/ }).click();
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Hvem ser innlegget: Foreldre' })).toBeVisible();
});

test('writing a post: a mention, who sees it, the day, a place and a photo', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Nytt innlegg' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nytt innlegg' });
  const text = sheet.getByRole('textbox', { name: 'Hva har skjedd?' });
  await expect(text).toBeFocused();
  await text.pressSequentially('Skøytetur med @El');
  await sheet.getByRole('button', { name: /Ella Nordby/ }).click();
  await text.pressSequentially('på Dalgård');
  await expect(text).toHaveValue('Skøytetur med @Ella på Dalgård');
  await expect(sheet.getByRole('group', { name: 'Personer i innlegget' })).toContainText('Ella');

  // Tagged without being named in the text
  await sheet.getByRole('button', { name: 'Merk personer' }).click();
  const tag = sheet.getByRole('combobox', { name: 'Merk personer' });
  await tag.fill('lei');
  // The list stands right by the field, under or over it (not somewhere up on the page).
  await expect(page.getByRole('option', { name: /Leif Nordby/ })).toBeVisible();
  const field = await tag.boundingBox();
  const list = await page.getByRole('listbox').boundingBox();
  expect(field && list).toBeTruthy();
  if (field && list) {
    const gap = Math.min(
      Math.abs(list.y - (field.y + field.height)),
      Math.abs(field.y - (list.y + list.height))
    );
    expect(gap).toBeLessThan(24);
  }
  await page.getByRole('option', { name: /Leif Nordby/ }).click();
  await expect(sheet.getByRole('group', { name: 'Personer i innlegget' })).toContainText(
    'Leif Nordby'
  );

  await sheet.getByRole('button', { name: 'Hvem ser innlegget: Alle' }).click();
  await sheet.getByRole('menuitemradio', { name: /^Familie/ }).click();
  await expect(sheet.getByRole('button', { name: 'Hvem ser innlegget: Familie' })).toBeVisible();
  await sheet.locator('input[type="date"]').fill('2026-12-01');
  await expect(sheet.getByRole('button', { name: 'Når skjedde det: 1. des.' })).toBeVisible();

  await sheet.getByRole('button', { name: 'Legg til sted' }).click();
  await expect(sheet.getByRole('textbox', { name: /Sted/ })).toBeFocused();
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
    contact_uuids: ['p-ella', 'p-leif'],
    place: 'Dalgårdsbanen',
    visibility: 'family',
    post_date: '2026-12-01'
  });
  await uploaded;
  await expect(page.getByText('Innlegget er delt')).toBeVisible();
  await expect(sheet).toBeHidden();
  const mine = page.locator('[data-post]').first();
  await expect(mine).toContainText('Skøytetur med Ella på Dalgård');
  await expect(mine.getByRole('link', { name: 'Ella' }).first()).toHaveAttribute(
    'href',
    '/contacts/p-ella'
  );
});

test('closing asks before written text is thrown away', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/?compose=post');
  const sheet = page.getByRole('dialog', { name: 'Nytt innlegg' });
  // Nothing written: it just closes
  await sheet.locator('header').getByRole('button', { name: 'Lukk' }).click();
  await expect(sheet).toBeHidden();

  await page.getByRole('button', { name: 'Nytt innlegg' }).click();
  await sheet.getByRole('textbox', { name: 'Hva har skjedd?' }).fill('Halvskrevet');
  await page.keyboard.press('Escape');
  const ask = page.getByRole('alertdialog', { name: 'Forkaste innlegget?' });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Avbryt' }).click();
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('textbox', { name: 'Hva har skjedd?' })).toHaveValue('Halvskrevet');

  await sheet.locator('header').getByRole('button', { name: 'Lukk' }).click();
  await ask.getByRole('button', { name: 'Forkast' }).click();
  await expect(sheet).toBeHidden();
});

/**
 * A phone with the keyboard up: only the top 55 % of the window can be seen
 * (window.visualViewport), drawn as a grey block where the keyboard would be.
 */
async function keyboardUp(page: Page) {
  await page.addInitScript(() => {
    const view = new EventTarget();
    const sizes: Record<string, () => number> = {
      offsetTop: () => 0,
      offsetLeft: () => 0,
      pageTop: () => scrollY,
      pageLeft: () => scrollX,
      width: () => innerWidth,
      height: () => Math.round(innerHeight * 0.55),
      scale: () => 1
    };
    for (const [key, get] of Object.entries(sizes)) Object.defineProperty(view, key, { get });
    Object.defineProperty(window, 'visualViewport', { get: () => view });
  });
}

async function drawKeyboard(page: Page) {
  await page.evaluate(() => {
    const keyboard = document.createElement('div');
    keyboard.popover = 'manual';
    keyboard.style.cssText =
      'inset:auto 0 0;top:auto;width:100%;height:45%;margin:0;border:0;background:#c9ccd3';
    document.body.append(keyboard);
    keyboard.showPopover();
  });
}

test('the «@» list stays above the keyboard on a phone, and closes only when asked', async ({
  page
}) => {
  await keyboardUp(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?compose=post');
  const sheet = page.getByRole('dialog', { name: 'Nytt innlegg' });
  const text = sheet.getByRole('textbox', { name: 'Hva har skjedd?' });
  await text.fill(Array.from({ length: 7 }, (_, i) => `Linje ${i + 1}`).join('\n') + '\n');
  await text.pressSequentially('Tur med @');
  const list = page.getByRole('list', { name: 'Personer å nevne' });
  await expect(list.getByRole('button').first()).toBeVisible();

  // Over the caret, since the keyboard leaves too little room under it
  const seen = Math.round(844 * 0.55);
  // The box around the list, which scrolls when the list is longer
  const at = await list.locator('..').boundingBox();
  const field = await text.boundingBox();
  if (!at || !field) throw new Error('no box');
  expect(at.y).toBeGreaterThanOrEqual(0);
  expect(at.y + at.height).toBeLessThanOrEqual(seen);
  expect(at.y + at.height).toBeLessThan(field.y + field.height - 20);
  await drawKeyboard(page);
  await expect(page).toHaveScreenshot('composer-mention-keyboard-phone-light.png');

  // The keyboard going down blurs the field; the list stays
  await text.evaluate((el) => el.blur());
  await expect(list).toBeVisible();
  // A press outside closes it, and so does Escape (not the sheet)
  await sheet.getByRole('heading', { name: 'Nytt innlegg' }).click();
  await expect(list).toBeHidden();
  await text.pressSequentially(' @El');
  await expect(list).toBeVisible();
  await text.press('Escape');
  await expect(list).toBeHidden();
  await expect(sheet).toBeVisible();
  // The «@word» ending closes it too
  await text.pressSequentially('l');
  await expect(list).toBeVisible();
  await text.pressSequentially(' ');
  await expect(list).toBeHidden();
});

test('a post is sent again when the network fails, and made only once', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?compose=post');
  const store = storeOf(page);
  const sheet = page.getByRole('dialog', { name: 'Nytt innlegg' });
  await sheet.getByRole('textbox', { name: 'Hva har skjedd?' }).fill('Første tur med nye ski');
  await sheet
    .locator('input[type="file"]')
    .first()
    .setInputFiles([photo('ski', '#dbe7f3', '#5b7fa6')]);

  // No answer, three times (the first try and two more): it says so in words, with «Prøv igjen»
  const keys: string[] = [];
  let down = true;
  await page.route('**/api/posts', async (route) => {
    keys.push((await route.request().headerValue('idempotency-key')) ?? '');
    return down ? route.abort('internetdisconnected') : route.fallback();
  });
  await sheet.getByRole('button', { name: 'Del' }).click();
  await expect(sheet.getByRole('alert')).toHaveText(
    'Kunne ikke dele innlegget. Fikk ikke kontakt. Sjekk nettet og prøv igjen.',
    { timeout: 10_000 }
  );
  expect(keys).toHaveLength(3);
  expect(store?.created).toHaveLength(0);

  // Back on the net: the post goes, and the photo, which gets no answer once, is sent again
  down = false;
  let uploads = 0;
  await page.route('**/api/posts/*/media', (route) =>
    ++uploads === 1 ? route.abort('failed') : route.fallback()
  );
  await sheet.getByRole('button', { name: 'Prøv igjen' }).click();
  await expect(page.getByText('Innlegget er delt')).toBeVisible({ timeout: 10_000 });
  // The same key every time, so the server could never make it twice
  expect(keys).toHaveLength(4);
  expect(new Set(keys).size).toBe(1);
  expect(uploads).toBe(2);
  expect(store?.created).toHaveLength(1);
  expect(store?.created[0]?.media).toHaveLength(1);
  await expect(page.locator('[data-post]', { hasText: 'Første tur med nye ski' })).toHaveCount(1);
});

test('the + sheet opens the composer on Hjem', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/contacts');
  await page.getByRole('button', { name: 'Legg til', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Legg til' })
    .getByRole('link', { name: 'Bilder' })
    .click();
  await expect(page.getByRole('dialog', { name: 'Nytt innlegg' })).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname === '/' && !url.search);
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
  await page.goto('/');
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
  await phone.goto('/?compose=post');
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
