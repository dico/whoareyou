<!--
  Two-factor sign-in (Sikkerhet). Turning it on: scan the QR code (or type the key), confirm
  with a code from the app, then the backup codes are shown this once. Turning it off needs
  the password. The server checks every step.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation } from '@tanstack/svelte-query';
  import Copy from '@lucide/svelte/icons/copy';
  import type { TwoFactorSetup } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { disableTwoFactor, enableTwoFactor, setupTwoFactor } from '#lib/api/queries/account.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { errorText } from './error-text.ts';

  let {
    open = $bindable(false),
    mode
  }: {
    open: boolean;
    /** What the sheet does: turn two-factor on, or off. */
    mode: 'enable' | 'disable';
  } = $props();

  const setup = createMutation(() => setupTwoFactor);
  const enable = createMutation(() => enableTwoFactor);
  const disable = createMutation(() => disableTwoFactor);

  let secret = $state<TwoFactorSetup | null>(null);
  let code = $state('');
  let password = $state('');
  let backupCodes = $state<string[] | null>(null);
  let error = $state('');
  let failure = $state('');

  // A new secret each time the sheet opens to turn it on. Only `open` is tracked: the
  // mutation's own state must not start it again.
  $effect(() => {
    if (!open) return;
    untrack(() => {
      secret = null;
      code = '';
      password = '';
      backupCodes = null;
      error = '';
      failure = '';
      if (mode === 'enable') {
        setup.mutate(undefined, {
          onSuccess: (result) => (secret = result),
          onError: (e) => (failure = t('account.failed', { reason: errorText(e) }))
        });
      }
    });
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    error = '';
    failure = '';
    if (mode === 'enable') {
      if (!/^\d{6}$/.test(code.trim())) {
        error = t('settings.enterCode');
        return;
      }
      enable.mutate(
        { code: code.trim() },
        {
          onSuccess: (result) => (backupCodes = result.backupCodes),
          onError: (e) => {
            if (e instanceof ApiError && e.status === 400) error = t('account.security.wrongCode');
            else failure = t('account.failed', { reason: errorText(e) });
          }
        }
      );
    } else {
      if (!password) {
        error = t('account.security.required');
        return;
      }
      disable.mutate(
        { password },
        {
          onSuccess: () => {
            open = false;
            toast(t('account.security.twoFactorOff'), { tone: 'ok' });
          },
          onError: (e) => {
            if (e instanceof ApiError && e.status === 401) {
              error = t('account.security.wrongPassword');
            } else {
              failure = t('account.failed', { reason: errorText(e) });
            }
          }
        }
      );
    }
  }

  async function copyCodes() {
    if (!backupCodes) return;
    await navigator.clipboard.writeText(backupCodes.join('\n'));
    toast(t('apiTokens.copied'), { tone: 'ok' });
  }

  function done() {
    open = false;
    toast(t('account.security.twoFactorOn'), { tone: 'ok' });
  }
</script>

<Sheet
  bind:open
  title={mode === 'enable' ? t('settings.enable2fa') : t('settings.disable2fa')}
  description={mode === 'disable' ? t('settings.disable2faConfirm') : undefined}
>
  <FormError message={failure} />
  {#if backupCodes}
    <div class="stack">
      <h3 class="title">{t('settings.backupCodes')}</h3>
      <p class="text">{t('settings.backupCodesDesc')}</p>
      <ul class="codes" aria-label={t('settings.backupCodes')}>
        {#each backupCodes as backup (backup)}<li><code>{backup}</code></li>{/each}
      </ul>
      <div><Button size="sm" icon={Copy} onclick={copyCodes}>{t('apiTokens.copy')}</Button></div>
    </div>
  {:else}
    <form id="two-factor-form" class="stack" onsubmit={submit} novalidate>
      {#if mode === 'enable'}
        <p class="text">{t('settings.scanQrCode')}</p>
        {#if secret}
          <img class="qr" src={secret.qrCode} alt={t('account.security.qrAlt')} />
          <p class="text">{t('settings.manualKey')}</p>
          <code class="secret">{secret.secret}</code>
        {:else}
          <Skeleton shape="block" size="180px" width="180px" />
        {/if}
        <Input
          label={t('settings.enterCode')}
          bind:value={code}
          {error}
          inputmode="numeric"
          autocomplete="one-time-code"
          maxlength={6}
        />
      {:else}
        <Input
          label={t('auth.password')}
          type="password"
          bind:value={password}
          {error}
          autocomplete="current-password"
        />
      {/if}
    </form>
  {/if}
  {#snippet footer()}
    {#if backupCodes}
      <Button variant="primary" onclick={done}>{t('settings.backupCodesSaved')}</Button>
    {:else}
      <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
      <Button
        variant={mode === 'disable' ? 'danger' : 'primary'}
        type="submit"
        form="two-factor-form"
        disabled={mode === 'enable' && !secret}
        loading={enable.isPending || disable.isPending}
      >
        {mode === 'enable' ? t('settings.verify') : t('settings.disable2fa')}
      </Button>
    {/if}
  {/snippet}
</Sheet>

<style>
  .stack {
    display: grid;
    gap: var(--s3);
  }

  .title {
    font-size: var(--t-md);
    font-weight: 650;
  }

  .text {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .qr {
    width: 180px;
    height: 180px;
    border-radius: var(--radius-md);
  }

  .secret,
  .codes {
    font-size: var(--t-sm);
  }

  .secret {
    overflow-wrap: anywhere;
    padding: var(--s2) var(--s3);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .codes {
    display: grid;
    grid-template-columns: repeat(2, max-content);
    gap: var(--s1) var(--s6);
    margin: 0;
    padding: var(--s3);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    list-style: none;
  }
</style>
