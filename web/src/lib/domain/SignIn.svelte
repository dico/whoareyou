<!--
  v2's sign-in screen, shown instead of any page while nobody is signed in (and at /login).
  E-mail and password, or a passkey (first, when this browser has used one); then a code from
  the authenticator app or by e-mail when the server asks for it. There is no «Registrer
  deg»: only the household's members sign in, and an invitation is the only way in. When the
  first password came by e-mail, a new one is chosen before going on.
  After a password (with or without a code), a device that can unlock with a face, a finger or
  a PIN and has no passkey for the user here is offered one: «Lag passnøkkel» or «Ikke nå»
  (30 days, lib/domain/passkey-offer.ts). The password keeps working either way.
-->
<script lang="ts">
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import ArrowRight from '@lucide/svelte/icons/arrow-right';
  import Eye from '@lucide/svelte/icons/eye';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import Fingerprint from '@lucide/svelte/icons/fingerprint';
  import Lock from '@lucide/svelte/icons/lock';
  import Mail from '@lucide/svelte/icons/mail';
  import type { PasskeyRegistrationOptions, SignedIn } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import {
    addPasskey,
    anyPasskeyHere,
    hasBuiltInUnlock,
    passkeyHere,
    passkeyOfferState,
    passkeyOptions,
    passkeysSupported,
    rememberPasskeyHere,
    signInWithPasskey,
    snoozePasskeyOffer
  } from '#lib/api/passkey.ts';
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
  import { offerSnoozed, passkeyName, snoozeUntil } from './passkey-offer.ts';
  import { afterPassword, cleanCode, isSignedIn, MIN_PASSWORD, type Step } from './signin.ts';
  import SignInFrame from './SignInFrame.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Input from '#lib/ui/Input.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { errorText } from './error-text.ts';

  const queryClient = useQueryClient();
  const options = createQuery(() => signInOptionsQuery());

  const passkeys = passkeysSupported();
  const passkeyFirst = passkeys && anyPasskeyHere();

  let step = $state<Step>({ kind: 'password' });
  let email = $state('');
  let password = $state('');
  let code = $state('');
  let newPassword = $state('');
  let showPassword = $state(false);
  let busy = $state(false);
  let failure = $state('');
  let info = $state('');
  let fieldError = $state('');
  let codeInput = $state<HTMLInputElement>();
  // The options for the offered passkey, fetched when the offer shows (passkeyOptions). Raw:
  // a password manager copies them with postMessage, which cannot copy a $state proxy.
  let offerOptions = $state.raw<{ options: PasskeyRegistrationOptions; at: number } | null>(null);
  // The server keeps the challenge for five minutes; older options are fetched again.
  const OPTIONS_FRESH_MS = 4 * 60 * 1000;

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
    return t('signIn.failed', { reason: errorText(err) });
  }

  /**
   * Signed in: keep the login, and go in, unless a new password comes first or, after a
   * password, the device is offered a passkey.
   */
  async function done(result: SignedIn, withPassword: boolean) {
    keep(result);
    if (result.must_change_password && password) {
      go({ kind: 'newPassword' });
      return;
    }
    password = '';
    if (withPassword && (await offerPasskey(result.user.uuid))) {
      go({ kind: 'passkeyOffer', userUuid: result.user.uuid });
      offerOptions = null;
      passkeyOptions().then(
        (options) => (offerOptions = { options, at: Date.now() }),
        () => {} // fetched again on the tap
      );
      return;
    }
    enter(queryClient);
  }

  /** No passkey for the user known here, no «Ikke nå» waiting, and a built-in unlock. */
  async function offerPasskey(userUuid: string): Promise<boolean> {
    if (!passkeys || passkeyHere(userUuid)) return false;
    if (offerSnoozed(passkeyOfferState(userUuid), new Date())) return false;
    return hasBuiltInUnlock();
  }

  function createPasskey() {
    if (step.kind !== 'passkeyOffer') return;
    const { userUuid } = step;
    const fresh = offerOptions && Date.now() - offerOptions.at < OPTIONS_FRESH_MS;
    const ready = fresh ? offerOptions?.options : undefined;
    void run(async () => {
      try {
        await addPasskey(
          userUuid,
          passkeyName(navigator.userAgent, navigator.maxTouchPoints),
          ready
        );
        toast(t('signIn.passkeyOffer.done'), { tone: 'ok' });
        enter(queryClient);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'NotAllowedError') {
          info = t('signIn.passkeyOffer.cancelled');
        } else if (err instanceof DOMException && err.name === 'InvalidStateError') {
          // The device already holds one for the user (the server's excludeCredentials).
          rememberPasskeyHere(userUuid);
          toast(t('signIn.passkeyOffer.exists'));
          enter(queryClient);
        } else {
          // The browser's or password manager's own words are for us, not the reader.
          console.warn('Passkey not made', err);
          failure = t('signIn.passkeyOffer.failed');
        }
      }
    });
  }

  function notNow() {
    if (step.kind === 'passkeyOffer') snoozePasskeyOffer(step.userUuid, snoozeUntil(new Date()));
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
        if (isSignedIn(next)) await done(next, true);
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
        await done(
          await (kind === 'appCode' ? verifyAppCode : verifyEmailCode)(challenge, typed),
          true
        );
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
        await done(await signInWithPasskey(), false);
      } catch (err) {
        // Cancelled in the device's own dialog: nothing to say.
        if (err instanceof DOMException && err.name === 'NotAllowedError') return;
        console.warn('Passkey sign-in failed', err);
        failure = t('signIn.passkeyFailed');
      }
    });
  }
</script>

{#snippet forgotLink()}
  <button type="button" class="link" onclick={() => go({ kind: 'forgot' })}>
    {t('signIn.forgot')}
  </button>
{/snippet}

{#snippet eye()}
  <IconButton
    size="sm"
    icon={showPassword ? EyeOff : Eye}
    label={t(showPassword ? 'signIn.hidePassword' : 'signIn.showPassword')}
    aria-pressed={showPassword}
    onclick={() => (showPassword = !showPassword)}
  />
{/snippet}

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
        icon={Mail}
        bind:value={email}
      />
      <Input
        label={t('signIn.password')}
        type={showPassword ? 'text' : 'password'}
        autocomplete="current-password"
        icon={Lock}
        action={options.data?.password_reset ? forgotLink : undefined}
        end={eye}
        bind:value={password}
      />
      <Button
        type="submit"
        variant={passkeyFirst ? 'secondary' : 'primary'}
        full
        iconEnd={ArrowRight}
        loading={busy}
      >
        {t('signIn.submit')}
      </Button>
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
  {:else if step.kind === 'passkeyOffer'}
    <h1>{t('signIn.passkeyOffer.title')}</h1>
    <p class="text">{t('signIn.passkeyOffer.text')}</p>
    <div class="form">
      <FormError message={failure} />
      {#if info}<p class="note" role="status">{info}</p>{/if}
      <Button variant="primary" full icon={Fingerprint} loading={busy} onclick={createPasskey}>
        {t('signIn.passkeyOffer.create')}
      </Button>
      <Button full disabled={busy} onclick={notNow}>{t('signIn.passkeyOffer.notNow')}</Button>
    </div>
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
</SignInFrame>

<style>
  .text {
    color: var(--text-2);
  }

  .link {
    color: var(--primary);
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .link:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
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

  .note {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .links {
    display: flex;
    justify-content: space-between;
    gap: var(--s2);
  }
</style>
