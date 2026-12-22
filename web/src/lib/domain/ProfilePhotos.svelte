<!--
  A person's profile pictures (contact_photos, as v1 keeps them) in the PhotoViewer: opened
  from the big avatar on their page, at the one in use. Move between them, use another as the
  profile picture, delete one, or upload a new one (the first becomes the profile picture).
  A new one is fitted to the round frame first (CropSheet), and «Juster» fits one again.
  A file dropped on the big avatar comes in through `replace`: the same fitting and upload,
  and it becomes the profile picture without the viewer being opened.
  After the profile pictures come the photos the person is tagged in («Tagget i …», newest
  first), each with their box shown, «Bruk som profilbilde» (cut from the photo, no new upload)
  and a link to its post. Every photo here can be tagged (PhotoTagLayer, PhotoTagBar).
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Crop from '@lucide/svelte/icons/crop';
  import ImagePlus from '@lucide/svelte/icons/image-plus';
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import Trash from '@lucide/svelte/icons/trash-2';
  import UserCheck from '@lucide/svelte/icons/user-check';
  import { resolve } from '$app/paths';
  import type { ProfilePhoto, TaggedPhoto } from '#contracts';
  import { mediaUrl, remoteImage } from '#lib/api/media.ts';
  import {
    deleteProfilePhoto,
    setProfilePhoto,
    uploadProfilePhoto
  } from '#lib/api/queries/contacts.ts';
  import {
    profilePhotoFromTag,
    taggedPhotosQuery,
    type PhotoRef
  } from '#lib/api/queries/photos.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import CropSheet from '#lib/ui/CropSheet.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatShortDate } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import PhotoViewer from '#lib/ui/PhotoViewer.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { fullName } from './people.ts';
  import { PhotoTagging } from './photo-tagging.svelte.ts';
  import PhotoTagBar from './PhotoTagBar.svelte';
  import PhotoTagLayer from './PhotoTagLayer.svelte';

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

  // The photos they are tagged in, after their own pictures (loaded when the viewer opens)
  const tagged = createQuery(() => ({ ...taggedPhotosQuery(person.uuid), enabled: open }));
  const taggedIn: readonly TaggedPhoto[] = $derived(tagged.data?.photos ?? []);
  const fromTag = createMutation(() => profilePhotoFromTag);
  const tagging = new PhotoTagging();

  /** The photo at a place in the viewer: one of theirs, or one they are tagged in. */
  const refAt = (at: number): PhotoRef | null => {
    const own = photos[at];
    if (own) return { profile: own.id };
    const other = taggedIn[at - photos.length];
    if (other?.media_id) return { media: other.media_id };
    if (other?.profile_id) return { profile: other.profile_id };
    return null;
  };

  const taggedCaption = (p: TaggedPhoto) =>
    p.owner
      ? t('photos.tags.inProfileOf', { name: fullName(p.owner) })
      : p.date
        ? t('photos.tags.taggedInOn', { date: formatShortDate(p.date) })
        : t('photos.tags.taggedIn');

  const shown = $derived([
    ...photos.map((p) => ({
      src: mediaUrl(p.file_path),
      thumb: mediaUrl(p.thumbnail_path ?? p.file_path),
      alt: name,
      caption: p.is_primary ? t('photos.currentPrimary') : undefined
    })),
    ...taggedIn.map((p) => ({
      src: mediaUrl(p.file_path),
      thumb: mediaUrl(p.thumbnail_path ?? p.file_path),
      alt: name,
      caption: taggedCaption(p)
    }))
  ]);

  function useTagged(photo: TaggedPhoto) {
    fromTag.mutate(
      { uuid: photo.tag_uuid },
      {
        onSuccess: () => {
          index = 0;
          toast(t('people.photos.primarySet'), { tone: 'ok' });
        }
      }
    );
  }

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

{#snippet tags(at: number)}
  {@const ref = refAt(at)}
  {#if ref}
    <PhotoTagLayer {tagging} photo={ref} focus={taggedIn[at - photos.length]?.tag_uuid} />
  {/if}
{/snippet}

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
  overlay={tags}
>
  {#snippet actions(at: number)}
    {@const photo = photos[at]}
    {@const other = photo ? undefined : taggedIn[at - photos.length]}
    {@const ref = refAt(at)}
    {#if ref}<PhotoTagBar {tagging} photo={ref} />{/if}
    {#if other}
      <span class="grow"></span>
      {#if other.post_uuid}
        <Button
          variant="ghost"
          icon={MessageCircle}
          href={`${resolve('/contacts/[uuid=uuid]', { uuid: person.uuid })}?post=${other.post_uuid}`}
          onclick={() => (open = false)}
        >
          {t('timeline.post.open')}
        </Button>
      {/if}
      {#if other.can_use_as_profile}
        <Button
          variant="primary"
          icon={UserCheck}
          loading={fromTag.isPending}
          onclick={() => useTagged(other)}
        >
          {t('photos.setAsPrimary')}
        </Button>
      {/if}
    {/if}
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
    {#if !other}
      <span class="grow"></span>
      <Button icon={ImagePlus} onclick={() => picker.click()} loading={upload.isPending}>
        {t('people.photos.upload')}
      </Button>
    {/if}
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
