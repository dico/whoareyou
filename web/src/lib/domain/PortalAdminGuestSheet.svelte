<!--
  A guest of the family portal, new or changed (Innstillinger → Gjesteportal): name, e-mail,
  password (optional; on edit a new one replaces the old), the person they are in the family,
  whom they see, and «Hva kan gjesten gjøre» (the rights). Only what changed is sent, so a linked person or people the admin cannot
  see right now are kept (docs/portal.md «Admin»).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import type { PortalAdminGuest, PortalAdminGuestPatch, PortalRights } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { saveGuest } from '#lib/api/queries/portal-admin.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import FormError from '#lib/ui/FormError.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { errorText, fieldErrors } from './error-text.ts';
  import type { Who } from './gift-plan.ts';
  import PersonPicker from './PersonPicker.svelte';
  import type { Picked } from './people.ts';
  import WhoPicker from './WhoPicker.svelte';

  let {
    open = $bindable(false),
    guest = null,
    onremove
  }: {
    open: boolean;
    /** Missing: a new guest. */
    guest?: PortalAdminGuest | null;
    /** «Slett gjest» at the bottom left, for a guest that exists. */
    onremove?: (guest: PortalAdminGuest) => void;
  } = $props();

  /** A new guest: posts and comments, nothing more (as the API's defaults). */
  const DEFAULT_RIGHTS: PortalRights = {
    can_post: true,
    see_wishlists: false,
    edit_own_wishes: false,
    see_tree: false
  };

  const directory = createQuery(() => ({ ...directoryQuery(), enabled: open }));
  const save = createMutation(() => saveGuest);

  let name = $state('');
  let email = $state('');
  let password = $state('');
  let linked = $state<Picked | null>(null);
  let people = $state<Who[]>([]);
  let rights = $state<PortalRights>({ ...DEFAULT_RIGHTS });
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  $effect.pre(() => {
    if (open) untrack(reset);
  });

  const asWho = (p: { uuid: string; name: string; avatar: string | null }): Who => ({
    type: 'contact',
    uuid: p.uuid,
    name: p.name,
    avatar: p.avatar
  });

  function reset() {
    const g = guest;
    name = g?.display_name ?? '';
    email = g?.email ?? '';
    password = '';
    people = g ? g.contacts.map(asWho) : [];
    rights = { ...(g?.rights ?? DEFAULT_RIGHTS) };
    linked = null;
    errors = {};
    failure = '';
  }

  // The linked person as the picker shows it, once the directory has them
  const known = $derived(new Map((directory.data?.people ?? []).map((p) => [p.uuid, p])));
  let linkedReady = $state(false);
  $effect(() => {
    if (!open) {
      linkedReady = false;
      return;
    }
    if (linkedReady || !directory.data) return;
    const person = guest?.linked_contact ? known.get(guest.linked_contact.uuid) : undefined;
    linked = person ? { person } : null;
    linkedReady = true;
  });

  const linkedUuid = $derived(linked && 'person' in linked ? linked.person.uuid : null);

  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function check(): boolean {
    const mail = email.trim();
    const hasPassword = password.length > 0 || Boolean(guest?.has_password);
    errors = {
      ...(name.trim() ? {} : { display_name: t('portalAdmin.needName') }),
      ...(mail && !EMAIL.test(mail) ? { email: t('portalAdmin.badEmail') } : {}),
      ...(!mail && hasPassword ? { email: t('portalAdmin.needEmail') } : {}),
      ...(password && password.length < 8 ? { password: t('portalAdmin.shortPassword') } : {})
    };
    return Object.keys(errors).length === 0;
  }

  /** What changed, for a guest that exists; everything for a new one. */
  function values(): PortalAdminGuestPatch {
    const contactUuids = people.map((p) => p.uuid);
    const mail = email.trim() || null;
    if (!guest) {
      return {
        display_name: name.trim(),
        email: mail,
        ...(password ? { password } : {}),
        linked_contact_uuid: linkedUuid,
        contact_uuids: contactUuids,
        rights: { ...rights }
      };
    }
    const before = guest.contacts.map((p) => p.uuid);
    const samePeople =
      before.length === contactUuids.length && before.every((u) => contactUuids.includes(u));
    const was = guest.rights;
    const changedRights = Object.fromEntries(
      (Object.keys(rights) as (keyof PortalRights)[])
        .filter((key) => rights[key] !== was[key])
        .map((key) => [key, rights[key]])
    );
    return {
      ...(Object.keys(changedRights).length ? { rights: changedRights } : {}),
      ...(name.trim() !== guest.display_name ? { display_name: name.trim() } : {}),
      ...(mail !== guest.email ? { email: mail } : {}),
      ...(password ? { password } : {}),
      ...(linkedReady && linkedUuid !== (guest.linked_contact?.uuid ?? null)
        ? { linked_contact_uuid: linkedUuid }
        : {}),
      ...(samePeople ? {} : { contact_uuids: contactUuids })
    };
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    if (!check()) return;
    const body = values();
    if (guest && Object.keys(body).length === 0) {
      open = false;
      return;
    }
    save.mutate(
      { uuid: guest?.uuid, values: body },
      {
        onSuccess: () => {
          toast(guest ? t('portalAdmin.saved') : t('portalAdmin.created'), { tone: 'ok' });
          open = false;
        },
        onError: (error) => {
          if (error instanceof ApiError && error.fields) {
            errors =
              error.status === 409 && error.fields.email
                ? { email: t('portalAdmin.emailTaken') }
                : fieldErrors(error);
            if (errors.contact_uuids || errors.linked_contact_uuid) {
              failure = t('ui.failed', { reason: errorText(error) });
            }
          } else {
            failure = t('ui.failed', { reason: errorText(error) });
          }
        }
      }
    );
  }
</script>

<Sheet
  bind:open
  title={guest ? t('portalAdmin.editGuest') : t('portalAdmin.newGuest')}
  remove={guest && onremove
    ? { label: t('portalAdmin.deleteGuest'), onclick: () => guest && onremove(guest) }
    : undefined}
>
  <form id="portal-guest-form" class="stack" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Input
      label={t('portalAdmin.fieldName')}
      hint={t('portalAdmin.fieldNameHint')}
      bind:value={name}
      error={errors.display_name}
      maxlength={100}
      autocomplete="off"
      autofocus={!guest}
      required
    />
    <Input
      label={t('portalAdmin.fieldEmail')}
      type="email"
      bind:value={email}
      error={errors.email}
      maxlength={255}
      autocomplete="off"
      spellcheck={false}
      optional
    />
    <Input
      label={guest?.has_password
        ? t('portalAdmin.fieldPasswordNew')
        : t('portalAdmin.fieldPassword')}
      hint={guest?.has_password
        ? t('portalAdmin.fieldPasswordKeep')
        : t('portalAdmin.fieldPasswordHint')}
      type="password"
      bind:value={password}
      error={errors.password}
      maxlength={200}
      autocomplete="new-password"
      optional
    />
    <PersonPicker
      label={t('portalAdmin.fieldLinked')}
      hint={t('portalAdmin.fieldLinkedHint')}
      people={directory.data?.people ?? []}
      allowNew={false}
      bind:value={linked}
    />
    <!-- The linked person's family comes first: Teo's guest finds his father. -->
    <WhoPicker
      label={t('portalAdmin.fieldPeople')}
      hint={t('portalAdmin.fieldPeopleHint')}
      groups={false}
      near={linked && 'person' in linked ? [linked.person.uuid] : []}
      bind:value={people}
    />
    <fieldset class="rights">
      <legend>{t('portalAdmin.rights')}</legend>
      <Toggle
        label={t('portalAdmin.rightCanPost')}
        hint={t('portalAdmin.rightCanPostHint')}
        bind:checked={rights.can_post}
      />
      <Toggle
        label={t('portalAdmin.rightSeeWishlists')}
        hint={t('portalAdmin.rightSeeWishlistsHint')}
        bind:checked={rights.see_wishlists}
      />
      <Toggle
        label={t('portalAdmin.rightEditOwnWishes')}
        hint={linkedUuid
          ? t('portalAdmin.rightEditOwnWishesHint')
          : t('portalAdmin.rightEditOwnWishesNeedsPerson')}
        bind:checked={rights.edit_own_wishes}
      />
      <Toggle
        label={t('portalAdmin.rightSeeTree')}
        hint={t('portalAdmin.rightSeeTreeHint')}
        bind:checked={rights.see_tree}
      />
    </fieldset>
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="portal-guest-form" loading={save.isPending}>
      {guest ? t('portalAdmin.save') : t('portalAdmin.create')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .stack {
    display: grid;
    gap: var(--s4);
  }

  .rights {
    display: grid;
    gap: var(--s1);
    margin: 0;
    padding: 0;
    border: 0;
  }

  /* A section of the sheet: above its switches, as the heading of the group */
  legend {
    margin-bottom: var(--s1);
    padding: 0;
    font-size: var(--t-md);
    font-weight: 600;
  }
</style>
