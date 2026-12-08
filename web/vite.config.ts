import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig(({ mode }) => {
  // DEV_PROXY_TARGET: where v1 and the API run in dev (see web/README.md).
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
        // SPA: no server rendering, one fallback page that nginx serves for every /v2 path.
        adapter: adapter({ fallback: '200.html' }),
        paths: { base: '/v2' },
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
        // v1's translations: one source for both versions until the switch (plan §10, 2026-12-05).
        '#locales': fileURLToPath(new URL('../frontend/locales', import.meta.url))
      }
    },
    server: {
      // Dev host names besides localhost and IPs, e.g. whoareyou.local (DEV_ALLOWED_HOSTS, comma-separated).
      allowedHosts: env.DEV_ALLOWED_HOSTS ? env.DEV_ALLOWED_HOSTS.split(',') : [],
      // shared/contracts and frontend/locales live outside web/.
      fs: { allow: ['..'] },
      // Everything outside /v2 (v1, /api, /uploads) goes to the running app, so v1 and v2
      // share one origin in dev just like in prod, and with it the login in localStorage.
      proxy: {
        '^/(?!v2(?:/|$)).*': { target, changeOrigin: true }
      }
    },
    test: {
      expect: { requireAssertions: true },
      include: ['src/**/*.{test,spec}.{js,ts}'],
      environment: 'node'
    }
  };
});
