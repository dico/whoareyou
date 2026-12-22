<!--
  The tag tools in the PhotoViewer's footer, beside the photo's other buttons: «Tagger (N)»
  shows the boxes all the time, «Tagg» starts drawing them (PhotoTagLayer). A box drawn is
  named here: a person (WhoPicker), or any text for something else. A picked tag offers
  «Bruk som profilbilde for <navn>» (a piece of this photo, no new upload) and «Fjern taggen».
  docs/features.md «Photo tags».
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import TagIcon from '@lucide/svelte/icons/tag';
  import Tags from '@lucide/svelte/icons/tags';
  import Trash from '@lucide/svelte/icons/trash-2';
  import UserCheck from '@lucide/svelte/icons/user-check';
  import X from '@lucide/svelte/icons/x';
  import { resolve } from '$app/paths';
  import {
    profilePhotoFromTag,
    removePhotoTag,
    tagPhoto,
    type PhotoRef
  } from '#lib/api/queries/photos.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import type { Who } from './gift-plan.ts';
  import type { PhotoTagging } from './photo-tagging.svelte.ts';
  import { tagName } from './photo-tags.ts';
  import WhoPicker from './WhoPicker.svelte';

  let { tagging, photo }: { tagging: PhotoTagging; photo: PhotoRef } = $props();

  const add = createMutation(() => tagPhoto);
  const remove = createMutation(() => removePhotoTag);
  const useAs = createMutation(() => profilePhotoFromTag);

  const picked = $derived(tagging.tags.find((tag) => tag.uuid === tagging.picked));
  const tagged = $derived(tagging.tags.flatMap((tag) => (tag.person ? [tag.person.uuid] : [])));
  let who = $state<Who[]>([]);

  function name(w: Who) {
    const box = tagging.draft;
    if (!box) return;
    add.mutate(
      { photo, box, ...(w.type === 'contact' ? { contact_uuid: w.uuid } : { label: w.name }) },
      {
        onSuccess: () => toast(t('photos.tags.added', { name: w.name }), { tone: 'ok' }),
        onSettled: () => {
          tagging.draft = null;
          who = [];
        }
      }
    );
  }

  function asProfile(uuid: string, first: string) {
    useAs.mutate(
      { uuid },
      { onSuccess: () => toast(t('photos.tags.profileSet', { name: first }), { tone: 'ok' }) }
    );
  }

  function untag(uuid: string) {
    remove.mutate(
      { uuid },
      {
        onSuccess: () => {
          tagging.picked = null;
          toast(t('photos.tags.removed'), { tone: 'ok' });
        }
      }
    );
  }
</script>

<div class="bar" class:busy={tagging.drawing || picked}>
  {#if tagging.draft}
    <div class="who">
      <WhoPicker
        label={t('photos.tags.who')}
        hideLabel
        placeholder={t('photos.tags.who')}
        bind:value={who}
        multiple={false}
        groups={false}
        allowNew
        autofocus
        exclude={tagged}
        onpick={name}
      />
    </div>
    <Button variant="ghost" onclick={() => (tagging.draft = null)}>{t('ui.cancel')}</Button>
  {:else if picked}
    <span class="what">
      {#if picked.person}
        <a href={resolve('/contacts/[uuid=uuid]', { uuid: picked.person.uuid })}>
          {tagName(picked)}
        </a>
      {:else}
        {tagName(picked)}
      {/if}
    </span>
    {#if picked.person && picked.can_use_as_profile}
      {@const person = picked.person}
      <Button
        icon={UserCheck}
        loading={useAs.isPending}
        onclick={() => asProfile(picked.uuid, person.first_name)}
      >
        {t('photos.tags.useAsProfile', { name: person.first_name })}
      </Button>
    {/if}
    {#if picked.can_remove}
      <Button
        variant="ghost"
        icon={Trash}
        loading={remove.isPending}
        onclick={() => untag(picked.uuid)}
      >
        {t('photos.tags.remove')}
      </Button>
    {/if}
    <IconButton icon={X} label={t('ui.close')} onclick={() => (tagging.picked = null)} />
  {:else if tagging.drawing}
    <span class="what hint">{t('photos.tags.drawHint')}</span>
    <Button onclick={() => tagging.stop()}>{t('photos.tags.done')}</Button>
  {:else}
    {#if tagging.tags.length}
      <Button
        variant="ghost"
        icon={Tags}
        pressed={tagging.shown}
        onclick={() => (tagging.shown = !tagging.shown)}
      >
        {t('photos.tags.show', { count: tagging.tags.length })}
      </Button>
    {/if}
    <Button
      variant="ghost"
      icon={TagIcon}
      onclick={() => {
        tagging.picked = null;
        tagging.drawing = true;
      }}
    >
      {t('photos.tags.tag')}
    </Button>
  {/if}
</div>

<style>
  .bar {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    align-items: center;
  }

  /* Naming a box or a picked tag: a row of its own above the photo's other buttons */
  .busy,
  .bar:has(.who) {
    flex-basis: 100%;
  }

  .who {
    flex: 1;
    min-width: 12rem;
  }

  .what {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-weight: 600;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .hint {
    color: var(--text-2);
    font-size: var(--t-sm);
    font-weight: 400;
    white-space: normal;
  }
</style>
