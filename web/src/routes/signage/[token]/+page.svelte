<!--
  Infoskjerm: the TV screen, opened from its secret link without a login and outside the
  app's frame (the root layout leaves it bare: nav.ts isPublicPath). A slideshow or a feed of cards, as the screen
  is set up in Innstillinger → Infoskjerm, and as v1 showed it (frontend/js/signage.js).
  Fetches again after a round and starts over with what came; keeps what it shows when the
  network fails, and stops showing it when the screen is turned off, deleted or gets a new
  link.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import type { SignageFeed } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { loadSignageFeed } from '#lib/api/queries/signage.ts';
  import SignageCards from '#lib/domain/SignageCards.svelte';
  import SignageSlideshow from '#lib/domain/SignageSlideshow.svelte';
  import { nothingToShow, reloadMs } from '#lib/domain/signage.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  const token = $derived(page.params.token ?? '');
  let feed = $state.raw<SignageFeed | null>(null);
  /** Counts the answers shown, so the slideshow or the cards start over with each. */
  let round = $state(0);
  let failure = $state('');
  let hint = $state(false);
  const nothing = $derived(feed ? nothingToShow(feed) : null);

  onMount(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let hintTimer: ReturnType<typeof setTimeout> | undefined;
    let offered = false;

    // «Fullskjerm» in the corner for 15 seconds, once there is something to show
    function offerFullscreen() {
      if (offered || !document.fullscreenEnabled) return;
      offered = true;
      hint = true;
      hintTimer = setTimeout(() => (hint = false), 15_000);
    }

    async function load() {
      try {
        const fresh = await loadSignageFeed(token, abort.signal);
        // An answer without posts keeps what is on the screen
        if (!feed || fresh.posts.length) {
          feed = fresh;
          round += 1;
        }
        failure = '';
        if (fresh.posts.length) offerFullscreen();
      } catch (error) {
        if (abort.signal.aborted) return;
        if (error instanceof ApiError && error.status === 404) {
          feed = null;
          failure = t('signage.gone');
        } else if (!feed) {
          failure = t('ui.failed', { reason: errorText(error) });
        }
      }
      timer = setTimeout(() => void load(), reloadMs(feed));
    }
    void load();

    return () => {
      abort.abort();
      clearTimeout(timer);
      clearTimeout(hintTimer);
    };
  });

  function fullscreen() {
    hint = false;
    void document.documentElement.requestFullscreen().catch(() => {});
  }
</script>

<svelte:head>
  <title>{t('signage.settingsCardLabel')} · WhoareYou</title>
  <!-- The address is the secret: no search engines, and not sent along anywhere -->
  <meta name="robots" content="noindex, nofollow" />
  <meta name="referrer" content="no-referrer" />
</svelte:head>

<div class="screen">
  {#if feed && !nothing}
    {#key round}
      {#if feed.config.display_mode === 'feed'}
        <SignageCards {feed} {token} />
      {:else}
        <SignageSlideshow {feed} {token} />
      {/if}
    {/key}
  {:else if nothing}
    <p class="message">{t(`signage.${nothing}`)}</p>
  {:else if failure}
    <p class="message failure" role="alert">{failure}</p>
  {:else}
    <p class="message">{t('ui.loading')}</p>
  {/if}
  {#if hint}
    <button type="button" class="fullscreen" onclick={fullscreen}>{t('signage.fullscreen')}</button>
  {/if}
</div>

<style>
  .screen {
    position: fixed;
    inset: 0;
    overflow: hidden;
    background: var(--screen-bg);
    color: var(--screen-text);
  }

  .message {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    margin: 0;
    color: var(--screen-quiet);
    font-size: 2.5vmin;
  }

  .failure {
    color: var(--screen-error);
  }

  .fullscreen {
    position: fixed;
    top: 1.5vmin;
    right: 1.5vmin;
    z-index: 100;
    padding: 0.8vmin 1.5vmin;
    border: 0;
    border-radius: 0.8vmin;
    background: var(--screen-button);
    color: var(--screen-text);
    font-size: 1.8vmin;
    cursor: pointer;
    opacity: 0.8;
    transition: opacity 0.3s;
  }

  .fullscreen:hover {
    opacity: 1;
  }
</style>
