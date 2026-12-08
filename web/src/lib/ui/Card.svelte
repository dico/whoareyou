<!--
  Surface with border and soft shadow. With `title` it gets a CardHeader; `footer` is a row
  with a top border. `pad` adds inner padding for free content (lists bring their own).
  `flush` is for a list of rows: the last row reaches the bottom edge, and a row's background
  (hover, selected) follows the rounded corners.
  Design: _design/a-oversikt app.css ".card".
-->
<script lang="ts">
  import type { Component, Snippet } from 'svelte';
  import CardHeader from './CardHeader.svelte';

  let {
    title,
    icon,
    count,
    level = 2,
    pad = false,
    flush = false,
    tone = 'default',
    action,
    footer,
    children
  }: {
    title?: string;
    icon?: Component;
    count?: number | string;
    level?: 2 | 3;
    pad?: boolean;
    /** Rows to the edges: no space under the last row, and the corners clip what is inside. */
    flush?: boolean;
    /**
     * `accent`: a soft pink surface for the one thing that needs attention (Snart, a reminder).
     * `highlight`: a primary border and ring, for yours among many (your family in a class).
     */
    tone?: 'default' | 'accent' | 'sunken' | 'highlight';
    action?: Snippet;
    footer?: Snippet;
    children?: Snippet;
  } = $props();
</script>

<section class="card {tone}" class:flush>
  {#if title}<CardHeader {title} {icon} {count} {level} {action} />{/if}
  {#if children}
    <div class="body" class:pad class:flush class:after-head={title}>{@render children()}</div>
  {/if}
  {#if footer}<footer class="foot">{@render footer()}</footer>{/if}
</section>

<style>
  .card {
    min-width: 0;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
    box-shadow: var(--shadow-sm);
  }

  .accent {
    border-color: transparent;
    background: var(--accent-subtle);
    box-shadow: none;
  }

  .sunken {
    border-color: transparent;
    background: var(--surface-2);
    box-shadow: none;
  }

  .highlight {
    border-color: var(--primary);
    box-shadow:
      0 0 0 2px var(--primary-subtle),
      var(--shadow-sm);
  }

  .body.pad {
    padding: var(--card-pad);
  }

  .body.after-head {
    padding-top: var(--s2);
  }

  .body:not(.pad) {
    padding-bottom: var(--s1);
  }

  /* Menus and pickers open in the top layer, so clipping does not cut them off. */
  .card.flush {
    overflow: clip;
  }

  .body.flush {
    padding-bottom: 0;
  }

  .foot {
    display: flex;
    align-items: center;
    gap: var(--s4);
    padding: var(--s3) var(--card-pad);
    border-top: var(--hairline) solid var(--border);
  }
</style>
