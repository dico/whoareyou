<!--
  Opprydding, Familie: a suggested link in the family tree, before saying yes. The two people,
  the people it goes through (marked «Via») and their nearest family, so both families show
  (layoutAround in tree.ts). The link «Ja» would add is a dashed line in the accent colour;
  how they are related today, where the parent lines show it, in the primary colour. «Ja» and
  «Nei» here do the same as in the row, and close the sheet.
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import Check from '@lucide/svelte/icons/check';
  import X from '@lucide/svelte/icons/x';
  import type { FamilySuggestion, GraphPerson } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { graphQuery } from '#lib/api/queries/relationships.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { listSeparators } from '#lib/ui/format.ts';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import TreeCanvas from '#lib/ui/TreeCanvas.svelte';
  import TreeNode from '#lib/ui/TreeNode.svelte';
  import { relationSentence, suggestionReason } from './cleanup.ts';
  import { errorText } from './error-text.ts';
  import { fullName } from './people.ts';
  import {
    NODE_H,
    NODE_W,
    layoutAround,
    lineageLinks,
    proposedLink,
    type TreeNode as Node
  } from './tree.ts';

  let {
    open = $bindable(false),
    suggestion,
    onyes,
    onno
  }: {
    open: boolean;
    suggestion: FamilySuggestion | null;
    /** «Ja»: add it (the page's own action, with «Angre»). */
    onyes: (s: FamilySuggestion) => void;
    /** «Nei»: set it aside. */
    onno: (s: FamilySuggestion) => void;
  } = $props();

  const graph = createQuery(() => ({ ...graphQuery(), enabled: open }));

  const sentence = $derived(
    suggestion
      ? relationSentence(suggestion.contact1, suggestion.suggested_type, suggestion.contact2)
      : ''
  );
  /** «Forelders forelder er besteforelder · via Barn Lie». */
  const why = $derived.by(() => {
    if (!suggestion) return '';
    const reason = suggestionReason(suggestion.reason);
    const n = suggestion.via.length;
    if (!n) return reason;
    const separators = listSeparators(n);
    const names = suggestion.via.map((p, i) => separators[i] + fullName(p)).join('');
    return `${reason} · ${t('cleanup.family.via')} ${names}`;
  });
  const pair = $derived(suggestion ? [suggestion.contact1.uuid, suggestion.contact2.uuid] : []);
  const via = $derived(suggestion?.via.map((p) => p.uuid) ?? []);

  const layout = $derived(
    graph.data && suggestion
      ? layoutAround(graph.data, [suggestion.contact1.uuid, ...via, suggestion.contact2.uuid], {
          from: suggestion.contact1.uuid,
          to: suggestion.contact2.uuid,
          type: suggestion.suggested_type
        })
      : null
  );
  const lineage = $derived(
    layout && suggestion
      ? lineageLinks(layout, suggestion.contact1.uuid, suggestion.contact2.uuid)
      : []
  );
  const proposed = $derived(
    layout && suggestion
      ? proposedLink(layout, suggestion.contact1.uuid, suggestion.contact2.uuid)
      : null
  );
  // The new link last, so it lies over the others where they cross.
  const links = $derived(
    layout ? [...layout.links, ...lineage, ...(proposed ? [proposed] : [])] : []
  );

  /** «42 år», «† 2004»: tells people with the same name apart. */
  function lifeText(p: GraphPerson): string {
    if (p.deceased) return p.death_year ? t('tree.died', { year: p.death_year }) : '†';
    if (!p.birth_year) return '';
    return t('tree.age', { age: new Date().getFullYear() - p.birth_year });
  }

  function decide(answer: (s: FamilySuggestion) => void) {
    if (!suggestion) return;
    answer(suggestion);
    open = false;
  }
</script>

{#snippet node(n: Node)}
  {#if n.person}
    <TreeNode
      name={fullName(n.person)}
      sub={lifeText(n.person)}
      src={mediaUrl(n.person.avatar)}
      center={pair.includes(n.key)}
      flag={via.includes(n.key) ? t('cleanup.family.viaFlag') : undefined}
      dead={n.person.deceased}
    />
  {/if}
{/snippet}

<Sheet bind:open title={t('cleanup.family.treeTitle')} size="lg">
  {#if suggestion}
    <div class="body">
      <p class="lead">
        <b>{sentence}</b>
        <span class="why">{why}</span>
      </p>

      <div class="tree">
        {#if open && layout?.nodes.length}
          <TreeCanvas
            items={layout.nodes}
            {links}
            width={layout.width}
            height={layout.height}
            nodeWidth={NODE_W}
            nodeHeight={NODE_H}
            label={t('cleanup.family.treeLabel', { sentence })}
            resetKey={pair.join('|')}
            focusKey={pair}
            minimap={false}
            {node}
          />
        {:else if graph.isError}
          <div class="state">
            <EmptyState compact title={errorText(graph.error)}>
              {#snippet action()}
                <Button onclick={() => graph.refetch()}>{t('ui.retry')}</Button>
              {/snippet}
            </EmptyState>
          </div>
        {:else}
          <div class="state" aria-busy="true"><Skeleton lines={3} width="40%" /></div>
        {/if}
      </div>

      {#if layout && !proposed && !graph.isPending}
        <p class="missing">{t('cleanup.family.treeMissing')}</p>
      {/if}

      <ul class="legend">
        <li>
          <svg class="swatch" viewBox="0 0 28 8" aria-hidden="true">
            <path class="proposed" d="M2,4 H26" />
          </svg>
          {t('cleanup.family.treeNew')}
        </li>
        {#if lineage.length}
          <li>
            <svg class="swatch" viewBox="0 0 28 8" aria-hidden="true">
              <path class="lineage" d="M2,4 H26" />
            </svg>
            {t('cleanup.family.treeNow')}
          </li>
        {/if}
        <li>
          <span class="card" aria-hidden="true"></span>
          {t('cleanup.family.treePair')}
        </li>
      </ul>
    </div>
  {/if}
  {#snippet footer()}
    <Button
      icon={X}
      aria-label={suggestion ? t('cleanup.family.noLabel', { sentence }) : undefined}
      onclick={() => decide(onno)}
    >
      {t('cleanup.family.no')}
    </Button>
    <Button
      variant="primary"
      icon={Check}
      disabled={suggestion?.type_id === null}
      title={suggestion?.type_id === null ? t('cleanup.family.noType') : undefined}
      aria-label={suggestion ? t('cleanup.family.yesLabel', { sentence }) : undefined}
      onclick={() => decide(onyes)}
    >
      {t('cleanup.family.yes')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .body {
    display: grid;
    gap: var(--s3);
  }

  .lead {
    display: grid;
    gap: var(--s1);
  }

  .why {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  /* The canvas is a work surface: a fixed height, the rest of the sheet around it */
  .tree {
    display: grid;
    height: min(30rem, 56dvh);
    overflow: hidden;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
  }

  .state {
    display: grid;
    place-items: center;
    padding: var(--s6);
  }

  .missing {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2) var(--s4);
    margin: 0;
    padding: 0;
    color: var(--text-2);
    font-size: var(--t-sm);
    list-style: none;
  }

  .legend li {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
  }

  .swatch {
    flex: none;
    width: 28px;
    height: 8px;
  }

  .swatch path {
    fill: none;
    stroke-width: 2.6;
  }

  .swatch .proposed {
    stroke: var(--accent);
    stroke-dasharray: 7 5;
    stroke-linecap: round;
  }

  .swatch .lineage {
    stroke: var(--primary);
  }

  /* A small card with the accent outline the two people's cards have */
  .card {
    flex: none;
    width: 16px;
    height: 12px;
    border: var(--hairline) solid var(--accent);
    border-radius: var(--radius-sm);
    outline: 2px solid var(--accent-subtle);
  }
</style>
