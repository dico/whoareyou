<!--
  Innstillinger: the sections as tiles (two columns, one on a phone), family administration
  (still in v1) for admins, and «Hurtiginnstillinger» with language and theme. «Logg ut» is
  on Profil.
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import AppearanceSettings from '#lib/domain/AppearanceSettings.svelte';
  import { v2Path } from '#lib/domain/nav.ts';
  import { ADMIN_SECTION, sectionsFor, showsAdministration } from '#lib/domain/settings.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Card from '#lib/ui/Card.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Tile from '#lib/ui/Tile.svelte';

  const me = createQuery(() => meQuery());
  const sections = $derived(sectionsFor(me.data?.user, me.data?.permissions));
</script>

<PageHeader title={t('shell.nav.settings')} />

<div class="hub">
  <nav aria-label={t('account.sections.label')}>
    <ul class="tiles">
      {#each sections as section (section.path)}
        <li>
          <Tile
            href={v2Path(section.path)}
            icon={section.icon}
            tone={section.tone}
            title={t(section.label)}
            sub={t(section.desc)}
          />
        </li>
      {/each}
      {#if showsAdministration(me.data?.user)}
        <li>
          <Tile
            href={ADMIN_SECTION.href}
            icon={ADMIN_SECTION.icon}
            tone={ADMIN_SECTION.tone}
            title={t(ADMIN_SECTION.label)}
            sub={t(ADMIN_SECTION.desc)}
            external
          />
        </li>
      {/if}
    </ul>
  </nav>

  <section class="quick" aria-labelledby="quick-title">
    <h2 id="quick-title">{t('account.sections.quick')}</h2>
    <Card>
      <AppearanceSettings />
    </Card>
  </section>
</div>

<style>
  .hub {
    display: grid;
    gap: var(--s8);
  }

  .tiles {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--s4);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .tiles > li {
    display: grid;
  }

  .quick {
    display: grid;
    gap: var(--s3);
  }

  h2 {
    font-size: var(--t-lg);
    font-weight: 650;
  }

  @media (width <= 767px) {
    .hub {
      gap: var(--s6);
    }

    .tiles {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--s3);
    }
  }
</style>
