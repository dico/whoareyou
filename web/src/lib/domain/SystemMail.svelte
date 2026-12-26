<!--
  Systemadministrasjon → E-post: the SMTP server the app sends from (invitations, new
  passwords, sign-in codes, notifications), a test e-mail to yourself, «Fjern oppsettet», and
  the e-mail a user gets on a new sign-in. The password is never sent to the page: empty
  keeps the saved one, except with a new server, which needs it typed again.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Bell from '@lucide/svelte/icons/bell';
  import Mail from '@lucide/svelte/icons/mail';
  import Send from '@lucide/svelte/icons/send';
  import { MAIL_PASSWORD_MASK } from '#contracts';
  import {
    mailSettingsQuery,
    saveMailSettings,
    setLoginNotify,
    testMail
  } from '#lib/api/queries/system.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import FieldRow from '#lib/ui/FieldRow.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Status from '#lib/ui/Status.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { errorText } from './error-text.ts';

  const mail = createQuery(() => mailSettingsQuery());
  const save = createMutation(() => saveMailSettings);
  const notify = createMutation(() => setLoginNotify);
  const test = createMutation(() => testMail);

  let host = $state('');
  let port = $state<number | null>(587);
  let user = $state('');
  let pass = $state('');
  let from = $state('');
  let secure = $state(false);
  let loaded = $state(false);
  let hostError = $state('');
  let passError = $state('');
  let failure = $state('');
  let tested = $state<{ ok: boolean; text: string } | null>(null);

  $effect(() => {
    const data = mail.data;
    if (!data || loaded) return;
    host = data.host;
    port = data.port;
    user = data.user;
    pass = '';
    from = data.from;
    secure = data.secure;
    loaded = true;
  });

  const changed = $derived(
    loaded &&
      !!mail.data &&
      (host.trim() !== mail.data.host ||
        Number(port) !== mail.data.port ||
        user.trim() !== mail.data.user ||
        pass !== '' ||
        from.trim() !== mail.data.from ||
        secure !== mail.data.secure)
  );

  // The saved password goes only to the server it was typed for (the server refuses it too)
  const passAgain = $derived(
    !!mail.data?.pass && host.trim().toLowerCase() !== mail.data.host.toLowerCase()
  );

  function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    tested = null;
    hostError = host.trim() ? '' : t('system.email.hostRequired');
    passError = passAgain && !pass ? t('system.email.passAgain') : '';
    if (hostError || passError) return;
    save.mutate(
      {
        host: host.trim(),
        port: Number(port) || 587,
        secure,
        user: user.trim(),
        pass: pass || MAIL_PASSWORD_MASK,
        from: from.trim()
      },
      {
        onSuccess: () => {
          loaded = false;
          toast(t('system.email.saved'), { tone: 'ok' });
        },
        onError: (err) => (failure = t('account.failed', { reason: errorText(err) }))
      }
    );
  }

  async function clear() {
    const ok = await confirmDialog({
      title: t('system.email.clearConfirm'),
      text: t('system.email.clearText'),
      confirmLabel: t('system.email.clear'),
      danger: true
    });
    if (!ok) return;
    failure = '';
    tested = null;
    save.mutate(
      { host: '' },
      {
        onSuccess: () => {
          loaded = false;
          toast(t('system.email.cleared'), { tone: 'ok' });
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
          ? { ok: true, text: t('system.email.testSent', { email: result.sent_to ?? '' }) }
          : { ok: false, text: t('system.email.testFailed', { error: result.error ?? '' }) };
      },
      onError: (err) =>
        (tested = { ok: false, text: t('system.email.testFailed', { error: errorText(err) }) })
    });
  }
</script>

<Card title={t('system.email.title')} icon={Mail} pad>
  {#snippet action()}
    {#if mail.data}
      <Status tone={mail.data.configured ? 'ok' : 'none'}>
        {t(mail.data.configured ? 'system.email.configured' : 'system.email.notConfigured')}
      </Status>
    {/if}
  {/snippet}
  {#if mail.data}
    <form class="form" onsubmit={submit} novalidate>
      <p class="text">{t('system.email.intro')}</p>
      <FormError message={failure} />
      <FieldRow columns={[3, 1]}>
        <Input
          label={t('system.email.host')}
          bind:value={host}
          error={hostError || undefined}
          placeholder="smtp.example.com"
          autocomplete="off"
          spellcheck={false}
        />
        <Input
          label={t('system.email.port')}
          type="number"
          inputmode="numeric"
          min={1}
          max={65535}
          bind:value={port}
        />
      </FieldRow>
      <FieldRow>
        <Input
          label={t('system.email.user')}
          bind:value={user}
          optional
          autocomplete="off"
          spellcheck={false}
        />
        <Input
          label={t('system.email.pass')}
          type="password"
          bind:value={pass}
          optional
          placeholder={mail.data.pass ? MAIL_PASSWORD_MASK : ''}
          error={passError || undefined}
          hint={mail.data.pass
            ? t(passAgain ? 'system.email.passAgain' : 'system.email.passKept')
            : undefined}
          autocomplete="new-password"
        />
      </FieldRow>
      <Input
        label={t('system.email.from')}
        bind:value={from}
        optional
        placeholder="WhoareYou <noreply@example.com>"
        autocomplete="off"
      />
      <Toggle
        label={t('system.email.secure')}
        hint={t('system.email.secureHint')}
        bind:checked={secure}
      />
      {#if tested}
        <p class="result" class:bad={!tested.ok} role="status">{tested.text}</p>
      {/if}
      <div class="actions">
        {#if mail.data.configured}
          <Button onclick={clear} disabled={save.isPending}>{t('system.email.clear')}</Button>
        {/if}
        <span class="right">
          {#if mail.data.configured && !changed}
            <Button icon={Send} onclick={sendTest} loading={test.isPending}>
              {t('system.email.test')}
            </Button>
          {/if}
          <Button type="submit" variant="primary" loading={save.isPending} disabled={!changed}>
            {t('system.email.save')}
          </Button>
        </span>
      </div>
    </form>
  {:else if mail.isError}
    <EmptyState compact title={errorText(mail.error)} />
  {:else}
    <div aria-hidden="true"><Skeleton lines={5} /></div>
  {/if}
</Card>

<Card title={t('system.email.notifyTitle')} icon={Bell} pad>
  {#if mail.data}
    <Toggle
      label={t('system.email.loginNotify')}
      hint={t('system.email.loginNotifyHint')}
      checked={mail.data.login_notify}
      onchange={(e: Event & { currentTarget: HTMLInputElement }) =>
        notify.mutate({ login_notify: e.currentTarget.checked })}
    />
  {:else}
    <div aria-hidden="true"><Skeleton lines={1} /></div>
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

  .result {
    color: var(--ok);
    font-size: var(--t-sm);
  }

  .result.bad {
    color: var(--bad);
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
</style>
