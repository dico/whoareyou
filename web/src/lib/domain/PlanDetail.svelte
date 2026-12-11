<!--
  An open recipient on the gift plan (draft 03c, C): the ideas with the picked ones marked
  (more than one may be picked), a field for a new idea or a shop link, «Fra idéer uten mottaker…»
  (a hidden one only once «Vis» has shown it on the list),
  the note about them («Gjelder alle anledninger»: the person's own note), and «Tidligere år»
  folded to one line. In the row on a large screen, in a sheet on a phone. Each idea's ⋯ has
  «Endre gaven», «Dupliser» (the page opens GiftSheet: onedit, oncopy) and, with a product,
  «Slå sammen med et annet produkt» (onmerge). An idea's name opens its product in the panel
  (ProductPeek; ⌘/Ctrl-click the page), or «Endre gaven» when it is only text; so do the
  products under «Tidligere år».
  A new idea is from the whole household (`family`, but not the one it is for); a picked gift
  that says nobody gave it has «fra?», which opens «Endre gaven».
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { resolve } from '$app/paths';
  import { createMutation } from '@tanstack/svelte-query';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Circle from '@lucide/svelte/icons/circle';
  import CircleCheck from '@lucide/svelte/icons/circle-check';
  import Copy from '@lucide/svelte/icons/copy';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import Info from '@lucide/svelte/icons/info';
  import Lightbulb from '@lucide/svelte/icons/lightbulb';
  import Merge from '@lucide/svelte/icons/merge';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Plus from '@lucide/svelte/icons/plus';
  import X from '@lucide/svelte/icons/x';
  import type { GiftCard, GiftFamilyPerson, PlanRecipient, RecipientMember } from '#contracts';
  import {
    deleteGift,
    saveGift,
    saveGiftNote,
    setGiftStatus,
    type GiftValues
  } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatList } from '#lib/ui/format.ts';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import Status from '#lib/ui/Status.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import {
    STEPS,
    firstNames,
    formatNumber,
    giftTitle,
    giftValuesFor,
    kroner,
    noGiver,
    shortName,
    stepLabel,
    stepTone
  } from './gift-plan.ts';
  import ProductPicker from './ProductPicker.svelte';
  import { productPeekLink } from './product-peek.svelte.ts';
  import Secret from '#lib/ui/Secret.svelte';
  import { giftVeil } from '#lib/ui/secret.svelte.ts';
  import { priceOf, type PickedThing } from './gifts.ts';
  import { errorText } from './error-text.ts';

  let {
    r,
    event,
    shared,
    family = [],
    inSheet = false,
    onedit,
    oncopy,
    onmerge
  }: {
    r: PlanRecipient;
    /** The occasion's uuid. */
    event: string;
    /** The occasion's shared ideas. */
    shared: readonly GiftCard[];
    /** The household: who a new idea is from. */
    family?: readonly GiftFamilyPerson[];
    /** In a sheet: menus open as popovers. */
    inSheet?: boolean;
    /** «Endre gaven» and «Dupliser» in an idea's ⋯ (the page has the sheet). */
    onedit?: (gift: GiftCard) => void;
    oncopy?: (gift: GiftCard) => void;
    /** «Slå sammen med et annet produkt» (the page has MergeProductSheet). */
    onmerge?: (gift: GiftCard) => void;
  } = $props();

  const save = createMutation(() => saveGift);
  const status = createMutation(() => setGiftStatus);
  const remove = createMutation(() => deleteGift);
  const note = createMutation(() => saveGiftNote);

  const ideas = $derived([...r.gifts].sort((a, b) => Number(b.chosen) - Number(a.chosen)));
  const who = $derived(firstNames(r));
  /**
   * The eye by ⋯ (secret.svelte.ts): the ideas, the gift note and earlier years blurred until
   * «Vis», or not there at all. A new idea can still be written.
   */
  const veil = $derived(giftVeil(r.key, Boolean(r.hidden_from)));
  const secretLabel = $derived(t('gifts.planner.secret', { name: shortName(r) }));

  /**
   * Who a new idea is for: the row, and its people and groups (so v1 and history see it); and
   * who it is from: the household.
   */
  const forThem = (): GiftValues => giftValuesFor(r, event, family);

  function choose(g: GiftCard, on: boolean) {
    save.mutate({
      uuid: g.uuid,
      values: on
        ? { is_chosen: true, event_uuid: event, ...(r.uuid ? { plan_recipient_uuid: r.uuid } : {}) }
        : { is_chosen: false, status: 'idea' }
    });
  }

  /** Each picked gift has its own step: the TV ordered, the watch still an idea. */
  function stepItems(g: GiftCard): MenuItem[] {
    return STEPS.map((s) => ({
      label: stepLabel(s),
      selected: g.status === s || (s === 'idea' && g.status === 'cancelled'),
      onselect: () => {
        if (g.status === s) return;
        if (s === 'idea')
          save.mutate({ uuid: g.uuid, values: { status: 'idea', is_chosen: true } });
        else status.mutate({ uuid: g.uuid, status: s });
      }
    }));
  }

  function giftItems(g: GiftCard): MenuItem[] {
    return [
      ...(onedit
        ? [{ label: t('gifts.planner.got.edit'), icon: PenLine, onselect: () => onedit(g) }]
        : []),
      ...(oncopy ? [{ label: t('gifts.sheet.copy'), icon: Copy, onselect: () => oncopy(g) }] : []),
      // The same thing from two shops is two products: one of them can take the other in.
      ...(onmerge && g.product_uuid
        ? [{ label: t('gifts.planner.got.mergeProduct'), icon: Merge, onselect: () => onmerge(g) }]
        : [])
    ];
  }

  async function removeIdea(g: GiftCard) {
    const ok = await confirmDialog({
      title: t('gifts.planner.removeIdea', { title: g.title }),
      confirmLabel: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { uuid: g.uuid },
      { onSuccess: () => toast(t('gifts.planner.ideaRemoved', { title: g.title }), { tone: 'ok' }) }
    );
  }

  // ── A new idea (ProductPicker's quick field): what was typed, a product, or a shop's link
  // (the picker reads its page and makes the product) ──
  let text = $state('');
  let adding = $state(false);
  async function add(thing: PickedThing) {
    if (adding) return;
    adding = true;
    try {
      if ('product' in thing) {
        const p = thing.product;
        await save.mutateAsync({
          values: {
            ...forThem(),
            title: p.name,
            product_uuid: p.uuid,
            price: p.default_price ? priceOf(p.default_price) : null
          }
        });
      } else {
        await save.mutateAsync({ values: { ...forThem(), title: thing.title } });
      }
      text = '';
      // Blurred or hidden, the new idea does not show: say it is there, without its name.
      if (veil !== 'none') toast(t('gifts.planner.ideaAdded', { name: who }), { tone: 'ok' });
    } catch (err) {
      toast(t('ui.failed', { reason: errorText(err) }), { tone: 'bad' });
    } finally {
      adding = false;
    }
  }

  /**
   * Ideas without a recipient they do not have yet (the same product, or the same title). A
   * hidden one (SharedIdeas) only when «Vis» has shown it there: the family may be watching.
   */
  const free = $derived(
    shared.filter(
      (s) =>
        (s.visibility !== 'private' || giftVeil(`idea:${s.uuid}`, true) === 'none') &&
        !r.gifts.some(
          (g) => (s.product_uuid && g.product_uuid === s.product_uuid) || g.title === s.title
        )
    )
  );
  const sharedItems: MenuItem[] = $derived(
    free.map((s) => ({
      label: giftTitle(s),
      hint: s.price
        ? t('gifts.planner.about', { amount: formatNumber(Number(s.price)) })
        : undefined,
      icon: Plus,
      onselect: () =>
        save.mutate({
          values: {
            ...forThem(),
            title: s.title,
            product_uuid: s.product_uuid,
            price: kroner(s.price)
          }
        })
    }))
  );

  // ── Price, right in the line ──
  let pricing = $state<string | null>(null);
  let priceDraft = $state('');
  let priceInput = $state<HTMLInputElement>();
  async function editPrice(g: GiftCard) {
    pricing = g.uuid;
    priceDraft = g.price ? String(Math.round(Number(g.price))) : '';
    await tick();
    priceInput?.select();
  }
  function savePrice(g: GiftCard, keep: boolean) {
    if (pricing !== g.uuid) return;
    pricing = null;
    if (!keep) return;
    const next = priceOf(priceDraft);
    if (next !== kroner(g.price)) save.mutate({ uuid: g.uuid, values: { price: next } });
  }

  // ── The gift note («Gavenotat», gift_notes): about the person, for every occasion; never
  // their contact note, and the person does not see it themselves ──
  const notes = $state<Record<string, string>>({});
  $effect.pre(() => {
    for (const m of r.members) if (!(m.uuid in notes)) notes[m.uuid] = m.notes ?? '';
  });
  function saveNote(m: RecipientMember) {
    const value = (notes[m.uuid] ?? '').trim();
    if (value === (m.notes ?? '').trim()) return;
    note.mutate(
      { type: m.type, uuid: m.uuid, notes: value || null },
      { onSuccess: () => toast(t('gifts.planner.noteSaved'), { tone: 'ok' }) }
    );
  }
  const memberName = (m: RecipientMember) => (m.type === 'contact' ? m.first_name : m.name);

  // ── Earlier years, folded to one line ──
  let pastOpen = $state(false);
  const lastGave = $derived(r.past.find((o) => o.gave.length));
</script>

<!-- A gift in «Tidligere år»: with a product, its name opens the product's panel («which frame
     was it?»); without one («Penger») it is plain text. -->
{#snippet pastThing(g: { title: string; product_uuid: string | null })}
  {#if g.product_uuid}<a
      class="past-link"
      href={resolve('/gifts/products/[uuid=uuid]', { uuid: g.product_uuid })}
      onclick={productPeekLink(g.product_uuid)}
    >
      {g.title}
    </a>{:else}{g.title}{/if}
{/snippet}

<div class="detail" class:sheet={inSheet}>
  <section class="ideas">
    <h4>{t('gifts.planner.ideas')}</h4>
    {#if veil === 'hide'}
      <p class="none hidden-note"><EyeOff />{t('gifts.planner.hiddenHere')}</p>
    {:else if ideas.length}
      <Secret key={r.key} hidden={veil === 'blur'} label={secretLabel} block>
        <ul class="list">
          {#each ideas as g (g.uuid)}
            <li class:chosen={g.chosen}>
              <button
                type="button"
                class="pick"
                aria-pressed={g.chosen}
                aria-label={g.chosen
                  ? t('gifts.planner.unchoose', { title: g.title })
                  : t('gifts.planner.choose', { title: g.title })}
                title={g.chosen
                  ? t('gifts.planner.unchoose', { title: g.title })
                  : t('gifts.planner.choose', { title: g.title })}
                onclick={() => choose(g, !g.chosen)}
              >
                {#if g.chosen}<CircleCheck />{:else}<Circle />{/if}
              </button>
              {#if g.product_uuid}
                <a
                  class="title"
                  href={resolve('/gifts/products/[uuid=uuid]', { uuid: g.product_uuid })}
                  onclick={productPeekLink(g.product_uuid)}
                  title={giftTitle(g)}
                >
                  {giftTitle(g)}{#if g.shop}<span class="shop">&nbsp;· {g.shop}</span>{/if}
                </a>
              {:else if onedit}
                <button
                  type="button"
                  class="title"
                  title={`${t('gifts.planner.got.edit')}: ${giftTitle(g)}`}
                  onclick={() => onedit(g)}
                >
                  {giftTitle(g)}
                </button>
              {:else}
                <span class="title">
                  {giftTitle(g)}{#if g.shop}<span class="shop">&nbsp;· {g.shop}</span>{/if}
                </span>
              {/if}
              {#if g.chosen && noGiver(g)}
                {@const hint = t('gifts.planner.noGiverFor', { title: giftTitle(g) })}
                {#if onedit}
                  <button
                    type="button"
                    class="price no-giver"
                    aria-label={hint}
                    title={hint}
                    onclick={() => onedit(g)}
                  >
                    {t('gifts.planner.noGiver')}
                  </button>
                {:else}
                  <span class="price no-giver" title={hint}>{t('gifts.planner.noGiver')}</span>
                {/if}
              {/if}
              {#if pricing === g.uuid}
                <input
                  bind:this={priceInput}
                  bind:value={priceDraft}
                  class="price-edit"
                  inputmode="numeric"
                  aria-label={t('gifts.planner.editPrice', { title: g.title })}
                  onkeydown={(e) => {
                    if (e.key === 'Enter') savePrice(g, true);
                    if (e.key === 'Escape') savePrice(g, false);
                  }}
                  onblur={() => savePrice(g, true)}
                />
              {:else}
                <button
                  type="button"
                  class="price"
                  class:faint={!g.price}
                  title={t('gifts.planner.editPrice', { title: g.title })}
                  onclick={() => editPrice(g)}
                >
                  {g.price
                    ? g.chosen && g.status !== 'idea'
                      ? formatNumber(Number(g.price))
                      : t('gifts.planner.about', { amount: formatNumber(Number(g.price)) })
                    : t('gifts.planner.priceUnknown')}
                </button>
              {/if}
              {#if g.chosen}
                {@const at = g.status === 'cancelled' ? 'idea' : g.status}
                <Menu
                  label={t('gifts.planner.stepFor', { title: giftTitle(g) })}
                  items={stepItems(g)}
                  align="end"
                  {inSheet}
                >
                  {#snippet trigger(props)}
                    <Status
                      button
                      tone={stepTone(at)}
                      title={t('gifts.planner.stepFor', { title: giftTitle(g) })}
                      {...props}
                    >
                      {stepLabel(at)}
                    </Status>
                  {/snippet}
                </Menu>
              {:else}
                <button
                  type="button"
                  class="remove"
                  aria-label={t('gifts.planner.removeIdea', { title: g.title })}
                  title={t('gifts.planner.removeIdea', { title: g.title })}
                  onclick={() => removeIdea(g)}
                >
                  <X />
                </button>
              {/if}
              {#if onedit || oncopy || (onmerge && g.product_uuid)}
                <Menu
                  label={t('gifts.planner.got.more', { title: giftTitle(g) })}
                  items={giftItems(g)}
                  align="end"
                  {inSheet}
                >
                  {#snippet trigger(props)}
                    <button
                      type="button"
                      class="remove more"
                      aria-label={t('gifts.planner.got.more', { title: giftTitle(g) })}
                      title={t('gifts.planner.got.more', { title: giftTitle(g) })}
                      {...props}
                    >
                      <Ellipsis />
                    </button>
                  {/snippet}
                </Menu>
              {/if}
            </li>
          {/each}
        </ul>
      </Secret>
    {:else}
      <p class="none">{t('gifts.planner.noIdeas')}</p>
    {/if}
    <div class="add" id="new-idea-{r.key}">
      <ProductPicker
        label={t('gifts.planner.newIdea')}
        hideLabel
        placeholder={t('gifts.planner.newIdea')}
        newText={(title: string) => t('gifts.pick.typed', { title })}
        bind:query={text}
        disabled={adding}
        onpick={(thing: PickedThing) => void add(thing)}
      />
    </div>
    {#if sharedItems.length && veil !== 'hide'}
      <Menu label={t('gifts.planner.fromShared')} items={sharedItems} align="start" {inSheet}>
        {#snippet trigger(props)}
          <button type="button" class="from-shared" {...props}>
            <Lightbulb />{t('gifts.planner.fromShared')}
          </button>
        {/snippet}
      </Menu>
    {/if}
  </section>

  <section class="side">
    {#if veil === 'hide'}
      {#if r.members.length}{@render noteHead()}{/if}
      <p class="none hidden-note"><EyeOff />{t('gifts.planner.secretCell')}</p>
    {:else}
      <Secret key={r.key} hidden={veil === 'blur'} label={secretLabel} block>
        {@render side()}
      </Secret>
    {/if}
  </section>
</div>

{#snippet noteHead()}
  <h4>
    {t('gifts.planner.note', { name: who })}
    <span class="info" title={t('gifts.planner.noteInfo')} aria-label={t('gifts.planner.noteInfo')}>
      <Info />
    </span>
  </h4>
{/snippet}

<!-- The gift note and earlier years: blurred together with the ideas, or not there. -->
{#snippet side()}
  <div>
    {#if r.members.length}
      {@render noteHead()}
      {#each r.members as m (m.uuid)}
        <label class="note">
          {#if r.members.length > 1}<span class="whose">{memberName(m)}</span>{/if}
          <textarea
            bind:value={notes[m.uuid]}
            rows="2"
            placeholder={t('gifts.planner.notePlaceholder')}
            aria-label={t('gifts.planner.note', { name: memberName(m) })}
            onblur={() => saveNote(m)}></textarea>
        </label>
      {/each}
    {/if}

    {#if r.past.length}
      <button
        type="button"
        class="past-toggle"
        aria-expanded={pastOpen}
        onclick={() => (pastOpen = !pastOpen)}
      >
        {#if pastOpen}<ChevronDown />{:else}<ChevronRight />{/if}
        {t('gifts.planner.past')}
        {#if !pastOpen && lastGave}
          <span class="faint">· {lastGave.name}: {lastGave.gave[0]?.title}</span>
        {/if}
      </button>
      {#if pastOpen}
        <dl class="past">
          {#each r.past as o (o.name + o.date)}
            <dt>{o.name}</dt>
            <dd>
              {#if o.gave.length}
                <span class="faint">{t('gifts.planner.pastGave')}</span>
                {#each o.gave as g, i (i)}{#if i},
                  {/if}{@render pastThing(g)}{#if g.price}
                    ({formatNumber(Number(g.price))}){/if}{/each}
              {/if}
              {#if o.gave.length && o.got.length}<br />{/if}
              {#if o.got.length}
                <span class="faint">{t('gifts.planner.pastGot')}</span>
                {#each o.got as g, i (i)}{#if i},
                  {/if}{@render pastThing(g)}{#if g.to.length}
                    ({t('gifts.planner.pastTo', { names: formatList(g.to) })}){/if}{/each}
              {/if}
            </dd>
          {/each}
        </dl>
      {/if}
    {:else}
      <p class="none">{t('gifts.planner.pastNone')}</p>
    {/if}
  </div>
{/snippet}

<style>
  .detail {
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
    border-top: var(--hairline) solid var(--border);
    background: color-mix(in sRGB, var(--surface-2) 40%, var(--surface));
  }

  .detail.sheet {
    grid-template-columns: minmax(0, 1fr);
    border-top: 0;
    background: none;
  }

  section {
    min-width: 0;
    padding: var(--s3) var(--card-pad) var(--s4);
  }

  .detail.sheet section {
    padding: var(--s2) 0 var(--s4);
  }

  .detail:not(.sheet) section + section {
    border-left: var(--hairline) solid var(--border);
  }

  h4 {
    display: flex;
    align-items: center;
    gap: var(--s1);
    margin-bottom: var(--s2);
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 650;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .info {
    display: inline-grid;
    place-items: center;
    color: var(--text-3);
    cursor: help;
  }

  .info :global(.lucide) {
    width: 14px;
    height: 14px;
  }

  .list {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-height: 38px;
    font-size: var(--t-sm);
  }

  li + li {
    border-top: var(--hairline) solid var(--border);
  }

  .pick {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 30px;
    height: 30px;
    margin-left: calc(var(--s2) * -1);
    border-radius: 50%;
    color: var(--text-3);
  }

  .pick:hover {
    background: var(--ok-subtle);
    color: var(--ok);
  }

  .chosen .pick {
    color: var(--ok);
  }

  .pick :global(.lucide) {
    width: 19px;
    height: 19px;
  }

  /* The name opens the product's panel (links, price, pictures, who got it and when); an idea
     without a product opens «Endre gaven». Only the text is the link, the rest of the line not. */
  .title {
    min-width: 0;
    margin-right: auto;
    overflow: hidden;
    color: inherit;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  a.title:hover,
  button.title:hover {
    color: var(--primary);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .chosen .title {
    font-weight: 600;
  }

  .shop {
    color: var(--text-3);
    font-weight: 400;
  }

  .price {
    flex-shrink: 0;
    padding: var(--s1);
    border-radius: var(--radius-sm);
    color: var(--text-2);
    font-size: var(--t-xs);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .price:hover {
    background: var(--surface-2);
  }

  .faint {
    color: var(--text-3);
  }

  /* A picked gift nobody is written down as giving: visible, without alarm (like over budget). */
  .no-giver {
    color: var(--warn);
  }

  .price-edit {
    width: 80px;
    height: 28px;
    padding: 0 var(--s2);
    border: var(--hairline) solid var(--primary);
    border-radius: var(--radius-sm);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: var(--t-xs);
  }

  .remove {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 26px;
    height: 26px;
    border-radius: var(--radius-sm);
    color: var(--text-3);
    opacity: 0;
  }

  .remove:hover {
    background: var(--surface-2);
    color: var(--bad);
  }

  .remove:focus-visible,
  li:hover .remove {
    opacity: 1;
  }

  .remove.more:hover,
  .remove.more[aria-expanded='true'] {
    color: var(--text);
    opacity: 1;
  }

  .remove :global(.lucide) {
    width: 14px;
    height: 14px;
  }

  @media (hover: none) {
    .remove {
      opacity: 0.6;
    }
  }

  .none {
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .hidden-note {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-height: 38px;
  }

  .hidden-note :global(.lucide) {
    flex-shrink: 0;
    width: 15px;
    height: 15px;
  }

  .add {
    margin-top: var(--s2);
  }

  .from-shared {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    margin: var(--s2) 0 0 calc(var(--s2) * -1);
    padding: var(--s1) var(--s2);
    border-radius: var(--radius-sm);
    color: var(--primary);
    font-size: var(--t-xs);
    font-weight: 600;
  }

  .from-shared:hover {
    background: var(--primary-subtle);
  }

  .from-shared :global(.lucide) {
    width: 14px;
    height: 14px;
  }

  .note {
    display: block;
    margin-bottom: var(--s2);
  }

  .whose {
    display: block;
    margin-bottom: var(--s1);
    color: var(--text-2);
    font-size: var(--t-xs);
    font-weight: 600;
  }

  textarea {
    width: 100%;
    min-height: 3.2em;
    padding: var(--s2) var(--s3);
    border: var(--hairline) solid transparent;
    border-radius: var(--radius-md);
    background: var(--surface-2);
    color: var(--text);
    font: inherit;
    font-size: var(--t-sm);
    line-height: 1.5;
    field-sizing: content;
    resize: none;
  }

  textarea:hover {
    border-color: var(--border-strong);
  }

  textarea:focus {
    border-color: var(--primary);
    outline: none;
    background: var(--surface);
  }

  .past-toggle {
    display: flex;
    align-items: center;
    gap: var(--s1);
    max-width: 100%;
    margin: var(--s2) 0 0 calc(var(--s1) * -1);
    padding: var(--s1);
    border-radius: var(--radius-sm);
    color: var(--text-2);
    font-size: var(--t-xs);
    font-weight: 600;
    text-align: left;
    white-space: nowrap;
  }

  .past-toggle:hover {
    background: var(--surface-2);
  }

  .past-toggle :global(.lucide) {
    flex-shrink: 0;
    width: 14px;
    height: 14px;
  }

  .past-toggle .faint {
    min-width: 0;
    overflow: hidden;
    font-weight: 400;
    text-overflow: ellipsis;
  }

  .past {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: var(--s2) var(--s3);
    margin: var(--s2) 0 0;
    color: var(--text-2);
    font-size: var(--t-xs);
    line-height: 1.5;
  }

  .past dt {
    color: var(--text-3);
    font-weight: 600;
    white-space: nowrap;
  }

  .past dd {
    margin: 0;
  }

  .past-link {
    color: var(--text);
    text-decoration: underline;
    text-decoration-color: var(--border-strong);
    text-underline-offset: 2px;
  }

  .past-link:hover {
    color: var(--primary);
    text-decoration-color: currentColor;
  }

  @media (width <= 767px) {
    .detail {
      grid-template-columns: minmax(0, 1fr);
    }

    /* At least 16 px, so the phone does not zoom in on the field */
    textarea {
      font-size: var(--t-lg);
    }
  }
</style>
