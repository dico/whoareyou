<!--
  App frame: sidebar with labels (desktop), icon rail (tablet), top bar + bottom bar (phone).
  Generic: the app passes in the links, so this file knows nothing about whoareyou's menu.
  Design: _design/a-oversikt (proto.js + app.css "Shell"). Phase 2 adds search, the + sheet and the user menu.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { ShellLink } from './shell.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  let {
    brand,
    links,
    bottomLinks,
    title,
    footer,
    children
  }: {
    brand: { href: string; logo: string; name: string };
    links: ShellLink[];
    bottomLinks: ShellLink[];
    /** Shown in the phone's top bar. */
    title: string;
    footer?: Snippet;
    children: Snippet;
  } = $props();
</script>

<div class="app">
  <aside class="side">
    <a class="brand" href={brand.href}>
      <img src={brand.logo} alt="" width="30" height="30" />
      <span>{brand.name}</span>
    </a>
    <nav aria-label={t('shell.mainMenu')}>
      {#each links as link (link.href)}
        <a class="nav-item" href={link.href} aria-current={link.current ? 'page' : undefined}>
          <link.icon />
          <span>{link.label}</span>
        </a>
      {/each}
    </nav>
    <div class="spacer"></div>
    {#if footer}<div class="side-foot">{@render footer()}</div>{/if}
  </aside>

  <div class="main">
    <header class="topbar">
      <img src={brand.logo} alt="" width="26" height="26" />
      <span class="title">{title}</span>
    </header>
    <main class="page">
      {@render children()}
    </main>
  </div>

  <nav class="bottomnav" aria-label={t('shell.mainMenu')} style:--cols={bottomLinks.length}>
    {#each bottomLinks as link (link.href)}
      <a href={link.href} aria-current={link.current ? 'page' : undefined}>
        <link.icon />
        <span>{link.label}</span>
      </a>
    {/each}
  </nav>
</div>

<style>
  .app {
    display: grid;
    grid-template-columns: var(--side-w) minmax(0, 1fr);
    min-height: 100dvh;
  }

  .side {
    position: sticky;
    top: 0;
    height: 100dvh;
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    padding: var(--s5) var(--s3) var(--s4);
    border-right: 1px solid var(--border);
    background: var(--bg);
  }

  .side nav {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: 0 var(--s2) var(--s4);
  }

  .brand span {
    font-family: var(--font-display);
    font-weight: var(--display-weight);
    font-size: var(--t-lg);
    letter-spacing: var(--display-tracking);
  }

  .nav-item {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: 9px var(--s3);
    border-radius: var(--radius-md);
    color: var(--text-2);
    font-weight: 500;
    transition:
      background var(--fast),
      color var(--fast);
  }

  .nav-item:hover {
    background: var(--surface-hover);
    color: var(--text);
  }

  .nav-item[aria-current='page'] {
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--shadow-sm);
  }

  .nav-item[aria-current='page'] :global(.lucide) {
    color: var(--primary);
  }

  .spacer {
    flex: 1;
  }

  .main {
    min-width: 0;
  }

  .topbar,
  .bottomnav {
    display: none;
  }

  .page {
    max-width: 1160px;
    margin: 0 auto;
    padding: var(--s8) var(--s10) var(--s16);
  }

  /* Tablet: icon rail with short labels */
  @media (width <= 1099px) and (width >= 768px) {
    .app {
      grid-template-columns: var(--rail-w) minmax(0, 1fr);
    }

    .side {
      padding: var(--s4) var(--s2);
    }

    .brand {
      justify-content: center;
      padding: 0 0 var(--s4);
    }

    .brand span {
      display: none;
    }

    .nav-item {
      flex-direction: column;
      gap: 3px;
      padding: var(--s2) 2px;
      font-size: var(--t-2xs);
      text-align: center;
    }

    .page {
      padding: var(--s6) var(--s6) var(--s12);
    }

    /* Footer links show only their icon on the rail; the text stays for screen readers. */
    .side-foot {
      display: flex;
      justify-content: center;
    }

    .side-foot :global(span) {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }

  /* Phone: top bar + bottom bar */
  @media (width <= 767px) {
    .app {
      grid-template-columns: minmax(0, 1fr);
    }

    .side {
      display: none;
    }

    .topbar {
      position: sticky;
      top: 0;
      z-index: 40;
      display: flex;
      align-items: center;
      gap: var(--s3);
      padding: calc(env(safe-area-inset-top) + 10px) var(--s4) 10px;
      background: color-mix(in sRGB, var(--bg) 88%, transparent);
      backdrop-filter: saturate(1.4) blur(14px);
    }

    .topbar .title {
      font-family: var(--font-display);
      font-weight: var(--display-weight);
      letter-spacing: var(--display-tracking);
      font-size: var(--t-xl);
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .bottomnav {
      position: fixed;
      inset: auto 0 0;
      z-index: 40;
      display: grid;
      grid-template-columns: repeat(var(--cols), 1fr);
      align-items: center;
      height: calc(var(--bottomnav-h) + env(safe-area-inset-bottom));
      padding-bottom: env(safe-area-inset-bottom);
      background: color-mix(in sRGB, var(--surface) 92%, transparent);
      backdrop-filter: saturate(1.4) blur(14px);
      border-top: 1px solid var(--border);
    }

    .bottomnav a {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      min-height: var(--tap);
      font-size: var(--t-2xs);
      font-weight: 500;
      color: var(--text-3);
    }

    .bottomnav a[aria-current='page'] {
      color: var(--primary);
    }

    .bottomnav :global(.lucide) {
      width: var(--icon-lg);
      height: var(--icon-lg);
    }

    .page {
      padding: var(--s2) var(--s4) calc(var(--bottomnav-h) + var(--s10));
    }
  }
</style>
