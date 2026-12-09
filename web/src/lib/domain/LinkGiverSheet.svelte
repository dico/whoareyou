<!--
  «Hvem er «Tante Berit»?»: a giver typed in «Fått» becomes people or groups, on every gift
  from that name at the occasion. The name is kept on the gifts, so the next time it is typed
  it is found by itself. Picked with WhoPicker, the standard search-dropdown, where the cursor
  starts with the typed name as the search.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import { linkGiver } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import WhoPicker from './WhoPicker.svelte';
  import type { Who } from './gift-plan.ts';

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

  const link = createMutation(() => linkGiver);

  let picked = $state<Who[]>([]);
  let query = $state('');

  // A fresh start each time it opens, with the typed name as the search.
  $effect(() => {
    if (!open) return;
    query = name;
    picked = [];
  });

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
  <WhoPicker
    label={t('gifts.planner.got.linkPick')}
    placeholder={t('gifts.planner.got.linkPick')}
    bind:value={picked}
    bind:query
    autofocus
  />
  {#snippet footer()}
    <Button onclick={() => (open = false)}>{t('common.cancel')}</Button>
    <Button variant="primary" disabled={!picked.length} loading={link.isPending} onclick={save}>
      {t('common.save')}
    </Button>
  {/snippet}
</Sheet>
