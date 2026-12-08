<!--
  The box above a timeline that opens the composer (draft 01 ".composer"): your face, «Hva har
  skjedd?», and shortcuts for photos and place. On Hjem and a person's and a group's
  Tidslinje tab.
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import ImageIcon from '@lucide/svelte/icons/image';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import type { ComposerStart } from './posts.ts';

  let {
    onopen,
    text
  }: {
    /** Opens the composer at the text, the photos or the place. */
    onopen: (start: ComposerStart) => void;
    text?: string;
  } = $props();

  const me = createQuery(meQuery);
  const user = $derived(me.data?.user);
  const name = $derived(user ? [user.first_name, user.last_name].filter(Boolean).join(' ') : '?');
</script>

<div class="composer">
  <Avatar {name} src={mediaUrl(user?.avatar)} />
  <button type="button" class="prompt" onclick={() => onopen('text')}>
    {text ?? t('timeline.prompt')}
  </button>
  <IconButton icon={ImageIcon} label={t('timeline.addPhotos')} onclick={() => onopen('photos')} />
  <span class="wide">
    <IconButton icon={MapPin} label={t('timeline.addPlace')} onclick={() => onopen('place')} />
  </span>
</div>

<style>
  .composer {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s3) var(--s3) var(--s3) var(--s4);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
  }

  .prompt {
    flex: 1;
    min-width: 0;
    min-height: var(--control-h);
    overflow: hidden;
    padding: 0 var(--s4);
    border-radius: var(--radius-full);
    background: var(--surface-2);
    color: var(--text-3);
    font-size: var(--t-sm);
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .prompt:hover {
    background: var(--surface-hover);
  }

  .wide {
    display: contents;
  }

  @media (width <= 767px) {
    .wide {
      display: none;
    }
  }
</style>
