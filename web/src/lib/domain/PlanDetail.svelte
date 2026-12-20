<!--
  An open recipient on the gift plan (draft 03c, C): «Gaver», every gift for them with its price
  and its own status (Idé → Bestilt → Kjøpt → Pakket → Gitt; every gift on the row counts, the
  owner's decision 12 Dec: there is no picking among ideas), a field that adds a product (search
  or a shop's link), the note about them («Gjelder alle anledninger»: the person's own note), and
  «Tidligere år» folded to one line. In the row on a large screen, in a sheet on a phone. A
  gift's name opens the gift in the panel (peekGift: its product and its own fields together,
  the owner's note 12 Dec; ⌘/Ctrl-click opens the product's page), and so does «Endre gaven»
  in its ⋯, beside «Dupliser» (the page opens GiftSheet: oncopy), with a product «Slå sammen
  med et annet produkt» (onmerge), and «Slett gaven». The products under «Tidligere år» open
  in the product's panel.
  A new gift is from the whole household (`family`, but not the one it is for); a gift that
  says nobody gave it has «fra?», which opens the gift's panel.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { resolve } from '$app/paths';
  import { createMutation } from '@tanstack/svelte-query';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Copy from '@lucide/svelte/icons/copy';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import Info from '@lucide/svelte/icons/info';
  import Merge from '@lucide/svelte/icons/merge';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type { GiftCard, GiftFamilyPerson, PlanRecipient, RecipientMember } from '#contracts';
  import { deleteGift, saveGift, saveGiftNote, type GiftValues } from '#lib/api/queries/gifts.ts';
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
    stepTone,
    stepValues
  } from './gift-plan.ts';
  import ProductPicker from './ProductPicker.svelte';
  import { giftPeekLink, peekGift, productPeekLink } from './product-peek.svelte.ts';
  import Secret from '#lib/ui/Secret.svelte';
  import { giftVeil } from '#lib/ui/secret.svelte.ts';
  import { priceOf, type PickedThing } from './gifts.ts';
  import { errorText } from './error-text.ts';

  let {
    r,
    event,
    family = [],
    inSheet = false,
    oncopy,
    onmerge
  }: {
    r: PlanRecipient;
    /** The occasion's uuid. */
    event: string;
    /** The household: who a new gift is from. */
    family?: readonly GiftFamilyPerson[];
    /** In a sheet: menus open as popovers. */
    inSheet?: boolean;
    /** «Dupliser» in a gift's ⋯ (the page has the sheet). */
    oncopy?: (gift: GiftCard) => void;
    /** «Slå sammen med et annet produkt» (the page has MergeProductSheet). */
    onmerge?: (gift: GiftCard) => void;
  } = $props();

  const save = createMutation(() => saveGift);
  const remove = createMutation(() => deleteGift);
  const note = createMutation(() => saveGiftNote);

  /** saveGift is silent (forms show their own error): a change made right in the line says so here. */
  const failed = (err: unknown) =>
    toast(t('ui.failed', { reason: errorText(err) }), { tone: 'bad' });

  const gifts = $derived(r.gifts);
  const who = $derived(firstNames(r));
  /**
   * The eye by ⋯ (secret.svelte.ts): the gifts, the gift note and earlier years blurred until
   * «Vis», or not there at all. A new gift can still be added.
   */
  const veil = $derived(giftVeil(r.key, Boolean(r.hidden_from)));
  const secretLabel = $derived(t('gifts.planner.secret', { name: shortName(r) }));

  /**
   * Who a new gift is for: the row, and its people and groups (so v1 and history see it); and
   * who it is from: the household.
   */
  const forThem = (): GiftValues => giftValuesFor(r, event, family);

  /** Each gift has its own step: the TV ordered, the watch still at «Idé». */
  function stepItems(g: GiftCard): MenuItem[] {
    return STEPS.map((s) => ({
      label: stepLabel(s),
      selected: g.status === s || (s === 'idea' && g.status === 'cancelled'),
      onselect: () => {
        if (g.status !== s)
          save.mutate({ uuid: g.uuid, values: stepValues(g, r, event, s) }, { onError: failed });
      }
    }));
  }

  /** The gift's panel, as opened from this row (the row's «Vis» shows it there too). */
  const opened = $derived({ plan: { event, row: r.uuid }, secret: r.key });

  function giftItems(g: GiftCard): MenuItem[] {
    return [
      { label: t('gifts.planner.got.edit'), icon: PenLine, onselect: () => peekGift(g, opened) },
      ...(oncopy ? [{ label: t('gifts.sheet.copy'), icon: Copy, onselect: () => oncopy(g) }] : []),
      // The same thing from two shops is two products: one of them can take the other in.
      ...(onmerge && g.product_uuid
        ? [{ label: t('gifts.planner.got.mergeProduct'), icon: Merge, onselect: () => onmerge(g) }]
        : []),
      { separator: true } as const,
      {
        label: t('gifts.planner.removeGiftShort'),
        icon: Trash2,
        danger: true,
        onselect: () => void removeGift(g)
      }
    ];
  }

  async function removeGift(g: GiftCard) {
    const ok = await confirmDialog({
      title: t('gifts.planner.removeGift', { title: giftTitle(g) }),
      confirmLabel: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { uuid: g.uuid },
      {
        onSuccess: () =>
          toast(t('gifts.planner.giftRemoved', { title: giftTitle(g) }), { tone: 'ok' })
      }
    );
  }

  // ── A new gift (ProductPicker's quick field): a product, a shop's link, or what was typed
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
      // Blurred or hidden, the new gift does not show: say it is there, without its name.
      if (veil !== 'none') toast(t('gifts.planner.giftAdded', { name: who }), { tone: 'ok' });
    } catch (err) {
      toast(t('ui.failed', { reason: errorText(err) }), { tone: 'bad' });
    } finally {
      adding = false;
    }
  }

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
    if (next !== kroner(g.price))
      save.mutate({ uuid: g.uuid, values: { price: next } }, { onError: failed });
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
  <section class="gifts">
    <h4>{t('gifts.planner.gifts')}</h4>
    {#if veil === 'hide'}
      <p class="none hidden-note"><EyeOff />{t('gifts.planner.hiddenHere')}</p>
    {:else if gifts.length}
      <!-- One «Vis» per secret: the row's own is above it; a sheet has none, so the gifts get it. -->
      <Secret key={r.key} hidden={veil === 'blur'} label={secretLabel} block veilOnly={!inSheet}>
        <ul class="list">
          {#each gifts as g (g.uuid)}
            {@const at = g.status === 'cancelled' ? 'idea' : g.status}
            <li>
              {#if g.product_uuid}
                <a
                  class="title"
                  href={resolve('/gifts/products/[uuid=uuid]', { uuid: g.product_uuid })}
                  onclick={giftPeekLink(g, opened)}
                  title={giftTitle(g)}
                >
                  {giftTitle(g)}{#if g.shop}<span class="shop">&nbsp;· {g.shop}</span>{/if}
                </a>
              {:else}
                <button
                  type="button"
                  class="title"
                  title={giftTitle(g)}
                  onclick={() => peekGift(g, opened)}
                >
                  {giftTitle(g)}
                </button>
              {/if}
              {#if noGiver(g)}
                {@const hint = t('gifts.planner.noGiverFor', { title: giftTitle(g) })}
                <button
                  type="button"
                  class="price no-giver"
                  aria-label={hint}
                  title={hint}
                  onclick={() => peekGift(g, opened)}
                >
                  {t('gifts.planner.noGiver')}
                </button>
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
                    ? g.status !== 'idea'
                      ? formatNumber(Number(g.price))
                      : t('gifts.planner.about', { amount: formatNumber(Number(g.price)) })
                    : t('gifts.planner.priceUnknown')}
                </button>
              {/if}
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
              <Menu
                label={t('gifts.planner.got.more', { title: giftTitle(g) })}
                items={giftItems(g)}
                align="end"
                {inSheet}
              >
                {#snippet trigger(props)}
                  <button
                    type="button"
                    class="more"
                    aria-label={t('gifts.planner.got.more', { title: giftTitle(g) })}
                    title={t('gifts.planner.got.more', { title: giftTitle(g) })}
                    {...props}
                  >
                    <Ellipsis />
                  </button>
                {/snippet}
              </Menu>
            </li>
          {/each}
        </ul>
      </Secret>
    {:else}
      <p class="none">{t('gifts.planner.noGifts')}</p>
    {/if}
    <div class="add" id="add-gift-{r.key}">
      <ProductPicker
        label={t('gifts.planner.addProductField')}
        hideLabel
        placeholder={t('gifts.planner.addProductField')}
        newText={(title: string) => t('gifts.pick.typed', { title })}
        bind:query={text}
        disabled={adding}
        onpick={(thing: PickedThing) => void add(thing)}
      />
    </div>
  </section>

  <section class="side">
    {#if veil === 'hide'}
      {#if r.members.length}{@render noteHead()}{/if}
      <p class="none hidden-note"><EyeOff />{t('gifts.planner.secretCell')}</p>
    {:else}
      <Secret
        key={r.key}
        hidden={veil === 'blur'}
        label={secretLabel}
        block
        veilOnly={!inSheet || gifts.length > 0}
      >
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

<!-- The gift note and earlier years: blurred together with the gifts, or not there. -->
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
                <!-- eslint-disable svelte/no-useless-mustaches -- spaces as text: Svelte trims them at the edges of a block -->
                {#each o.gave as g, i (i)}{#if i}{', '}{/if}{@render pastThing(
                    g
                  )}{#if g.price}{' '}({formatNumber(Number(g.price))}){/if}{/each}
              {/if}
              {#if o.gave.length && o.got.length}<br />{/if}
              {#if o.got.length}
                <span class="faint">{t('gifts.planner.pastGot')}</span>
                {#each o.got as g, i (i)}{#if i}{', '}{/if}{@render pastThing(
                    g
                  )}{#if g.amount && g.price}{' '}({formatNumber(
                      Number(g.price)
                    )}){/if}{#if g.to.length}{' '}({t('gifts.planner.pastTo', {
                      names: formatList(g.to)
                    })}){/if}{/each}
              {/if}
              <!-- eslint-enable svelte/no-useless-mustaches -->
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

  /* The name opens the gift's panel (its product, shops and history, and the gift's own
     fields). Only the text is the link, the rest of the line not. */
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

  /* A gift nobody is written down as giving: visible, without alarm (like over budget). */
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

  /* ⋯ on a gift: quiet until the line is hovered (always there on a touch screen). */
  .more {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 26px;
    height: 26px;
    border-radius: var(--radius-sm);
    color: var(--text-3);
    opacity: 0.35;
  }

  .more:hover,
  .more[aria-expanded='true'] {
    background: var(--surface-2);
    color: var(--text);
    opacity: 1;
  }

  .more:focus-visible,
  li:hover .more {
    opacity: 1;
  }

  .more :global(.lucide) {
    width: 14px;
    height: 14px;
  }

  @media (hover: none) {
    .more {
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
