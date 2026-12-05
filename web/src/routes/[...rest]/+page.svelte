<!-- Every path v2 does not have yet. Points to the same page in v1. -->
<script lang="ts">
  import { page } from '$app/state';
  import { withoutBase } from '#lib/domain/nav.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import V1Link from '#lib/domain/V1Link.svelte';

  // The query string comes along (?post=…), so v1 opens the same thing.
  const path = $derived(withoutBase(page.url.pathname) + page.url.search);
</script>

<PageHeader title={t('shell.notBuilt.title')} showOnPhone />

<section class="missing">
  <p>{t('shell.notBuilt.text')}</p>
  <V1Link {path} />
</section>

<style>
  .missing {
    display: grid;
    gap: var(--s3);
    max-width: 36rem;
  }

  p {
    color: var(--text-2);
  }
</style>
