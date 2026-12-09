<!--
  Change your password (Sikkerhet). Needs the current one; every other device is signed out
  afterwards, which the sheet says before you save.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import { ApiError } from '#lib/api/client.ts';
  import { changePassword } from '#lib/api/queries/account.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { errorText } from './error-text.ts';

  let { open = $bindable(false) }: { open: boolean } = $props();

  const save = createMutation(() => changePassword);
  let current = $state('');
  let next = $state('');
  let repeat = $state('');
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    current = '';
    next = '';
    repeat = '';
    errors = {};
    failure = '';
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    errors = {};
    failure = '';
    if (!current) errors.current = t('account.security.required');
    if (next.length < 8) errors.next = t('account.security.tooShort');
    else if (next !== repeat) errors.repeat = t('account.security.mismatch');
    if (Object.keys(errors).length) return;
    save.mutate(
      { current_password: current, new_password: next },
      {
        onSuccess: () => {
          open = false;
          toast(t('account.security.passwordChanged'), { tone: 'ok' });
        },
        onError: (error) => {
          if (error instanceof ApiError && error.status === 401) {
            errors = { current: t('account.security.wrongPassword') };
          } else {
            failure = t('account.failed', { reason: errorText(error) });
          }
        }
      }
    );
  }
</script>

<Sheet
  bind:open
  title={t('settings.changePassword')}
  description={t('account.security.passwordSheetHint')}
>
  <form id="password-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Input
      label={t('settings.currentPassword')}
      type="password"
      bind:value={current}
      error={errors.current}
      autocomplete="current-password"
    />
    <Input
      label={t('settings.newPassword')}
      type="password"
      bind:value={next}
      error={errors.next}
      autocomplete="new-password"
    />
    <Input
      label={t('account.security.repeatPassword')}
      type="password"
      bind:value={repeat}
      error={errors.repeat}
      autocomplete="new-password"
    />
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="password-form" loading={save.isPending}>
      {t('settings.changePassword')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }
</style>
