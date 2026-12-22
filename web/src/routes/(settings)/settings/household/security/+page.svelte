<!--
  Sikkerhet i husstanden (admins): the trusted networks (members sign in there without a
  second step, and stay signed in longer) and every device where someone in the household is
  signed in, each of which an admin can sign out. «Logg ut alle» signs out everyone in the
  household and its portal guests, except this device. The list flows with the page. Last,
  «Hva ble lest»: what one member, AI key or guest read in a period, as CSV (AccessLogExport).
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import LogOut from '@lucide/svelte/icons/log-out';
  import MonitorSmartphone from '@lucide/svelte/icons/monitor-smartphone';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import Wifi from '@lucide/svelte/icons/wifi';
  import type { HouseholdSession } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import {
    endAllHouseholdSessions,
    endHouseholdSession,
    householdSessionsQuery,
    saveSecurity,
    securityQuery
  } from '#lib/api/queries/household.ts';
  import AccessLogExport from '#lib/domain/AccessLogExport.svelte';
  import { v2Path } from '#lib/domain/nav.ts';
  import { fullName } from '#lib/domain/people.ts';
  import { isAdmin } from '#lib/domain/settings.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import GeoCredit from '#lib/domain/GeoCredit.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatAgoInline } from '#lib/ui/format.ts';
  import Input from '#lib/ui/Input.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import SettingRow from '#lib/ui/SettingRow.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  const me = createQuery(() => meQuery());
  // The household's admins (a system admin who is not one gets 403, as everywhere).
  const admin = $derived(isAdmin(me.data?.user));
  const security = createQuery(() => ({ ...securityQuery(), enabled: admin }));
  const sessions = createQuery(() => ({ ...householdSessionsQuery(), enabled: admin }));
  const save = createMutation(() => saveSecurity);
  const end = createMutation(() => endHouseholdSession);
  const endAll = createMutation(() => endAllHouseholdSessions);

  const back = $derived({
    href: v2Path('/settings/household'),
    label: t('household.pageTitle')
  });

  let ranges = $state('');
  let loaded = $state(false);
  let error = $state('');
  $effect(() => {
    if (security.data && !loaded) {
      ranges = security.data.trusted_ip_ranges;
      loaded = true;
    }
  });
  const changed = $derived(
    loaded && ranges.trim() !== (security.data?.trusted_ip_ranges ?? '').trim()
  );

  function submit(event: SubmitEvent) {
    event.preventDefault();
    error = '';
    save.mutate(
      { trusted_ip_ranges: ranges },
      {
        onSuccess: () => {
          loaded = false;
          toast(t('household.trustedSaved'), { tone: 'ok' });
        },
        onError: (err) => {
          error =
            err instanceof ApiError && err.fields?.trusted_ip_ranges
              ? err.fields.trusted_ip_ranges
              : t('account.failed', { reason: errorText(err) });
        }
      }
    );
  }

  function nameOf(s: HouseholdSession): string {
    return fullName({ first_name: s.user.first_name, last_name: s.user.last_name });
  }

  function details(s: HouseholdSession): string {
    return [
      s.device_label ?? t('household.unknownDevice'),
      [s.ip_address, s.country_code].filter(Boolean).join(' · '),
      s.last_activity_at
        ? t('household.lastActive', { when: formatAgoInline(s.last_activity_at) })
        : ''
    ]
      .filter(Boolean)
      .join(' · ');
  }

  async function signOut(s: HouseholdSession) {
    const name = nameOf(s);
    const ok = await confirmDialog({
      title: t('household.signOutConfirm', { name }),
      text: t('household.signOutText', {
        name,
        device: s.device_label ?? t('household.unknownDevice')
      }),
      confirmLabel: t('household.signOut'),
      danger: true
    });
    if (ok) end.mutate({ uuid: s.uuid });
  }

  async function signOutEveryone() {
    const ok = await confirmDialog({
      title: t('household.signOutAllConfirm'),
      text: t('household.signOutAllText'),
      confirmLabel: t('household.signOutAll'),
      danger: true
    });
    if (!ok) return;
    endAll.mutate(undefined, {
      onSuccess: (ended) => toast(t('household.signedOutAll', ended), { tone: 'ok' })
    });
  }
</script>

<PageHeader title={t('household.securityTitle')} {back} />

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
    <Card title={t('household.trusted')} icon={Wifi} pad>
      <form class="form" onsubmit={submit} novalidate>
        <p class="text">{t('household.trustedDesc')}</p>
        <Input
          label={t('household.trustedLabel')}
          bind:value={ranges}
          {error}
          placeholder="192.168.1.0/24, 10.0.0.5"
          autocomplete="off"
          spellcheck={false}
          disabled={!loaded}
        />
        <div class="actions">
          <Button type="submit" variant="primary" loading={save.isPending} disabled={!changed}>
            {t('household.save')}
          </Button>
        </div>
      </form>
    </Card>

    {#if admin}
      <Card
        title={t('household.sessions')}
        icon={MonitorSmartphone}
        count={sessions.data ? sessions.data.sessions.length : undefined}
      >
        {#snippet action()}
          <Button size="sm" icon={LogOut} loading={endAll.isPending} onclick={signOutEveryone}>
            {t('household.signOutAll')}
          </Button>
        {/snippet}
        <p class="hint">{t('household.sessionsDesc')}</p>
        {#if sessions.data}
          {#each sessions.data.sessions as session (session.uuid)}
            <SettingRow label={nameOf(session)} hint={details(session)}>
              {#snippet control()}
                {#if session.is_current}
                  <Tag tone="primary">{t('household.thisDevice')}</Tag>
                {:else}
                  <Button size="sm" onclick={() => signOut(session)}>
                    {t('household.signOut')}
                  </Button>
                {/if}
              {/snippet}
            </SettingRow>
          {:else}
            <p class="hint">{t('household.noSessions')}</p>
          {/each}
          {#if sessions.data.sessions.length}<GeoCredit inset />{/if}
        {:else if sessions.isError}
          <EmptyState compact title={errorText(sessions.error)} />
        {:else}
          <div class="loading" aria-hidden="true"><Skeleton lines={3} /></div>
        {/if}
      </Card>

      <AccessLogExport scope="household" />
    {/if}
  {/if}
</div>

<style>
  .cards {
    display: grid;
    gap: var(--s4);
  }

  .form {
    display: grid;
    gap: var(--s4);
  }

  .text {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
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
