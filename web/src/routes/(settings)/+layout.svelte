<!--
  Profile and settings. On a computer the sections are a menu beside the page (it can be
  dragged wider); on a phone or tablet the hub (/settings) is the menu and each page has a
  back link to it. Family administration is still in v1.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { page } from '$app/state';
  import { createQuery } from '@tanstack/svelte-query';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { SETTINGS_PATH, v2Path, withoutBase } from '#lib/domain/nav.ts';
  import { isAdmin, sectionsFor } from '#lib/domain/settings.ts';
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
  const sections = $derived(sectionsFor(me.data?.user));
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
            current={path === section.path}
            compact
          >
            {#snippet start()}<section.icon />{/snippet}
          </Row>
        {/each}
        {#if isAdmin(me.data?.user)}
          <Row title={t('account.sections.admin')} href="/settings" compact>
            {#snippet start()}<ExternalLink />{/snippet}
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

  .sections {
    position: sticky;
    top: var(--s4);
  }

  .content {
    min-width: 0;
    max-width: 48rem;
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
