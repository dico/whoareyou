<script lang="ts">
  import '@fontsource-variable/inter';
  import '#lib/ui/tokens.css';
  import '#lib/ui/base.css';
  import { onMount, type Snippet } from 'svelte';
  import { QueryClientProvider, createQuery } from '@tanstack/svelte-query';
  import { page } from '$app/state';
  import { asset, resolve } from '$app/paths';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import AppShell from '#lib/ui/AppShell.svelte';
  import type { ShellLink } from '#lib/ui/shell.ts';
  import { NAV, MORE_PATH, isCurrent, withoutBase } from '#lib/domain/nav.ts';
  import V1Link from '#lib/domain/V1Link.svelte';
  import { queryClient } from '#lib/api/query-client.ts';
  import { startRealtime } from '#lib/api/realtime.svelte.ts';
  import { watchSession } from '#lib/api/session.svelte.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { initialLocale, isLocale, setLocale, t } from '#lib/i18n/i18n.svelte.ts';

  let { children }: { children: Snippet } = $props();

  // Language: v1's saved choice first, then the user's setting once it is known.
  void setLocale(initialLocale());
  const me = createQuery(meQuery, () => queryClient);
  $effect(() => {
    const language = me.data?.user.language;
    if (isLocale(language)) void setLocale(language);
  });

  // Signed in or out (also in v1 in another tab), before the first render
  const stopSession = watchSession(queryClient);
  // Refetch what changed on the server (another device, v1, another user)
  onMount(() => {
    const stopRealtime = startRealtime(queryClient);
    return () => {
      stopRealtime();
      stopSession();
    };
  });

  const path = $derived(withoutBase(page.url.pathname));

  const links: ShellLink[] = $derived(
    NAV.map((item) => ({
      href: resolve(item.path),
      label: t(item.label),
      icon: item.icon,
      current: isCurrent(item, path)
    }))
  );

  const onMorePage = $derived(path === MORE_PATH);
  const bottomLinks: ShellLink[] = $derived([
    ...links.filter((_, i) => NAV[i]?.bottom),
    {
      href: resolve(MORE_PATH),
      label: t('shell.nav.more'),
      icon: Ellipsis,
      // "Mer" is lit for its own page and for every menu item that is not in the bottom bar.
      current: onMorePage || NAV.some((item) => !item.bottom && isCurrent(item, path))
    }
  ]);

  const title = $derived(
    onMorePage
      ? t('shell.nav.more')
      : t(NAV.find((item) => isCurrent(item, path))?.label ?? 'app.name')
  );
</script>

<svelte:head>
  <title>{title} · WhoareYou</title>
</svelte:head>

<QueryClientProvider client={queryClient}>
  <AppShell
    brand={{ href: resolve('/'), logo: asset('logo.svg'), name: 'WhoareYou' }}
    {links}
    {bottomLinks}
    {title}
  >
    {#snippet footer()}
      <V1Link {path} />
    {/snippet}
    {@render children()}
  </AppShell>
</QueryClientProvider>
