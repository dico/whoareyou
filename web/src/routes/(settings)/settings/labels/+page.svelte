<!--
  Merkelapper (admins): the labels with how many people have each, and one label at a time
  (?label=id) with its people. Add someone, take someone off, move or copy people to another
  label (what v1 did with two lists side by side), make the label into a group, rename,
  recolour or delete it. People are never deleted with a label.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import Table2 from '@lucide/svelte/icons/table-2';
  import Tags from '@lucide/svelte/icons/tags';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import UsersRound from '@lucide/svelte/icons/users-round';
  import X from '@lucide/svelte/icons/x';
  import type { Label, LabelPerson } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import {
    addToLabel,
    deleteLabel,
    labelPeopleQuery,
    labelsQuery,
    removeFromLabel
  } from '#lib/api/queries/labels.ts';
  import LabelGroupSheet from '#lib/domain/LabelGroupSheet.svelte';
  import { peopleCount } from '#lib/domain/labels.ts';
  import LabelSheet from '#lib/domain/LabelSheet.svelte';
  import LabelTransferSheet from '#lib/domain/LabelTransferSheet.svelte';
  import { v2Path } from '#lib/domain/nav.ts';
  import { overviewHref } from '#lib/domain/overview.ts';
  import { fullName, type Picked } from '#lib/domain/people.ts';
  import PersonPicker from '#lib/domain/PersonPicker.svelte';
  import { allowed } from '#lib/domain/permissions.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import List from '#lib/ui/List.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  const me = createQuery(() => meQuery());
  // Admins, and whoever the household's roles let (lib/domain/permissions.ts)
  const admin = $derived(allowed(me.data?.permissions, 'labels.manage'));
  const labels = createQuery(() => ({ ...labelsQuery(), enabled: admin }));
  const all: Label[] = $derived(labels.data?.labels ?? []);

  // One label at a time, in the URL
  const listHref = v2Path('/settings/labels');
  const hrefFor = (id: number) => `${listHref}?label=${id}`;
  const chosenId = $derived(Number(page.url.searchParams.get('label')) || null);
  const chosen = $derived(all.find((l) => l.id === chosenId) ?? null);
  const people = createQuery(() => ({
    ...labelPeopleQuery(chosenId ?? 0),
    enabled: admin && chosenId !== null
  }));
  const members: LabelPerson[] = $derived(people.data?.contacts ?? []);
  const directory = createQuery(() => ({ ...directoryQuery(), enabled: chosenId !== null }));

  const back = $derived(
    chosen
      ? { href: listHref, label: t('labels.title') }
      : { href: v2Path('/settings'), label: t('shell.nav.settings') }
  );

  const add = createMutation(() => addToLabel);
  const takeOff = createMutation(() => removeFromLabel);
  const remove = createMutation(() => deleteLabel);

  let sheetOpen = $state(false);
  let editing = $state(false);
  let transferOpen = $state(false);
  let groupOpen = $state(false);

  function create() {
    editing = false;
    sheetOpen = true;
  }

  function edit() {
    editing = true;
    sheetOpen = true;
  }

  // Someone picked: they get the label at once, and the picker is ready for the next.
  let picked = $state<Picked | null>(null);
  $effect(() => {
    if (!picked || !('person' in picked) || chosenId === null) return;
    add.mutate({ id: chosenId, contact: picked.person.uuid });
    picked = null;
  });

  function takeOffLabel(person: LabelPerson) {
    if (chosenId === null) return;
    takeOff.mutate({ id: chosenId, contacts: [person.uuid] });
  }

  async function removeLabel(label: Label) {
    const ok = await confirmDialog({
      title: t('labels.deleteTitle'),
      text: t('labels.deleteConfirm', { name: label.name }),
      confirmLabel: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { id: label.id },
      {
        onSuccess: () => {
          toast(t('labels.deleted'), { tone: 'ok' });
          // eslint-disable-next-line svelte/no-navigation-without-resolve -- v2Path resolves it
          void goto(listHref, { replaceState: true });
        }
      }
    );
  }

  const menu: MenuItem[] = $derived(
    chosen
      ? [
          {
            label: t('people.table.showAsTable'),
            icon: Table2,
            href: overviewHref([{ type: 'label', id: chosen.id }])
          },
          {
            label: t('labels.transfer'),
            icon: ArrowLeftRight,
            disabled: all.length < 2 || members.length === 0,
            onselect: () => (transferOpen = true)
          },
          {
            label: t('groups.importFromLabel'),
            icon: UsersRound,
            onselect: () => (groupOpen = true)
          },
          { separator: true },
          {
            label: t('common.delete'),
            icon: Trash2,
            danger: true,
            onselect: () => void removeLabel(chosen)
          }
        ]
      : []
  );
</script>

{#snippet tools()}
  <Button icon={Pencil} onclick={edit}>{t('common.edit')}</Button>
  <Menu items={menu} label={t('ui.moreActions')}>
    {#snippet trigger(props)}
      <IconButton icon={Ellipsis} label={t('ui.moreActions')} {...props} />
    {/snippet}
  </Menu>
{/snippet}

{#snippet dot(color: string | null)}
  <span class="dot" style:--dot={color ?? 'var(--text-3)'} aria-hidden="true"></span>
{/snippet}

{#if chosen}
  <PageHeader title={chosen.name} {back}>
    {#snippet actions()}{@render tools()}{/snippet}
  </PageHeader>
{:else}
  <PageHeader title={t('labels.title')} {back}>
    {#snippet actions()}
      {#if admin}
        <Button variant="primary" icon={Plus} onclick={create}>{t('labels.create')}</Button>
      {/if}
    {/snippet}
  </PageHeader>
{/if}

<div class="cards">
  {#if me.data && !admin}
    <Card>
      <EmptyState icon={Tags} title={t('labels.adminOnly')} text={t('labels.adminOnlyText')} />
    </Card>
  {:else if chosenId !== null}
    {#if chosen}
      <div class="phone-tools">{@render tools()}</div>
      <Card title={t('labels.peopleTitle')} count={members.length}>
        {#snippet action()}
          <span class="summary">
            {@render dot(chosen.color)}
            {#if chosen.category === 'interest'}<Tag>{t('labels.interest')}</Tag>{/if}
          </span>
        {/snippet}
        <div class="picker">
          <PersonPicker
            label={t('labels.add')}
            people={directory.data?.people ?? []}
            exclude={members.map((m) => m.uuid)}
            allowNew={false}
            bind:value={picked}
          />
        </div>
        {#if people.data}
          {#if members.length}
            <ul class="people">
              {#each members as person (person.uuid)}
                {@const name = fullName(person)}
                <li class="person">
                  <Avatar {name} src={mediaUrl(person.avatar)} />
                  <a class="name" href={resolve('/contacts/[uuid=uuid]', { uuid: person.uuid })}>
                    {name}
                  </a>
                  <span class="off">
                    <IconButton
                      icon={X}
                      size="sm"
                      label={t('labels.remove', { name })}
                      onclick={() => takeOffLabel(person)}
                    />
                  </span>
                </li>
              {/each}
            </ul>
          {:else}
            <p class="none">{t('labels.noContacts')}</p>
          {/if}
        {:else if people.isError}
          <EmptyState compact title={t('ui.failed', { message: people.error.message })} />
        {:else}
          <div class="loading" aria-hidden="true"><Skeleton lines={4} /></div>
        {/if}
      </Card>
    {:else if labels.isError}
      <Card>
        <EmptyState compact title={t('ui.failed', { message: labels.error.message })} />
      </Card>
    {:else if labels.data}
      <Card>
        <EmptyState compact icon={Tags} title={t('labels.selectLabel')}>
          {#snippet action()}
            <Button href={listHref}>{t('labels.title')}</Button>
          {/snippet}
        </EmptyState>
      </Card>
    {:else}
      <Card><div class="loading" aria-hidden="true"><Skeleton lines={4} /></div></Card>
    {/if}
  {:else}
    <Card pad>
      <div class="intro">
        <p>{t('labels.cardDesc')}</p>
        <div class="phone-create">
          <Button variant="primary" icon={Plus} onclick={create}>{t('labels.create')}</Button>
        </div>
      </div>
    </Card>

    <Card title={t('labels.title')} count={labels.data ? all.length : undefined}>
      {#if labels.data}
        {#if all.length}
          <List label={t('labels.title')}>
            {#each all as label (label.id)}
              <Row
                title={label.name}
                sub={peopleCount(label.contact_count)}
                href={hrefFor(label.id)}
              >
                {#snippet start()}{@render dot(label.color)}{/snippet}
                {#snippet end()}
                  {#if label.category === 'interest'}<Tag>{t('labels.interest')}</Tag>{/if}
                {/snippet}
              </Row>
            {/each}
          </List>
        {:else}
          <p class="none">{t('labels.noLabels')}</p>
        {/if}
      {:else if labels.isError}
        <EmptyState compact title={t('ui.failed', { message: labels.error.message })} />
      {:else}
        <div class="loading" aria-hidden="true"><Skeleton lines={4} /></div>
      {/if}
    </Card>
  {/if}
</div>

{#if admin}
  <LabelSheet
    bind:open={sheetOpen}
    label={editing && chosen ? chosen : undefined}
    onsaved={(id: number) => {
      // eslint-disable-next-line svelte/no-navigation-without-resolve -- v2Path resolves it
      if (!editing) void goto(hrefFor(id));
    }}
  />
  {#if chosen}
    <LabelTransferSheet bind:open={transferOpen} from={chosen} people={members} labels={all} />
    <LabelGroupSheet bind:open={groupOpen} label={chosen} />
  {/if}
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

  .phone-create,
  .phone-tools {
    display: none;
  }

  .dot {
    display: inline-block;
    flex: none;
    width: 14px;
    height: 14px;
    border-radius: var(--radius-full);
    background: var(--dot);
  }

  .summary {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
  }

  .picker {
    padding: 0 var(--card-pad) var(--s3);
  }

  .people {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .person {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--tap);
    padding: var(--s2) var(--card-pad);
    border-top: var(--hairline) solid var(--border);
    transition: background var(--fast);
  }

  .person:hover {
    background: var(--surface-hover);
  }

  .person:has(.name:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-weight: 600;
    white-space: nowrap;
    text-overflow: ellipsis;
    outline: none;
  }

  /* The name's link covers the whole row; the remove button sits above it. */
  .name::after {
    content: '';
    position: absolute;
    inset: 0;
  }

  .off {
    position: relative;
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

    .phone-tools {
      display: flex;
      gap: var(--s2);
      justify-content: flex-end;
    }
  }
</style>
