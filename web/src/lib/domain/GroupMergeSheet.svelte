<!--
  Merging two groups with the same name (Opprydding → Like grupper, clean-up permission). The
  two stand side by side with what is in them (logo, where, members, posts, dates); a tap
  chooses the one that stays. The server then runs the very merge in a transaction it rolls
  back, and the sheet says what it will do, as a question and one line per change, as for
  people (MergeSheet). Nothing changes until «Slå sammen».
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Check from '@lucide/svelte/icons/check';
  import type { DuplicateGroup } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { groupMergePreviewQuery, mergeGroups } from '#lib/api/queries/cleanup.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { groupFacts, groupMergeDetails, groupMergeQuestion, groupWhere } from './cleanup.ts';
  import { groupIcon, typeLabel } from './groups.ts';
  import { errorText } from './error-text.ts';

  let {
    open = $bindable(false),
    pair
  }: {
    open: boolean;
    /** The two, as the list has them; the first (the older) stays unless another is chosen. */
    pair: readonly [DuplicateGroup, DuplicateGroup] | null;
  } = $props();

  let keepIndex = $state<0 | 1>(0);
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    untrack(() => {
      keepIndex = 0;
      failure = '';
    });
  });

  const keep = $derived(pair ? pair[keepIndex] : null);
  const gone = $derived(pair ? pair[keepIndex === 0 ? 1 : 0] : null);
  const preview = createQuery(() => ({
    ...groupMergePreviewQuery(keep?.uuid ?? '', gone?.uuid ?? ''),
    enabled: open && Boolean(keep && gone)
  }));
  const merge = createMutation(() => mergeGroups);

  function submit() {
    if (!keep || !gone || !preview.data) return;
    failure = '';
    merge.mutate(
      { keep: keep.uuid, merge: gone.uuid },
      {
        onSuccess: (report) => {
          open = false;
          toast(t('cleanup.groupMerge.done', { name: report.keep.name }), { tone: 'ok' });
        },
        onError: (error) => (failure = t('ui.failed', { reason: errorText(error) }))
      }
    );
  }
</script>

<Sheet bind:open title={t('cleanup.groupMerge.title')}>
  {#if pair}
    <div class="body">
      <FormError message={failure} />
      <div class="choose">
        <span class="label" id="group-merge-keep">{t('cleanup.groupMerge.keep')}</span>
        <div class="choices" role="radiogroup" aria-labelledby="group-merge-keep">
          {#each pair as g, i (g.uuid)}
            {@const kept = i === keepIndex}
            <button
              type="button"
              class="choice"
              class:kept
              role="radio"
              aria-checked={kept}
              onclick={() => (keepIndex = i as 0 | 1)}
            >
              <span class="top">
                <IconTile icon={groupIcon(g.type)} src={mediaUrl(g.logo)} />
                {#if kept}
                  <Tag tone="primary" icon={Check}>{t('cleanup.groupMerge.kept')}</Tag>
                {:else}
                  <Tag>{t('cleanup.groupMerge.goes')}</Tag>
                {/if}
              </span>
              <span class="name">{g.name}</span>
              <span class="sub">{typeLabel(g.type)} · {groupWhere(g)}</span>
              <span class="facts">{groupFacts(g)}</span>
              {#if g.description}
                <span class="desc" title={g.description}>{g.description}</span>
              {/if}
            </button>
          {/each}
        </div>
      </div>

      {#if preview.data}
        <div class="preview" data-testid="group-merge-preview">
          <p class="question">{groupMergeQuestion(preview.data)}</p>
          <ul>
            {#each groupMergeDetails(preview.data) as line (line)}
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
      {t('cleanup.groupMerge.confirm')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .body {
    display: grid;
    gap: var(--s4);
  }

  .choose {
    display: grid;
    gap: var(--s2);
  }

  .label {
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .choices {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    gap: var(--s3);
  }

  .choice {
    display: grid;
    align-content: start;
    gap: var(--s1);
    min-width: 0;
    padding: var(--s3);
    border: var(--hairline) solid var(--border-strong);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition:
      border-color var(--fast),
      background var(--fast);
  }

  .choice:hover {
    background: var(--surface-hover);
  }

  .choice:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: 2px;
  }

  .choice.kept {
    border-color: var(--primary);
    outline: var(--hairline) solid var(--primary);
  }

  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
    margin-bottom: var(--s1);
  }

  .name {
    font-weight: 650;
    overflow-wrap: anywhere;
  }

  .sub,
  .facts,
  .desc {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .facts {
    color: var(--text);
  }

  .desc {
    display: -webkit-box;
    overflow: hidden;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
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
