<!--
  A new share link for the family portal (Innstillinger → Gjesteportal): for a guest (it signs
  in as them and shows what they see) or for chosen people, with a name and an expiry. The link
  is shown once, to copy: the server keeps only a hash of it (docs/portal.md «Admin»).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation } from '@tanstack/svelte-query';
  import Copy from '@lucide/svelte/icons/copy';
  import type { PortalAdminGuest } from '#contracts';
  import { createLink } from '#lib/api/queries/portal-admin.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { errorText } from './error-text.ts';
  import type { Who } from './gift-plan.ts';
  import { EXPIRY_LABEL, LINK_EXPIRY, type LinkExpiry } from './portal-admin.ts';
  import WhoPicker from './WhoPicker.svelte';

  let {
    open = $bindable(false),
    guest = null
  }: {
    open: boolean;
    /** The guest it signs in as; missing: a link for people chosen here. */
    guest?: PortalAdminGuest | null;
  } = $props();

  const create = createMutation(() => createLink);

  let label = $state('');
  let people = $state<Who[]>([]);
  let expiry = $state<LinkExpiry>('90');
  let url = $state('');
  let peopleError = $state('');
  let failure = $state('');

  $effect.pre(() => {
    if (open) untrack(reset);
    else url = '';
  });

  function reset() {
    label = '';
    people = [];
    expiry = '90';
    url = '';
    peopleError = '';
    failure = '';
  }

  const expiries = $derived(LINK_EXPIRY.map((value) => ({ value, label: t(EXPIRY_LABEL[value]) })));

  function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    peopleError = !guest && people.length === 0 ? t('portalAdmin.needPeople') : '';
    if (peopleError) return;
    create.mutate(
      {
        label: label.trim() || null,
        ...(guest
          ? { portal_guest_uuid: guest.uuid }
          : { contact_uuids: people.map((p) => p.uuid) }),
        expires_days: expiry === 'never' ? null : Number(expiry)
      },
      {
        onSuccess: (result) => (url = result.url),
        onError: (error) => (failure = t('ui.failed', { reason: errorText(error) }))
      }
    );
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast(t('portalAdmin.copied'), { tone: 'ok' });
    } catch {
      // No clipboard outside https; the link is on the screen to copy by hand
      toast(t('portalAdmin.copyFailed'), { tone: 'bad' });
    }
  }
</script>

<Sheet
  bind:open
  title={url
    ? t('portalAdmin.linkReady')
    : guest
      ? t('portalAdmin.linkFor', { name: guest.display_name })
      : t('portalAdmin.newLinkTitle')}
>
  {#if url}
    <div class="stack">
      <p class="text">{t('portalAdmin.linkOnce')}</p>
      <div class="link">
        <code data-testid="portal-link">{url}</code>
        <div>
          <Button size="sm" icon={Copy} onclick={copy}>{t('portalAdmin.copy')}</Button>
        </div>
      </div>
    </div>
  {:else}
    <form id="portal-link-form" class="stack" onsubmit={submit} novalidate>
      <FormError message={failure} />
      <Input
        label={t('portalAdmin.linkLabel')}
        hint={t('portalAdmin.linkLabelHint')}
        bind:value={label}
        maxlength={255}
        autocomplete="off"
        autofocus
        optional
      />
      {#if guest}
        <p class="text">{t('portalAdmin.linkGuestPeople', { name: guest.display_name })}</p>
      {:else}
        <WhoPicker
          label={t('portalAdmin.linkPeople')}
          hint={t('portalAdmin.fieldPeopleHint')}
          groups={false}
          error={peopleError}
          bind:value={people}
        />
      {/if}
      <div class="field">
        <span class="label">{t('portalAdmin.expiry.label')}</span>
        <Segmented
          options={expiries}
          bind:value={expiry}
          label={t('portalAdmin.expiry.label')}
          full
        />
      </div>
    </form>
  {/if}
  {#snippet footer()}
    {#if url}
      <Button variant="primary" onclick={() => (open = false)}>{t('portalAdmin.done')}</Button>
    {:else}
      <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
      <Button variant="primary" type="submit" form="portal-link-form" loading={create.isPending}>
        {t('portalAdmin.createLink')}
      </Button>
    {/if}
  {/snippet}
</Sheet>

<style>
  .stack {
    display: grid;
    gap: var(--s4);
  }

  .field {
    display: grid;
    gap: var(--s2);
  }

  .label {
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .text {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .link {
    display: grid;
    gap: var(--s3);
    padding: var(--s3);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .link code {
    overflow-wrap: anywhere;
    font-size: var(--t-sm);
  }
</style>
