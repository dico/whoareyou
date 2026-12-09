// A post about many people on a phone: the header («Robert med Anne Lisbeth, Arne, Harald,
// Christine og Teo») wraps between the names. It once ran past the screen as one line, under
// the ⋯ button, and iOS zoomed out the whole page to fit it (the owner's note, 9 Dec).
import type { Locator } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { fakePosts, newStore, TIMELINE } from './posts.ts';

const person = (uuid: string, first_name: string) => ({
  uuid,
  first_name,
  last_name: 'Andresen',
  avatar: null,
  close: true
});

test('a post about many people wraps its header, and the page stays the width of the phone', async ({
  page
}) => {
  const store = newStore();
  const first = TIMELINE[0];
  if (!first) throw new Error('no post to copy');
  store.created.push({
    ...first,
    uuid: 't-many',
    media: [],
    people: [
      person('p-anne', 'Anne Lisbeth'),
      person('p-arne', 'Arne'),
      person('p-harald', 'Harald'),
      person('p-christine', 'Christine'),
      person('p-teo', 'Teo'),
      person('p-veronica', 'Veronica')
    ]
  });
  await fakePosts(page, store);
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  const post = page.locator('[data-post="t-many"]');
  await expect(post.getByRole('link', { name: 'Veronica' })).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  const line = await post.locator('header .line').boundingBox();
  const menu = await post.locator('header').getByRole('button').last().boundingBox();
  expect(line && menu && line.x + line.width <= menu.x).toBe(true);
});

/**
 * How far past the ⋯ button the text in the header reaches, in px (0 or less: it stays clear),
 * measured on the words themselves: the box around them is as wide as the room, whatever they do.
 */
const pastMenu = (header: Locator) =>
  header.evaluate((head) => {
    const menu = head.querySelector('[aria-haspopup="menu"]');
    const who = head.querySelector('.who');
    if (!menu || !who) throw new Error('no header');
    const range = document.createRange();
    range.selectNodeContents(who);
    const right = Math.max(...[...range.getClientRects()].map((r) => r.right));
    return right - menu.getBoundingClientRect().left;
  });

test.describe('on a touch phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('names, groups and the place in a post header stay clear of ⋯', async ({ page }) => {
    const store = newStore();
    const first = TIMELINE[0];
    if (!first) throw new Error('no post to copy');
    const far = (uuid: string, first_name: string, last_name: string) => ({
      ...person(uuid, first_name),
      last_name,
      close: false
    });
    store.created.push({
      ...first,
      uuid: 't-names',
      media: [],
      place: 'Sommerhuset på Storfosna, Ørland kommune',
      author: { uuid: 'p-kari', name: 'Kari-Mette Nordby', avatar: null },
      people: [
        far('p-anne', 'Anne Lisbeth', 'Kristiansen-Hagen'),
        far('p-bjornar', 'Bjørnar', 'Strøm-Andreassen'),
        far('p-christine', 'Christine Margrethe', 'Wessel-Berg')
      ],
      ...{
        groups: [
          { uuid: 'g-fosen', name: 'FOSEN UTVIKLING AS', type: 'company', logo: null },
          { uuid: 'g-lag', name: 'Ørland Seilforening Juniorgruppe', type: 'club', logo: null }
        ]
      }
    });
    await fakePosts(page, store);
    await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
    await page.goto('/');

    const post = page.locator('[data-post="t-names"]');
    await expect(post.getByRole('link', { name: 'FOSEN UTVIKLING AS' })).toBeVisible({
      timeout: 20_000
    });
    await post.screenshot({ path: test.info().outputPath('post-names-phone.png') });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    expect(await pastMenu(post.locator('header').first())).toBeLessThanOrEqual(0);
  });
});
