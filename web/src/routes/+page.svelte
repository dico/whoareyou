<!-- Hjem. Phase 0 placeholder: proves the shell, the API proxy, contracts and TanStack Query. Phase 4 builds the real page (design 01). -->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import { healthQuery } from '#lib/api/queries/system.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import V1Link from '#lib/domain/V1Link.svelte';

  const health = createQuery(healthQuery);
</script>

<PageHeader title="WhoareYou v2" showOnPhone />

<section class="intro">
  <p>Den nye versjonen bygges her, side for side. Til den er klar, bruker du den gamle.</p>

  <p class="status" role="status">
    {#if health.isPending}
      Kobler til …
    {:else if health.isError}
      <span class="dot bad"></span> Får ikke kontakt med serveren: {health.error.message}
    {:else}
      <span class="dot ok"></span> Serveren svarer (API {health.data.version}, {health.data
        .environment})
    {/if}
  </p>

  <V1Link path="/" label="Gå til den gamle versjonen" />
</section>

<style>
  .intro {
    display: grid;
    gap: var(--s4);
    max-width: 36rem;
  }

  p {
    color: var(--text-2);
  }

  .status {
    display: flex;
    align-items: center;
    gap: var(--s2);
    font-size: var(--t-sm);
  }

  .dot {
    width: var(--s2);
    height: var(--s2);
    border-radius: var(--radius-full);
  }

  .dot.ok {
    background: var(--ok);
  }

  .dot.bad {
    background: var(--bad);
  }
</style>
