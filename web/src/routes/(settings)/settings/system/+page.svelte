<!--
  Systemadministrasjon (system admins only; the server says no to others): every household
  (new, new password, delete), the log (who signed in, from where, what they did, and what
  one account or AI key read as CSV), the
  sign-in options, e-mail (SMTP), who may reach the app
  at all (IP and country), and what the app reports to Pulse (Overvåking). One tab each (?tab=), as Opprydding.
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import Server from '@lucide/svelte/icons/server';
  import { page } from '$app/state';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import AccessLogExport from '#lib/domain/AccessLogExport.svelte';
  import { v2Path } from '#lib/domain/nav.ts';
  import {
    isSystemAdmin,
    SYSTEM_TAB_LABEL,
    SYSTEM_TABS,
    systemTabFrom,
    type SystemTab
  } from '#lib/domain/system.ts';
  import SystemAccess from '#lib/domain/SystemAccess.svelte';
  import SystemHouseholds from '#lib/domain/SystemHouseholds.svelte';
  import SystemLog from '#lib/domain/SystemLog.svelte';
  import SystemMail from '#lib/domain/SystemMail.svelte';
  import SystemPulse from '#lib/domain/SystemPulse.svelte';
  import SystemSignIn from '#lib/domain/SystemSignIn.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Card from '#lib/ui/Card.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Tabs from '#lib/ui/Tabs.svelte';

  const me = createQuery(() => meQuery());
  const allowed = $derived(isSystemAdmin(me.data?.user));
  const base = v2Path('/settings/system');
  const tab: SystemTab = $derived(systemTabFrom(page.url.searchParams.get('tab')));
  const tabs = $derived(
    SYSTEM_TABS.map((to) => ({
      href: to === 'households' ? base : `${base}?tab=${to}`,
      label: t(SYSTEM_TAB_LABEL[to]),
      current: tab === to
    }))
  );
  const back = $derived({ href: v2Path('/settings'), label: t('shell.nav.settings') });
</script>

<PageHeader title={t('system.title')} {back} />

<div class="cards">
  {#if me.data && !allowed}
    <Card>
      <EmptyState icon={Server} title={t('system.onlyTitle')} text={t('system.onlyText')} />
    </Card>
  {:else}
    <Tabs items={tabs} label={t('system.tabs.label')} />
    {#if allowed}
      {#if tab === 'households'}
        <SystemHouseholds />
      {:else if tab === 'log'}
        <AccessLogExport scope="system" />
        <SystemLog />
      {:else if tab === 'signIn'}
        <SystemSignIn />
      {:else if tab === 'email'}
        <SystemMail />
      {:else if tab === 'monitoring'}
        <SystemPulse />
      {:else}
        <SystemAccess />
      {/if}
    {/if}
  {/if}
</div>

<style>
  .cards {
    display: grid;
    gap: var(--s4);
  }
</style>
