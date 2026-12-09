<!--
  A circle in a Sheet (admins): its name and who is in it. Only household members who log in
  can be in one; the others are shown but cannot be turned on (as v1). A new circle when
  `circle` is not given.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import type { Circle } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { circleCandidatesQuery, saveCircle } from '#lib/api/queries/circles.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { fullName } from './people.ts';
  import { errorText } from './error-text.ts';

  let { open = $bindable(false), circle }: { open: boolean; circle?: Circle } = $props();

  const formId = $props.id();
  const save = createMutation(() => saveCircle);
  const candidates = createQuery(() => ({ ...circleCandidatesQuery(), enabled: open }));

  let name = $state('');
  let chosen = $state<string[]>([]);
  let nameError = $state('');
  let failure = $state('');

  // Fill the form each time the sheet opens, from the circle as it is then.
  $effect(() => {
    if (!open) return;
    untrack(() => {
      name = circle?.name ?? '';
      chosen = circle?.members.map((m) => m.uuid) ?? [];
      nameError = '';
      failure = '';
    });
  });

  function choose(uuid: string, on: boolean) {
    chosen = on ? [...chosen, uuid] : chosen.filter((c) => c !== uuid);
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    nameError = '';
    failure = '';
    if (!name.trim()) {
      nameError = t('circles.nameMissing');
      return;
    }
    save.mutate(
      { uuid: circle?.uuid, values: { name: name.trim(), user_uuids: chosen } },
      {
        onSuccess: () => {
          open = false;
          toast(t('circles.saved'), { tone: 'ok' });
        },
        onError: (error) => {
          if (error instanceof ApiError && error.status === 409) nameError = t('circles.exists');
          else failure = t('ui.failed', { reason: errorText(error) });
        }
      }
    );
  }
</script>

<Sheet bind:open title={circle ? t('circles.edit') : t('circles.create')}>
  <form id={formId} class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Input
      label={t('circles.name')}
      placeholder={t('circles.namePlaceholder')}
      bind:value={name}
      error={nameError}
      maxlength={100}
      required
    />
    <fieldset class="members">
      <legend>{t('circles.members')}</legend>
      {#if candidates.data}
        {#each candidates.data.members as member (member.uuid)}
          <Toggle
            label={fullName(member)}
            hint={member.email ? undefined : t('circles.noLogin')}
            checked={chosen.includes(member.uuid)}
            disabled={!member.email}
            onchange={(event: Event & { currentTarget: HTMLInputElement }) =>
              choose(member.uuid, event.currentTarget.checked)}
          />
        {/each}
      {:else if candidates.isError}
        <p class="hint">{errorText(candidates.error)}</p>
      {:else}
        <Skeleton lines={3} />
      {/if}
      <p class="hint">{t('circles.hint')}</p>
    </fieldset>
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

  .members {
    display: grid;
    gap: var(--s1);
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: var(--s1);
    padding: 0;
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .hint {
    margin-top: var(--s1);
    color: var(--text-2);
    font-size: var(--t-sm);
  }
</style>
