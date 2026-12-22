<!--
  /portal/photos: every photo of the person the guest has chosen (PortalPeople, PortalPhotos);
  the first person while «Alle» is chosen on the posts.
-->
<script lang="ts">
  import type { PortalContact } from '#contracts';
  import PortalPeople from '#lib/domain/portal/PortalPeople.svelte';
  import PortalPhotos from '#lib/domain/portal/PortalPhotos.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
</script>

<PageHeader title={t('portal.feed.photos')} />

<PortalPeople>
  {#snippet children(person: PortalContact)}
    <PortalPhotos {person} />
  {/snippet}
</PortalPeople>
