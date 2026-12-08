<!--
  A document on a post (a PDF, a spreadsheet) as a row in a List: an icon for the kind, the
  name, and the kind in capitals («PDF»). On a post it opens the file in a new tab; in the
  composer it has a remove button instead. v1 showed them the same way under the photos.
-->
<script lang="ts">
  import Download from '@lucide/svelte/icons/download';
  import FileIcon from '@lucide/svelte/icons/file';
  import FileSpreadsheet from '@lucide/svelte/icons/file-spreadsheet';
  import FileText from '@lucide/svelte/icons/file-text';
  import X from '@lucide/svelte/icons/x';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import Row from '#lib/ui/Row.svelte';
  import { documentOf } from './posts.ts';

  let {
    name,
    href,
    onremove
  }: {
    name: string;
    /** The file, opened in a new tab. */
    href?: string | null;
    /** In the composer: takes it off before sharing. */
    onremove?: () => void;
  } = $props();

  const ICONS = { text: FileText, sheet: FileSpreadsheet, file: FileIcon };
  const doc = $derived(documentOf(name));
</script>

<Row title={name} sub={doc.ext || undefined} href={href ?? undefined} external compact>
  {#snippet start()}
    <IconTile icon={ICONS[doc.kind]} size="sm" tone="grey" />
  {/snippet}
  {#snippet end()}
    {#if onremove}
      <IconButton
        icon={X}
        size="sm"
        label={t('timeline.composer.removeDocument', { name })}
        onclick={onremove}
      />
    {:else if href}
      <span class="open"><Download aria-hidden="true" /></span>
    {/if}
  {/snippet}
</Row>

<style>
  .open {
    display: inline-flex;
  }

  .open :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }
</style>
