<!-- "Mer" on the phone: the menu items that are not in the bottom bar. -->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { NAV } from '#lib/domain/nav.ts';
  import V1Link from '#lib/domain/V1Link.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  const items = NAV.filter((item) => !item.bottom);
</script>

<ul class="list">
  {#each items as item (item.path)}
    <li>
      <a href={resolve(item.path)}>
        <item.icon />
        <span>{t(item.label)}</span>
      </a>
    </li>
  {/each}
</ul>

<V1Link path="/" />

<style>
  .list {
    margin: 0 0 var(--s4);
    padding: 0;
    list-style: none;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    overflow: hidden;
  }

  li + li {
    border-top: 1px solid var(--border);
  }

  a {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--tap);
    padding: var(--s3) var(--s4);
    font-weight: 500;
  }
</style>
