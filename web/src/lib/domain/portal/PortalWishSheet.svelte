<!--
  A wish on the guest's own list in the family portal (edit_own_wishes), new or changed:
  what it is, a note and a link to the shop. «Slett ønske» asks first. The family sees it on
  the guest's list in the app, and on share links (docs/portal.md «Ønskelister»).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation } from '@tanstack/svelte-query';
  import type { PortalWish } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { deletePortalWish, savePortalWish } from '#lib/api/queries/portal.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { errorText } from '../error-text.ts';

  let {
    open = $bindable(false),
    wish = null
  }: {
    open: boolean;
    /** The wish to change; null for a new one. */
    wish?: PortalWish | null;
  } = $props();

  const save = createMutation(() => savePortalWish);
  const remove = createMutation(() => deletePortalWish);

  let title = $state('');
  let notes = $state('');
  let link = $state('');
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    const w = untrack(() => wish);
    title = w?.title ?? '';
    notes = w?.notes ?? '';
    link = w?.url ?? '';
    errors = {};
    failure = '';
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    errors = title.trim() ? {} : { title: t('portal.wishes.needTitle') };
    if (!title.trim()) return;
    save.mutate(
      {
        id: wish?.id,
        values: {
          title: title.trim(),
          notes: notes.trim() || null,
          url: link.trim() || null,
          ...(wish ? {} : { list_name: t('gifts.wishlistDefault') })
        }
      },
      {
        onSuccess: () => {
          open = false;
          toast(t('portal.wishes.saved'), { tone: 'ok' });
        },
        onError: (error) => {
          if (error instanceof ApiError && error.fields?.url) {
            errors = { url: t('portal.wishes.badLink') };
          } else {
            failure = t('portal.wishes.failed', { reason: errorText(error) });
          }
        }
      }
    );
  }

  async function drop() {
    if (!wish) return;
    const ok = await confirmDialog({
      title: t('gifts.sheet.deleteWish'),
      text: t('gifts.sheet.deleteWishText', { title: wish.title }),
      confirmLabel: t('gifts.sheet.delete'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { id: wish.id },
      {
        onSuccess: () => {
          open = false;
          toast(t('portal.wishes.deleted'), { tone: 'ok' });
        }
      }
    );
  }
</script>

<Sheet
  bind:open
  title={wish ? t('portal.wishes.edit') : t('portal.wishes.new')}
  remove={wish
    ? { label: t('gifts.sheet.deleteWish'), onclick: () => void drop(), loading: remove.isPending }
    : undefined}
>
  <form id="portal-wish-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Input
      label={t('portal.wishes.what')}
      bind:value={title}
      error={errors.title}
      maxlength={300}
      autofocus={!wish}
      required
    />
    <Textarea
      label={t('portal.wishes.notes')}
      placeholder={t('portal.wishes.notesPlaceholder')}
      bind:value={notes}
      rows={2}
      optional
    />
    <Input
      label={t('portal.wishes.link')}
      type="url"
      inputmode="url"
      bind:value={link}
      error={errors.url}
      maxlength={2048}
      autocomplete="off"
      spellcheck={false}
      optional
    />
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="portal-wish-form" loading={save.isPending}>
      {t('gifts.sheet.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }
</style>
