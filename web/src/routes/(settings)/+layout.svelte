<!--
  Profile and settings. The hub (/settings) shows the sections as tiles at every width, and
  each page has a back link to it; the tiles are the navigation, so the pages have no section
  menu beside them.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { page } from '$app/state';
  import { SETTINGS_PATH, withoutBase } from '#lib/domain/nav.ts';

  let { children }: { children: Snippet } = $props();

  const hub = $derived(withoutBase(page.url.pathname) === SETTINGS_PATH);
</script>

<div class="settings">
  <div class="content" class:hub>
    {@render children()}
  </div>
</div>

<style>
  .content {
    min-width: 0;
    max-width: 48rem;
  }

  .hub {
    max-width: 56rem;
  }
</style>
