<!--
  Photo, or initials on a soft colour that comes from the name. Falls back to initials if the
  photo fails to load. Sizes: xs 22, sm 26, md 36 (default), lg 44, xl 56, xxl 112.
  Design: _design/a-oversikt app.css ".avatar".
-->
<script lang="ts">
  import { hueFor, initials } from './avatar.ts';

  type Size = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl';

  let {
    name,
    src,
    size = 'md',
    /** Shown to screen readers. Leave empty when the name is already next to the avatar. */
    alt = ''
  }: { name: string; src?: string | null; size?: Size; alt?: string } = $props();

  let failed = $state(false);
  // A new photo gets a new chance to load.
  $effect.pre(() => {
    void src;
    failed = false;
  });
</script>

<span
  class="avatar {size}"
  style:--h={hueFor(name)}
  role={alt ? 'img' : undefined}
  aria-label={alt || undefined}
  aria-hidden={alt ? undefined : 'true'}
>
  {#if src && !failed}
    <img {src} alt="" loading="lazy" decoding="async" onerror={() => (failed = true)} />
  {:else}
    {initials(name)}
  {/if}
</span>

<style>
  .avatar {
    --size: 36px;

    display: inline-grid;
    place-items: center;
    flex-shrink: 0;
    width: var(--size);
    height: var(--size);
    overflow: hidden;
    border-radius: var(--radius-full);
    /* stylelint-disable function-disallowed-list -- the hue comes from the name; lightness and chroma are tokens */
    background: hsl(var(--h) var(--avatar-c) var(--avatar-l));
    color: hsl(var(--h) 45% var(--avatar-text-l));
    /* stylelint-enable function-disallowed-list */
    font-size: calc(var(--size) * 0.38);
    font-weight: 600;
    letter-spacing: 0.01em;
    line-height: 1;
    user-select: none;
  }

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .xs {
    --size: 22px;
  }

  .sm {
    --size: 26px;
  }

  .lg {
    --size: 44px;
  }

  .xl {
    --size: 56px;
  }

  .xxl {
    --size: 112px;
  }
</style>
