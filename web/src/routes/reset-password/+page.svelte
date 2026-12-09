<!--
  /reset-password#<token>: the link in a «Glemt passordet?» e-mail (backend
  domain/auth/password-reset.ts). Choose a new password twice; the account is then signed
  out everywhere, so the page says so and leads to the sign-in. The token stays after #
  (never in a server log) and goes to the server in a POST body; ?token= from older links
  works too. A used or expired link says what to do.
-->
<script lang="ts">
  import { useQueryClient } from '@tanstack/svelte-query';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { ApiError } from '#lib/api/client.ts';
  import { session, signOut } from '#lib/api/session.svelte.ts';
  import { resetPassword } from '#lib/api/signin.ts';
  import { tokenFromHash } from '#lib/domain/household.ts';
  import { SIGN_IN_PATH } from '#lib/domain/nav.ts';
  import { MIN_PASSWORD } from '#lib/domain/signin.ts';
  import SignInFrame from '#lib/domain/SignInFrame.svelte';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';

  const queryClient = useQueryClient();
  const token = $derived(
    tokenFromHash(page.url.hash) || (page.url.searchParams.get('token') ?? '').trim()
  );

  let password = $state('');
  let repeat = $state('');
  let passwordError = $state('');
  let repeatError = $state('');
  let failure = $state('');
  let busy = $state(false);
  let step = $state<'form' | 'done' | 'bad'>('form');

  async function save() {
    busy = true;
    try {
      await resetPassword({ token, password });
      // Every session of the account has ended, this one too if it was theirs.
      if (!session.signedOut) await signOut(queryClient);
      step = 'done';
    } catch (err) {
      if (err instanceof ApiError && err.fields?.token) {
        step = 'bad';
      } else if (err instanceof ApiError && err.status === 400) {
        passwordError = t('signIn.tooShort');
      } else if (err instanceof ApiError && err.status === 429) {
        failure = t('signIn.tooMany');
      } else {
        failure = t('signIn.failed', { reason: errorText(err) });
      }
    } finally {
      busy = false;
    }
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    passwordError = '';
    repeatError = '';
    failure = '';
    if (password.length < MIN_PASSWORD) {
      passwordError = t('signIn.tooShort');
      return;
    }
    if (repeat !== password) {
      repeatError = t('signIn.reset.mismatch');
      return;
    }
    if (!busy) void save();
  }
</script>

<SignInFrame>
  {#if !token || step === 'bad'}
    <h1>{t('signIn.reset.badTitle')}</h1>
    <p class="text">{t('signIn.reset.badText')}</p>
    <Button variant="primary" full href={resolve(SIGN_IN_PATH)}>
      {t('signIn.reset.toSignIn')}
    </Button>
  {:else if step === 'done'}
    <h1>{t('signIn.reset.doneTitle')}</h1>
    <p class="text">{t('signIn.reset.doneText')}</p>
    <Button variant="primary" full href={resolve(SIGN_IN_PATH)}>{t('signIn.submit')}</Button>
  {:else}
    <h1>{t('signIn.reset.title')}</h1>
    <p class="text">{t('signIn.reset.text')}</p>
    <form class="form" onsubmit={submit} novalidate>
      <FormError message={failure} />
      <Input
        label={t('signIn.reset.password')}
        type="password"
        autocomplete="new-password"
        hint={t('signIn.passwordHint')}
        error={passwordError || undefined}
        bind:value={password}
      />
      <Input
        label={t('signIn.reset.repeat')}
        type="password"
        autocomplete="new-password"
        error={repeatError || undefined}
        bind:value={repeat}
      />
      <Button type="submit" variant="primary" full loading={busy}>
        {t('signIn.reset.save')}
      </Button>
    </form>
  {/if}
</SignInFrame>

<style>
  h1 {
    font-size: var(--t-2xl);
  }

  .text {
    color: var(--text-2);
  }

  .form {
    display: grid;
    gap: var(--s4);
  }
</style>
