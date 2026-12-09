<!--
  Merging two people who are the same (Opprydding, admins). Choose who is kept; the server
  then runs the very merge in a transaction it rolls back, and the sheet says what it will
  do, as a question («Slå sammen Kari Nordby (2 felt, 3 relasjoner) inn i Kari N. Nordby?»)
  and one line per change. Nothing changes until «Slå sammen».
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import type { DuplicatePerson } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { mergePeople, mergePreviewQuery } from '#lib/api/queries/cleanup.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { mergeDetails, mergeQuestion } from './cleanup.ts';
  import { fullName } from './people.ts';
  import { errorText } from './error-text.ts';

  let {
    open = $bindable(false),
    pair
  }: {
    open: boolean;
    /** The two, as the list has them; the first is kept unless the admin turns it around. */
    pair: readonly [DuplicatePerson, DuplicatePerson] | null;
  } = $props();

  let keepFirst = $state<'first' | 'second'>('first');
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    untrack(() => {
      keepFirst = 'first';
      failure = '';
    });
  });

  const keep = $derived(pair ? (keepFirst === 'first' ? pair[0] : pair[1]) : null);
  const gone = $derived(pair ? (keepFirst === 'first' ? pair[1] : pair[0]) : null);
  const preview = createQuery(() => ({
    ...mergePreviewQuery(keep?.uuid ?? '', gone?.uuid ?? ''),
    enabled: open && Boolean(keep && gone)
  }));
  const merge = createMutation(() => mergePeople);

  function submit() {
    if (!keep || !gone || !preview.data) return;
    failure = '';
    merge.mutate(
      { keep: keep.uuid, merge: gone.uuid },
      {
        onSuccess: (report) => {
          open = false;
          toast(
            t('cleanup.merge.done', { merge: fullName(report.merge), keep: fullName(report.keep) }),
            {
              tone: 'ok'
            }
          );
        },
        onError: (error) => (failure = t('ui.failed', { reason: errorText(error) }))
      }
    );
  }
</script>

<Sheet bind:open title={t('cleanup.merge.title')}>
  {#if pair}
    <div class="body">
      <FormError message={failure} />
      <Segmented
        label={t('cleanup.merge.keep')}
        bind:value={keepFirst}
        options={[
          { value: 'first', label: t('cleanup.merge.keepOption', { name: fullName(pair[0]) }) },
          { value: 'second', label: t('cleanup.merge.keepOption', { name: fullName(pair[1]) }) }
        ]}
      />
      <div class="who" aria-hidden="true">
        {#each [gone, keep] as person, i (person?.uuid ?? i)}
          {#if person}
            <span class="person" class:kept={i === 1}>
              <Avatar name={fullName(person)} src={mediaUrl(person.avatar)} size="sm" />
              <span>{fullName(person)}</span>
            </span>
            {#if i === 0}<span class="arrow">→</span>{/if}
          {/if}
        {/each}
      </div>

      {#if preview.data}
        <div class="preview" data-testid="merge-preview">
          <p class="question">{mergeQuestion(preview.data)}</p>
          <ul>
            {#each mergeDetails(preview.data) as line (line)}
              <li>{line}</li>
            {/each}
          </ul>
        </div>
      {:else if preview.isError}
        <FormError message={errorText(preview.error)} />
      {:else}
        <div class="preview" aria-busy="true">
          <p class="loading">{t('cleanup.merge.loading')}</p>
          <Skeleton lines={3} />
        </div>
      {/if}
    </div>
  {/if}
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button
      variant="primary"
      loading={merge.isPending}
      disabled={!preview.data || preview.isFetching}
      onclick={submit}
    >
      {t('cleanup.merge.confirm')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .body {
    display: grid;
    gap: var(--s4);
  }

  .who {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
  }

  .person {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
    color: var(--text-2);
  }

  .person.kept {
    color: var(--text);
    font-weight: 600;
  }

  .arrow {
    color: var(--text-3);
  }

  .preview {
    display: grid;
    gap: var(--s2);
    padding: var(--s3) var(--s4);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .question {
    font-weight: 650;
  }

  ul {
    display: grid;
    gap: var(--s1);
    margin: 0;
    padding-left: var(--s5);
    color: var(--text-2);
  }

  .loading {
    color: var(--text-2);
  }
</style>
