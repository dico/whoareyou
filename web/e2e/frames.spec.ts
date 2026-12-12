// Frames and nginx's security headers (docs/security-network.md, «HTTP headers on the pages»): the info
// screen may be shown in a frame on any site, the rest of the app on none.
//
// The page on another site is infoskjerm.example (faked). The test servers have private
// addresses, which Chromium keeps a public page from framing (Local Network Access), so that
// check is off here; a real info-screen system and the app are both on the internet.
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures.ts';

test.use({ launchOptions: { args: ['--disable-features=LocalNetworkAccessChecks'] } });

/** Opens the other site's page with the app's `paths` in frames. */
async function embed(page: Page, baseURL: string | undefined, ...paths: string[]) {
  const frames = paths.map(
    (path) => `<iframe src="${new URL(path, baseURL).href}" width="1280" height="720"></iframe>`
  );
  await page.route('http://infoskjerm.example/', (route) =>
    route.fulfill({ contentType: 'text/html', body: `<!doctype html>${frames.join('')}` })
  );
  await page.goto('http://infoskjerm.example/');
}

const PICTURE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#4f7cac"/></svg>';

test('the info screen is shown in a frame on another site, with its pictures', async ({
  page,
  baseURL
}) => {
  await page.route(
    (url) => url.pathname.startsWith('/api/signage/'),
    (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.startsWith('/api/signage/media/')) {
        return route.fulfill({ contentType: 'image/svg+xml', body: PICTURE });
      }
      return route.fulfill({
        json: {
          config: {
            display_mode: 'slideshow',
            slide_interval: 10,
            show_body: true,
            show_contact_name: true,
            show_reactions: false,
            show_comments: false,
            show_date: true,
            max_posts: 3,
            feed_layout: 'horizontal',
            multi_image: 'rotate',
            image_fit: 'cover'
          },
          posts: [
            {
              body: 'Første tur på ski',
              post_date: '2026-12-01T10:00:00.000Z',
              contact_names: ['Ella'],
              author_name: 'Kari',
              images: [
                {
                  file_path: '/uploads/posts/ski.webp',
                  thumbnail_path: '/uploads/posts/ski_t.webp'
                }
              ],
              reactions: 0,
              comments: []
            }
          ]
        }
      });
    }
  );
  await page.setViewportSize({ width: 1300, height: 760 });
  await embed(page, baseURL, '/signage/tok-stua');
  const frame = page.frameLocator('iframe');
  await expect(frame.locator('.slide.active')).toContainText('Første tur på ski');
  const shown = frame.locator('.slide.active img');
  await expect
    .poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
});

// Signed in, so the app would show everything if it let itself be framed.
test('in a frame on another site, any other page of the app shows nothing', async ({
  page,
  baseURL
}) => {
  await embed(page, baseURL, '/contacts', '/signage/tok-stua/x');
  const frames = [page.frameLocator('iframe').first(), page.frameLocator('iframe').last()];
  for (const frame of frames) {
    // Built, nginx refuses both (frame-ancestors, and a 404 for /signage/x/y). In dev it lets
    // them in, and the app itself (routes/+layout.svelte) starts but shows nothing.
    if (!process.env.E2E_BUILT) await expect(frame.locator('.toaster')).toBeAttached();
    await expect(frame.getByRole('navigation')).toHaveCount(0);
    await expect(frame.getByRole('link')).toHaveCount(0);
    await expect(frame.getByRole('heading')).toHaveCount(0);
  }
});

// Only the built app is served by nginx (isolated-test.sh … e2e-built).
test('nginx lets any site frame the info screen, and no site the rest', async ({ request }) => {
  test.skip(!process.env.E2E_BUILT, 'the headers come from nginx (e2e-built)');
  for (const path of ['/signage/tok-stua', '/signage/tok-stua/']) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(response.headers()['x-frame-options'], path).toBeUndefined();
    expect(response.headers()['content-security-policy'], path).toContain('frame-ancestors * ');
  }
  // Deeper under /signage/ would be the app's 404 page, which links on to the whole app.
  for (const path of ['/signage/', '/signage/tok-stua/x', '/signage/a.b']) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(404);
    expect(response.headers()['x-frame-options'], path).toBe('DENY');
  }
  for (const path of ['/', '/contacts', '/w/abc', '/signage', '/sw.js']) {
    const headers = (await request.get(path)).headers();
    expect(headers['x-frame-options'], path).toBe('DENY');
    expect(headers['content-security-policy'], path).toContain("frame-ancestors 'none'");
    expect(headers['x-content-type-options'], path).toBe('nosniff');
    expect(headers['referrer-policy'], path).toBe('strict-origin-when-cross-origin');
  }
  // No version in the Server header (server_tokens off)
  expect((await request.get('/')).headers()['server']).toBe('nginx');
});
