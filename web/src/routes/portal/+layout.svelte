<!--
  The family portal (docs/portal.md): pages for guests (grandparents and the like), with a
  login of their own (lib/api/portal.ts) and none of the app around them. The root layout
  leaves out the menus, the member login and realtime for these paths (nav.ts isPublicPath).
  When a call finds the guest's login gone, the guest is sent to /portal/login.
-->
<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { useQueryClient } from '@tanstack/svelte-query';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { onPortalSignedOut } from '#lib/api/portal.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  let { children }: { children: Snippet } = $props();

  const queryClient = useQueryClient();

  onMount(() => {
    let leaving = false;
    return onPortalSignedOut(() => {
      if (leaving) return;
      leaving = true;
      void goto(resolve('/portal/login'), { replaceState: true }).then(() => {
        queryClient.removeQueries({ queryKey: ['portal'] });
        leaving = false;
      });
    });
  });
</script>

<svelte:head>
  <title>{t('portal.title')} · WhoareYou</title>
  <meta name="robots" content="noindex, nofollow" />
  <meta name="referrer" content="no-referrer" />
</svelte:head>

{@render children()}
