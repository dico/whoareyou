<!--
  /portal/login: a guest signs in with the e-mail and password the family set
  (Innstillinger → Familieportal). A browser that still has a portal login goes straight on to
  /portal. Guests with a share link never see this page unless the link has stopped working.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { ApiError } from '#lib/api/client.ts';
  import { hasPortalLogin, portalLogIn } from '#lib/api/portal.ts';
  import SignInFrame from '#lib/domain/SignInFrame.svelte';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';

  let email = $state('');
  let password = $state('');
  let failure = $state('');
  let busy = $state(false);

  const toFeed = () => goto(resolve('/portal'), { replaceState: true });

  onMount(() => {
    hasPortalLogin().then(
      (yes) => {
        if (yes) void toFeed();
      },
      () => {
        // Offline or a server error: the form is there to try with.
      }
    );
  });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    if (!email.trim() || !password) {
      failure = t('portal.login.missing');
      return;
    }
    busy = true;
    try {
      await portalLogIn({ email, password });
      await toFeed();
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      if (status === 400 || status === 401) failure = t('portal.login.wrong');
      else if (status === 403 || status === 404) failure = t('portal.login.off');
      else if (status === 429) failure = t('portal.login.tooMany');
      else failure = t('portal.login.failed', { reason: errorText(err) });
    } finally {
      busy = false;
    }
  }
</script>

<SignInFrame pitch={t('portal.pitch')}>
  <h1>{t('portal.login.title')}</h1>
  <p class="text">{t('portal.login.text')}</p>
  <form class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    <Input
      label={t('portal.login.email')}
      type="email"
      autocomplete="username"
      bind:value={email}
    />
    <Input
      label={t('portal.login.password')}
      type="password"
      autocomplete="current-password"
      bind:value={password}
    />
    <Button type="submit" variant="primary" full loading={busy}>
      {t('portal.login.submit')}
    </Button>
  </form>
  <p class="hint">{t('portal.login.linkHint')}</p>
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

  .hint {
    color: var(--text-3);
    font-size: var(--t-sm);
  }
</style>
