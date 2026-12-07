<!--
  Sikkerhet i husstanden (admins): the trusted networks (members sign in there without a
  second step, and stay signed in longer) and every device where someone in the household is
  signed in, each of which an admin can sign out. The list flows with the page.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import MonitorSmartphone from '@lucide/svelte/icons/monitor-smartphone';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import Wifi from '@lucide/svelte/icons/wifi';
  import type { HouseholdSession } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import {
    endHouseholdSession,
    householdSessionsQuery,
    saveSecurity,
    securityQuery
  } from '#lib/api/queries/household.ts';
  import { v2Path } from '#lib/domain/nav.ts';
  import { fullName } from '#lib/domain/people.ts';
  import { isAdmin } from '#lib/domain/settings.ts';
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
  const admin = $derived(isAdmin(me.data?.user));
  // The household's sessions are for its admins (a system admin who is not one gets 403).
  const householdAdmin = $derived(me.data?.user.role === 'admin');
  const security = createQuery(() => ({ ...securityQuery(), enabled: admin }));
  const sessions = createQuery(() => ({ ...householdSessionsQuery(), enabled: householdAdmin }));
  const save = createMutation(() => saveSecurity);
  const end = createMutation(() => endHouseholdSession);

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
              : t('account.failed', { message: err.message });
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

    {#if householdAdmin}
      <Card
        title={t('household.sessions')}
        icon={MonitorSmartphone}
        count={sessions.data ? sessions.data.sessions.length : undefined}
      >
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
        {:else if sessions.isError}
          <EmptyState compact title={t('ui.failed', { message: sessions.error.message })} />
        {:else}
          <div class="loading" aria-hidden="true"><Skeleton lines={3} /></div>
        {/if}
      </Card>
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
