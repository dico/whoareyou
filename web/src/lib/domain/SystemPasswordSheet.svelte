<!--
  «Nytt passord …» for a household (Systemadministrasjon): one of the accounts whose home it
  is, and the new password. They are signed out everywhere and told by e-mail.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import type { SystemHousehold } from '#contracts';
  import { resetSystemPassword, systemAccountsQuery } from '#lib/api/queries/system.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { fullName } from './people.ts';
  import { MIN_PASSWORD } from './signin.ts';
  import { errorText } from './error-text.ts';

  let { open = $bindable(false), household }: { open: boolean; household: SystemHousehold | null } =
    $props();

  const accounts = createQuery(() => ({
    ...systemAccountsQuery(household?.uuid ?? ''),
    enabled: open && household !== null
  }));
  const reset = createMutation(() => resetSystemPassword);

  // Only accounts with an e-mail can sign in.
  const withLogin = $derived((accounts.data?.members ?? []).filter((m) => m.email));
  const options = $derived(
    withLogin.map((m) => ({
      value: m.uuid,
      label: `${fullName(m)} · ${m.email}`
    }))
  );

  let user = $state('');
  let password = $state('');
  let error = $state('');
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    password = '';
    error = '';
    failure = '';
  });
  $effect(() => {
    if (open && withLogin.length && !withLogin.some((m) => m.uuid === user)) {
      user = withLogin[0]?.uuid ?? '';
    }
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    error = password.length < MIN_PASSWORD ? t('system.households.tooShort') : '';
    if (error || !household || !user) return;
    const name = fullName(
      withLogin.find((m) => m.uuid === user) ?? { first_name: '', last_name: '' }
    );
    reset.mutate(
      { uuid: household.uuid, user_uuid: user, new_password: password },
      {
        onSuccess: () => {
          open = false;
          toast(t('system.households.resetDone', { name }), { tone: 'ok' });
        },
        onError: (err) => {
          failure = t('account.failed', { reason: errorText(err) });
        }
      }
    );
  }
</script>

<Sheet
  bind:open
  title={t('system.households.resetTitle', { name: household?.name ?? '' })}
  description={t('system.households.resetText')}
>
  {#if accounts.data && !withLogin.length}
    <EmptyState compact title={t('system.households.noAccounts')} />
  {:else if accounts.isError}
    <FormError message={errorText(accounts.error)} />
  {:else if !accounts.data}
    <div aria-hidden="true"><Skeleton lines={3} /></div>
  {:else}
    <form id="system-password-form" class="form" onsubmit={submit} novalidate>
      <FormError message={failure} />
      <Select label={t('system.households.account')} bind:value={user} {options} />
      <Input
        label={t('system.households.newPassword')}
        type="password"
        bind:value={password}
        error={password.length >= MIN_PASSWORD ? undefined : error || undefined}
        hint={t('signIn.passwordHint')}
        autocomplete="new-password"
      />
    </form>
  {/if}
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    {#if withLogin.length}
      <Button variant="primary" type="submit" form="system-password-form" loading={reset.isPending}>
        {t('system.households.resetSave')}
      </Button>
    {/if}
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }
</style>
