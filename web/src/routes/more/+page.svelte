<!-- "Mer" on the phone: the menu items that are not in the bottom bar, settings and appearance. -->
<script lang="ts">
  import { resolve } from '$app/paths';
  import Bell from '@lucide/svelte/icons/bell';
  import Settings from '@lucide/svelte/icons/settings';
  import Palette from '@lucide/svelte/icons/palette';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import {
    inBottomBar,
    NAV,
    NOTIFICATIONS_PATH,
    SETTINGS_PATH,
    STYLE_GUIDE_PATH,
    v2Path
  } from '#lib/domain/nav.ts';
  import V1Link from '#lib/domain/V1Link.svelte';
  import ConnectionStatus from '#lib/domain/ConnectionStatus.svelte';
  import List from '#lib/ui/List.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import { setTheme, theme, type Theme } from '#lib/ui/theme.svelte.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  // What the bottom bar does not have today (Minner in November and December).
  const today = new Date();
  const items = NAV.filter((item) => !inBottomBar(item, today));

  const themes: { value: Theme; label: string }[] = $derived([
    { value: 'light', label: t('ui.theme.light') },
    { value: 'dark', label: t('ui.theme.dark') },
    { value: 'auto', label: t('ui.theme.auto') }
  ]);
</script>

<div class="more">
  <List inset label={t('shell.nav.more')}>
    {#each items as item (item.path)}
      <Row title={t(item.label)} href={v2Path(item.path)}>
        {#snippet start()}<item.icon />{/snippet}
        {#snippet end()}<ChevronRight />{/snippet}
      </Row>
    {/each}
  </List>

  <List inset label={t('shell.nav.settings')}>
    <Row title={t('shell.nav.notifications')} href={v2Path(NOTIFICATIONS_PATH)}>
      {#snippet start()}<Bell />{/snippet}
      {#snippet end()}<ChevronRight />{/snippet}
    </Row>
    <Row title={t('shell.nav.settings')} href={v2Path(SETTINGS_PATH)}>
      {#snippet start()}<Settings />{/snippet}
      {#snippet end()}<ChevronRight />{/snippet}
    </Row>
    <Row title={t('ui.theme.label')}>
      {#snippet start()}<Palette />{/snippet}
      {#snippet end()}
        <Segmented
          options={themes}
          value={theme.choice}
          label={t('ui.theme.label')}
          size="sm"
          onchange={setTheme}
        />
      {/snippet}
    </Row>
  </List>

  <div class="links">
    <V1Link path="/" />
    <a class="guide" href={resolve(STYLE_GUIDE_PATH)}>Stilguide</a>
  </div>

  <ConnectionStatus />
</div>

<style>
  .more {
    display: grid;
    gap: var(--s4);
  }

  .links {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
  }

  .guide {
    padding: var(--s2) var(--s3);
    color: var(--text-3);
    font-size: var(--t-sm);
  }
</style>
