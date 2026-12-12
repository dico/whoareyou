import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { sveltekit, type Config } from '@sveltejs/kit/vite';

/** The hash of the inline theme script in app.html, for script-src. */
function themeScriptHash(): `sha256-${string}` {
  const html = readFileSync(new URL('./src/app.html', import.meta.url), 'utf8');
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (script === undefined) throw new Error('app.html: the theme script is missing');
  return `sha256-${createHash('sha256').update(script).digest('base64')}`;
}

/**
 * The Content-Security-Policy of the built app (docs/security-network.md, «HTTP headers on the pages»).
 * SvelteKit puts it in a <meta> tag in 200.html and adds the hash of its own start script to
 * script-src; nginx sends what a meta tag cannot carry (frame-ancestors). Only in the build: the
 * Vite dev server injects scripts and styles of its own and talks to its websocket.
 */
function csp(): NonNullable<Config['csp']> {
  return {
    mode: 'hash',
    directives: {
      'default-src': ['self'],
      // The app's own files, and the theme script in app.html by its hash.
      'script-src': ['self', themeScriptHash()],
      // style="" in the markup (Svelte builds the DOM from HTML templates, and app.html).
      'style-src': ['self', 'unsafe-inline'],
      // Uploads and the API (self); pictures in link cards and on shop products straight from
      // their sites, and the map tiles (https:); the QR code for two-step login (data:); and
      // pictures chosen on the device, shown before they are uploaded (blob:).
      'img-src': ['self', 'https:', 'data:', 'blob:'],
      'media-src': ['self'],
      'font-src': ['self'],
      // The API, the event stream (/api/events) and SvelteKit's version check.
      'connect-src': ['self'],
      'worker-src': ['self'],
      'manifest-src': ['self'],
      'frame-src': ['none'],
      'object-src': ['none'],
      'base-uri': ['self'],
      'form-action': ['self']
    }
  };
}

export default defineConfig(({ command, mode }) => {
  // DEV_PROXY_TARGET: where the API runs in dev (see web/README.md).
  const env = loadEnv(mode, process.cwd(), 'DEV_');
  const target = env.DEV_PROXY_TARGET || 'http://localhost:8080';

  return {
    plugins: [
      sveltekit({
        compilerOptions: {
          // Runes everywhere except in dependencies. Can be removed in Svelte 6.
          runes: ({ filename }) =>
            filename.split(/[/\\]/).includes('node_modules') ? undefined : true
        },
        // SPA: no server rendering, one fallback page that nginx serves for every app path.
        adapter: adapter({ fallback: '200.html' }),
        ...(command === 'build' ? { csp: csp() } : {}),
        // An open tab asks for the version now and then; once a deploy has replaced it, the next
        // navigation loads the page afresh instead of asking for code files that are gone.
        version: { pollInterval: 60_000 }
      })
    ],
    resolve: {
      // Same mapping as "paths" in tsconfig.json. Not a package import, because shared/ is
      // outside web/ and npm links (symlinks) don't work on the SMB share.
      alias: {
        '#contracts': fileURLToPath(new URL('../shared/contracts/src/index.ts', import.meta.url)),
        // The translations (src/locales), as in tsconfig.json.
        '#locales': fileURLToPath(new URL('./src/locales', import.meta.url))
      }
    },
    server: {
      // Dev host names besides localhost and IPs, e.g. whoareyou.dev.krokenlab.no (DEV_ALLOWED_HOSTS, comma-separated).
      allowedHosts: env.DEV_ALLOWED_HOSTS ? env.DEV_ALLOWED_HOSTS.split(',') : [],
      // shared/contracts lives outside web/.
      fs: { allow: ['..'] },
      // The API and the uploaded files come from the running app, so the app and the API
      // share one origin in dev just like in prod (and with it the login).
      proxy: {
        '^/(api|uploads)/': { target, changeOrigin: true }
      }
    },
    test: {
      expect: { requireAssertions: true },
      include: ['src/**/*.{test,spec}.{js,ts}'],
      environment: 'node'
    }
  };
});
