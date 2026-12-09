// Posts on a phone with a touch screen (the owner's notes from the PWA, 9 December): the day
// in «Endre innlegget» opens the phone's own date picker, the sheet keeps to what the keyboard
// leaves of the screen, the photo viewer works as a phone's gallery (swipe, pull down, pinch),
// and a video never plays on its own in the timeline.
import type { CDPSession, Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';
import { fakePosts, newStore, TIMELINE } from './posts.ts';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-05T12:00:00+01:00'));
});

async function editPost(page: Page, uuid: string) {
  await page.goto('/');
  const card = page.locator(`[data-post="${uuid}"]`);
  await card.getByRole('button', { name: 'Valg for innlegget' }).click();
  // On a phone the ⋯ menu is a sheet
  await page
    .getByRole('dialog', { name: 'Valg for innlegget' })
    .getByRole('button', { name: 'Endre', exact: true })
    .click();
  return page.getByRole('dialog', { name: 'Endre innlegget' });
}

test('the day chip in «Endre innlegget» is the date field itself under a finger', async ({
  page
}) => {
  const sheet = await editPost(page, 't-snow');
  const chip = sheet.getByRole('button', { name: /^Når skjedde det:/ });
  await expect(chip).toBeVisible();
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);

  // A tap on the chip lands on the date field (iOS opens its picker only for that), and a tap
  // on its × still clears the day
  const box = await chip.boundingBox();
  if (!box) throw new Error('no chip');
  const hit = await page.evaluate(
    ({ x, y }) => (document.elementFromPoint(x, y) as HTMLInputElement | null)?.type,
    { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  );
  expect(hit).toBe('date');

  const field = sheet.locator('input[type="date"]');
  await field.fill('2026-12-01');
  await expect(sheet.getByRole('button', { name: 'Når skjedde det: 1. des.' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Tøm: 1. des.' }).click();
  await expect(sheet.getByRole('button', { name: 'Når skjedde det: I dag' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('edit-day-phone.png') });
});

test('«Endre innlegget» keeps to what the keyboard leaves of the screen', async ({ page }) => {
  // The keyboard is up and iOS has pushed the page 150 px up to show the caret: only 150–570
  // of the window can be seen
  await page.addInitScript(() => {
    const view = new EventTarget();
    const sizes: Record<string, () => number> = {
      offsetTop: () => 150,
      offsetLeft: () => 0,
      pageTop: () => scrollY + 150,
      pageLeft: () => scrollX,
      width: () => innerWidth,
      height: () => 420,
      scale: () => 1
    };
    for (const [key, get] of Object.entries(sizes)) Object.defineProperty(view, key, { get });
    Object.defineProperty(window, 'visualViewport', { get: () => view });
  });
  const sheet = await editPost(page, 't-snow');
  await expect(sheet).toBeVisible();
  await expect
    .poll(async () => {
      const box = await sheet.boundingBox();
      return box && [Math.round(box.y), Math.round(box.height)];
    })
    .toEqual([150, 420]);
  // The heading and «Lagre» at the top of what can be seen, the toolbar at its bottom
  const heading = await sheet.getByRole('heading', { name: 'Endre innlegget' }).boundingBox();
  expect(heading && heading.y >= 150).toBe(true);
  const tools = await sheet
    .locator('footer')
    .getByRole('button', { name: 'Legg til bilder' })
    .boundingBox();
  expect(tools && tools.y + tools.height <= 570).toBe(true);
  // Showing the caret scrolls the content, never the sheet with its header: nothing in it
  // reaches past it (a label for screen readers once did)
  expect(await sheet.evaluate((d) => d.scrollHeight - d.clientHeight)).toBeLessThanOrEqual(0);
  const text = sheet.getByRole('textbox', { name: 'Hva har skjedd?' });
  await text.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  const top = await text.boundingBox();
  expect(top && top.y >= 150).toBe(true);
  await expect(sheet.getByRole('heading', { name: 'Endre innlegget' })).toBeInViewport();
  expect(await sheet.evaluate((d) => d.scrollTop)).toBe(0);
  await page.screenshot({ path: test.info().outputPath('edit-keyboard-phone.png') });
});

/** One finger, or two, moved on the touch screen in small steps. */
async function touch(
  cdp: CDPSession,
  paths: { from: { x: number; y: number }; to: { x: number; y: number } }[],
  steps = 10
) {
  const at = (i: number) =>
    paths.map((p, id) => ({
      id,
      x: p.from.x + ((p.to.x - p.from.x) * i) / steps,
      y: p.from.y + ((p.to.y - p.from.y) * i) / steps
    }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('the photo viewer swipes, zooms and closes like a phone gallery', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-post="t-snow"]').getByRole('button', { name: 'Bilde 1 av 5' }).click();
  const viewer = page.getByRole('dialog', { name: 'Bilder' });
  await expect(viewer.getByText('Bilde 1 av 5', { exact: true })).toBeVisible();
  const frame = viewer.locator('.frame');
  const box = await frame.boundingBox();
  if (!box) throw new Error('no frame');
  const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const cdp = await page.context().newCDPSession(page);

  // Sideways to the next and back; the one before lies ready beside it
  await touch(cdp, [{ from: { x: mid.x + 120, y: mid.y }, to: { x: mid.x - 120, y: mid.y } }]);
  await expect(viewer.getByText('Bilde 2 av 5', { exact: true })).toBeVisible();
  await expect(frame.locator('.slide')).toHaveCount(3);
  await touch(cdp, [{ from: { x: mid.x - 120, y: mid.y }, to: { x: mid.x + 120, y: mid.y } }]);
  await expect(viewer.getByText('Bilde 1 av 5', { exact: true })).toBeVisible();

  // Half a swipe, held: the photos follow the finger
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ id: 0, x: mid.x + 100, y: mid.y }]
  });
  for (const x of [mid.x + 60, mid.x, mid.x - 40]) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ id: 0, x, y: mid.y }]
    });
  }
  await page.screenshot({ path: test.info().outputPath('viewer-swiping-phone.png') });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await expect(viewer.getByText('Bilde 1 av 5', { exact: true })).toBeVisible();

  // Two fingers apart zoom in; the page itself is not zoomed
  await touch(cdp, [
    { from: { x: mid.x - 30, y: mid.y }, to: { x: mid.x - 120, y: mid.y } },
    { from: { x: mid.x + 30, y: mid.y }, to: { x: mid.x + 120, y: mid.y } }
  ]);
  await expect
    .poll(() =>
      frame
        .locator('.slide.current')
        .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a)
    )
    .toBeGreaterThan(2);
  expect(await page.evaluate(() => visualViewport?.scale)).toBe(1);
  await page.screenshot({ path: test.info().outputPath('viewer-zoomed-phone.png') });
  // A zoomed photo is moved, not swiped away
  await touch(cdp, [{ from: { x: mid.x + 60, y: mid.y }, to: { x: mid.x - 60, y: mid.y } }]);
  await expect(viewer.getByText('Bilde 1 av 5', { exact: true })).toBeVisible();
  // Two taps zoom back out
  await page.touchscreen.tap(mid.x, mid.y);
  await page.touchscreen.tap(mid.x, mid.y);
  await expect
    .poll(() => frame.locator('.slide.current').evaluate((el) => getComputedStyle(el).transform))
    .toBe('none');

  // Pulled down, it closes
  await touch(cdp, [{ from: { x: mid.x, y: mid.y - 100 }, to: { x: mid.x, y: mid.y + 200 } }]);
  await expect(viewer).toBeHidden();
});

test('a video in the timeline never plays on its own, only in the viewer', async ({ page }) => {
  const store = newStore();
  const first = TIMELINE[0];
  if (!first) throw new Error('no post to copy');
  store.created.push({
    ...first,
    uuid: 't-video',
    body: 'Første skitur',
    media: [
      {
        id: 9001,
        file_path: '/uploads/posts/ski-video.mp4',
        // No poster: the timeline shows the video's first frame
        medium_path: null as unknown as string,
        thumbnail_path: null as unknown as string,
        file_type: 'video/mp4',
        original_name: 'ski.mp4'
      },
      ...first.media.slice(0, 1)
    ]
  });
  await fakePosts(page, store);
  await page.goto('/');
  const card = page.locator('[data-post="t-video"]');
  // Its first frame in the timeline (and in the strip of the closed viewer)
  await expect(card.locator('video').first()).toBeAttached();

  // In the timeline: muted, paused, and nothing anywhere that starts by itself
  const videos = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('video')].map((v) => ({
        autoplay: v.autoplay,
        muted: v.muted,
        open: Boolean(v.closest('dialog[open]'))
      }))
    );
  expect((await videos()).every((v) => !v.autoplay && v.muted)).toBe(true);

  // Opened with a tap it plays, and closing the viewer takes it away
  await card.getByRole('button', { name: 'Bilde 1 av 2' }).click();
  const viewer = page.getByRole('dialog', { name: 'Bilder' });
  await expect(viewer.locator('video[autoplay]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  expect((await videos()).filter((v) => v.autoplay)).toEqual([]);
});
