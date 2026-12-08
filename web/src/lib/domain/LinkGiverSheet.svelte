<!--
  «Hvem er «Tante Berit»?»: a giver typed in «Fått» becomes people or groups, on every gift
  from that name at the occasion. The name is kept on the gifts, so the next time it is typed
  it is found by itself.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Check from '@lucide/svelte/icons/check';
  import Search from '@lucide/svelte/icons/search';
  import Users from '@lucide/svelte/icons/users';
  import { mediaUrl } from '#lib/api/media.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { linkGiver } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { fold, fullName } from './people.ts';

  let {
    open = $bindable(false),
    event,
    name
  }: {
    open: boolean;
    event: string;
    /** The giver as typed. */
    name: string;
  } = $props();

  const directory = createQuery(() => ({ ...directoryQuery(), enabled: open }));
  const link = createMutation(() => linkGiver);

  type Pick = { type: 'contact' | 'company'; uuid: string; name: string; avatar: string | null };
  let query = $state('');
  let picked = $state<Pick[]>([]);

  // A fresh start each time it opens, with the typed name as the search.
  $effect(() => {
    if (!open) return;
    query = name;
    picked = [];
  });

  const everyone = $derived.by((): Pick[] => {
    const d = directory.data;
    if (!d) return [];
    return [
      ...d.people.map((p) => ({
        type: 'contact' as const,
        uuid: p.uuid,
        name: fullName(p),
        avatar: p.avatar
      })),
      ...d.groups.map((g) => ({
        type: 'company' as const,
        uuid: g.uuid,
        name: g.name,
        avatar: null
      }))
    ];
  });

  /** Each word of «Mormor og morfar» may be someone; the whole name may be a group. */
  const options = $derived.by(() => {
    const words = fold(query)
      .split(/\s+(?:og|and)\s+|\s*[&+,]\s*|\s+/)
      .filter((w) => w.length > 1);
    if (!words.length) return [];
    return everyone.filter((p) => words.some((w) => fold(p.name).includes(w))).slice(0, 12);
  });

  const isPicked = (p: Pick) => picked.some((x) => x.uuid === p.uuid);
  function togglePick(p: Pick) {
    picked = isPicked(p) ? picked.filter((x) => x.uuid !== p.uuid) : [...picked, p];
  }

  function save() {
    if (!picked.length) return;
    link.mutate(
      {
        event,
        giver_name: name,
        giver_uuids: picked.filter((p) => p.type === 'contact').map((p) => p.uuid),
        giver_company_uuids: picked.filter((p) => p.type === 'company').map((p) => p.uuid)
      },
      {
        onSuccess: () => {
          toast(t('gifts.planner.got.linkDone', { name }));
          open = false;
        }
      }
    );
  }
</script>

<Sheet
  bind:open
  title={t('gifts.planner.got.linkTitle', { name })}
  description={t('gifts.planner.got.linkHint', { name })}
>
  <div class="body">
    {#if picked.length}
      <div class="chips">
        {#each picked as p (p.uuid)}
          <Chip label={p.name} onremove={() => togglePick(p)} />
        {/each}
      </div>
    {/if}
    <Input
      label={t('gifts.planner.got.linkPick')}
      hideLabel
      type="search"
      icon={Search}
      placeholder={t('gifts.planner.got.linkPick')}
      bind:value={query}
      autocomplete="off"
    />
    <ul class="list">
      {#each options as o (o.uuid)}
        <li>
          <button type="button" aria-pressed={isPicked(o)} onclick={() => togglePick(o)}>
            {#if o.type === 'contact'}
              <Avatar name={o.name} src={mediaUrl(o.avatar)} size="sm" />
            {:else}
              <span class="group"><Users /></span>
            {/if}
            <span class="name">{o.name}</span>
            {#if isPicked(o)}<Check />{/if}
          </button>
        </li>
      {:else}
        {#if query.trim() && directory.data}
          <li class="none">{t('gifts.planner.noMatch')}</li>
        {/if}
      {/each}
    </ul>
  </div>
  {#snippet footer()}
    <Button onclick={() => (open = false)}>{t('common.cancel')}</Button>
    <Button variant="primary" disabled={!picked.length} loading={link.isPending} onclick={save}>
      {t('common.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .body {
    display: grid;
    gap: var(--s3);
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }

  .list {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .list button {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    min-height: var(--tap);
    padding: var(--s1) var(--s2);
    border-radius: var(--radius-md);
    text-align: left;
  }

  .list button:hover {
    background: var(--surface-hover);
  }

  .list button[aria-pressed='true'] {
    background: var(--primary-subtle);
  }

  .list button > :global(.lucide) {
    width: 18px;
    height: 18px;
    color: var(--primary);
  }

  .group {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: var(--radius-full);
    background: var(--surface-2);
    color: var(--text-2);
  }

  .group :global(.lucide) {
    width: 16px;
    height: 16px;
  }

  .name {
    flex: 1;
    min-width: 0;
  }

  .none {
    padding: var(--s2);
    color: var(--text-3);
    font-size: var(--t-sm);
  }
</style>
