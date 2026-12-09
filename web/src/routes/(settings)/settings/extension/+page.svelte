<!--
  Chrome-utvidelse: how to install the extension («Legg til i WhoareYou», extension/) without
  the Chrome Web Store, for anyone in the family: download the zip the server offers (made
  from extension/ with the deployed app), unzip it to a folder that stays, load it in
  chrome://extensions, pin it; how to use it; and how to update it. When the extension runs in
  this browser (bridge.js marks the page with its version), the page says whether it is up to
  date, and an older one gets the notice «Det finnes en ny versjon» with a link to the update
  steps (#oppdatere). The app says that once elsewhere too (ExtensionNotice in the layout).
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import CircleCheck from '@lucide/svelte/icons/circle-check';
  import Copy from '@lucide/svelte/icons/copy';
  import Download from '@lucide/svelte/icons/download';
  import { installedExtension } from '#lib/api/extension.ts';
  import { EXTENSION_DOWNLOAD, extensionInfoQuery } from '#lib/api/queries/extension.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { isOutdated, markNoticeShown } from '#lib/domain/extension-version.ts';
  import { v2Path } from '#lib/domain/nav.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { copyText } from '#lib/ui/clipboard.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  const ADDRESS = 'chrome://extensions';

  const info = createQuery(() => extensionInfoQuery());
  const installed = $derived(installedExtension.version);
  const offered = $derived(info.data?.version ?? null);
  const outdated = $derived(isOutdated(installed, offered));

  // Seen here, so the app does not say it again elsewhere for this version.
  $effect(() => {
    if (outdated && offered) markNoticeShown(offered);
  });

  const back = $derived({ href: v2Path('/settings'), label: t('shell.nav.settings') });

  async function copyAddress() {
    const done = await copyText(ADDRESS);
    toast(done ? t('extension.copied') : t('extension.copyFailed'), {
      tone: done ? 'ok' : 'bad'
    });
  }
</script>

{#snippet download(label: string, primary: boolean)}
  <div class="download">
    {#if info.isError}
      <p class="bad" role="alert">
        {t('extension.unavailable', { reason: errorText(info.error) })}
      </p>
    {:else}
      <!-- A file, not a page in the app: the browser fetches it (data-sveltekit-reload) -->
      <Button
        variant={primary ? 'primary' : 'secondary'}
        icon={Download}
        href={EXTENSION_DOWNLOAD}
        data-sveltekit-reload
        disabled={!offered}
      >
        {label}
      </Button>
      {#if offered}<span class="file">{t('extension.file', { version: offered })}</span>{/if}
    {/if}
  </div>
{/snippet}

<PageHeader title={t('extension.title')} {back} />

<div class="cards">
  {#if outdated && installed && offered}
    <Card tone="accent" pad>
      <div class="notice" role="status">
        <p class="notice-title">{t('extension.newVersion')}</p>
        <p>{t('extension.newVersionText', { installed, offered })}</p>
        <div class="row">
          <Button
            size="sm"
            variant="primary"
            icon={Download}
            href={EXTENSION_DOWNLOAD}
            data-sveltekit-reload
          >
            {t('extension.downloadNew')}
          </Button>
          <Button size="sm" href="#oppdatere">{t('extension.howToUpdate')}</Button>
        </div>
      </div>
    </Card>
  {:else if installed}
    <Card pad>
      <p class="ok">
        <CircleCheck aria-hidden="true" />{t('extension.installed', { version: installed })}
      </p>
    </Card>
  {:else}
    <Card pad>
      <p class="intro">{t('extension.intro')}</p>
    </Card>
  {/if}

  <section id="installere" class="anchor">
    <Card title={t('extension.installTitle')}>
      <ol class="steps">
        <li>
          <p>{t('extension.install.download')}</p>
          {@render download(t('extension.download'), !installed)}
        </li>
        <li>
          <p>{t('extension.install.unzip')}</p>
          <p class="hint">{t('extension.install.unzipMac')}</p>
        </li>
        <li>
          <p>{t('extension.install.open')}</p>
          <div class="address">
            <code>{ADDRESS}</code>
            <IconButton
              icon={Copy}
              label={t('extension.copyAddress')}
              size="sm"
              onclick={copyAddress}
            />
          </div>
        </li>
        <li><p>{t('extension.install.developer')}</p></li>
        <li><p>{t('extension.install.load')}</p></li>
        <li><p>{t('extension.install.pin')}</p></li>
      </ol>
    </Card>
  </section>

  <Card title={t('extension.useTitle')}>
    <ul class="uses">
      <li>{t('extension.use.product')}</li>
      <li>{t('extension.use.paste')}</li>
      <li class="soon">{t('extension.use.profiles')}</li>
    </ul>
  </Card>

  <section id="oppdatere" class="anchor">
    <Card title={t('extension.updateTitle')}>
      <p class="lead">{t('extension.updateIntro')}</p>
      <ol class="steps">
        <li>
          <p>{t('extension.update.download')}</p>
          {@render download(t('extension.downloadNew'), outdated)}
        </li>
        <li><p>{t('extension.update.unzip')}</p></li>
        <li><p>{t('extension.update.reload')}</p></li>
        <li><p>{t('extension.update.enable')}</p></li>
      </ol>
    </Card>
  </section>
</div>

<style>
  .cards {
    display: grid;
    gap: var(--s4);
  }

  /* Below the app's top bar when the page scrolls to #oppdatere. */
  .anchor {
    scroll-margin-top: var(--s16);
  }

  .intro {
    color: var(--text-2);
  }

  .ok {
    display: flex;
    align-items: center;
    gap: var(--s2);
    color: var(--ok);
    font-weight: 550;
  }

  .ok :global(svg) {
    flex: none;
    width: var(--icon);
    height: var(--icon);
  }

  .notice {
    display: grid;
    gap: var(--s2);
  }

  .notice-title {
    font-size: var(--t-md);
    font-weight: 650;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin-top: var(--s1);
  }

  .lead {
    padding: 0 var(--card-pad) var(--s2);
    color: var(--text-2);
  }

  .steps {
    display: grid;
    gap: var(--s4);
    margin: 0;
    padding: var(--s2) var(--card-pad) var(--s4);
    list-style: none;
    counter-reset: step;
  }

  .steps > li {
    display: grid;
    position: relative;
    gap: var(--s2);
    padding-left: var(--s10);
    counter-increment: step;
  }

  .steps > li::before {
    display: grid;
    position: absolute;
    top: 0;
    left: 0;
    width: var(--s6);
    height: var(--s6);
    place-items: center;
    border-radius: var(--radius-full);
    background: var(--primary-subtle);
    color: var(--primary);
    font-size: var(--t-sm);
    font-weight: 650;
    content: counter(step);
  }

  .hint,
  .file {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .download {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2) var(--s3);
  }

  .bad {
    color: var(--bad);
  }

  .address {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }

  code {
    padding: var(--s1) var(--s3);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    font-size: var(--t-sm);
    font-weight: 600;
    user-select: all;
  }

  .uses {
    display: grid;
    gap: var(--s3);
    margin: 0;
    padding: var(--s2) var(--card-pad) var(--s4) calc(var(--card-pad) + var(--s5));
  }

  .soon {
    color: var(--text-2);
  }
</style>
