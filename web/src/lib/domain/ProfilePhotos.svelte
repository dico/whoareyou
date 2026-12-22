<!--
  A person's profile pictures (contact_photos, as v1 keeps them) in the PhotoViewer: opened
  from the big avatar on their page, at the one in use. Move between them, use another as the
  profile picture, delete one, or upload a new one (the first becomes the profile picture).
  A new one is fitted to the round frame first (CropSheet), and «Juster» fits one again.
  A file dropped on the big avatar comes in through `replace`: the same fitting and upload,
  and it becomes the profile picture without the viewer being opened.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import Crop from '@lucide/svelte/icons/crop';
  import ImagePlus from '@lucide/svelte/icons/image-plus';
  import Trash from '@lucide/svelte/icons/trash-2';
  import UserCheck from '@lucide/svelte/icons/user-check';
  import type { ProfilePhoto } from '#contracts';
  import { mediaUrl, remoteImage } from '#lib/api/media.ts';
  import {
    deleteProfilePhoto,
    setProfilePhoto,
    uploadProfilePhoto
  } from '#lib/api/queries/contacts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import CropSheet from '#lib/ui/CropSheet.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import PhotoViewer from '#lib/ui/PhotoViewer.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  let {
    open = $bindable(false),
    person,
    name,
    photos
  }: {
    open: boolean;
    person: { uuid: string };
    name: string;
    /** The primary first. */
    photos: readonly ProfilePhoto[];
  } = $props();

  const upload = createMutation(() => uploadProfilePhoto);
  const primary = createMutation(() => setProfilePhoto);
  const remove = createMutation(() => deleteProfilePhoto);

  let index = $state(0);
  let picker: HTMLInputElement;

  // Opens at the profile picture in use.
  $effect(() => {
    if (open)
      index = Math.max(
        0,
        photos.findIndex((p) => p.is_primary)
      );
  });

  const shown = $derived(
    photos.map((p) => ({
      src: mediaUrl(p.file_path),
      thumb: mediaUrl(p.thumbnail_path ?? p.file_path),
      alt: name,
      caption: p.is_primary ? t('photos.currentPrimary') : undefined
    }))
  );

  // A new picture, or «Juster» on one there (from the picture as stored: the uncropped one
  // stays, so it can be fitted again), is fitted in the CropSheet before it is uploaded.
  // That sheet takes the viewer's place, and the viewer comes back when it closes.
  let cropOpen = $state(false);
  let cropSrc = $state<string | Blob | null>(null);
  let adjusting = $state<ProfilePhoto | null>(null);

  function crop(src: string | Blob, photo: ProfilePhoto | null) {
    cropSrc = src;
    adjusting = photo;
    cropOpen = true;
  }

  function choose(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) take(file);
  }

  /** Started from the big avatar: the new one becomes the profile picture, and no viewer after. */
  let fromAvatar = $state(false);

  /** A picked or dropped file: to the CropSheet if it is a picture. */
  function take(file: File, avatar = false) {
    if (!file.type.startsWith('image/')) {
      toast(t('people.photos.notImage'), { tone: 'bad' });
      return;
    }
    fromAvatar = avatar;
    crop(file, null);
  }

  /** A file dropped on the big avatar on their page. */
  export function replace(file: File) {
    take(file, true);
  }

  async function saveCrop(file: File) {
    const was = adjusting;
    const made = await upload.mutateAsync({ uuid: person.uuid, file });
    // The fitted one takes the place of the one it was made from as the profile picture
    if ((fromAvatar || was?.is_primary) && !made.is_primary) {
      await primary.mutateAsync({ uuid: person.uuid, photoId: made.id });
    }
    const done = fromAvatar
      ? t('people.photos.primarySet')
      : was
        ? t('people.photos.adjusted')
        : t('people.photos.uploaded');
    toast(done, { tone: 'ok' });
  }

  function cropClosed() {
    if (!fromAvatar) open = true;
    fromAvatar = false;
  }

  function makePrimary(photo: ProfilePhoto) {
    primary.mutate(
      { uuid: person.uuid, photoId: photo.id },
      { onSuccess: () => toast(t('people.photos.primarySet'), { tone: 'ok' }) }
    );
  }

  async function drop(photo: ProfilePhoto) {
    const ok = await confirmDialog({
      title: t('people.photos.deleteConfirm'),
      confirmLabel: t('photos.deletePhoto'),
      danger: true
    });
    if (ok) remove.mutate({ uuid: person.uuid, photoId: photo.id });
  }
</script>

<input
  bind:this={picker}
  type="file"
  accept="image/*"
  hidden
  onchange={choose}
  data-testid="profile-photo-input"
/>

<PhotoViewer
  bind:open
  bind:index
  title={t('photos.profilePhoto')}
  photos={shown}
  ondropfile={(file: File) => take(file)}
  fetchUrl={remoteImage}
>
  {#snippet actions(at: number)}
    {@const photo = photos[at]}
    {#if photo}
      <IconButton
        icon={Trash}
        label={t('photos.deletePhoto')}
        onclick={() => void drop(photo)}
        disabled={remove.isPending}
      />
      <Button
        variant="ghost"
        icon={Crop}
        onclick={() => crop(mediaUrl(photo.file_path) ?? photo.file_path, photo)}
      >
        {t('photos.adjust')}
      </Button>
    {/if}
    <span class="grow"></span>
    <Button icon={ImagePlus} onclick={() => picker.click()} loading={upload.isPending}>
      {t('people.photos.upload')}
    </Button>
    {#if photo && !photo.is_primary}
      <Button
        variant="primary"
        icon={UserCheck}
        onclick={() => makePrimary(photo)}
        loading={primary.isPending}
      >
        {t('photos.setAsPrimary')}
      </Button>
    {/if}
  {/snippet}
  {#snippet empty()}
    <div class="empty">
      <Avatar {name} size="xxl" />
      <EmptyState
        title={t('photos.noPhotos')}
        text={t('people.photos.emptyText', { name })}
        compact
      />
    </div>
  {/snippet}
</PhotoViewer>

<CropSheet
  bind:open={cropOpen}
  title={adjusting ? t('photos.adjustTitle') : t('photos.profilePhoto')}
  src={cropSrc}
  round
  name="photo"
  onsave={saveCrop}
  onclose={cropClosed}
/>

<style>
  .empty {
    display: grid;
    justify-items: center;
    gap: var(--s2);
    padding-top: var(--s4);
  }

  .grow {
    flex: 1;
  }
</style>
