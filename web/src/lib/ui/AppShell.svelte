<!--
  App frame: sidebar with labels (desktop), icon rail (tablet), top bar + bottom bar with + (phone).
  Holds search (Ctrl K and /), the «Legg til» sheet and the user. Generic: the app passes in the
  links and actions, so this file knows nothing about whoareyou's menu. The family portal
  (routes/portal) uses it too, without search and «Legg til».
  Design: _design/a-oversikt (proto.js + app.css "Shell").
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Search from '@lucide/svelte/icons/search';
  import Plus from '@lucide/svelte/icons/plus';
  import ChevronLeft from '@lucide/svelte/icons/chevron-left';
  import Avatar from './Avatar.svelte';
  import Badge from './Badge.svelte';
  import IconButton from './IconButton.svelte';
  import ResizeHandle from './ResizeHandle.svelte';
  import Sheet from './Sheet.svelte';
  import type { ShellAction, ShellLink, ShellUser } from './shell.ts';
  import type { BackLink } from './page-meta.svelte.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  let {
    brand,
    links,
    bottomLinks,
    secondaryLinks = [],
    actions = [],
    user,
    title,
    back,
    bleed = false,
    onsearch,
    footer,
    children
  }: {
    brand: { href: string; logo: string; name: string };
    links: ShellLink[];
    /** Four links for the phone's bottom bar; + goes in the middle. */
    bottomLinks: ShellLink[];
    /** Low in the sidebar (Varsler, Innstillinger). The first one is the bell in the phone's top bar. */
    secondaryLinks?: ShellLink[];
    /** The «Legg til» sheet. None: no + in the menu or the bottom bar. */
    actions?: ShellAction[];
    user?: ShellUser;
    /** Shown in the phone's top bar. */
    title: string;
    back?: BackLink | null;
    /** Fill the space beside the menu, without the page's width and margins (the tree). */
    bleed?: boolean;
    /** Opens search. None: no search button and no Ctrl K. */
    onsearch?: () => void;
    footer?: Snippet;
    children: Snippet;
  } = $props();

  let adding = $state(false);
  // The sidebar can be dragged wider or narrower on desktop (ResizeHandle keeps the width).
  const SIDE_W = 248;
  let sideWidth = $state(SIDE_W);
  const bell = $derived(secondaryLinks[0]);
  const half = $derived(Math.ceil(bottomLinks.length / 2));
  const canAdd = $derived(actions.length > 0);
  const bottomCols = $derived(bottomLinks.length + (canAdd ? 1 : 0));

  // Ctrl K / ⌘K anywhere, and / when not typing, open search.
  function onkeydown(event: KeyboardEvent) {
    if (!onsearch) return;
    const typing =
      event.target instanceof HTMLElement &&
      (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName));
    if ((event.key === 'k' && (event.ctrlKey || event.metaKey)) || (event.key === '/' && !typing)) {
      event.preventDefault();
      onsearch();
    }
  }
</script>

<svelte:window {onkeydown} />

{#snippet navLink(link: ShellLink)}
  <a class="nav-item" href={link.href} aria-current={link.current ? 'page' : undefined}>
    <link.icon />
    <span class="text">{link.label}</span>
    {#if link.badge}
      <span class="count"><Badge count={link.count ?? 0} label={String(link.count)} /></span>
    {:else if link.count}<span class="count">{link.count}</span>{/if}
  </a>
{/snippet}

{#snippet bottomLink(link: ShellLink)}
  <a href={link.href} aria-current={link.current ? 'page' : undefined}>
    <link.icon />
    <span>{link.label}</span>
    {#if link.badge && link.count}<span class="bnb"><Badge count={link.count} /></span>{/if}
  </a>
{/snippet}

<div class="app" style:--side-w="{sideWidth}px">
  <aside class="side">
    <ResizeHandle
      bind:width={sideWidth}
      initial={SIDE_W}
      min={200}
      max={360}
      label={t('ui.resize')}
      storageKey="menu"
    />
    <a class="brand" href={brand.href}>
      <img src={brand.logo} alt="" width="30" height="30" />
      <span>{brand.name}</span>
    </a>
    {#if onsearch}
      <button type="button" class="side-search" onclick={onsearch}>
        <Search />
        <span class="text">{t('shell.search.open')}</span>
        <kbd>Ctrl K</kbd>
      </button>
    {/if}
    <nav aria-label={t('shell.mainMenu')}>
      {#each links as link (link.href)}
        {@render navLink(link)}
      {/each}
    </nav>
    {#if canAdd}
      <div class="nav-sep"></div>
      <button type="button" class="nav-item" onclick={() => (adding = true)}>
        <Plus />
        <span class="text">{t('shell.add.title')}</span>
      </button>
    {/if}
    <div class="spacer"></div>
    {#each secondaryLinks as link (link.href)}
      {@render navLink(link)}
    {/each}
    {#if user}
      <a class="side-user" href={user.href} title={user.name}>
        <Avatar name={user.name} src={user.src} size="sm" />
        <span class="text">{user.name}</span>
      </a>
    {/if}
    {#if footer}<div class="side-foot">{@render footer()}</div>{/if}
  </aside>

  <div class="main" class:bleed>
    <header class="topbar">
      {#if back}
        <IconButton icon={ChevronLeft} label={back.label} href={back.href} />
      {:else}
        <img class="logo" src={brand.logo} alt="" width="26" height="26" />
      {/if}
      <span class="title">{title}</span>
      {#if onsearch}
        <IconButton icon={Search} label={t('shell.search.open')} onclick={onsearch} />
      {/if}
      {#if bell}
        <IconButton icon={bell.icon} label={bell.label} href={bell.href} badge={bell.count} />
      {/if}
      {#if user}
        <a class="top-user" href={user.href} aria-label={user.name}>
          <Avatar name={user.name} src={user.src} size="sm" />
        </a>
      {/if}
    </header>
    <main class="page" class:bleed>
      {@render children()}
    </main>
  </div>

  <nav class="bottomnav" aria-label={t('shell.mainMenu')} style:--bottom-cols={bottomCols}>
    {#each bottomLinks.slice(0, half) as link (link.href)}
      {@render bottomLink(link)}
    {/each}
    {#if canAdd}
      <button
        type="button"
        class="add"
        aria-label={t('shell.add.title')}
        onclick={() => (adding = true)}
      >
        <span class="fab"><Plus /></span>
      </button>
    {/if}
    {#each bottomLinks.slice(half) as link (link.href)}
      {@render bottomLink(link)}
    {/each}
  </nav>
</div>

<Sheet bind:open={adding} title={t('shell.add.title')}>
  <ul class="add-grid">
    {#each actions as action (action.label)}
      <li>
        {#if action.onclick}
          {@const run = action.onclick}
          <!-- The sheet closes first: never a sheet on top of a sheet -->
          <button
            type="button"
            onclick={() => {
              adding = false;
              run();
            }}
          >
            <action.icon />
            {action.label}
          </button>
        {:else}
          <a href={action.href} onclick={() => (adding = false)}>
            <action.icon />
            {action.label}
          </a>
        {/if}
      </li>
    {/each}
  </ul>
</Sheet>

<style>
  .app {
    display: grid;
    grid-template-columns: var(--side-w) minmax(0, 1fr);
    min-height: 100dvh;
  }

  /* ── Sidebar ─────────────────────────────── */
  .side {
    position: sticky;
    top: 0;
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    height: 100dvh;
    padding: var(--s5) var(--s3) var(--s4);
    overflow-y: auto;
    border-right: var(--hairline) solid var(--border);
    background: var(--bg);
    scrollbar-width: none;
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
    font-size: var(--t-lg);
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
  }

  .side-search {
    display: flex;
    align-items: center;
    gap: var(--s2);
    margin: 0 0 var(--s3);
    padding: 9px var(--s3);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    box-shadow: var(--shadow-sm);
    color: var(--text-3);
    font-size: var(--t-sm);
    text-align: left;
  }

  .side-search:hover {
    border-color: var(--border-strong);
  }

  kbd {
    margin-left: auto;
    padding: 1px 5px;
    border: var(--hairline) solid var(--border);
    border-radius: 5px;
    color: var(--text-3);
    font: 500 var(--t-2xs) var(--font-body);
    white-space: nowrap;
  }

  .nav-item {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    padding: 9px var(--s3);
    border-radius: var(--radius-md);
    color: var(--text-2);
    font-weight: 500;
    text-align: left;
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

  .count {
    margin-left: auto;
    color: var(--text-3);
    font-size: var(--t-xs);
    font-variant-numeric: tabular-nums;
  }

  .nav-sep {
    height: var(--hairline);
    margin: var(--s3);
    background: var(--border);
  }

  .spacer {
    flex: 1;
  }

  .side-user {
    display: flex;
    align-items: center;
    gap: var(--s3);
    margin-top: var(--s1);
    padding: var(--s2) var(--s3);
    border-radius: var(--radius-md);
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .side-user:hover {
    background: var(--surface-hover);
  }

  .side-user .text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .side-foot {
    margin-top: var(--s1);
  }

  /* ── Main ────────────────────────────────── */
  .main {
    min-width: 0;
  }

  .main.bleed {
    display: flex;
    flex-direction: column;
    height: 100dvh;
  }

  .page.bleed {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;
    max-width: none;
    width: 100%;
    padding: 0;
  }

  .topbar,
  .bottomnav {
    display: none;
  }

  .page {
    max-width: var(--page-w);
    margin: 0 auto;
    padding: var(--s8) var(--s10) var(--s16);
  }

  /* ── Tablet: icon rail with short labels ─── */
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

    .brand span,
    .side-search .text,
    .side-search kbd,
    .count,
    .side-user .text {
      display: none;
    }

    .side-search {
      justify-content: center;
      padding: 10px;
    }

    .nav-item {
      flex-direction: column;
      gap: 3px;
      padding: var(--s2) 2px;
      font-size: var(--t-2xs);
      text-align: center;
    }

    .side-user {
      justify-content: center;
      padding: var(--s2) 0;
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

  /* ── Phone: top bar + bottom bar ─────────── */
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
      z-index: var(--z-bar);
      display: flex;
      align-items: center;
      gap: var(--s1);
      padding: calc(env(safe-area-inset-top) + 10px) var(--s3) 10px var(--s4);
      background: color-mix(in sRGB, var(--bg) 88%, transparent);
      backdrop-filter: saturate(1.4) blur(14px);
    }

    .topbar:has(> :global(a:first-child)) {
      padding-left: var(--s2);
    }

    .logo {
      margin-right: var(--s2);
    }

    .title {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      font-family: var(--font-display);
      font-size: var(--t-xl);
      font-weight: var(--display-weight);
      letter-spacing: var(--display-tracking);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .top-user {
      display: grid;
      place-items: center;
      width: var(--control-h);
      height: var(--control-h);
    }

    .bottomnav {
      position: fixed;
      inset: auto 0 0;
      z-index: var(--z-bar);
      display: grid;
      grid-template-columns: repeat(var(--bottom-cols, 5), 1fr);
      align-items: center;
      height: calc(var(--bottomnav-h) + env(safe-area-inset-bottom));
      padding-bottom: env(safe-area-inset-bottom);
      border-top: var(--hairline) solid var(--border);
      background: color-mix(in sRGB, var(--surface) 92%, transparent);
      backdrop-filter: saturate(1.4) blur(14px);
    }

    .bottomnav a,
    .bottomnav .add {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      min-height: var(--tap);
      color: var(--text-3);
      font-size: var(--t-2xs);
      font-weight: 500;
    }

    .bottomnav a {
      position: relative;
    }

    /* The unread count sits on the icon's corner */
    .bnb {
      position: absolute;
      top: 2px;
      left: calc(50% + 4px);
    }

    .bottomnav a[aria-current='page'] {
      color: var(--primary);
    }

    .bottomnav :global(.lucide) {
      width: var(--icon-lg);
      height: var(--icon-lg);
    }

    .fab {
      display: grid;
      place-items: center;
      width: 48px;
      height: 48px;
      border-radius: var(--radius-full);
      background: var(--primary);
      box-shadow: var(--shadow-md);
      color: var(--on-primary);
    }

    .page {
      padding: var(--s2) var(--s4) calc(var(--bottomnav-h) + var(--s10));
    }

    .page.bleed {
      padding: 0 0 calc(var(--bottomnav-h) + env(safe-area-inset-bottom));
    }
  }

  /* ── «Legg til» ──────────────────────────── */
  .add-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: var(--s2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .add-grid a,
  .add-grid button {
    display: flex;
    width: 100%;
    flex-direction: column;
    align-items: center;
    gap: var(--s2);
    padding: var(--s4) var(--s2);
    border-radius: var(--radius-lg);
    background: var(--surface-2);
    font-size: var(--t-sm);
    font-weight: 550;
    transition: background var(--fast);
  }

  .add-grid a:hover,
  .add-grid button:hover {
    background: var(--primary-subtle);
  }

  .add-grid :global(.lucide) {
    width: 24px;
    height: 24px;
    color: var(--primary);
  }

  /* Printing (the overview table): only the page, at full height */
  @media print {
    .app {
      display: block;
      min-height: 0;
    }

    .side,
    .topbar,
    .bottomnav {
      display: none !important;
    }

    .main.bleed,
    .page.bleed {
      display: block;
      height: auto;
      padding: 0;
    }
  }
</style>
