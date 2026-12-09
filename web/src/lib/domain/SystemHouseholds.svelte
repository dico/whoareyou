<!--
  Systemadministrasjon → Husstander: every household in the system, by name, with how many
  accounts and people it has. «Ny husstand» makes one with its first admin; the ⋯ menu gives
  an account there a new password, or deletes the household for good. Your own household
  cannot be deleted from here (the server says the same).
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import House from '@lucide/svelte/icons/house';
  import KeyRound from '@lucide/svelte/icons/key-round';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash from '@lucide/svelte/icons/trash-2';
  import type { SystemHousehold } from '#contracts';
  import { systemHouseholdsQuery } from '#lib/api/queries/system.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatMonthYear } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import List from '#lib/ui/List.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import Row from '#lib/ui/Row.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import SystemDeleteSheet from './SystemDeleteSheet.svelte';
  import SystemHouseholdSheet from './SystemHouseholdSheet.svelte';
  import SystemPasswordSheet from './SystemPasswordSheet.svelte';
  import { errorText } from './error-text.ts';

  const households = createQuery(() => systemHouseholdsQuery());
  const list = $derived(households.data?.tenants ?? []);

  let creating = $state(false);
  let chosen = $state<SystemHousehold | null>(null);
  let resetting = $state(false);
  let deleting = $state(false);

  function sub(h: SystemHousehold): string {
    return [
      h.user_count === 1
        ? t('system.households.accountsOne')
        : t('system.households.accounts', { n: h.user_count }),
      h.contact_count === 1
        ? t('system.households.peopleOne')
        : t('system.households.people', { n: h.contact_count }),
      t('system.households.since', { date: formatMonthYear(new Date(h.created_at)) })
    ].join(' · ');
  }

  function menuFor(h: SystemHousehold): MenuItem[] {
    const items: MenuItem[] = [
      {
        label: t('system.households.resetPassword'),
        icon: KeyRound,
        onselect: () => {
          chosen = h;
          resetting = true;
        }
      }
    ];
    if (!h.yours) {
      items.push(
        { separator: true },
        {
          label: t('system.households.delete'),
          icon: Trash,
          danger: true,
          onselect: () => {
            chosen = h;
            deleting = true;
          }
        }
      );
    }
    return items;
  }
</script>

<Card
  title={t('system.households.title')}
  icon={House}
  count={households.data ? list.length : undefined}
>
  {#snippet action()}
    <Button size="sm" variant="primary" icon={Plus} onclick={() => (creating = true)}>
      {t('system.households.add')}
    </Button>
  {/snippet}
  {#if households.data}
    {#if list.length}
      <List label={t('system.households.title')}>
        {#each list as h (h.uuid)}
          <Row title={h.name} sub={sub(h)}>
            {#snippet start()}<IconTile
                icon={House}
                tone={h.yours ? 'primary' : 'grey'}
              />{/snippet}
            {#snippet end()}
              <span class="end">
                {#if h.yours}
                  <span title={t('system.households.yoursHint')}>
                    <Tag tone="primary">{t('system.households.yours')}</Tag>
                  </span>
                {/if}
                <Menu items={menuFor(h)} label={t('system.households.more', { name: h.name })}>
                  {#snippet trigger(props)}
                    <IconButton
                      icon={Ellipsis}
                      label={t('system.households.more', { name: h.name })}
                      {...props}
                    />
                  {/snippet}
                </Menu>
              </span>
            {/snippet}
          </Row>
        {/each}
      </List>
    {:else}
      <EmptyState compact title={t('system.households.empty')} />
    {/if}
  {:else if households.isError}
    <EmptyState compact title={errorText(households.error)} />
  {:else}
    <div class="loading" aria-hidden="true"><Skeleton lines={4} /></div>
  {/if}
</Card>

<SystemHouseholdSheet bind:open={creating} />
<SystemPasswordSheet bind:open={resetting} household={chosen} />
<SystemDeleteSheet bind:open={deleting} household={chosen} />

<style>
  .end {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }

  .loading {
    padding: var(--s3) var(--card-pad);
  }
</style>
