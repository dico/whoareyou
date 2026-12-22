<!--
  Slektstre in the family portal (see_tree): the person the guest has chosen and their closest
  family (closestFamily in tree.ts), drawn as the app draws a family (layoutAround, TreeCanvas,
  TreeNode), to look at only. The server sends no more than names and pictures of the
  guest's people and their closest family (GET /api/portal/tree).
-->
<script lang="ts">
  import Network from '@lucide/svelte/icons/network';
  import type { GraphPerson, GraphRelationship, PortalContact, PortalTree } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import TreeCanvas from '#lib/ui/TreeCanvas.svelte';
  import TreeNode from '#lib/ui/TreeNode.svelte';
  import { fullName } from '../people.ts';
  import {
    NODE_H,
    NODE_W,
    closestFamily,
    indexGraph,
    layoutAround,
    type TreeNode as Node
  } from '../tree.ts';

  let { person, tree }: { person: PortalContact; tree: PortalTree } = $props();

  /** The portal's tree as the app's graph: no years, nobody marked as dead, nothing to edit. */
  const graph = $derived({
    people: tree.people.map((p): GraphPerson => ({
      ...p,
      birth_year: null,
      deceased: false,
      death_year: null
    })),
    relationships: tree.relationships.map((r, i): GraphRelationship => ({
      ...r,
      id: i + 1,
      category: 'family',
      ended: false,
      mine: false
    }))
  });

  const layout = $derived.by(() => {
    const family = new Set(closestFamily(indexGraph(graph), person.uuid));
    const only = {
      people: graph.people.filter((p) => family.has(p.uuid)),
      relationships: graph.relationships.filter((r) => family.has(r.a) && family.has(r.b))
    };
    return layoutAround(only, [...family]);
  });
</script>

{#snippet node(n: Node)}
  {#if n.person}
    <TreeNode
      name={fullName(n.person)}
      src={mediaUrl(n.person.avatar)}
      center={n.key === person.uuid}
    />
  {/if}
{/snippet}

{#if layout.nodes.length > 1}
  <div class="tree">
    <TreeCanvas
      items={layout.nodes}
      links={layout.links}
      width={layout.width}
      height={layout.height}
      nodeWidth={NODE_W}
      nodeHeight={NODE_H}
      label={t('portal.tree.label', { name: person.first_name })}
      resetKey={person.uuid}
      focusKey={person.uuid}
      minimap={false}
      {node}
    />
  </div>
{:else}
  <EmptyState
    icon={Network}
    title={t('portal.tree.none')}
    text={t('portal.tree.noneText', { name: person.first_name })}
    compact
  />
{/if}

<style>
  /* The canvas is a surface to pan and zoom: a fixed height, as in the app */
  .tree {
    display: grid;
    height: min(36rem, 68dvh);
    overflow: hidden;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
  }
</style>
