<!--
  ImageCropper in a Sheet, with «Avbryt» and «Bruk bildet»: a new profile picture or logo is
  fitted before it is uploaded, and «Juster» fits one already there. `onsave` gets the
  finished picture as a File and closes the sheet when it is done. A picture the browser
  cannot read (HEIC) is used as it is.
-->
<script lang="ts">
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from './Button.svelte';
  import ImageCropper from './ImageCropper.svelte';
  import Sheet from './Sheet.svelte';
  import { toast } from './toast.svelte.ts';

  let {
    open = $bindable(false),
    title,
    src,
    round = false,
    fitWhole = false,
    name = 'picture',
    onsave,
    onclose
  }: {
    open: boolean;
    title: string;
    src: string | Blob | null;
    round?: boolean;
    fitWhole?: boolean;
    /** The file name to upload under, without extension. */
    name?: string;
    onsave: (file: File) => Promise<unknown> | void;
    onclose?: () => void;
  } = $props();

  /** What is asked of the cropper (its exported function). */
  type Cropper = { toBlob(): Promise<Blob> };
  let cropper = $state<Cropper>();
  let failed = $state(false);
  let saving = $state(false);

  $effect(() => {
    void src;
    failed = false;
  });

  async function picture(from: string | Blob): Promise<File> {
    if (failed || !cropper) {
      if (typeof from === 'string') throw new Error('Nothing to save');
      return from instanceof File ? from : new File([from], name, { type: from.type });
    }
    const blob = await cropper.toBlob();
    const ext = blob.type === 'image/png' ? 'png' : 'jpg';
    return new File([blob], `${name}.${ext}`, { type: blob.type });
  }

  async function save() {
    if (!src) return;
    saving = true;
    try {
      let file: File;
      try {
        file = await picture(src);
      } catch {
        toast(t('ui.crop.failed'), { tone: 'bad' });
        return;
      }
      await onsave(file);
      open = false;
    } catch {
      // The upload says what went wrong (a toast); the sheet stays open to try again.
    } finally {
      saving = false;
    }
  }
</script>

<Sheet bind:open {title} {onclose}>
  {#if src}
    {#key src}
      <ImageCropper
        bind:this={cropper}
        {src}
        {round}
        {fitWhole}
        label={title}
        onerror={() => (failed = true)}
      />
    {/key}
  {/if}
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button
      variant="primary"
      onclick={save}
      loading={saving}
      disabled={!src || (failed && typeof src === 'string')}
    >
      {t('ui.crop.save')}
    </Button>
  {/snippet}
</Sheet>
