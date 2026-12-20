<!--
  /portal: the posts about the person the guest has chosen (PortalPeople, PortalFeed). No
  login: the layout sends the guest to /portal/login.
-->
<script lang="ts">
  import type { PortalContact } from '#contracts';
  import PortalFeed from '#lib/domain/portal/PortalFeed.svelte';
  import PortalPeople from '#lib/domain/portal/PortalPeople.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
</script>

<PageHeader title={t('portal.feed.posts')} />

<PortalPeople>
  {#snippet children(person: PortalContact)}
    {#key person.uuid}
      <PortalFeed {person} />
    {/key}
  {/snippet}
</PortalPeople>
