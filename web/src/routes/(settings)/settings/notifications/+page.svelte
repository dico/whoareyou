<!--
  Varsler → innstillinger: push on this device, what you are notified about (about whom, and
  how: in the app, push, e-mail), and exceptions for single people. Each change is saved at once.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import BellRing from '@lucide/svelte/icons/bell-ring';
  import Mail from '@lucide/svelte/icons/mail';
  import Smartphone from '@lucide/svelte/icons/smartphone';
  import UserPlus from '@lucide/svelte/icons/user-plus';
  import type { NotificationOverride, NotificationPrefPatch } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { overridesQuery, prefsQuery, savePref } from '#lib/api/queries/notifications.ts';
  import { disablePush, enablePush, pushState, testPush, type PushState } from '#lib/api/push.ts';
  import { v2Path } from '#lib/domain/nav.ts';
  import NotificationOverrideSheet from '#lib/domain/NotificationOverrideSheet.svelte';
  import {
    notificationIcon,
    overridesByPerson,
    scopeLabel,
    typeDescription,
    typeLabel,
    type PersonOverrides
  } from '#lib/domain/notifications.ts';
  import PersonPicker from '#lib/domain/PersonPicker.svelte';
  import { fullName, type Picked } from '#lib/domain/people.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import List from '#lib/ui/List.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Select from '#lib/ui/Select.svelte';
  import SettingRow from '#lib/ui/SettingRow.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import ToggleGroup from '#lib/ui/ToggleGroup.svelte';

  type Channel = 'deliver_app' | 'deliver_push' | 'deliver_email';

  const prefs = createQuery(() => prefsQuery());
  const overrides = createQuery(() => overridesQuery());
  const directory = createQuery(() => directoryQuery());
  const save = createMutation(() => savePref);

  const back = $derived({ href: v2Path('/settings'), label: t('shell.nav.settings') });

  // Push on this device
  let push = $state<PushState | null>(null);
  let pushBusy = $state(false);
  onMount(() => {
    void pushState().then((state) => (push = state));
  });

  async function changePush(next: 'on' | 'off') {
    pushBusy = true;
    try {
      push = next === 'on' ? await enablePush() : await disablePush();
      if (next === 'on' && push === 'denied')
        toast(t('notifications.pushBlocked'), { tone: 'bad' });
    } catch (error) {
      toast(t('account.failed', { reason: errorText(error) }), { tone: 'bad' });
    } finally {
      pushBusy = false;
    }
  }

  async function sendTest() {
    try {
      await testPush();
      toast(t('account.notifications.testSent'), { tone: 'ok' });
    } catch (error) {
      toast(t('account.failed', { reason: errorText(error) }), { tone: 'bad' });
    }
  }

  // Rules per type
  function channels(p: { deliver_app: boolean; deliver_push: boolean; deliver_email: boolean }) {
    return [
      {
        value: 'deliver_app' as const,
        label: t('account.notifications.app'),
        icon: BellRing,
        on: p.deliver_app
      },
      {
        value: 'deliver_push' as const,
        label: t('account.notifications.push'),
        icon: Smartphone,
        on: p.deliver_push
      },
      {
        value: 'deliver_email' as const,
        label: t('account.notifications.email'),
        icon: Mail,
        on: p.deliver_email
      }
    ];
  }

  function setChannel(type: string, channel: Channel, on: boolean) {
    const patch: NotificationPrefPatch = {};
    patch[channel] = on;
    save.mutate({ type, patch });
  }

  function setScope(type: string, event: Event & { currentTarget: HTMLSelectElement }) {
    save.mutate({ type, patch: { scope: event.currentTarget.value } });
  }

  // Exceptions, one row per person
  const people = $derived(overridesByPerson(overrides.data?.overrides ?? []));

  function summary(list: NotificationOverride[]): string {
    return list
      .map(
        (o) =>
          `${typeLabel(o.type)}: ${t(o.mode === 'always' ? 'account.notifications.always' : 'account.notifications.never').toLowerCase()}`
      )
      .join(' · ');
  }

  let editing = $state<PersonOverrides | null>(null);
  let sheetOpen = $state(false);
  let adding = $state(false);
  let picked = $state<Picked | null>(null);

  function edit(person: PersonOverrides) {
    editing = person;
    sheetOpen = true;
  }

  // A person picked to add: open their sheet (with what they already have, if anything).
  $effect(() => {
    if (!picked || !('person' in picked)) return;
    const p = picked.person;
    edit(
      people.find((x) => x.uuid === p.uuid) ?? {
        uuid: p.uuid,
        name: fullName(p),
        avatar: p.avatar,
        list: []
      }
    );
    picked = null;
    adding = false;
  });
</script>

<PageHeader title={t('notifications.settingsTitle')} {back} />

<div class="cards">
  <p class="intro">{t('notifications.settingsIntro')}</p>

  <Card title={t('account.notifications.pushTitle')} icon={Smartphone}>
    <SettingRow
      label={push === 'on'
        ? t('notifications.pushEnabled')
        : push === 'denied'
          ? t('notifications.pushBlocked')
          : push === 'unsupported'
            ? t('notifications.pushUnsupported')
            : t('notifications.pushOffered')}
      hint={push === 'on'
        ? t('notifications.pushEnabledHint')
        : push === 'denied'
          ? t('notifications.pushBlockedHint')
          : push === 'unsupported'
            ? undefined
            : t('notifications.pushOfferedHint')}
    >
      {#snippet control()}
        {#if push === 'on'}
          <Button size="sm" onclick={sendTest}>{t('notifications.pushTest')}</Button>
          <Button size="sm" loading={pushBusy} onclick={() => changePush('off')}>
            {t('notifications.pushDisable')}
          </Button>
        {:else if push === 'off'}
          <Button size="sm" variant="primary" loading={pushBusy} onclick={() => changePush('on')}>
            {t('notifications.pushEnable')}
          </Button>
        {/if}
      {/snippet}
    </SettingRow>
  </Card>

  <Card title={t('account.notifications.rulesTitle')}>
    <p class="hint">{t('notifications.closeExplained')}</p>
    {#if prefs.data}
      {#each prefs.data.prefs as pref (pref.type)}
        <SettingRow
          label={typeLabel(pref.type)}
          hint={typeDescription(pref.type)}
          icon={notificationIcon(pref.type)}
        >
          {#snippet control()}
            <Select
              label={t('account.notifications.scopeFor', { type: typeLabel(pref.type) })}
              hideLabel
              value={pref.scope}
              options={(prefs.data?.meta[pref.type] ?? ['none', 'all']).map((scope) => ({
                value: scope,
                label: scopeLabel(scope)
              }))}
              onchange={(event: Event & { currentTarget: HTMLSelectElement }) =>
                setScope(pref.type, event)}
            />
          {/snippet}
          {#if pref.scope !== 'none'}
            <ToggleGroup
              label={t('account.notifications.channelsFor', { type: typeLabel(pref.type) })}
              options={channels(pref)}
              onchange={(channel: Channel, on: boolean) => setChannel(pref.type, channel, on)}
            />
          {/if}
        </SettingRow>
      {/each}
    {:else if prefs.isError}
      <EmptyState compact title={errorText(prefs.error)}>
        {#snippet action()}
          <Button onclick={() => prefs.refetch()}>{t('ui.retry')}</Button>
        {/snippet}
      </EmptyState>
    {:else}
      <div class="loading" aria-hidden="true"><Skeleton lines={6} /></div>
    {/if}
  </Card>

  <Card title={t('account.notifications.overridesTitle')}>
    {#snippet action()}
      <Button size="sm" icon={UserPlus} onclick={() => (adding = !adding)}>
        {t('account.notifications.addPerson')}
      </Button>
    {/snippet}
    <p class="hint">{t('notifications.overrideHint')}</p>
    {#if adding}
      <div class="picker">
        <PersonPicker
          label={t('account.notifications.pickPerson')}
          people={directory.data?.people ?? []}
          allowNew={false}
          bind:value={picked}
        />
      </div>
    {/if}
    {#if people.length}
      <List label={t('account.notifications.overridesTitle')}>
        {#each people as person (person.uuid)}
          <Row title={person.name} sub={summary(person.list)} onclick={() => edit(person)}>
            {#snippet start()}
              <Avatar name={person.name} src={mediaUrl(person.avatar)} />
            {/snippet}
          </Row>
        {/each}
      </List>
    {:else if overrides.data}
      <p class="none">{t('notifications.noOverrides')}</p>
    {/if}
  </Card>
</div>

{#if editing}
  <NotificationOverrideSheet
    bind:open={sheetOpen}
    person={editing}
    current={editing.list}
    settingsLink={false}
  />
{/if}

<style>
  .cards {
    display: grid;
    gap: var(--s4);
  }

  .intro,
  .hint,
  .none {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .hint,
  .none,
  .picker {
    padding: 0 var(--card-pad) var(--s3);
  }

  .loading {
    padding: var(--s3) var(--card-pad);
  }
</style>
