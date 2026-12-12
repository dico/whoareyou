<!--
  Grey shape while data loads, instead of a spinner (docs/conventions.md, Frontend). Shapes: text (one line),
  circle (an avatar) and block. `lines` repeats text lines, the last one shorter.
  Shown only after a short delay, so fast loads do not flicker.
-->
<script lang="ts">
  let {
    shape = 'text',
    width,
    size,
    lines = 1
  }: {
    shape?: 'text' | 'circle' | 'block';
    /** CSS width, e.g. '60%' or '12ch'. */
    width?: string;
    /** Height of a block, or diameter of a circle (CSS length). */
    size?: string;
    lines?: number;
  } = $props();
</script>

{#if shape === 'text'}
  <span class="lines" aria-hidden="true">
    {#each { length: lines }, i (i)}
      <span class="sk text" style:width={i === lines - 1 && lines > 1 ? '60%' : width}></span>
    {/each}
  </span>
{:else}
  <span
    class="sk {shape}"
    aria-hidden="true"
    style:width={shape === 'circle' ? (size ?? '36px') : width}
    style:height={size}
  ></span>
{/if}

<style>
  .lines {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
    width: 100%;
  }

  .sk {
    display: block;
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    opacity: 0;
    animation:
      appear 0.01s 300ms forwards,
      pulse 1.6s 300ms ease-in-out infinite;
  }

  .text {
    width: 100%;
    height: 0.8em;
  }

  .circle {
    flex-shrink: 0;
    aspect-ratio: 1;
    border-radius: var(--radius-full);
  }

  .block {
    width: 100%;
    height: 96px;
    border-radius: var(--radius-md);
  }

  @keyframes appear {
    to {
      opacity: 1;
    }
  }

  @keyframes pulse {
    50% {
      background: var(--bg-sunken);
    }
  }
</style>
