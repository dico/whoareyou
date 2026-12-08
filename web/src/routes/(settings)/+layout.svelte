<!--
  Profile and settings. The hub (/settings) shows the sections as tiles at every width, and
  each page has a back link to it. On a computer the pages also have the sections as a menu
  beside them (it can be dragged wider, and has no scroll area of its own). Family
  administration is still in v1.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { page } from '$app/state';
  import { createQuery } from '@tanstack/svelte-query';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { SETTINGS_PATH, v2Path, withoutBase } from '#lib/domain/nav.ts';
  import { ADMIN_SECTION, sectionsFor, showsAdministration } from '#lib/domain/settings.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import List from '#lib/ui/List.svelte';
  import ResizeHandle from '#lib/ui/ResizeHandle.svelte';
  import Row from '#lib/ui/Row.svelte';

  let { children }: { children: Snippet } = $props();

  const NAV_W = 248;
  let navWidth = $state(NAV_W);

  const me = createQuery(() => meQuery());
  const path = $derived(withoutBase(page.url.pathname));
  const hub = $derived(path === SETTINGS_PATH);
  const sections = $derived(sectionsFor(me.data?.user, me.data?.permissions));
</script>

<div class="settings" class:hub style:--nav-w="{navWidth}px">
  {#if !hub}
    <nav class="sections" aria-label={t('account.sections.label')}>
      <ResizeHandle
        bind:width={navWidth}
        initial={NAV_W}
        min={200}
        max={380}
        label={t('ui.resize')}
        storageKey="settings-menu"
      />
      <List label={t('account.sections.label')}>
        {#each sections as section (section.path)}
          <Row
            title={t(section.label)}
            href={v2Path(section.path)}
            current={path === section.path || path.startsWith(`${section.path}/`)}
            compact
          >
            {#snippet start()}<section.icon />{/snippet}
          </Row>
        {/each}
        {#if showsAdministration(me.data?.user)}
          <Row title={t(ADMIN_SECTION.label)} href={ADMIN_SECTION.href} compact>
            {#snippet start()}<ADMIN_SECTION.icon />{/snippet}
            {#snippet end()}<ExternalLink />{/snippet}
          </Row>
        {/if}
      </List>
    </nav>
  {/if}
  <div class="content">
    {@render children()}
  </div>
</div>

<style>
  .settings {
    display: grid;
    grid-template-columns: var(--nav-w) minmax(0, 1fr);
    align-items: start;
    gap: var(--s6);
  }

  .settings.hub {
    grid-template-columns: minmax(0, 1fr);
  }

  /* The menu flows with the page and never scrolls on its own; it stays in view only when
     the window is tall enough for all of it. */
  .sections {
    position: sticky;
    top: var(--s4);
  }

  @media (height < 26rem) {
    .sections {
      position: static;
    }
  }

  .content {
    min-width: 0;
    max-width: 48rem;
  }

  .hub .content {
    max-width: 56rem;
  }

  @media (width <= 1099px) {
    .settings {
      grid-template-columns: minmax(0, 1fr);
    }

    .sections {
      display: none;
    }
  }
</style>
