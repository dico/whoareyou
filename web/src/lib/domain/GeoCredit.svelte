<!--
  The credit DB-IP's free country database asks for (CC BY 4.0), under every list that shows
  where an address is: «IP og land», Logg, Sikkerhet and the household's devices
  (docs/security-network.md «Country lookups»). `inset`: inside a card without padding, under
  its rows.
-->
<script lang="ts">
  import { t } from '#lib/i18n/i18n.svelte.ts';

  let { inset = false }: { inset?: boolean } = $props();
</script>

<p class="credit" class:inset>
  {t('system.geoCredit')}
  <a href="https://db-ip.com" target="_blank" rel="noreferrer">DB-IP</a>
</p>

<style>
  .credit {
    color: var(--text-3);
    font-size: var(--t-xs);
  }

  .inset {
    padding: var(--s2) var(--card-pad) var(--s3);
  }

  a {
    color: inherit;
  }
</style>
