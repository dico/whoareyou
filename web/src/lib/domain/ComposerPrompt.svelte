<!--
  The box above a timeline that opens the composer (draft 01 ".composer"): your face, «Hva har
  skjedd?», and shortcuts for photos and place. On Hjem and a person's and a group's
  Tidslinje tab. In the family portal `who` is the guest (no member is signed in there), and
  there is no place.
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
    text,
    who
  }: {
    /** Opens the composer at the text, the photos or the place. */
    onopen: (start: ComposerStart) => void;
    text?: string;
    /** Who writes, when it is not the signed-in member (the portal's guest): no place either. */
    who?: { name: string; avatar: string | null };
  } = $props();

  const me = createQuery(() => ({ ...meQuery(), enabled: !who }));
  const user = $derived(me.data?.user);
  const name = $derived(
    who?.name || (user ? [user.first_name, user.last_name].filter(Boolean).join(' ') : '?')
  );
  const avatar = $derived(who ? who.avatar : user?.avatar);
</script>

<div class="composer">
  <Avatar {name} src={mediaUrl(avatar)} />
  <button type="button" class="prompt" onclick={() => onopen('text')}>
    {text ?? t('timeline.prompt')}
  </button>
  <IconButton icon={ImageIcon} label={t('timeline.addPhotos')} onclick={() => onopen('photos')} />
  {#if !who}
    <span class="wide">
      <IconButton icon={MapPin} label={t('timeline.addPlace')} onclick={() => onopen('place')} />
    </span>
  {/if}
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
