<!--
  Kretser (admins): named sets of household members, offered as «who sees it» when writing a
  post. Make one, change its name and members, or delete it (its posts become «Bare meg» for
  the one who wrote them). The composer reads the same circles (['circles']).
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Plus from '@lucide/svelte/icons/plus';
  import UsersRound from '@lucide/svelte/icons/users-round';
  import type { Circle } from '#contracts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { circlesQuery, deleteCircle } from '#lib/api/queries/circles.ts';
  import CircleSheet from '#lib/domain/CircleSheet.svelte';
  import { v2Path } from '#lib/domain/nav.ts';
  import { allowed } from '#lib/domain/permissions.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import SettingRow from '#lib/ui/SettingRow.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  const me = createQuery(() => meQuery());
  // Admins, and whoever the household's roles let (lib/domain/permissions.ts)
  const admin = $derived(allowed(me.data?.permissions, 'circles.manage'));
  const circles = createQuery(() => ({ ...circlesQuery(), enabled: admin }));
  const remove = createMutation(() => deleteCircle);

  const back = $derived({ href: v2Path('/settings'), label: t('shell.nav.settings') });

  let sheetOpen = $state(false);
  let editing = $state<Circle | undefined>();

  function open(circle?: Circle) {
    editing = circle;
    sheetOpen = true;
  }

  /** «Kari, Ola · 3 innlegg» */
  function details(circle: Circle): string {
    const who = circle.members.length
      ? circle.members.map((m) => m.first_name).join(', ')
      : t('circles.noMembers');
    return `${who} · ${t('circles.postCount', { count: circle.post_count })}`;
  }

  async function removeCircle(circle: Circle) {
    const ok = await confirmDialog({
      title: t('circles.deleteTitle'),
      text: t('circles.deleteConfirm', { name: circle.name, count: circle.post_count }),
      confirmLabel: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { uuid: circle.uuid },
      { onSuccess: () => toast(t('circles.deleted'), { tone: 'ok' }) }
    );
  }
</script>

<PageHeader title={t('circles.title')} {back}>
  {#snippet actions()}
    {#if admin}
      <Button variant="primary" icon={Plus} onclick={() => open()}>{t('circles.create')}</Button>
    {/if}
  {/snippet}
</PageHeader>

<div class="cards">
  {#if me.data && !admin}
    <Card>
      <EmptyState
        icon={UsersRound}
        title={t('circles.adminOnly')}
        text={t('circles.adminOnlyText')}
      />
    </Card>
  {:else}
    <Card pad>
      <div class="intro">
        <p>{t('circles.desc')}</p>
        <div class="phone-create">
          <Button variant="primary" icon={Plus} onclick={() => open()}>
            {t('circles.create')}
          </Button>
        </div>
      </div>
    </Card>

    <Card title={t('circles.title')}>
      {#if circles.data}
        {#each circles.data.circles as circle (circle.uuid)}
          <SettingRow label={circle.name} hint={details(circle)} icon={UsersRound}>
            {#snippet control()}
              <Button size="sm" onclick={() => open(circle)}>{t('common.edit')}</Button>
              <Button size="sm" variant="danger" onclick={() => removeCircle(circle)}>
                {t('common.delete')}
              </Button>
            {/snippet}
          </SettingRow>
        {:else}
          <p class="none">{t('circles.empty')}</p>
        {/each}
      {:else if circles.isError}
        <EmptyState compact title={errorText(circles.error)} />
      {:else}
        <div class="loading" aria-hidden="true"><Skeleton lines={3} /></div>
      {/if}
    </Card>
  {/if}
</div>

{#if admin}
  <CircleSheet bind:open={sheetOpen} circle={editing} />
{/if}

<style>
  .cards {
    display: grid;
    gap: var(--s4);
  }

  .intro {
    display: grid;
    gap: var(--s3);
    color: var(--text-2);
  }

  .phone-create {
    display: none;
  }

  .none {
    padding: var(--s2) var(--card-pad) var(--s3);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .loading {
    padding: var(--s3) var(--card-pad);
  }

  @media (width <= 767px) {
    .phone-create {
      display: block;
    }
  }
</style>
