<!--
  v2's sign-in screen, shown instead of any page while nobody is signed in (and at /login).
  E-mail and password, or a passkey (first, when this browser has used one); then a code from
  the authenticator app or by e-mail when the server asks for it. There is no «Registrer
  deg»: only the household's members sign in, and an invitation is the only way in. When the
  first password came by e-mail, a new one is chosen before going on.
-->
<script lang="ts">
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import Fingerprint from '@lucide/svelte/icons/fingerprint';
  import type { SignedIn } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { anyPasskeyHere, passkeysSupported, signInWithPasskey } from '#lib/api/passkey.ts';
  import {
    changeFirstPassword,
    enter,
    forgotPassword,
    keep,
    logIn,
    resendEmailCode,
    signInOptionsQuery,
    verifyAppCode,
    verifyEmailCode
  } from '#lib/api/signin.ts';
  import { afterPassword, cleanCode, isSignedIn, MIN_PASSWORD, type Step } from './signin.ts';
  import SignInFrame from './SignInFrame.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';

  const queryClient = useQueryClient();
  const options = createQuery(() => signInOptionsQuery());

  const passkeys = passkeysSupported();
  const passkeyFirst = passkeys && anyPasskeyHere();

  let step = $state<Step>({ kind: 'password' });
  let email = $state('');
  let password = $state('');
  let code = $state('');
  let newPassword = $state('');
  let busy = $state(false);
  let failure = $state('');
  let info = $state('');
  let fieldError = $state('');
  let codeInput = $state<HTMLInputElement>();

  // The code field gets the focus when its step comes.
  $effect(() => {
    if (step.kind === 'appCode' || step.kind === 'emailCode') codeInput?.focus();
  });

  function go(next: Step) {
    step = next;
    code = '';
    failure = '';
    info = '';
    fieldError = '';
  }

  function reason(err: unknown, wrong: string): string {
    if (err instanceof ApiError && err.status === 401) return wrong;
    if (err instanceof ApiError && err.status === 429) return t('signIn.tooMany');
    return t('signIn.failed', { message: err instanceof Error ? err.message : String(err) });
  }

  /** Signed in: keep the login, and go in, unless a new password comes first. */
  function done(result: SignedIn) {
    keep(result);
    if (result.must_change_password && password) {
      go({ kind: 'newPassword' });
      return;
    }
    password = '';
    enter(queryClient);
  }

  async function run(action: () => Promise<void>) {
    if (busy) return;
    busy = true;
    failure = '';
    info = '';
    try {
      await action();
    } finally {
      busy = false;
    }
  }

  function submitPassword(event: SubmitEvent) {
    event.preventDefault();
    if (!email.trim() || !password) {
      failure = t('signIn.missing');
      return;
    }
    void run(async () => {
      try {
        const next = afterPassword(await logIn(email, password));
        if (isSignedIn(next)) done(next);
        else go(next);
      } catch (err) {
        failure = reason(err, t('signIn.wrong'));
      }
    });
  }

  function submitCode(event: SubmitEvent) {
    event.preventDefault();
    if (step.kind !== 'appCode' && step.kind !== 'emailCode') return;
    const { kind, challenge } = step;
    const typed = cleanCode(code);
    if (!typed) return;
    void run(async () => {
      try {
        done(await (kind === 'appCode' ? verifyAppCode : verifyEmailCode)(challenge, typed));
      } catch (err) {
        failure = reason(err, t('signIn.wrongCode'));
      }
    });
  }

  function resend() {
    if (step.kind !== 'emailCode') return;
    const { challenge } = step;
    void run(async () => {
      try {
        const sent = await resendEmailCode(challenge);
        info = t('signIn.resent', { email: sent.email_hint });
      } catch (err) {
        failure = reason(err, t('signIn.expired'));
      }
    });
  }

  function submitNewPassword(event: SubmitEvent) {
    event.preventDefault();
    fieldError = '';
    if (newPassword.length < MIN_PASSWORD) {
      fieldError = t('signIn.tooShort');
      return;
    }
    void run(async () => {
      try {
        await changeFirstPassword(password, newPassword);
        password = '';
        newPassword = '';
        enter(queryClient);
      } catch (err) {
        failure = reason(err, t('signIn.expired'));
      }
    });
  }

  function submitForgot(event: SubmitEvent) {
    event.preventDefault();
    if (!email.trim()) {
      fieldError = t('signIn.missingEmail');
      return;
    }
    fieldError = '';
    void run(async () => {
      try {
        await forgotPassword(email);
        info = t('signIn.forgotSent');
      } catch (err) {
        failure = reason(err, t('signIn.wrong'));
      }
    });
  }

  function withPasskey() {
    void run(async () => {
      try {
        done(await signInWithPasskey());
      } catch (err) {
        // Cancelled in the device's own dialog: nothing to say.
        if (err instanceof DOMException && err.name === 'NotAllowedError') return;
        failure = t('signIn.passkeyFailed', {
          message: err instanceof Error ? err.message : String(err)
        });
      }
    });
  }
</script>

<SignInFrame>
  {#if step.kind === 'password'}
    <h1>{t('signIn.title')}</h1>
    <form class="form" onsubmit={submitPassword} novalidate>
      <FormError message={failure} />
      {#if passkeyFirst}
        <Button variant="primary" full icon={Fingerprint} disabled={busy} onclick={withPasskey}>
          {t('signIn.passkey')}
        </Button>
        <p class="or"><span>{t('signIn.orPassword')}</span></p>
      {/if}
      <Input
        label={t('signIn.email')}
        type="email"
        autocomplete="username"
        inputmode="email"
        bind:value={email}
      />
      <Input
        label={t('signIn.password')}
        type="password"
        autocomplete="current-password"
        bind:value={password}
      />
      <Button type="submit" variant={passkeyFirst ? 'secondary' : 'primary'} full loading={busy}>
        {t('signIn.submit')}
      </Button>
      {#if options.data?.password_reset}
        <Button variant="ghost" size="sm" onclick={() => go({ kind: 'forgot' })}>
          {t('signIn.forgot')}
        </Button>
      {/if}
      {#if passkeys && !passkeyFirst}
        <p class="or"><span>{t('signIn.or')}</span></p>
        <Button full icon={Fingerprint} disabled={busy} onclick={withPasskey}>
          {t('signIn.passkey')}
        </Button>
      {/if}
    </form>
  {:else if step.kind === 'appCode' || step.kind === 'emailCode'}
    <h1>{t(step.kind === 'appCode' ? 'signIn.appCodeTitle' : 'signIn.emailCodeTitle')}</h1>
    <p class="text">
      {step.kind === 'appCode'
        ? t('signIn.appCodeText')
        : t('signIn.emailCodeText', { email: step.hint })}
    </p>
    <form class="form" onsubmit={submitCode} novalidate>
      <FormError message={failure} />
      {#if info}<p class="info" role="status">{info}</p>{/if}
      <Input
        label={t('signIn.code')}
        bind:value={code}
        bind:element={codeInput}
        autocomplete="one-time-code"
        inputmode={step.kind === 'emailCode' ? 'numeric' : 'text'}
        maxlength={step.kind === 'emailCode' ? 7 : 9}
      />
      <Button type="submit" variant="primary" full loading={busy}>{t('signIn.verify')}</Button>
      <div class="links">
        <Button variant="ghost" size="sm" onclick={() => go({ kind: 'password' })}>
          {t('signIn.back')}
        </Button>
        {#if step.kind === 'emailCode'}
          <Button variant="ghost" size="sm" disabled={busy} onclick={resend}>
            {t('signIn.resend')}
          </Button>
        {/if}
      </div>
    </form>
  {:else if step.kind === 'setup'}
    <h1>{t('signIn.setupTitle')}</h1>
    <p class="text">{t('signIn.setupText')}</p>
    <Button full onclick={() => go({ kind: 'password' })}>{t('signIn.back')}</Button>
  {:else if step.kind === 'newPassword'}
    <h1>{t('signIn.newPasswordTitle')}</h1>
    <p class="text">{t('signIn.newPasswordText')}</p>
    <form class="form" onsubmit={submitNewPassword} novalidate>
      <FormError message={failure} />
      <Input
        label={t('signIn.newPassword')}
        type="password"
        autocomplete="new-password"
        hint={t('signIn.passwordHint')}
        error={fieldError || undefined}
        bind:value={newPassword}
      />
      <Button type="submit" variant="primary" full loading={busy}>{t('signIn.saveAndGo')}</Button>
    </form>
  {:else}
    <h1>{t('signIn.forgotTitle')}</h1>
    <p class="text">{t('signIn.forgotText')}</p>
    <form class="form" onsubmit={submitForgot} novalidate>
      <FormError message={failure} />
      {#if info}<p class="info" role="status">{info}</p>{/if}
      <Input
        label={t('signIn.email')}
        type="email"
        autocomplete="username"
        inputmode="email"
        error={fieldError || undefined}
        bind:value={email}
      />
      <Button type="submit" variant="primary" full loading={busy}>{t('signIn.sendLink')}</Button>
      <Button variant="ghost" size="sm" onclick={() => go({ kind: 'password' })}>
        {t('signIn.back')}
      </Button>
    </form>
  {/if}

  {#snippet below()}
    {t('signIn.invitedOnly')}
  {/snippet}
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

  .or {
    display: flex;
    align-items: center;
    gap: var(--s3);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .or::before,
  .or::after {
    flex: 1;
    border-top: var(--hairline) solid var(--border);
    content: '';
  }

  .info {
    padding: var(--s3);
    border-radius: var(--radius-md);
    background: var(--ok-subtle);
    color: var(--ok);
    font-size: var(--t-sm);
  }

  .links {
    display: flex;
    justify-content: space-between;
    gap: var(--s2);
  }
</style>
