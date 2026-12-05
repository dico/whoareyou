<!--
  Your own name and e-mail in a Sheet (Profil → Rediger). The e-mail is what you sign in with,
  so the sheet says so; the server refuses one that someone else has.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import type { ProfilePatch } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { saveProfile } from '#lib/api/queries/account.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  let {
    open = $bindable(false),
    user
  }: {
    open: boolean;
    user: { first_name: string; last_name: string; email: string | null };
  } = $props();

  const save = createMutation(() => saveProfile);

  let first = $state('');
  let last = $state('');
  let email = $state('');
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    first = user.first_name;
    last = user.last_name;
    email = user.email ?? '';
    errors = {};
    failure = '';
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    errors = {};
    failure = '';
    if (!first.trim()) {
      errors = { first_name: t('account.profile.firstNameRequired') };
      return;
    }
    // The e-mail only when it changed: it is what the user signs in with.
    const patch: ProfilePatch = { first_name: first, last_name: last };
    if (email.trim() !== (user.email ?? '')) patch.email = email;
    save.mutate(patch, {
      onSuccess: () => {
        open = false;
        toast(t('account.profile.saved'), { tone: 'ok' });
      },
      onError: (error) => {
        if (error instanceof ApiError && error.status === 409) {
          errors = { email: t('account.profile.emailTaken') };
        } else if (error instanceof ApiError && error.fields) {
          errors = { ...error.fields };
        } else {
          failure = t('account.failed', { message: error.message });
        }
      }
    });
  }
</script>

<Sheet bind:open title={t('settings.editProfile')}>
  <form id="profile-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <div class="pair">
      <Input
        label={t('auth.firstName')}
        bind:value={first}
        error={errors.first_name}
        required
        autocomplete="given-name"
      />
      <Input
        label={t('auth.lastName')}
        bind:value={last}
        error={errors.last_name}
        autocomplete="family-name"
      />
    </div>
    <Input
      label={t('settings.email')}
      type="email"
      bind:value={email}
      error={errors.email}
      hint={t('account.profile.emailHint')}
      autocomplete="email"
    />
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="profile-form" loading={save.isPending}>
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

  @media (width <= 479px) {
    .pair {
      grid-template-columns: 1fr;
    }
  }
</style>
