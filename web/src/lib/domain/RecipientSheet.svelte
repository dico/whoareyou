<!--
  «+ Mottaker» on the gift plan: who (one person, a couple or a group as one recipient, or a
  name that is nobody yet: «Naboen») and, if you like, a budget. The cursor starts in «Hvem».
-->
<script lang="ts">
  import type { RecipientValues } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import WhoPicker from './WhoPicker.svelte';
  import type { Who } from './gift-plan.ts';

  let {
    open = $bindable(false),
    onadd
  }: {
    open: boolean;
    onadd: (values: RecipientValues) => Promise<unknown>;
  } = $props();

  let who = $state<Who[]>([]);
  let budget = $state('');
  let busy = $state(false);

  $effect(() => {
    if (!open) return;
    who = [];
    budget = '';
  });

  async function save(e?: SubmitEvent) {
    e?.preventDefault();
    if (!who.length || busy) return;
    const n = Number(budget.replace(/\s/g, '').replace(',', '.'));
    busy = true;
    try {
      await onadd({
        contact_uuids: who.filter((w) => w.type === 'contact').map((w) => w.uuid),
        company_uuids: who.filter((w) => w.type === 'company').map((w) => w.uuid),
        label:
          who
            .filter((w) => w.type === 'name')
            .map((w) => w.name)
            .join(' og ') || null,
        budget: budget.trim() && Number.isFinite(n) && n > 0 ? Math.round(n) : null
      });
      open = false;
    } finally {
      busy = false;
    }
  }
</script>

<Sheet bind:open title={t('gifts.planner.newRecipientTitle')}>
  <form id="new-recipient" class="form" onsubmit={save}>
    <WhoPicker
      label={t('gifts.planner.who')}
      hint={t('gifts.planner.addHint')}
      bind:value={who}
      allowNew
      autofocus
    />
    <Input
      label={t('gifts.planner.colBudget')}
      optional
      inputmode="numeric"
      bind:value={budget}
      autocomplete="off"
    />
  </form>
  {#snippet footer()}
    <Button onclick={() => (open = false)}>{t('common.cancel')}</Button>
    <Button
      variant="primary"
      type="submit"
      form="new-recipient"
      disabled={!who.length}
      loading={busy}
    >
      {t('common.add')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }
</style>
