<!--
  «Idéer uten mottaker» in a sheet, from the plan's ⋯ (on a phone too): the same field and
  lines as under the rows (SharedIdeas). A product's panel cannot be used under the sheet, so
  the sheet gives way when one opens.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { GiftCard, GiftFamilyPerson, PlanRecipient } from '#contracts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { productPeekState } from './product-peek.svelte.ts';
  import SharedIdeas from './SharedIdeas.svelte';

  let {
    open = $bindable(false),
    event,
    ideas,
    recipients,
    family = []
  }: {
    open: boolean;
    event: string;
    ideas: readonly GiftCard[];
    recipients: readonly PlanRecipient[];
    /** The household: who a given idea is from. */
    family?: readonly GiftFamilyPerson[];
  } = $props();

  $effect(() => {
    if (productPeekState.uuid) untrack(() => (open = false));
  });
</script>

<Sheet bind:open title={t('gifts.planner.shared')} description={t('gifts.planner.sharedLead')}>
  <SharedIdeas {event} {ideas} {recipients} {family} inSheet />
  {#snippet footer()}
    <Button onclick={() => (open = false)}>{t('common.close')}</Button>
  {/snippet}
</Sheet>
