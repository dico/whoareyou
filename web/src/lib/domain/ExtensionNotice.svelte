<!--
  Says once, as a toast, that there is a new version of the Chrome extension, when the one
  running in this browser is older than the one WhoareYou offers; «Se hvordan» opens the
  update steps (Innstillinger → Chrome-utvidelse, #oppdatere). Once per new version
  (lib/domain/extension-version.ts), and only where the extension is installed: nobody else
  hears about it, and the server is not asked. In the layout, for the signed-in app.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { createQuery } from '@tanstack/svelte-query';
  import { installedExtension } from '#lib/api/extension.ts';
  import { extensionInfoQuery } from '#lib/api/queries/extension.ts';
  import { isOutdated, markNoticeShown, noticeShown } from '#lib/domain/extension-version.ts';
  import { v2Path } from '#lib/domain/nav.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import { toast } from '#lib/ui/toast.svelte.ts';

  const GUIDE = '/settings/extension';

  let { path }: { path: string } = $props();

  const installed = $derived(installedExtension.version);
  const info = createQuery(() => ({ ...extensionInfoQuery(), enabled: installed !== null }));

  $effect(() => {
    const offered = info.data?.version;
    // The guide shows the notice itself (and remembers it).
    if (!offered || path === GUIDE || !isOutdated(installed, offered) || noticeShown(offered)) {
      return;
    }
    markNoticeShown(offered);
    toast(t('extension.newVersion'), {
      duration: 15_000,
      action: {
        label: t('extension.seeHow'),
        // eslint-disable-next-line svelte/no-navigation-without-resolve -- v2Path resolves the path
        run: () => void goto(`${v2Path(GUIDE)}#oppdatere`)
      }
    });
  });
</script>
