<!--
  «Rediger» for a member (admins): name, e-mail, role, whether they can sign in, which person
  they are, a new password and turning off two-factor (needs the admin's own password, and so
  do the admin's own new e-mail and password). Only what changed is sent. A member whose home is another household is changed there, except
  their role and person here.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import type { HouseholdMemberPatch, HouseholdRole, MemberAccount } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { saveMember } from '#lib/api/queries/household.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { canToggleLogin } from './household.ts';
  import { fullName, type Picked } from './people.ts';
  import { roleOptions } from './permissions.ts';
  import PersonPicker from './PersonPicker.svelte';
  import { errorText, fieldErrors } from './error-text.ts';

  let {
    open = $bindable(false),
    member,
    selfUuid,
    linked = []
  }: {
    open: boolean;
    member: MemberAccount | null;
    selfUuid: string | undefined;
    /** People linked to other members (not offered). */
    linked?: readonly string[];
  } = $props();

  const save = createMutation(() => saveMember);
  const directory = createQuery(() => ({ ...directoryQuery(), enabled: open }));

  let first = $state('');
  let last = $state('');
  let email = $state('');
  let role = $state<HouseholdRole>('member');
  let active = $state(true);
  let person = $state<Picked | null>(null);
  let password = $state('');
  let reset2fa = $state(false);
  let adminPassword = $state('');
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  $effect(() => {
    if (!open || !member) return;
    first = member.first_name;
    last = member.last_name ?? '';
    email = member.email ?? '';
    role = member.role;
    active = member.is_active;
    person = member.linked_contact_uuid
      ? {
          person: {
            uuid: member.linked_contact_uuid,
            first_name: member.linked_contact_first_name ?? member.first_name,
            last_name: member.linked_contact_last_name,
            avatar: member.avatar
          }
        }
      : null;
    password = '';
    reset2fa = false;
    adminPassword = '';
    errors = {};
    failure = '';
  });

  const here = $derived(member?.managed_here ?? false);
  const canLogIn = $derived(member !== null && here && Boolean(member.email) && !member.invitation);
  const roles = $derived(roleOptions());
  const ownSignIn = $derived(
    member !== null &&
      member.uuid === selfUuid &&
      here &&
      (email.trim() !== (member.email ?? '') || (canLogIn && password !== ''))
  );
  const needsPassword = $derived(reset2fa || ownSignIn);
  const others = $derived(linked.filter((uuid) => uuid !== member?.linked_contact_uuid));

  function patchFor(m: MemberAccount): HouseholdMemberPatch {
    const patch: HouseholdMemberPatch = {};
    if (role !== m.role) patch.role = role;
    const picked = person && 'person' in person ? person.person.uuid : '';
    if (picked !== (m.linked_contact_uuid ?? '')) patch.linked_contact_uuid = picked;
    if (!here) return patch;
    if (first.trim() !== m.first_name) patch.first_name = first;
    if (last.trim() !== (m.last_name ?? '')) patch.last_name = last;
    if (email.trim() !== (m.email ?? '')) patch.email = email;
    if (canToggleLogin(m, selfUuid) && active !== m.is_active) patch.is_active = active;
    if (canLogIn && password) patch.password = password;
    if (reset2fa) patch.reset_2fa = true;
    if (needsPassword) patch.admin_password = adminPassword;
    return patch;
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!member) return;
    errors = {};
    failure = '';
    if (here && !first.trim()) {
      errors = { first_name: t('household.firstNameRequired') };
      return;
    }
    // A last name cannot be emptied (one that was never there may stay empty).
    if (here && !last.trim() && member.last_name) {
      errors = { last_name: t('household.lastNameRequired') };
      return;
    }
    if (needsPassword && !adminPassword) {
      errors = { admin_password: t('household.wrongPassword') };
      return;
    }
    const patch = patchFor(member);
    if (!Object.keys(patch).length) {
      open = false;
      return;
    }
    save.mutate(
      { uuid: member.uuid, patch },
      {
        onSuccess: () => {
          open = false;
          toast(t('household.saved'), { tone: 'ok' });
        },
        onError: (error) => {
          if (error instanceof ApiError && error.status === 409) {
            errors = /contact/i.test(error.message)
              ? { linked_contact_uuid: t('household.personTaken') }
              : { email: t('household.emailTaken') };
          } else if (error instanceof ApiError && error.status === 401) {
            errors = { admin_password: t('household.wrongPassword') };
          } else if (error instanceof ApiError && error.fields) {
            errors = fieldErrors(error);
            if (error.fields.admin_password) errors.admin_password = t('household.wrongPassword');
          } else {
            failure = t('account.failed', { reason: errorText(error) });
          }
        }
      }
    );
  }
</script>

<Sheet bind:open title={t('household.editTitle', { name: member ? fullName(member) : '' })}>
  {#if member}
    <form id="member-form" class="form" onsubmit={submit} novalidate>
      <FormError message={failure} />
      {#if here}
        <div class="pair">
          <Input
            label={t('household.firstName')}
            bind:value={first}
            error={errors.first_name}
            required
            autocomplete="off"
          />
          <Input
            label={t('household.lastName')}
            bind:value={last}
            error={errors.last_name}
            required
            autocomplete="off"
          />
        </div>
        {#if member.email !== null || member.invitation}
          <Input
            label={t('household.email')}
            type="email"
            bind:value={email}
            error={errors.email}
            autocomplete="off"
          />
        {/if}
      {:else}
        <p class="text">{t('household.otherHomeHint')}</p>
      {/if}
      <Select
        label={t('household.role')}
        bind:value={role}
        options={roles}
        hint={t('household.roleHint')}
      />
      <PersonPicker
        label={t('household.person')}
        hint={t('household.personHint')}
        people={directory.data?.people ?? []}
        exclude={others}
        allowNew={false}
        bind:value={person}
        error={errors.linked_contact_uuid}
      />
      {#if canToggleLogin(member, selfUuid)}
        <Toggle
          label={t('household.canLogIn')}
          hint={t('household.canLogInHint')}
          bind:checked={active}
        />
      {/if}
      {#if canLogIn}
        <Input
          label={t('household.newPassword')}
          type="password"
          bind:value={password}
          error={errors.password}
          hint={t('household.newPasswordHint')}
          autocomplete="new-password"
          optional
        />
      {/if}
      {#if here && member.totp_enabled}
        <Toggle
          label={t('household.reset2fa')}
          hint={t('household.reset2faHint')}
          bind:checked={reset2fa}
        />
      {/if}
      {#if needsPassword}
        <Input
          label={t('household.yourPassword')}
          type="password"
          bind:value={adminPassword}
          error={errors.admin_password}
          autocomplete="current-password"
        />
      {/if}
    </form>
  {/if}
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="member-form" loading={save.isPending}>
      {t('account.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--s3);
  }

  .text {
    color: var(--text-2);
  }

  @media (width <= 479px) {
    .pair {
      grid-template-columns: 1fr;
    }
  }
</style>
