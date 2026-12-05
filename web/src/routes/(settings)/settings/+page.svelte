<!--
  Innstillinger: the sections with a line about each, family administration (still in v1) for
  admins, and «Logg ut».
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import LogOut from '@lucide/svelte/icons/log-out';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { queryClient } from '#lib/api/query-client.ts';
  import { signOut } from '#lib/api/session.svelte.ts';
  import { v2Path } from '#lib/domain/nav.ts';
  import { isAdmin, sectionsFor } from '#lib/domain/settings.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import List from '#lib/ui/List.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Row from '#lib/ui/Row.svelte';

  const me = createQuery(() => meQuery());
  const sections = $derived(sectionsFor(me.data?.user));
  let leaving = $state(false);

  async function logOut() {
    leaving = true;
    await signOut(queryClient);
  }
</script>

<PageHeader title={t('shell.nav.settings')} />

<div class="hub">
  <Card>
    <List label={t('account.sections.label')}>
      {#each sections as section (section.path)}
        <Row title={t(section.label)} sub={t(section.desc)} href={v2Path(section.path)}>
          {#snippet start()}<span class="tile"><section.icon /></span>{/snippet}
          {#snippet end()}<ChevronRight />{/snippet}
        </Row>
      {/each}
    </List>
  </Card>

  {#if isAdmin(me.data?.user)}
    <Card>
      <List label={t('account.sections.admin')}>
        <Row
          title={t('account.sections.admin')}
          sub={t('account.sections.adminDesc')}
          href="/settings"
        >
          {#snippet start()}<span class="tile"><ExternalLink /></span>{/snippet}
        </Row>
      </List>
    </Card>
  {/if}

  <div class="out">
    <Button icon={LogOut} loading={leaving} onclick={logOut}>{t('nav.logout')}</Button>
  </div>
</div>

<style>
  .hub {
    display: grid;
    gap: var(--s4);
  }

  .tile {
    display: grid;
    place-items: center;
    width: var(--control-h);
    height: var(--control-h);
    border-radius: var(--radius-md);
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .out {
    display: flex;
    justify-content: center;
  }
</style>
