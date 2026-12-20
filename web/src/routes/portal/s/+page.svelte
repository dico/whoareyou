<!--
  /portal/s#<token>: a share link from the family (Innstillinger → Familieportal). The token is
  after # so it never reaches a server log; it is taken out of the address at once (and so out
  of the history), sent to the server in a POST body, and the guest goes on to /portal. A link
  that is wrong, expired or turned off says what to do instead.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { goto, replaceState } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { ApiError } from '#lib/api/client.ts';
  import { portalOpenLink } from '#lib/api/portal.ts';
  import { tokenFromHash } from '#lib/domain/household.ts';
  import SignInFrame from '#lib/domain/SignInFrame.svelte';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';

  let failure = $state<string | null>(null);
  /** The link itself is wrong or used up (not a portal turned off or a network fault). */
  let invalid = $state(false);

  onMount(() => {
    const token = tokenFromHash(location.hash);
    void replaceState(resolve('/portal/s'), page.state);
    if (!token) {
      invalid = true;
      failure = t('portal.link.invalidText');
      return;
    }
    portalOpenLink({ token }).then(
      () => goto(resolve('/portal'), { replaceState: true }),
      (err: unknown) => {
        const status = err instanceof ApiError ? err.status : 0;
        invalid = status === 400 || status === 401;
        if (invalid) failure = t('portal.link.invalidText');
        else if (status === 403 || status === 404) failure = t('portal.login.off');
        else if (status === 429) failure = t('portal.login.tooMany');
        else failure = t('portal.link.failed', { reason: errorText(err) });
      }
    );
  });
</script>

<SignInFrame pitch={t('portal.pitch')}>
  {#if failure === null}
    <h1>{t('portal.login.title')}</h1>
    <p class="text" role="status">{t('portal.link.opening')}</p>
  {:else}
    <h1>{invalid ? t('portal.linkInvalid') : t('portal.login.title')}</h1>
    <p class="text" role="alert">{failure}</p>
    <Button variant="primary" full href={resolve('/portal/login')}>
      {t('portal.link.toLogin')}
    </Button>
  {/if}
</SignInFrame>

<style>
  h1 {
    font-size: var(--t-2xl);
  }

  .text {
    color: var(--text-2);
  }
</style>
