<!--
  Overlapping avatars with "+N" for the rest. The names go to screen readers as one label.
  Design: _design/a-oversikt app.css ".avatar-stack".
-->
<script lang="ts">
  import Avatar from './Avatar.svelte';

  type Person = { name: string; src?: string | null };

  let {
    people,
    max = 4,
    size = 'sm',
    label
  }: {
    people: Person[];
    max?: number;
    size?: 'xs' | 'sm' | 'md';
    /** Defaults to the names, comma-separated. */
    label?: string;
  } = $props();

  const shown = $derived(people.length > max ? people.slice(0, max - 1) : people);
  const rest = $derived(people.length - shown.length);
</script>

<span class="stack {size}" role="img" aria-label={label ?? people.map((p) => p.name).join(', ')}>
  {#each shown as person, i (i)}
    <Avatar name={person.name} src={person.src} {size} />
  {/each}
  {#if rest > 0}<span class="more">+{rest}</span>{/if}
</span>

<style>
  .stack {
    --size: 26px;

    display: inline-flex;
    align-items: center;
  }

  .xs {
    --size: 22px;
  }

  .md {
    --size: 36px;
  }

  .stack > :global(*) {
    box-shadow: 0 0 0 2px var(--surface);
  }

  .stack > :global(* + *) {
    margin-left: -8px;
  }

  .more {
    display: inline-grid;
    place-items: center;
    min-width: var(--size);
    height: var(--size);
    padding: 0 var(--s1);
    border-radius: var(--radius-full);
    background: var(--surface-2);
    color: var(--text-2);
    font-size: var(--t-2xs);
    font-weight: 600;
  }
</style>
