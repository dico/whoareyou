<!--
  The password the exports are encrypted with (admins), typed twice: a backup nobody can
  open is worse than none. Turning encryption off is a confirm on the page, not here.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation } from '@tanstack/svelte-query';
  import { setExportPassword } from '#lib/api/queries/export.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { errorText } from './error-text.ts';

  let { open = $bindable(false) }: { open: boolean } = $props();

  const formId = $props.id();
  const save = createMutation(() => setExportPassword);

  let password = $state('');
  let repeat = $state('');
  let passwordError = $state('');
  let repeatError = $state('');
  let failure = $state('');

  // Empty each time it opens.
  $effect(() => {
    if (!open) return;
    untrack(() => {
      password = '';
      repeat = '';
      passwordError = '';
      repeatError = '';
      failure = '';
    });
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    passwordError = '';
    repeatError = '';
    failure = '';
    if (!password) {
      passwordError = t('export.passwordMissing');
      return;
    }
    if (repeat !== password) {
      repeatError = t('export.passwordMismatch');
      return;
    }
    save.mutate(
      { password },
      {
        onSuccess: () => {
          open = false;
          toast(t('export.passwordSaved'), { tone: 'ok' });
        },
        onError: (error) => (failure = t('ui.failed', { reason: errorText(error) }))
      }
    );
  }
</script>

<Sheet bind:open title={t('export.passwordTitle')}>
  <form id={formId} class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Input
      type="password"
      label={t('export.password')}
      bind:value={password}
      error={passwordError}
      autocomplete="new-password"
      maxlength={200}
      required
    />
    <Input
      type="password"
      label={t('export.passwordRepeat')}
      bind:value={repeat}
      error={repeatError}
      autocomplete="new-password"
      maxlength={200}
      required
    />
    <p class="hint">{t('export.passwordHint')}</p>
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form={formId} loading={save.isPending}>
      {t('common.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .hint {
    color: var(--text-2);
    font-size: var(--t-sm);
  }
</style>
