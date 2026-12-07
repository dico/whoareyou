<!--
  /invite#<token>: the link in an invitation e-mail. It says which household it is for; the
  invited member chooses a password and is signed in. The token stays after # (never in a
  server log) and goes to the server in a POST body. Expired, withdrawn and used links say so,
  and what to do.
-->
<script lang="ts">
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { ApiError } from '#lib/api/client.ts';
  import { session } from '#lib/api/session.svelte.ts';
  import { acceptInvitation, enter, invitationQuery, keep } from '#lib/api/signin.ts';
  import { tokenFromHash } from '#lib/domain/household.ts';
  import { SIGN_IN_PATH } from '#lib/domain/nav.ts';
  import { MIN_PASSWORD } from '#lib/domain/signin.ts';
  import SignInFrame from '#lib/domain/SignInFrame.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import { formatLongDate } from '#lib/ui/format.ts';
  import Input from '#lib/ui/Input.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  const queryClient = useQueryClient();
  const token = $derived(tokenFromHash(page.url.hash));
  const info = createQuery(() => ({ ...invitationQuery(token), enabled: token !== '' }));
  const notFound = $derived(
    token === '' || (info.error instanceof ApiError && info.error.status === 404)
  );
  // Someone else is signed in in this browser: joining signs them out here.
  const someoneHere = !session.signedOut;

  let password = $state('');
  let repeat = $state('');
  let passwordError = $state('');
  let repeatError = $state('');
  let failure = $state('');
  let busy = $state(false);

  async function join() {
    busy = true;
    try {
      const signedIn = await acceptInvitation({ token, password });
      keep(signedIn);
      enter(queryClient);
      toast(t('signIn.invite.welcome', { name: signedIn.user.first_name }), { tone: 'ok' });
      await goto(resolve('/'), { replace: true });
    } catch (err) {
      // Expired, withdrawn or used meanwhile: the page shows which.
      if (err instanceof ApiError && (err.status === 404 || err.status === 409)) {
        void info.refetch();
      } else if (err instanceof ApiError && err.status === 400) {
        passwordError = t('signIn.tooShort');
      } else if (err instanceof ApiError && err.status === 429) {
        failure = t('signIn.tooMany');
      } else {
        failure = t('signIn.failed', { message: err instanceof Error ? err.message : String(err) });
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
      repeatError = t('signIn.invite.mismatch');
      return;
    }
    if (!busy) void join();
  }
</script>

<SignInFrame>
  {#if notFound}
    <h1>{t('signIn.invite.notFoundTitle')}</h1>
    <p class="text">{t('signIn.invite.notFoundText')}</p>
    <Button full href={resolve(SIGN_IN_PATH)}>{t('signIn.invite.toSignIn')}</Button>
  {:else if info.data?.status === 'pending'}
    {@const invitation = info.data}
    <h1>{t('signIn.invite.title', { household: invitation.household })}</h1>
    <p class="text">
      {invitation.first_name
        ? t('signIn.invite.hello', {
            name: invitation.first_name,
            household: invitation.household
          })
        : t('signIn.invite.helloNoName', { household: invitation.household })}
    </p>
    <form class="form" onsubmit={submit} novalidate>
      <FormError message={failure} />
      {#if invitation.email}
        <!-- For the browser's password manager: the account the new password belongs to. -->
        <input
          class="sr-only"
          type="email"
          autocomplete="username"
          value={invitation.email}
          readonly
          tabindex="-1"
          aria-hidden="true"
        />
        <p class="who">{t('signIn.invite.email', { email: invitation.email })}</p>
      {/if}
      <Input
        label={t('signIn.invite.password')}
        type="password"
        autocomplete="new-password"
        hint={t('signIn.passwordHint')}
        error={passwordError || undefined}
        bind:value={password}
      />
      <Input
        label={t('signIn.invite.repeat')}
        type="password"
        autocomplete="new-password"
        error={repeatError || undefined}
        bind:value={repeat}
      />
      {#if someoneHere}<p class="note">{t('signIn.invite.someoneHere')}</p>{/if}
      <Button type="submit" variant="primary" full loading={busy}>
        {t('signIn.invite.accept')}
      </Button>
      {#if invitation.expires_at}
        <p class="note">
          {t('signIn.invite.until', { date: formatLongDate(new Date(invitation.expires_at)) })}
        </p>
      {/if}
    </form>
  {:else if info.data}
    {@const status = info.data.status}
    <h1>
      {t(
        status === 'expired'
          ? 'signIn.invite.expiredTitle'
          : status === 'revoked'
            ? 'signIn.invite.revokedTitle'
            : 'signIn.invite.usedTitle'
      )}
    </h1>
    <p class="text">
      {t(
        status === 'expired'
          ? 'signIn.invite.expiredText'
          : status === 'revoked'
            ? 'signIn.invite.revokedText'
            : 'signIn.invite.usedText'
      )}
    </p>
    {#if status === 'accepted'}
      <Button variant="primary" full href={resolve(SIGN_IN_PATH)}>{t('signIn.submit')}</Button>
    {/if}
  {:else if info.isError}
    <h1>{t('signIn.invite.loadFailed')}</h1>
    <FormError message={t('signIn.failed', { message: info.error.message })} />
    <Button full onclick={() => void info.refetch()}>{t('ui.retry')}</Button>
  {:else}
    <div aria-busy="true"><Skeleton lines={4} /></div>
  {/if}
</SignInFrame>

<style>
  h1 {
    font-size: var(--t-2xl);
  }

  .text,
  .note {
    color: var(--text-2);
  }

  .note {
    font-size: var(--t-sm);
  }

  .who {
    font-weight: 600;
  }

  .form {
    display: grid;
    gap: var(--s4);
  }
</style>
