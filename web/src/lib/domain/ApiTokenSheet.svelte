<!--
  A new key for an AI agent (AI-tilgang → Ny nøkkel): a name, read or read and write, and how
  long it lasts. Afterwards the key is shown this once, to copy; the server keeps only a hash.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation } from '@tanstack/svelte-query';
  import Copy from '@lucide/svelte/icons/copy';
  import type { ApiTokenCreated, ApiTokenScope } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { createApiToken } from '#lib/api/queries/account.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { errorText, fieldErrors } from './error-text.ts';

  let {
    open = $bindable(false),
    lifetimes,
    clientIp
  }: {
    open: boolean;
    /** Allowed lifetimes in hours, from the server. */
    lifetimes: readonly number[];
    /** The address this browser comes from, as a hint for the address lock. */
    clientIp: string;
  } = $props();

  const create = createMutation(() => createApiToken);
  let name = $state('');
  let scope = $state<ApiTokenScope>('read');
  let hours = $state(4);
  let allowedIps = $state('');
  let created = $state<ApiTokenCreated | null>(null);
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  $effect(() => {
    if (!open) {
      // The key is gone from the screen (and from the mutation's memory) once the sheet closes.
      created = null;
      untrack(() => create.reset());
      return;
    }
    name = '';
    scope = 'read';
    allowedIps = '';
    hours = lifetimes.includes(4) ? 4 : (lifetimes[0] ?? 1);
    errors = {};
    failure = '';
  });

  const scopes = $derived([
    { value: 'read' as const, label: t('apiTokens.scopeRead') },
    { value: 'write' as const, label: t('apiTokens.scopeWrite') }
  ]);
  const lifetimeOptions = $derived(
    lifetimes.map((h) => ({
      value: h,
      label: h < 24 ? t('apiTokens.hours', { n: h }) : t('apiTokens.days', { n: h / 24 })
    }))
  );
  const base = $derived(`${location.origin}/api`);

  function submit(event: SubmitEvent) {
    event.preventDefault();
    errors = {};
    failure = '';
    if (!name.trim()) {
      errors = { name: t('account.security.required') };
      return;
    }
    create.mutate(
      { name, scope, hours, allowed_ips: allowedIps },
      {
        onSuccess: (result) => (created = result),
        onError: (error) => {
          if (error instanceof ApiError && error.fields) errors = fieldErrors(error);
          else failure = t('account.failed', { reason: errorText(error) });
        }
      }
    );
  }

  async function copy() {
    if (!created) return;
    await navigator.clipboard.writeText(created.token);
    toast(t('apiTokens.copied'), { tone: 'ok' });
  }
</script>

<Sheet bind:open title={created ? t('apiTokens.createdTitle') : t('apiTokens.create')}>
  {#if created}
    <div class="stack">
      <p class="text">{t('apiTokens.createdHint')}</p>
      <div class="token">
        <code data-testid="new-token">{created.token}</code>
        <Button size="sm" icon={Copy} onclick={copy}>{t('apiTokens.copy')}</Button>
      </div>
      <p class="text">{t('apiTokens.howTo', { base })}</p>
    </div>
  {:else}
    <form id="token-form" class="stack" onsubmit={submit} novalidate>
      <FormError message={failure} />
      <Input
        label={t('apiTokens.name')}
        bind:value={name}
        error={errors.name}
        placeholder="Claude Code"
        maxlength={100}
        autocomplete="off"
      />
      <div class="field">
        <span class="label">{t('apiTokens.scope')}</span>
        <Segmented options={scopes} bind:value={scope} label={t('apiTokens.scope')} />
      </div>
      <Select label={t('apiTokens.lifetime')} bind:value={hours} options={lifetimeOptions} />
      <Input
        label={t('apiTokens.allowedIps')}
        bind:value={allowedIps}
        error={errors.allowed_ips}
        hint={clientIp
          ? t('apiTokens.allowedIpsHintIp', { ip: clientIp })
          : t('apiTokens.allowedIpsHint')}
        placeholder="203.0.113.7, 192.168.1.0/24"
        optional
        maxlength={1000}
        autocomplete="off"
      />
      <p class="text">{t('apiTokens.limits')}</p>
    </form>
  {/if}
  {#snippet footer()}
    {#if created}
      <Button variant="primary" onclick={() => (open = false)}>{t('account.done')}</Button>
    {:else}
      <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
      <Button variant="primary" type="submit" form="token-form" loading={create.isPending}>
        {t('apiTokens.createBtn')}
      </Button>
    {/if}
  {/snippet}
</Sheet>

<style>
  .stack {
    display: grid;
    gap: var(--s4);
  }

  .field {
    display: grid;
    gap: var(--s2);
  }

  .label {
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .text {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .token {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
    padding: var(--s3);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .token code {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: var(--t-sm);
  }
</style>
