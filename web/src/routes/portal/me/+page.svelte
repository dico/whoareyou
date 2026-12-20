<!--
  /portal/me: the guest's own page, behind their name in the menu. E-mail choices (when the
  guest has an address) and «Logg ut», after asking.
-->
<script lang="ts">
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import Bell from '@lucide/svelte/icons/bell';
  import LogOut from '@lucide/svelte/icons/log-out';
  import { portalSignOut } from '#lib/api/portal.ts';
  import { portalMeQuery, portalPrefsQuery } from '#lib/api/queries/portal.ts';
  import PortalPrefsSheet from '#lib/domain/portal/PortalPrefsSheet.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';

  const queryClient = useQueryClient();
  const me = createQuery(portalMeQuery);
  const prefs = createQuery(portalPrefsQuery);
  let prefsOpen = $state(false);

  async function signOut() {
    const ok = await confirmDialog({
      title: t('portal.logoutConfirm'),
      text: t('portal.logoutHint'),
      confirmLabel: t('portal.feed.logout')
    });
    if (!ok) return;
    await portalSignOut();
    await goto(resolve('/portal/login'), { replaceState: true });
    queryClient.removeQueries({ queryKey: ['portal'] });
  }
</script>

<PageHeader
  eyebrow={t('portal.title')}
  title={me.data?.guest.display_name ?? t('portal.title')}
  showOnPhone
/>

<div class="choices">
  {#if prefs.data?.has_email}
    <Button icon={Bell} onclick={() => (prefsOpen = true)}>{t('portal.prefs.open')}</Button>
  {/if}
  <Button icon={LogOut} onclick={signOut}>{t('portal.feed.logout')}</Button>
</div>

<PortalPrefsSheet bind:open={prefsOpen} />

<style>
  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }
</style>
