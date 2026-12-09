<!--
  «Slett husstanden …» (Systemadministrasjon): says what goes, and asks for the household's
  name and your own password before it is deleted for good. Your own household is never
  offered (the server refuses it too).
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import Trash from '@lucide/svelte/icons/trash-2';
  import type { SystemHousehold } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { deleteSystemHousehold } from '#lib/api/queries/system.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { errorText } from './error-text.ts';

  let { open = $bindable(false), household }: { open: boolean; household: SystemHousehold | null } =
    $props();

  const remove = createMutation(() => deleteSystemHousehold);

  let typed = $state('');
  let password = $state('');
  let nameError = $state('');
  let passwordError = $state('');
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    typed = '';
    password = '';
    nameError = '';
    passwordError = '';
    failure = '';
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    nameError = typed.trim() === household?.name ? '' : t('system.households.nameMismatch');
    passwordError = password ? '' : t('system.households.wrongPassword');
    if (nameError || passwordError || !household) return;
    const name = household.name;
    remove.mutate(
      { uuid: household.uuid, admin_password: password },
      {
        onSuccess: () => {
          open = false;
          toast(t('system.households.deleted', { name }), { tone: 'ok' });
        },
        onError: (err) => {
          if (err instanceof ApiError && err.fields?.admin_password) {
            passwordError = t('system.households.wrongPassword');
          } else {
            failure = t('account.failed', { reason: errorText(err) });
          }
        }
      }
    );
  }
</script>

<Sheet bind:open title={t('system.households.deleteTitle', { name: household?.name ?? '' })}>
  <form id="system-delete-form" class="form" onsubmit={submit} novalidate>
    <p class="warn">{t('system.households.deleteText')}</p>
    <FormError message={failure} />
    <Input
      label={t('system.households.typeName')}
      bind:value={typed}
      error={nameError || undefined}
      placeholder={household?.name}
      autocomplete="off"
      spellcheck={false}
    />
    <Input
      label={t('system.households.yourPassword')}
      type="password"
      bind:value={password}
      error={passwordError || undefined}
      autocomplete="current-password"
    />
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button
      variant="danger"
      icon={Trash}
      type="submit"
      form="system-delete-form"
      loading={remove.isPending}
      disabled={typed.trim() !== household?.name || !password}
    >
      {t('system.households.deleteConfirm')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .warn {
    color: var(--bad);
    font-size: var(--t-sm);
  }
</style>
