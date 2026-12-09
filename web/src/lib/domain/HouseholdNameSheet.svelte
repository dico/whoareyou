<!--
  The household's name in a Sheet (Husstand og medlemmer → Endre navn). Admins only; the
  name shows at the top of the menu and in the household switcher.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import { ApiError } from '#lib/api/client.ts';
  import { renameHousehold } from '#lib/api/queries/household.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { errorText } from './error-text.ts';

  let { open = $bindable(false), current }: { open: boolean; current: string } = $props();

  const save = createMutation(() => renameHousehold);

  let name = $state('');
  let error = $state('');
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    name = current;
    error = '';
    failure = '';
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    error = '';
    failure = '';
    if (!name.trim()) {
      error = t('household.nameRequired');
      return;
    }
    save.mutate(
      { name },
      {
        onSuccess: () => {
          open = false;
          toast(t('household.renamed'), { tone: 'ok' });
        },
        onError: (err) => {
          if (err instanceof ApiError && err.fields?.name) error = t('household.nameRequired');
          else failure = t('account.failed', { reason: errorText(err) });
        }
      }
    );
  }
</script>

<Sheet bind:open title={t('household.renameTitle')}>
  <form id="household-name-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Input
      label={t('household.name')}
      bind:value={name}
      {error}
      hint={t('household.nameHint')}
      maxlength={255}
      required
      autocomplete="off"
    />
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="household-name-form" loading={save.isPending}>
      {t('account.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }
</style>
