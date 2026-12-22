<!--
  /portal: the posts about everyone the guest may see, or about the person chosen with the
  chips (PortalPeople, PortalFeed). No login: the layout sends the guest to /portal/login.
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
  {#snippet all(people: PortalContact[])}
    <PortalFeed person={null} {people} />
  {/snippet}
  {#snippet children(person: PortalContact, people: PortalContact[])}
    {#key person.uuid}
      <PortalFeed {person} {people} />
    {/key}
  {/snippet}
</PortalPeople>
