<!--
  Move or copy people from one label to another (admins), what v1 did with two lists side by
  side: pick the label they go to, whether they leave this one, and who (everyone at first).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation } from '@tanstack/svelte-query';
  import type { Label, LabelBase, LabelPerson } from '#contracts';
  import { transferLabel } from '#lib/api/queries/labels.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { fullName } from './people.ts';
  import { errorText } from './error-text.ts';

  let {
    open = $bindable(false),
    from,
    people,
    labels
  }: {
    open: boolean;
    from: LabelBase;
    people: readonly LabelPerson[];
    /** Every label; the one they come from is left out. */
    labels: readonly Label[];
  } = $props();

  const formId = $props.id();
  const transfer = createMutation(() => transferLabel);

  const targets = $derived(labels.filter((l) => l.id !== from.id));
  let to = $state('');
  let how = $state<'move' | 'copy'>('move');
  let chosen = $state<string[]>([]);
  let failure = $state('');

  // A fresh form each time it opens; the lists changing behind it (after the move) do not
  // reset it.
  $effect(() => {
    if (!open) return;
    untrack(() => {
      to = String(targets[0]?.id ?? '');
      how = 'move';
      chosen = people.map((p) => p.uuid);
      failure = '';
    });
  });

  function choose(uuid: string, on: boolean) {
    chosen = on ? [...chosen, uuid] : chosen.filter((c) => c !== uuid);
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    const target = targets.find((l) => String(l.id) === to);
    if (!target || !chosen.length) return;
    const move = how === 'move';
    const words = { count: chosen.length, name: target.name };
    transfer.mutate(
      { from: from.id, to: target.id, contacts: chosen, move },
      {
        onSuccess: () => {
          open = false;
          toast(move ? t('labels.moved', words) : t('labels.copied', words), { tone: 'ok' });
        },
        onError: (error) => (failure = t('ui.failed', { reason: errorText(error) }))
      }
    );
  }
</script>

<Sheet bind:open title={t('labels.transferTitle', { name: from.name })}>
  <form id={formId} class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Select
      label={t('labels.transferTo')}
      bind:value={to}
      options={targets.map((l) => ({ value: String(l.id), label: l.name }))}
    />
    <div class="how">
      <Segmented
        label={t('labels.transferHow')}
        bind:value={how}
        options={[
          { value: 'move', label: t('labels.move') },
          { value: 'copy', label: t('labels.copy') }
        ]}
      />
      <p class="hint">{t('labels.transferHint', { name: from.name })}</p>
    </div>
    <fieldset class="who">
      <legend>{t('labels.transferWho')}</legend>
      {#each people as person (person.uuid)}
        <Toggle
          label={fullName(person)}
          checked={chosen.includes(person.uuid)}
          onchange={(event: Event & { currentTarget: HTMLInputElement }) =>
            choose(person.uuid, event.currentTarget.checked)}
        />
      {/each}
    </fieldset>
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button
      variant="primary"
      type="submit"
      form={formId}
      loading={transfer.isPending}
      disabled={!chosen.length || !to}
    >
      {how === 'move' ? t('labels.move') : t('labels.copy')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .how {
    display: grid;
    gap: var(--s2);
  }

  .hint {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .who {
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
</style>
