<!--
  /portal/wishlists: Ønskelister for a guest with see_wishlists or edit_own_wishes
  (PortalWishlists).
-->
<script lang="ts">
  import PortalWishlists from '#lib/domain/portal/PortalWishlists.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
</script>

<PageHeader title={t('portal.wishes.title')} />

<PortalWishlists />
