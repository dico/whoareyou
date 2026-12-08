<!--
  A group's logo, large in the PhotoViewer: opened from the logo on the group's page. Upload a
  new one or «Juster» the one there, both fitted in the CropSheet first (the whole logo with a
  background, or zoomed in to fill the square). v1 keeps one logo, so «Juster» starts from the
  logo as it is now.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import Crop from '@lucide/svelte/icons/crop';
  import ImagePlus from '@lucide/svelte/icons/image-plus';
  import { mediaUrl, remoteImage } from '#lib/api/media.ts';
  import { uploadGroupLogo } from '#lib/api/queries/groups.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import CropSheet from '#lib/ui/CropSheet.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import PhotoViewer from '#lib/ui/PhotoViewer.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { groupIcon } from './groups.ts';

  let {
    open = $bindable(false),
    group
  }: {
    open: boolean;
    group: { uuid: string; name: string; type: string; logo: string | null };
  } = $props();

  const upload = createMutation(() => uploadGroupLogo);
  let picker: HTMLInputElement;

  const photos = $derived(
    group.logo
      ? [{ src: mediaUrl(group.logo), alt: t('groups.logo.alt', { name: group.name }) }]
      : []
  );

  let cropOpen = $state(false);
  let cropSrc = $state<string | Blob | null>(null);
  let adjusting = $state(false);
  /** Back to the viewer when the CropSheet closes, if it was opened from there. */
  let back = false;

  /** A new logo: from the viewer, or straight from the page's menu. */
  export function choose() {
    picker.click();
  }

  function crop(src: string | Blob, adjust: boolean) {
    back = open;
    cropSrc = src;
    adjusting = adjust;
    cropOpen = true;
  }

  function picked(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) take(file);
  }

  /** A picked or dropped file: to the CropSheet if it is a picture. */
  function take(file: File) {
    if (!file.type.startsWith('image/')) {
      toast(t('people.photos.notImage'), { tone: 'bad' });
      return;
    }
    crop(file, false);
  }

  async function save(file: File) {
    await upload.mutateAsync({ uuid: group.uuid, file });
    toast(t(adjusting ? 'groups.logo.adjusted' : 'groups.logo.saved'), { tone: 'ok' });
    back = true;
  }
</script>

<input bind:this={picker} type="file" accept="image/*" hidden onchange={picked} />

<PhotoViewer
  bind:open
  title={t('groups.logo.title', { name: group.name })}
  {photos}
  ondropfile={take}
  fetchUrl={remoteImage}
>
  {#snippet actions()}
    {#if group.logo}
      <Button
        variant="ghost"
        icon={Crop}
        onclick={() => group.logo && crop(mediaUrl(group.logo) ?? group.logo, true)}
      >
        {t('photos.adjust')}
      </Button>
    {/if}
    <span class="grow"></span>
    <Button
      variant={group.logo ? 'secondary' : 'primary'}
      icon={ImagePlus}
      onclick={choose}
      loading={upload.isPending}
    >
      {group.logo ? t('groups.logo.change') : t('groups.logo.upload')}
    </Button>
  {/snippet}
  {#snippet empty()}
    <div class="empty">
      <IconTile icon={groupIcon(group.type)} size="xl" />
      <EmptyState title={t('groups.logo.none')} text={t('groups.logo.noneText')} compact />
    </div>
  {/snippet}
</PhotoViewer>

<CropSheet
  bind:open={cropOpen}
  title={adjusting ? t('photos.adjustTitle') : t('groups.logo.title', { name: group.name })}
  src={cropSrc}
  fitWhole
  name="logo"
  onsave={save}
  onclose={() => {
    if (back) open = true;
  }}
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
