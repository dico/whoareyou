// Opens every page once before the tests start, so the Vite dev server has compiled the
// app and bundled its dependencies. A cold server answers the first page loads slowly when
// all workers ask at once, and those tests then time out (docs/testing.md).
import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { chromium, type FullConfig } from '@playwright/test';

const ROUTES = join(import.meta.dirname, '..', 'src', 'routes');

/** One URL per page in src/routes: route groups dropped, parameters filled with "x". */
function pagePaths(dir = ROUTES): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pagePaths(path);
    if (entry.name !== '+page.svelte') return [];
    const segments = relative(ROUTES, dir)
      .split(sep)
      .filter((s) => s && !/^\(.*\)$/.test(s))
      .map((s) => (s.startsWith('[') ? 'x' : s));
    return [`/v2/${segments.join('/')}`];
  });
}

export default async function warmUp(config: FullConfig): Promise<void> {
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) return;
  const browser = await chromium.launch();
  const page = await browser.newPage();
  // Without the faked API the pages ask for a login or show an error: that is fine, their
  // code is loaded all the same. The style guide comes first: it uses most components.
  const paths = ['/v2/_ui', ...pagePaths().filter((p) => p !== '/v2/_ui')];
  for (const path of paths) {
    await page.goto(new URL(path, baseURL).href, { waitUntil: 'networkidle', timeout: 120_000 });
  }
  await browser.close();
}
