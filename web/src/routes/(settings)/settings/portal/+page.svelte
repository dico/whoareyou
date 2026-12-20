<!--
  Gjesteportal (household admins): the household's switch, the guests and whom they see,
  share links, and the devices guests are signed in on, each of which can be signed out
  (docs/portal.md «Admin»). The guests' own pages are under /portal.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Bell from '@lucide/svelte/icons/bell';
  import BellOff from '@lucide/svelte/icons/bell-off';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import Link from '@lucide/svelte/icons/link';
  import MonitorSmartphone from '@lucide/svelte/icons/monitor-smartphone';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import Power from '@lucide/svelte/icons/power';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import Trash from '@lucide/svelte/icons/trash-2';
  import UsersRound from '@lucide/svelte/icons/users-round';
  import type { PortalAdminGuest, PortalAdminLink, PortalAdminSession } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import {
    deleteGuest,
    endPortalSession,
    portalGuestsQuery,
    portalLinksQuery,
    portalSessionsQuery,
    portalSettingsQuery,
    revokeLink,
    setGuestFlags,
    setPortalEnabled
  } from '#lib/api/queries/portal-admin.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { v2Path } from '#lib/domain/nav.ts';
  import {
    guestLine,
    guestSees,
    linkExpired,
    linkLine,
    sessionLine
  } from '#lib/domain/portal-admin.ts';
  import PortalAdminGuestSheet from '#lib/domain/PortalAdminGuestSheet.svelte';
  import PortalAdminLinkSheet from '#lib/domain/PortalAdminLinkSheet.svelte';
  import { isAdmin } from '#lib/domain/settings.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import List from '#lib/ui/List.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Row from '#lib/ui/Row.svelte';
  import SettingRow from '#lib/ui/SettingRow.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Status from '#lib/ui/Status.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import Toggle from '#lib/ui/Toggle.svelte';

  const me = createQuery(() => meQuery());
  // The household's admins (a system admin who is not one gets 403, as everywhere)
  const admin = $derived(isAdmin(me.data?.user));
  const settings = createQuery(() => ({ ...portalSettingsQuery(), enabled: admin }));
  const guests = createQuery(() => ({ ...portalGuestsQuery(), enabled: admin }));
  const links = createQuery(() => ({ ...portalLinksQuery(), enabled: admin }));
  const sessions = createQuery(() => ({ ...portalSessionsQuery(), enabled: admin }));
  const toggle = createMutation(() => setPortalEnabled);
  const flags = createMutation(() => setGuestFlags);
  const remove = createMutation(() => deleteGuest);
  const revoke = createMutation(() => revokeLink);
  const signOut = createMutation(() => endPortalSession);

  const back = $derived({ href: v2Path('/settings'), label: t('shell.nav.settings') });

  let guestOpen = $state(false);
  let editing = $state<PortalAdminGuest | null>(null);
  let linkOpen = $state(false);
  let linkGuest = $state<PortalAdminGuest | null>(null);

  function newGuest() {
    editing = null;
    guestOpen = true;
  }

  function edit(guest: PortalAdminGuest) {
    editing = guest;
    guestOpen = true;
  }

  function newLink(guest: PortalAdminGuest | null = null) {
    linkGuest = guest;
    linkOpen = true;
  }

  async function setActive(guest: PortalAdminGuest, active: boolean) {
    const name = guest.display_name;
    if (!active) {
      const ok = await confirmDialog({
        title: t('portalAdmin.deactivateConfirm', { name }),
        text: t('portalAdmin.deactivateText', { name }),
        confirmLabel: t('portalAdmin.deactivate'),
        danger: true
      });
      if (!ok) return;
    }
    flags.mutate(
      { uuid: guest.uuid, is_active: active },
      {
        onSuccess: () =>
          toast(
            active ? t('portalAdmin.activated', { name }) : t('portalAdmin.deactivated', { name }),
            { tone: 'ok' }
          )
      }
    );
  }

  async function drop(guest: PortalAdminGuest) {
    const name = guest.display_name;
    const ok = await confirmDialog({
      title: t('portalAdmin.deleteConfirm', { name }),
      text: t('portalAdmin.deleteText', { name }),
      confirmLabel: t('portalAdmin.deleteGuest'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { uuid: guest.uuid },
      {
        onSuccess: () => {
          guestOpen = false;
          toast(t('portalAdmin.deleted'), { tone: 'ok' });
        }
      }
    );
  }

  function menuFor(guest: PortalAdminGuest): MenuItem[] {
    return [
      { label: t('portalAdmin.editGuest'), icon: Pencil, onselect: () => edit(guest) },
      {
        label: guest.is_active ? t('portalAdmin.deactivate') : t('portalAdmin.activate'),
        icon: Power,
        onselect: () => void setActive(guest, !guest.is_active)
      },
      {
        label: t('portalAdmin.notifications'),
        hint: guest.email ? undefined : t('portalAdmin.notificationsNeedEmail'),
        icon: guest.notifications_enabled ? Bell : BellOff,
        checked: guest.notifications_enabled,
        disabled: !guest.email,
        onselect: () =>
          flags.mutate({ uuid: guest.uuid, notifications_enabled: !guest.notifications_enabled })
      },
      { label: t('portalAdmin.makeLink'), icon: Link, onselect: () => newLink(guest) },
      { separator: true },
      {
        label: t('portalAdmin.deleteGuest'),
        icon: Trash,
        danger: true,
        onselect: () => void drop(guest)
      }
    ];
  }

  async function revokeOne(link: PortalAdminLink) {
    // A link for people made its own guest, who goes with it (domain/portal/service.ts)
    const own =
      link.guest !== null &&
      guests.data?.guests.some((g) => g.uuid === link.guest?.uuid && g.from_link);
    const ok = await confirmDialog({
      title: t('portalAdmin.revokeConfirm'),
      text: own ? t('portalAdmin.revokeTextOwn') : t('portalAdmin.revokeText'),
      confirmLabel: t('portalAdmin.revoke'),
      danger: true
    });
    if (!ok) return;
    revoke.mutate(
      { uuid: link.uuid },
      { onSuccess: () => toast(t('portalAdmin.revoked'), { tone: 'ok' }) }
    );
  }

  async function endOne(session: PortalAdminSession) {
    const name = session.guest.name;
    const ok = await confirmDialog({
      title: t('household.signOutConfirm', { name }),
      text: t('household.signOutText', {
        name,
        device: session.device_label ?? t('household.unknownDevice')
      }),
      confirmLabel: t('household.signOut'),
      danger: true
    });
    if (ok) signOut.mutate({ uuid: session.uuid });
  }
</script>

<PageHeader title={t('portalAdmin.title')} {back} />

<div class="cards">
  {#if me.data && !admin}
    <Card>
      <EmptyState
        icon={ShieldCheck}
        title={t('household.adminOnly')}
        text={t('household.adminOnlyText')}
      />
    </Card>
  {:else}
    <Card pad>
      <div class="intro">
        <p class="text">{t('portalAdmin.intro')}</p>
        {#if settings.data}
          <Toggle
            label={t('portalAdmin.enabled')}
            hint={t('portalAdmin.enabledHint')}
            checked={settings.data.enabled}
            disabled={toggle.isPending}
            onchange={(e: Event & { currentTarget: HTMLInputElement }) =>
              toggle.mutate({ enabled: e.currentTarget.checked })}
          />
          {#if !settings.data.available}
            <Status tone="warn">{t('portalAdmin.unavailable')}</Status>
          {/if}
        {:else if settings.isError}
          <p class="text">{errorText(settings.error)}</p>
        {:else}
          <div aria-hidden="true"><Skeleton lines={1} /></div>
        {/if}
      </div>
    </Card>

    <Card
      title={t('portalAdmin.guests')}
      icon={UsersRound}
      count={guests.data?.guests.length || undefined}
    >
      {#snippet action()}
        <Button size="sm" icon={Plus} onclick={newGuest}>{t('portalAdmin.newGuest')}</Button>
      {/snippet}
      {#if guests.data}
        {#if guests.data.guests.length}
          <List label={t('portalAdmin.guests')}>
            {#each guests.data.guests as guest (guest.uuid)}
              <Row onclick={() => edit(guest)}>
                <span class="guest">
                  <span class="name">{guest.display_name}</span>
                  <span class="sub">{guestSees(guest)}</span>
                  <span class="sub">{guestLine(guest)}</span>
                </span>
                {#snippet start()}
                  <Avatar name={guest.display_name} src={mediaUrl(guest.linked_contact?.avatar)} />
                {/snippet}
                {#snippet end()}
                  {#if !guest.is_active}
                    <Status tone="none">{t('portalAdmin.inactive')}</Status>
                  {/if}
                {/snippet}
                {#snippet menu()}
                  <Menu
                    label={t('portalAdmin.more', { name: guest.display_name })}
                    items={menuFor(guest)}
                  >
                    {#snippet trigger(props)}
                      <IconButton
                        icon={Ellipsis}
                        label={t('portalAdmin.more', { name: guest.display_name })}
                        {...props}
                      />
                    {/snippet}
                  </Menu>
                {/snippet}
              </Row>
            {/each}
          </List>
        {:else}
          <EmptyState
            compact
            icon={UsersRound}
            title={t('portalAdmin.noGuests')}
            text={t('portalAdmin.noGuestsText')}
          >
            {#snippet action()}
              <Button variant="primary" icon={Plus} onclick={newGuest}>
                {t('portalAdmin.newGuest')}
              </Button>
            {/snippet}
          </EmptyState>
        {/if}
      {:else if guests.isError}
        <EmptyState compact title={errorText(guests.error)} />
      {:else}
        <div class="loading" aria-hidden="true"><Skeleton lines={3} /></div>
      {/if}
    </Card>

    <Card title={t('portalAdmin.links')} icon={Link} count={links.data?.links.length || undefined}>
      {#snippet action()}
        <Button size="sm" icon={Plus} onclick={() => newLink()}>{t('portalAdmin.newLink')}</Button>
      {/snippet}
      {#if links.data}
        {#each links.data.links as link (link.uuid)}
          <SettingRow label={link.label ?? t('portalAdmin.unnamedLink')} hint={linkLine(link)}>
            {#snippet control()}
              {#if linkExpired(link)}
                <Status tone="warn">{t('portalAdmin.expired')}</Status>
              {/if}
              <Button size="sm" onclick={() => revokeOne(link)}>{t('portalAdmin.revoke')}</Button>
            {/snippet}
          </SettingRow>
        {:else}
          <p class="hint">{t('portalAdmin.noLinks')}</p>
        {/each}
      {:else if links.isError}
        <EmptyState compact title={errorText(links.error)} />
      {:else}
        <div class="loading" aria-hidden="true"><Skeleton lines={2} /></div>
      {/if}
    </Card>

    <Card
      title={t('portalAdmin.devices')}
      icon={MonitorSmartphone}
      count={sessions.data?.sessions.length || undefined}
    >
      {#if sessions.data}
        {#each sessions.data.sessions as session (session.uuid)}
          <SettingRow label={session.guest.name} hint={sessionLine(session)}>
            {#snippet control()}
              <Button size="sm" onclick={() => endOne(session)}>{t('household.signOut')}</Button>
            {/snippet}
          </SettingRow>
        {:else}
          <p class="hint">{t('portalAdmin.noDevices')}</p>
        {/each}
      {:else if sessions.isError}
        <EmptyState compact title={errorText(sessions.error)} />
      {:else}
        <div class="loading" aria-hidden="true"><Skeleton lines={2} /></div>
      {/if}
    </Card>
  {/if}
</div>

<PortalAdminGuestSheet bind:open={guestOpen} guest={editing} onremove={drop} />
<PortalAdminLinkSheet bind:open={linkOpen} guest={linkGuest} />

<style>
  .cards {
    display: grid;
    gap: var(--s4);
  }

  .intro {
    display: grid;
    gap: var(--s4);
  }

  .text {
    color: var(--text-2);
  }

  .guest {
    display: grid;
    min-width: 0;
  }

  .name {
    overflow: hidden;
    font-weight: 550;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sub {
    overflow: hidden;
    color: var(--text-2);
    font-size: var(--t-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .hint {
    padding: 0 var(--card-pad) var(--s3);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .loading {
    padding: var(--s3) var(--card-pad);
  }
</style>
