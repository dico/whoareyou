<!--
  Systemadministrasjon → Overvåking: where the app reports how it is doing (Pulse's «App
  events», backend platform/pulse.ts), a test message, and what the app checks right now.
  The key is never sent to the page: empty keeps the saved one, except with a new address,
  which needs it typed again. When the server sets it
  (PULSE_EVENTS_URL / PULSE_EVENTS_KEY), the fields are read-only.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Activity from '@lucide/svelte/icons/activity';
  import ListChecks from '@lucide/svelte/icons/list-checks';
  import Send from '@lucide/svelte/icons/send';
  import { MAIL_PASSWORD_MASK, type PulseTestResult } from '#contracts';
  import { pulseSettingsQuery, savePulseSettings, testPulse } from '#lib/api/queries/system.ts';
  import { t, type MessageKey } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Status from '#lib/ui/Status.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { errorText } from './error-text.ts';

  const pulse = createQuery(() => pulseSettingsQuery());
  const save = createMutation(() => savePulseSettings);
  const test = createMutation(() => testPulse);

  let url = $state('');
  let key = $state('');
  let loaded = $state(false);
  let urlError = $state('');
  let keyError = $state('');
  let failure = $state('');
  let tested = $state<{ ok: boolean; text: string } | null>(null);

  $effect(() => {
    const data = pulse.data;
    if (!data || loaded) return;
    url = data.url;
    key = '';
    loaded = true;
  });

  const fromServer = $derived(pulse.data?.from === 'env');
  const changed = $derived(
    loaded && !!pulse.data && (url.trim() !== pulse.data.url || key.trim() !== '')
  );
  const failing = $derived(pulse.data?.checks.filter((c) => !c.ok).length ?? 0);

  const REASON: Record<NonNullable<PulseTestResult['reason']>, MessageKey> = {
    not_configured: 'system.pulse.reasonNotConfigured',
    refused: 'system.pulse.reasonRefused',
    busy: 'system.pulse.reasonBusy',
    unreachable: 'system.pulse.reasonUnreachable'
  };

  const time = (iso: string) =>
    new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // The saved key goes only to the address it was typed for (the server refuses it too)
  const keyAgain = $derived(
    !!pulse.data?.key && url.trim().toLowerCase() !== pulse.data.url.toLowerCase()
  );

  function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    tested = null;
    urlError = /^https?:\/\/\S+$/.test(url.trim()) ? '' : t('system.pulse.urlRequired');
    keyError = '';
    if (!key.trim() && keyAgain) keyError = t('system.pulse.keyAgain');
    else if (!key.trim() && !pulse.data?.key) keyError = t('system.pulse.keyRequired');
    if (urlError || keyError) return;
    save.mutate(
      { url: url.trim(), key: key.trim() || MAIL_PASSWORD_MASK },
      {
        onSuccess: () => {
          loaded = false;
          toast(t('system.pulse.saved'), { tone: 'ok' });
        },
        onError: (err) => (failure = t('account.failed', { reason: errorText(err) }))
      }
    );
  }

  async function clear() {
    const ok = await confirmDialog({
      title: t('system.pulse.clearConfirm'),
      text: t('system.pulse.clearText'),
      confirmLabel: t('system.pulse.clear'),
      danger: true
    });
    if (!ok) return;
    failure = '';
    tested = null;
    save.mutate(
      { url: '' },
      {
        onSuccess: () => {
          loaded = false;
          toast(t('system.pulse.cleared'), { tone: 'ok' });
        },
        onError: (err) => (failure = t('account.failed', { reason: errorText(err) }))
      }
    );
  }

  function sendTest() {
    tested = null;
    test.mutate(undefined, {
      onSuccess: (result) => {
        tested = result.ok
          ? {
              ok: true,
              text: result.note ? t('system.pulse.testNoRule') : t('system.pulse.testSent')
            }
          : { ok: false, text: t(REASON[result.reason ?? 'unreachable']) };
      },
      onError: (err) =>
        (tested = { ok: false, text: t('account.failed', { reason: errorText(err) }) })
    });
  }
</script>

<Card title={t('system.pulse.title')} icon={Activity} pad>
  {#snippet action()}
    {#if pulse.data}
      <Status tone={pulse.data.configured ? 'ok' : 'none'}>
        {t(pulse.data.configured ? 'system.pulse.configured' : 'system.pulse.notConfigured')}
      </Status>
    {/if}
  {/snippet}
  {#if pulse.data}
    <form class="form" onsubmit={submit} novalidate>
      <p class="text">{t('system.pulse.intro', { minutes: pulse.data.every_minutes })}</p>
      {#if fromServer}
        <p class="text">{t('system.pulse.fromServer')}</p>
      {/if}
      <FormError message={failure} />
      <Input
        label={t('system.pulse.url')}
        bind:value={url}
        error={urlError || undefined}
        hint={fromServer ? undefined : t('system.pulse.urlHint')}
        placeholder="https://pulse.example.com/api/app-events"
        autocomplete="off"
        spellcheck={false}
        readonly={fromServer}
      />
      {#if !fromServer}
        <Input
          label={t('system.pulse.key')}
          type="password"
          bind:value={key}
          error={keyError || undefined}
          placeholder={pulse.data.key ? MAIL_PASSWORD_MASK : 'pae_…'}
          hint={pulse.data.key
            ? t(keyAgain ? 'system.pulse.keyAgain' : 'system.pulse.keyKept')
            : undefined}
          autocomplete="new-password"
        />
      {/if}
      {#if pulse.data.last_report}
        {@const report = pulse.data.last_report}
        <p class="text" class:bad={report.stopped !== null}>
          {report.stopped
            ? t(REASON[report.stopped])
            : t('system.pulse.lastReport', { time: time(report.at), count: report.sent })}
        </p>
      {/if}
      {#if tested}
        <p class="result" class:bad={!tested.ok} role="status">{tested.text}</p>
      {/if}
      <div class="actions">
        {#if pulse.data.configured && !fromServer}
          <Button onclick={clear} disabled={save.isPending}>{t('system.pulse.clear')}</Button>
        {/if}
        <span class="right">
          {#if pulse.data.configured && !changed}
            <Button icon={Send} onclick={sendTest} loading={test.isPending}>
              {t('system.pulse.test')}
            </Button>
          {/if}
          {#if !fromServer}
            <Button type="submit" variant="primary" loading={save.isPending} disabled={!changed}>
              {t('system.pulse.save')}
            </Button>
          {/if}
        </span>
      </div>
    </form>
  {:else if pulse.isError}
    <EmptyState compact title={errorText(pulse.error)} />
  {:else}
    <div aria-hidden="true"><Skeleton lines={4} /></div>
  {/if}
</Card>

<Card title={t('system.pulse.checksTitle')} icon={ListChecks} pad>
  {#snippet action()}
    {#if pulse.data}
      <Status tone={failing ? 'bad' : 'ok'}>
        {failing
          ? t('system.pulse.failing', { count: failing })
          : t('system.pulse.allOk', { count: pulse.data.checks.length })}
      </Status>
    {/if}
  {/snippet}
  {#if pulse.data}
    <ul class="checks">
      {#each pulse.data.checks as check (check.key)}
        <li>
          <span class="name">{check.name}</span>
          {#if check.ok}
            <Status tone="ok">{t('system.pulse.ok')}</Status>
          {:else}
            <Status tone={check.severity === 'critical' ? 'bad' : 'warn'}>
              {check.title ?? t('system.pulse.notOk')}
            </Status>
            {#if check.message}
              <p class="message">{check.message.split('\n')[0]}</p>
            {/if}
          {/if}
        </li>
      {/each}
    </ul>
  {:else}
    <div aria-hidden="true"><Skeleton lines={4} /></div>
  {/if}
</Card>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .text {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .text.bad,
  .result.bad {
    color: var(--bad);
  }

  .result {
    color: var(--ok);
    font-size: var(--t-sm);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
  }

  .right {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin-left: auto;
  }

  .checks {
    display: grid;
    gap: var(--s3);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .checks li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--s1) var(--s3);
  }

  .name {
    font-weight: 500;
  }

  .message {
    flex-basis: 100%;
    color: var(--text-2);
    font-size: var(--t-sm);
  }
</style>
