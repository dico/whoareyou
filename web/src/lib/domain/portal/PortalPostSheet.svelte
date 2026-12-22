<!--
  A guest's post in the family portal, in a Sheet: a new one about the person shown, or about
  one the guest picks in everyone's feed (text and up to ten photos or videos), or the text of
  their own post («Endre»). The family is told about a new one by the server.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation } from '@tanstack/svelte-query';
  import type { PortalContact, PortalPost } from '#contracts';
  import { createPortalPost, editPortalPost } from '#lib/api/queries/portal.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import PhotoInput from '#lib/ui/PhotoInput.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { errorText } from '../error-text.ts';
  import { plainText } from '../posts.ts';

  let {
    open = $bindable(false),
    contact,
    people,
    editing = null
  }: {
    open: boolean;
    /** The person the post is about (the one shown); null in everyone's feed: the guest picks. */
    contact: PortalContact | null;
    /** Whom the guest may write about, for the choice. */
    people: PortalContact[];
    /** The guest's own post to change; null for a new one. */
    editing?: PortalPost | null;
  } = $props();

  const create = createMutation(() => createPortalPost);
  const edit = createMutation(() => editPortalPost);
  const busy = $derived(create.isPending || edit.isPending);

  let body = $state('');
  let files = $state<File[]>([]);
  let about = $state('');
  let failure = $state('');

  const choosing = $derived(!editing && !contact);
  const choices = $derived([
    { value: '', label: t('portal.post.choose'), disabled: true },
    ...people.map((p) => ({
      value: p.uuid,
      label: [p.first_name, p.last_name].filter(Boolean).join(' ')
    }))
  ]);

  $effect(() => {
    if (!open) return;
    const post = untrack(() => editing);
    body = post ? plainText(post.body ?? '') : '';
    files = [];
    // Only one to choose from: nothing to ask
    about = untrack(() => (contact ?? (people.length === 1 ? people[0] : null))?.uuid ?? '');
    failure = '';
  });

  const done = (text: string) => {
    open = false;
    toast(text, { tone: 'ok' });
  };
  const failed = (error: Error) =>
    (failure = t('portal.post.failed', { reason: errorText(error) }));

  function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    if (editing) {
      edit.mutate(
        { uuid: editing.uuid, body: body.trim() },
        { onSuccess: () => done(t('portal.post.saved')), onError: failed }
      );
      return;
    }
    if (!about) {
      failure = t('portal.post.noOne');
      return;
    }
    if (!body.trim() && !files.length) {
      failure = t('portal.post.empty');
      return;
    }
    create.mutate(
      { contact: about, body: body.trim(), files },
      { onSuccess: () => done(t('portal.post.shared')), onError: failed }
    );
  }
</script>

<Sheet
  bind:open
  title={editing
    ? t('portal.post.edit')
    : contact
      ? t('portal.post.new', { name: contact.first_name })
      : t('portal.post.newAny')}
  full
>
  <form id="portal-post-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    {#if choosing && people.length > 1}
      <Select label={t('portal.post.about')} bind:value={about} options={choices} />
    {/if}
    <Textarea
      label={t('portal.post.text')}
      placeholder={t('portal.post.placeholder')}
      bind:value={body}
      rows={4}
      maxlength={60000}
    />
    {#if !editing}
      <PhotoInput
        bind:files
        label={t('portal.post.photos')}
        hint={t('portal.post.photosHint')}
        max={10}
      />
    {/if}
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="portal-post-form" loading={busy}>
      {editing ? t('portal.post.save') : t('portal.post.share')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }
</style>
