<script lang="ts">
  import '@fontsource-variable/inter';
  import '#lib/ui/tokens.css';
  import '#lib/ui/base.css';
  import { onMount, untrack, type Snippet } from 'svelte';
  import { QueryClientProvider, createQuery } from '@tanstack/svelte-query';
  import { page } from '$app/state';
  import { asset, resolve } from '$app/paths';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import Bell from '@lucide/svelte/icons/bell';
  import Settings from '@lucide/svelte/icons/settings';
  import AppShell from '#lib/ui/AppShell.svelte';
  import Toaster from '#lib/ui/Toaster.svelte';
  import ConfirmDialog from '#lib/ui/ConfirmDialog.svelte';
  import type { ShellAction, ShellLink } from '#lib/ui/shell.ts';
  import { pageMeta } from '#lib/ui/page-meta.svelte.ts';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { watchTheme } from '#lib/ui/theme.svelte.ts';
  import {
    ADD_ACTIONS,
    BARE_PATHS,
    INVITE_PATH,
    MORE_PATH,
    NAV,
    NOTIFICATIONS_PATH,
    PROFILE_PATH,
    RESET_PASSWORD_PATH,
    SETTINGS_PATH,
    SIGN_IN_PATH,
    STYLE_GUIDE_PATH,
    inBottomBar,
    isCurrent,
    isPublicPath,
    v2Href,
    v2Path,
    withoutBase,
    type NavItem,
    type QuickAddSheet
  } from '#lib/domain/nav.ts';
  import GlobalSearch from '#lib/domain/GlobalSearch.svelte';
  import PersonPeek from '#lib/domain/PersonPeek.svelte';
  import PostSheets from '#lib/domain/PostSheets.svelte';
  import ProductPeek from '#lib/domain/ProductPeek.svelte';
  import QuickAdd from '#lib/domain/QuickAdd.svelte';
  import ExtensionNotice from '#lib/domain/ExtensionNotice.svelte';
  import SignIn from '#lib/domain/SignIn.svelte';
  import WishPeek from '#lib/domain/WishPeek.svelte';
  import { onMutationError, queryClient } from '#lib/api/query-client.ts';
  import { startRealtime } from '#lib/api/realtime.svelte.ts';
  import { session, watchSession } from '#lib/api/session.svelte.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { feedQuery } from '#lib/api/queries/notifications.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { ApiError, onNetworkErrorText } from '#lib/api/client.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { initialLocale, isLocale, setLocale, t } from '#lib/i18n/i18n.svelte.ts';

  let { children }: { children: Snippet } = $props();

  const path = $derived(withoutBase(page.url.pathname));
  // In a frame on someone else's page only the info screen is shown (nginx lets any site frame
  // /signage/<token> and no site the rest). Any other page there shows nothing and asks for
  // nothing: the app must not be clicked through another site's frame (docs/security-network.md).
  const framed = window.top !== window.self;
  const refused = $derived(framed && page.route.id !== '/signage/[token]');
  // A page for anyone with the link (routes/(public)): no app around it, and nothing that
  // needs the login (who you are, the bell, realtime).
  const publicPage = $derived(refused || isPublicPath(path));

  // Language: the choice saved on this device first, then the user's setting once it is known.
  void setLocale(initialLocale());
  const me = createQuery(
    () => ({ ...meQuery(), enabled: !publicPage }),
    () => queryClient
  );
  // The bell's count: unread notifications about those close to you (the list's «Nære»).
  const notifications = createQuery(
    () => ({ ...feedQuery(), enabled: !publicPage }),
    () => queryClient
  );
  $effect(() => {
    const language = me.data?.user.language;
    if (isLocale(language)) void setLocale(language);
  });

  // Signed in or out (also in another tab), asked once before the first render (the page it
  // opens on); public pages don't ask
  const stopSession = watchSession(queryClient, { check: !untrack(() => publicPage) });
  // A call that got no answer says so in words, wherever its message is shown
  onNetworkErrorText(() => t('ui.offline'));
  // Failed writes are reported here, unless the screen shows the error itself
  // A write the role does not allow (403) says so in words (lib/domain/permissions.ts).
  onMutationError((error) =>
    toast(
      error instanceof ApiError && error.status === 403
        ? t('permissions.denied')
        : t('ui.failed', { reason: errorText(error) }),
      { tone: 'bad' }
    )
  );
  onMount(() => {
    const stopTheme = watchTheme();
    // A deploy removes the code files of the version this tab loaded. When one of them fails
    // to load, load the page again (once a minute at most, so a real fault does not loop).
    const reload = (event: Event) => {
      event.preventDefault();
      const key = 'way2-reloaded';
      const last = Number(sessionStorage.getItem(key) ?? 0);
      if (Date.now() - last < 60_000) return;
      sessionStorage.setItem(key, String(Date.now()));
      location.reload();
    };
    window.addEventListener('vite:preloadError', reload);
    return () => {
      stopSession();
      stopTheme();
      window.removeEventListener('vite:preloadError', reload);
    };
  });
  // Refetch what changed on the server (another device, another user, an AI key)
  $effect(() => {
    if (publicPage) return;
    return startRealtime(queryClient);
  });

  let searching = $state(false);

  const link = (to: string, label: string, icon: ShellLink['icon']): ShellLink => ({
    href: v2Path(to),
    label,
    icon,
    current: isCurrent({ path: to }, path)
  });

  const links: ShellLink[] = $derived(NAV.map((item) => link(item.path, t(item.label), item.icon)));

  const onMorePage = $derived(path === MORE_PATH);
  // The bottom bar follows the season (Gaver in November and December), read when the app loads.
  const today = new Date();
  const inBar = (item: NavItem) => inBottomBar(item, today);
  const bottomLinks: ShellLink[] = $derived([
    ...NAV.filter(inBar).map((item) => link(item.path, t(item.label), item.icon)),
    {
      ...link(MORE_PATH, t('shell.nav.more'), Ellipsis),
      // "Mer" is lit for its own page and for every menu item that is not in the bottom bar.
      count: notifications.data?.unread,
      badge: true,
      current: onMorePage || NAV.some((item) => !inBar(item) && isCurrent(item, path))
    }
  ]);

  const secondaryLinks: ShellLink[] = $derived([
    {
      ...link(NOTIFICATIONS_PATH, t('shell.nav.notifications'), Bell),
      count: notifications.data?.unread,
      badge: true
    },
    link(SETTINGS_PATH, t('shell.nav.settings'), Settings)
  ]);

  // The + sheet: a page with the form (the composer, a gift), or a sheet over this page.
  let quickAdd = $state<QuickAddSheet | null>(null);
  const actions: ShellAction[] = $derived(
    ADD_ACTIONS.map((action): ShellAction => {
      const label = t(action.label);
      if ('v2' in action) return { label, icon: action.icon, href: v2Href(action.v2) };
      const sheet = action.sheet;
      return { label, icon: action.icon, onclick: () => (quickAdd = sheet) };
    })
  );

  const user = $derived.by(() => {
    const u = me.data?.user;
    if (!u) return undefined;
    const name = [u.first_name, u.last_name].filter(Boolean).join(' ');
    return { name, src: mediaUrl(u.avatar), href: v2Path(PROFILE_PATH) };
  });

  const navTitle = $derived(
    onMorePage
      ? t('shell.nav.more')
      : t(NAV.find((item) => isCurrent(item, path))?.label ?? 'app.name')
  );
  const title = $derived(pageMeta.title ?? navTitle);
  // Signing in and accepting an invitation have no menus. While nobody is signed in, every
  // other page shows the sign-in screen instead (the style guide works without a login), and
  // comes back by itself once someone signs in, here or in another tab.
  const bare = $derived(BARE_PATHS.includes(path));
  const showSignIn = $derived(
    session.signedOut && !bare && !publicPage && path !== STYLE_GUIDE_PATH
  );
  const tabTitle = $derived(
    path === INVITE_PATH
      ? t('signIn.invite.tab')
      : path === RESET_PASSWORD_PATH
        ? t('signIn.reset.tab')
        : showSignIn || path === SIGN_IN_PATH
          ? t('signIn.title')
          : title
  );
</script>

<svelte:head>
  {#if !publicPage}<title>{tabTitle} · WhoareYou</title>{/if}
</svelte:head>

<QueryClientProvider client={queryClient}>
  {#if refused}
    <!-- In another site's frame: nothing -->
  {:else if publicPage || (bare && !session.checking)}
    {@render children()}
  {:else if session.checking && path !== STYLE_GUIDE_PATH}
    <!-- Asking the server whether there is a login (a moment): no page and no sign-in screen
         yet, also not /login or /invite, which act on whether someone is signed in -->
  {:else if showSignIn}
    <SignIn />
  {:else}
    <AppShell
      brand={{ href: resolve('/'), logo: asset('logo.svg'), name: 'WhoareYou' }}
      {links}
      {bottomLinks}
      {secondaryLinks}
      {actions}
      {user}
      {title}
      back={pageMeta.back}
      bleed={pageMeta.bleed}
      onsearch={() => (searching = true)}
    >
      {@render children()}
    </AppShell>
    <GlobalSearch bind:open={searching} />
    <PersonPeek />
    <ProductPeek />
    <WishPeek />
    <PostSheets />
    <QuickAdd bind:sheet={quickAdd} />
    <ExtensionNotice {path} />
  {/if}
  <Toaster />
  <ConfirmDialog />
</QueryClientProvider>
