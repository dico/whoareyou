<!--
  «Ny husstand» (Systemadministrasjon): the household's name and its first admin. With an
  e-mail the admin can sign in with the password given here; without, they have no login
  yet (an admin there can give them one later).
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import { ApiError } from '#lib/api/client.ts';
  import { createSystemHousehold } from '#lib/api/queries/system.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FieldRow from '#lib/ui/FieldRow.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { MIN_PASSWORD } from './signin.ts';
  import { errorText } from './error-text.ts';

  let { open = $bindable(false) }: { open: boolean } = $props();

  const create = createMutation(() => createSystemHousehold);

  let name = $state('');
  let first = $state('');
  let last = $state('');
  let email = $state('');
  let password = $state('');
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    name = '';
    first = '';
    last = '';
    email = '';
    password = '';
    errors = {};
    failure = '';
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    const found: Record<string, string> = {};
    if (!name.trim()) found.name = t('system.households.nameRequired');
    if (!first.trim()) found.first = t('system.households.firstRequired');
    if (email.trim() && password.length < MIN_PASSWORD)
      found.password = t('system.households.tooShort');
    errors = found;
    if (Object.keys(found).length) return;
    create.mutate(
      {
        tenant_name: name.trim(),
        admin_first_name: first.trim(),
        admin_last_name: last.trim() || null,
        admin_email: email.trim() || null,
        admin_password: email.trim() ? password : null
      },
      {
        onSuccess: (done) => {
          open = false;
          toast(t('system.households.created', { name: done.tenant.name }), { tone: 'ok' });
        },
        onError: (err) => {
          if (err instanceof ApiError && err.status === 409) {
            errors = { email: t('system.households.emailTaken') };
          } else if (err instanceof ApiError && /email/i.test(err.message)) {
            errors = { email: t('system.households.emailInvalid') };
          } else if (err instanceof ApiError && /password/i.test(err.message)) {
            errors = { password: t('system.households.tooShort') };
          } else {
            failure = t('account.failed', { reason: errorText(err) });
          }
        }
      }
    );
  }
</script>

<Sheet bind:open title={t('system.households.createTitle')}>
  <form id="system-household-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Input
      label={t('system.households.name')}
      bind:value={name}
      error={name.trim() ? undefined : errors.name}
      maxlength={255}
      autocomplete="off"
    />
    <FieldRow legend={t('system.households.adminLegend')}>
      <Input
        label={t('system.households.firstName')}
        bind:value={first}
        error={first.trim() ? undefined : errors.first}
        maxlength={100}
        autocomplete="off"
      />
      <Input
        label={t('system.households.lastName')}
        bind:value={last}
        optional
        maxlength={100}
        autocomplete="off"
      />
    </FieldRow>
    <Input
      label={t('system.households.email')}
      type="email"
      bind:value={email}
      error={errors.email}
      hint={email.trim() ? undefined : t('system.households.emailHint')}
      optional
      autocomplete="off"
    />
    {#if email.trim()}
      <Input
        label={t('system.households.password')}
        type="password"
        bind:value={password}
        error={password.length >= MIN_PASSWORD ? undefined : errors.password}
        hint={t('system.households.passwordHint')}
        autocomplete="new-password"
      />
    {/if}
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="system-household-form" loading={create.isPending}>
      {t('system.households.create')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }
</style>
