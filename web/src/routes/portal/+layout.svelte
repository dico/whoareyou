<!--
  The family portal (docs/portal.md): pages for guests (grandparents and the like), with a
  login of their own (lib/api/portal.ts). The root layout leaves out the app's menus, the
  member login and realtime for these paths (nav.ts isPublicPath); this layout puts the same
  AppShell around the guest's pages, with the portal's own menu (portal-nav.ts) and no search
  or «Legg til». Sign-in and share links (PORTAL_BARE_PATHS) have no menu.
  When a call finds the guest's login gone, the guest is sent to /portal/login.
-->
<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { goto } from '$app/navigation';
  import { asset, resolve } from '$app/paths';
  import { page } from '$app/state';
  import { onPortalSignedOut } from '#lib/api/portal.ts';
  import { portalMeQuery } from '#lib/api/queries/portal.ts';
  import { v2Path, withoutBase } from '#lib/domain/nav.ts';
  import {
    PORTAL_BARE_PATHS,
    PORTAL_ME_PATH,
    PORTAL_NAV,
    portalNav
  } from '#lib/domain/portal/portal-nav.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import AppShell from '#lib/ui/AppShell.svelte';
  import type { ShellLink } from '#lib/ui/shell.ts';

  let { children }: { children: Snippet } = $props();

  const queryClient = useQueryClient();
  const path = $derived(withoutBase(page.url.pathname));
  const bare = $derived(PORTAL_BARE_PATHS.includes(path));

  const me = createQuery(() => ({ ...portalMeQuery(), enabled: !bare }));
  const guestName = $derived(me.data?.guest.display_name ?? '');

  const links: ShellLink[] = $derived(
    portalNav(me.data?.rights).map((item) => ({
      href: v2Path(item.path),
      label: t(item.label),
      icon: item.icon,
      current: path === item.path
    }))
  );
  const title = $derived(
    path === PORTAL_ME_PATH
      ? guestName || t('portal.title')
      : t(PORTAL_NAV.find((item) => item.path === path)?.label ?? 'portal.title')
  );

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

{#if bare}
  {@render children()}
{:else}
  <AppShell
    brand={{ href: resolve('/portal'), logo: asset('logo.svg'), name: t('portal.title') }}
    {links}
    bottomLinks={links}
    user={guestName ? { name: guestName, href: v2Path(PORTAL_ME_PATH) } : undefined}
    {title}
  >
    {@render children()}
  </AppShell>
{/if}
