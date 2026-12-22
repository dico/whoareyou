<!--
  Infoskjerm (admins): screens that show the photos and posts about the people you choose on
  a TV, through a secret link (/signage/<token>, outside the app). Make and change them, open
  or copy the link, turn one off, give it a new link, or delete it, as in v1's admin page.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import { resolve } from '$app/paths';
  import Copy from '@lucide/svelte/icons/copy';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import Power from '@lucide/svelte/icons/power';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import Trash from '@lucide/svelte/icons/trash-2';
  import Tv from '@lucide/svelte/icons/tv';
  import type { SignageScreen } from '#contracts';
  import {
    deleteScreen,
    newScreenLink,
    setScreenActive,
    signageScreensQuery
  } from '#lib/api/queries/signage.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { v2Path } from '#lib/domain/nav.ts';
  import { isAdmin } from '#lib/domain/settings.ts';
  import { screenLink, screenSummary } from '#lib/domain/signage.ts';
  import SignageSheet from '#lib/domain/SignageSheet.svelte';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import SettingRow from '#lib/ui/SettingRow.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Status from '#lib/ui/Status.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  const me = createQuery(() => meQuery());
  const admin = $derived(isAdmin(me.data?.user));
  const screens = createQuery(() => ({ ...signageScreensQuery(), enabled: admin }));
  const toggle = createMutation(() => setScreenActive);
  const relink = createMutation(() => newScreenLink);
  const remove = createMutation(() => deleteScreen);

  const back = $derived({ href: v2Path('/settings'), label: t('shell.nav.settings') });

  let sheetOpen = $state(false);
  let editing = $state<SignageScreen | null>(null);

  function create() {
    editing = null;
    sheetOpen = true;
  }

  function edit(screen: SignageScreen) {
    editing = screen;
    sheetOpen = true;
  }

  /** The screen's token; one made before tokens were kept gets one first (as v1). */
  async function tokenOf(screen: SignageScreen): Promise<string> {
    return screen.token ?? (await relink.mutateAsync({ uuid: screen.uuid })).token;
  }

  /** The screen in v2, in a window of its own. */
  function openToken(token: string) {
    window.open(resolve('/signage/[token]', { token }), '_blank', 'noopener');
  }

  async function openScreen(screen: SignageScreen) {
    openToken(await tokenOf(screen));
  }

  async function copyLink(screen: SignageScreen) {
    const link = screenLink(location.origin, await tokenOf(screen));
    try {
      await navigator.clipboard.writeText(link);
      toast(t('signage.linkCopied'), { tone: 'ok' });
    } catch {
      // No clipboard outside https: the link itself, to copy by hand
      toast(link, { duration: 15_000 });
    }
  }

  async function giveNewLink(screen: SignageScreen) {
    const ok = await confirmDialog({
      title: t('signage.newLinkConfirm'),
      text: t('signage.newLinkText'),
      confirmLabel: t('signage.newLink')
    });
    if (!ok) return;
    relink.mutate(
      { uuid: screen.uuid },
      { onSuccess: () => toast(t('signage.newLinkDone'), { tone: 'ok' }) }
    );
  }

  async function drop(screen: SignageScreen) {
    const ok = await confirmDialog({
      title: t('signage.deleteConfirm'),
      text: t('signage.deleteText', { name: screen.name }),
      confirmLabel: t('signage.deleteScreen'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { uuid: screen.uuid },
      { onSuccess: () => toast(t('signage.deleted'), { tone: 'ok' }) }
    );
  }

  function menuFor(screen: SignageScreen): MenuItem[] {
    return [
      { label: t('signage.editScreen'), icon: Pencil, onselect: () => edit(screen) },
      {
        label: t('signage.openScreen'),
        icon: ExternalLink,
        onselect: () => void openScreen(screen),
        disabled: !screen.is_active
      },
      { label: t('signage.copyLink'), icon: Copy, onselect: () => void copyLink(screen) },
      {
        label: screen.is_active ? t('signage.turnOff') : t('signage.turnOn'),
        icon: Power,
        onselect: () => toggle.mutate({ uuid: screen.uuid, active: !screen.is_active })
      },
      { label: t('signage.newLink'), icon: RefreshCw, onselect: () => void giveNewLink(screen) },
      { separator: true },
      {
        label: t('signage.deleteScreen'),
        icon: Trash,
        danger: true,
        onselect: () => void drop(screen)
      }
    ];
  }
</script>

<PageHeader title={t('signage.settingsCardLabel')} {back}>
  {#snippet actions()}
    {#if admin}
      <Button variant="primary" icon={Plus} onclick={create}>{t('signage.newScreen')}</Button>
    {/if}
  {/snippet}
</PageHeader>

<div class="cards">
  {#if me.data && !admin}
    <Card>
      <EmptyState icon={Tv} title={t('signage.adminOnly')} text={t('signage.adminOnlyText')} />
    </Card>
  {:else}
    <Card pad>
      <div class="intro">
        <p>{t('signage.intro')}</p>
        <div class="phone-create">
          <Button variant="primary" icon={Plus} onclick={create}>{t('signage.newScreen')}</Button>
        </div>
      </div>
    </Card>

    <Card title={t('signage.list')}>
      {#if screens.data}
        {#each screens.data.screens as screen (screen.uuid)}
          <SettingRow label={screen.name} hint={screenSummary(screen)} icon={Tv}>
            {#snippet control()}
              <Status tone={screen.is_active ? 'ok' : 'none'}>
                {screen.is_active ? t('signage.active') : t('signage.off')}
              </Status>
              <Button size="sm" onclick={() => edit(screen)}>{t('signage.editScreen')}</Button>
              <Menu label={t('signage.more', { name: screen.name })} items={menuFor(screen)}>
                {#snippet trigger(props)}
                  <IconButton
                    icon={Ellipsis}
                    label={t('signage.more', { name: screen.name })}
                    {...props}
                  />
                {/snippet}
              </Menu>
            {/snippet}
          </SettingRow>
        {:else}
          <EmptyState compact icon={Tv} title={t('signage.none')} />
        {/each}
      {:else if screens.isError}
        <EmptyState compact title={errorText(screens.error)} />
      {:else}
        <div class="loading" aria-hidden="true"><Skeleton lines={3} /></div>
      {/if}
    </Card>
  {/if}
</div>

<SignageSheet
  bind:open={sheetOpen}
  screen={editing}
  clientIp={screens.data?.client_ip}
  geoReady={screens.data?.geo_ready}
  onopen={openToken}
/>

<style>
  .cards {
    display: grid;
    gap: var(--s4);
  }

  .intro {
    display: grid;
    gap: var(--s3);
    color: var(--text-2);
  }

  .phone-create {
    display: none;
  }

  .loading {
    padding: var(--s3) var(--card-pad);
  }

  @media (width <= 767px) {
    .phone-create {
      display: block;
    }
  }
</style>
