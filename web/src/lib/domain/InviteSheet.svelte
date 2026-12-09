<!--
  «Legg til medlem» (admins): someone who can sign in gets an e-mail with a link where they
  choose a password; the admin chooses how long the link lasts, and sees it once to share
  another way. Someone without login (a child) is only added. A person who is already in
  WhoareYou can be picked, so there are not two of them.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import type { HouseholdInvited, HouseholdRole } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { inviteMember } from '#lib/api/queries/household.ts';
  import { locale, t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { lifetimeDays, lifetimeOptions, type InviteLifetime } from './household.ts';
  import InviteLink from './InviteLink.svelte';
  import { fullName, type Picked } from './people.ts';
  import { roleOptions } from './permissions.ts';
  import PersonPicker from './PersonPicker.svelte';
  import { errorText, fieldErrors } from './error-text.ts';

  let {
    open = $bindable(false),
    linked = []
  }: {
    open: boolean;
    /** People who are members already (not offered). */
    linked?: readonly string[];
  } = $props();

  const invite = createMutation(() => inviteMember);
  const directory = createQuery(() => ({ ...directoryQuery(), enabled: open }));

  let login = $state(true);
  let person = $state<Picked | null>(null);
  let first = $state('');
  let last = $state('');
  let email = $state('');
  let role = $state<HouseholdRole>('member');
  let lifetime = $state<InviteLifetime>('7');
  let errors = $state<Record<string, string>>({});
  let failure = $state('');
  let invited = $state<HouseholdInvited | null>(null);

  $effect(() => {
    if (!open) return;
    login = true;
    person = null;
    first = '';
    last = '';
    email = '';
    role = 'member';
    lifetime = '7';
    errors = {};
    failure = '';
    invited = null;
  });

  // Picking someone who is there fills in the name (it can still be changed).
  $effect(() => {
    if (person && 'person' in person) {
      first = person.person.first_name;
      last = person.person.last_name ?? '';
    }
  });

  const roles = $derived(roleOptions());
  const lifetimes = $derived(lifetimeOptions());
  const name = $derived(fullName({ first_name: first.trim(), last_name: last.trim() || null }));

  function submit(event: SubmitEvent) {
    event.preventDefault();
    errors = {};
    failure = '';
    const missing: Record<string, string> = {};
    if (!first.trim()) missing.first_name = t('household.firstNameRequired');
    if (!last.trim()) missing.last_name = t('household.lastNameRequired');
    if (login && !email.trim()) missing.email = t('household.emailRequired');
    if (Object.keys(missing).length) {
      errors = missing;
      return;
    }
    const contact = person && 'person' in person ? person.person.uuid : undefined;
    invite.mutate(
      login
        ? {
            first_name: first,
            last_name: last,
            login_enabled: true,
            by_link: true,
            email,
            role,
            expires_in_days: lifetimeDays(lifetime),
            language: locale(),
            contact_uuid: contact
          }
        : { first_name: first, last_name: last, login_enabled: false, contact_uuid: contact },
      {
        onSuccess: (result) => {
          if (result.invite_link) {
            invited = result;
          } else {
            open = false;
            toast(t('household.added', { name }), { tone: 'ok' });
          }
        },
        onError: (error) => {
          if (error instanceof ApiError && error.status === 409 && !contact) {
            errors = { email: t('household.emailTaken') };
          } else if (error instanceof ApiError && error.fields) {
            errors = fieldErrors(error);
          } else {
            failure = t('account.failed', { reason: errorText(error) });
          }
        }
      }
    );
  }
</script>

<Sheet bind:open title={invited ? t('household.invitedTitle') : t('household.inviteTitle')}>
  {#if invited?.invite_link}
    <InviteLink
      link={invited.invite_link}
      sent={invited.email_sent ?? false}
      name={invited.member.first_name}
      email={invited.member.email ?? ''}
    />
  {:else}
    <form id="invite-form" class="form" onsubmit={submit} novalidate>
      <FormError message={failure} />
      <Toggle
        label={t('household.withLogin')}
        hint={t('household.withLoginHint')}
        bind:checked={login}
      />
      <PersonPicker
        label={t('household.existingPerson')}
        hint={t('household.existingPersonHint')}
        people={directory.data?.people ?? []}
        exclude={linked}
        allowNew={false}
        bind:value={person}
      />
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
      {#if login}
        <Input
          label={t('household.email')}
          type="email"
          bind:value={email}
          error={errors.email}
          hint={t('household.emailHint')}
          required
          autocomplete="off"
        />
        <Select
          label={t('household.role')}
          bind:value={role}
          options={roles}
          hint={t('household.roleHint')}
        />
        <div class="field">
          <span class="label">{t('household.lifetime')}</span>
          <Segmented options={lifetimes} bind:value={lifetime} label={t('household.lifetime')} />
        </div>
      {/if}
    </form>
  {/if}
  {#snippet footer()}
    {#if invited}
      <Button variant="primary" onclick={() => (open = false)}>{t('household.done')}</Button>
    {:else}
      <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
      <Button variant="primary" type="submit" form="invite-form" loading={invite.isPending}>
        {login ? t('household.sendInvite') : t('household.add')}
      </Button>
    {/if}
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

  .field {
    display: grid;
    gap: var(--s2);
  }

  .label {
    font-size: var(--t-sm);
    font-weight: 550;
  }

  @media (width <= 479px) {
    .pair {
      grid-template-columns: 1fr;
    }
  }
</style>
