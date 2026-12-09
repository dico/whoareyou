<!--
  «Hent fra Brønnøysund» / «Oppdater fra Brønnøysund» for a company's group (its ⋯ and the
  «Om …» card). Without an org number it searches Enhetsregisteret by the group's name (or a
  name or org number typed in) and lists main units and sub-units («Underenhet av …»); with
  one it looks that up at once. Then what the register says stands next to what the group
  has, a row per field with a tick (lib/domain/brreg.ts says which are ticked), and «Lagre»
  saves the ticked ones through the group's own save, the org number with them so the next
  update finds the same unit. A deleted or bankrupt unit says so before anything is saved.
  Only the name or number searched for leaves the server (domain/groups/brreg.ts).
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import ArrowLeft from '@lucide/svelte/icons/arrow-left';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Globe from '@lucide/svelte/icons/globe';
  import Hash from '@lucide/svelte/icons/hash';
  import Mail from '@lucide/svelte/icons/mail';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import Phone from '@lucide/svelte/icons/phone';
  import Search from '@lucide/svelte/icons/search';
  import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
  import Type from '@lucide/svelte/icons/type';
  import { untrack, type Component } from 'svelte';
  import type { BrregUnit } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { brregSearchQuery, brregUnitQuery, saveGroup } from '#lib/api/queries/groups.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Checkbox from '#lib/ui/Checkbox.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import { formatList, formatLongDate, parseDay } from '#lib/ui/format.ts';
  import Input from '#lib/ui/Input.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Status from '#lib/ui/Status.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import {
    brregPatch,
    brregRows,
    orgNumberText,
    tickedByDefault,
    type BrregField,
    type BrregGroup,
    type BrregRow
  } from './brreg.ts';
  import { errorText } from './error-text.ts';
  import { groupIcon } from './groups.ts';

  let {
    open = $bindable(false),
    group
  }: {
    open: boolean;
    group: BrregGroup & { uuid: string };
  } = $props();

  const save = createMutation(() => saveGroup);

  /** The search box, and the name searched for (set on «Søk»). */
  let query = $state('');
  let searched = $state('');
  /** The org number looked up: the group's own, or one typed in the search box. */
  let lookupNr = $state<string | null>(null);
  /** The unit picked from the hits (they carry everything; nothing more is asked). */
  let picked = $state<BrregUnit | null>(null);
  let step = $state<'search' | 'compare'>('search');
  /** Whether «Velg en annen» goes back to hits (else it starts a search by name). */
  let fromSearch = $state(false);
  let ticks = $state<Partial<Record<BrregField, boolean>>>({});
  let failure = $state('');

  const digits = (s: string) => s.replace(/\s/g, '');

  // Each time it opens: the group's org number looked up, or its name searched for.
  $effect(() => {
    if (!open) return;
    untrack(start);
  });

  function start() {
    const nr = digits(group.org_number ?? '');
    picked = null;
    ticks = {};
    failure = '';
    query = group.name;
    if (/^\d{9}$/.test(nr)) {
      lookupNr = nr;
      searched = '';
      fromSearch = false;
      step = 'compare';
    } else {
      lookupNr = null;
      searched = group.name.trim();
      step = 'search';
    }
  }

  const search = createQuery(() => ({
    ...brregSearchQuery(searched),
    enabled: open && step === 'search' && searched.length >= 2
  }));
  const lookup = createQuery(() => ({
    ...brregUnitQuery(lookupNr ?? ''),
    enabled: open && step === 'compare' && !picked && lookupNr !== null
  }));

  const unit = $derived(step === 'compare' ? (picked ?? lookup.data ?? null) : null);
  const rows = $derived(unit ? brregRows(group, unit) : []);
  const offered = $derived(rows.filter((r) => r.state !== 'same'));
  const same = $derived(rows.filter((r) => r.state === 'same'));
  const ticked = (row: BrregRow) => ticks[row.key] ?? tickedByDefault(row);
  const anyTicked = $derived(offered.some(ticked));

  const lookupError = $derived.by(() => {
    if (step !== 'compare' || picked || !lookup.error) return '';
    const e = lookup.error;
    // Not there, or not a real org number (the check digit is wrong): search by name instead
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) {
      return t('groups.brreg.notFound', { nr: orgNumberText(lookupNr ?? '') });
    }
    return t('groups.brreg.lookupFailed', { reason: errorText(e) });
  });

  function find(event: SubmitEvent) {
    event.preventDefault();
    const q = query.trim();
    if (/^\d{9}$/.test(digits(q))) {
      // An org number typed in: straight to it
      lookupNr = digits(q);
      picked = null;
      ticks = {};
      fromSearch = true;
      step = 'compare';
      return;
    }
    searched = q;
  }

  function pick(u: BrregUnit) {
    picked = u;
    ticks = {};
    failure = '';
    fromSearch = true;
    step = 'compare';
  }

  function back() {
    picked = null;
    failure = '';
    if (!searched) searched = (query.trim() || group.name).trim();
    step = 'search';
  }

  function submit() {
    if (!unit) return;
    failure = '';
    const values = brregPatch(rows, ticked);
    save.mutate(
      { uuid: group.uuid, values },
      {
        onSuccess: () => {
          open = false;
          toast(t('groups.brreg.saved'), { tone: 'ok' });
        },
        onError: (error) => {
          failure = t('groups.brreg.saveFailed', { reason: errorText(error) });
        }
      }
    );
  }

  const ICONS: Record<BrregField, Component> = {
    org_number: Hash,
    name: Type,
    address: MapPin,
    industry: groupIcon('company'),
    website: Globe,
    email: Mail,
    phone: Phone
  };
  const LABELS: Record<BrregField, () => string> = {
    org_number: () => t('groups.info.orgNumber'),
    name: () => t('groups.sheet.name'),
    address: () => t('groups.info.address'),
    industry: () => t('groups.info.industry'),
    website: () => t('groups.info.website'),
    email: () => t('groups.info.email'),
    phone: () => t('groups.info.phone')
  };
  const shown = (key: BrregField, value: string) =>
    key === 'org_number'
      ? orgNumberText(value)
      : key === 'website'
        ? value.replace(/^https?:\/\/(www\.)?/i, '')
        : value;

  const dayText = (d: string) => formatLongDate(parseDay(d));

  /** «Aksjeselskap · 913 560 825 · Stadsbygd» */
  const meta = (u: BrregUnit) =>
    [u.kind === 'sub' ? t('groups.brreg.sub') : u.form, orgNumberText(u.org_number), u.place]
      .filter(Boolean)
      .join(' · ');

  /** «Stiftet 8. april 2014 · 22 ansatte» */
  const facts = (u: BrregUnit) =>
    [
      u.founded ? t('groups.brreg.founded', { date: dayText(u.founded) }) : '',
      u.employees === 1
        ? t('groups.brreg.employeesOne')
        : u.employees
          ? t('groups.brreg.employees', { count: u.employees })
          : ''
    ]
      .filter(Boolean)
      .join(' · ');

  const warnings = (u: BrregUnit) =>
    [
      u.deleted ? t('groups.brreg.deletedLong', { name: u.name, date: dayText(u.deleted) }) : '',
      u.bankrupt ? t('groups.brreg.bankruptLong', { name: u.name }) : '',
      u.winding_up && !u.deleted ? t('groups.brreg.windingUpLong', { name: u.name }) : ''
    ].filter(Boolean);

  const title = $derived(group.org_number ? t('groups.brreg.update') : t('groups.brreg.fetch'));
</script>

{#snippet flags(u: BrregUnit)}
  {#if u.deleted}<Status tone="bad">{t('groups.brreg.deleted')}</Status>{/if}
  {#if u.bankrupt}<Status tone="bad">{t('groups.brreg.bankrupt')}</Status>{/if}
  {#if u.winding_up && !u.deleted}<Status tone="warn">{t('groups.brreg.windingUp')}</Status>{/if}
{/snippet}

<Sheet bind:open {title} description={t('groups.brreg.privacy')}>
  {#if step === 'search'}
    <form class="find" onsubmit={find} role="search">
      <Input
        label={t('groups.brreg.search')}
        hideLabel
        type="search"
        icon={Search}
        autocomplete="off"
        bind:value={query}
      />
      <Button type="submit" disabled={query.trim().length < 2}>
        {t('groups.brreg.searchButton')}
      </Button>
    </form>
    {#if search.isError}
      <FormError message={t('groups.brreg.searchFailed', { reason: errorText(search.error) })} />
    {:else if search.isPending && searched.length >= 2}
      <div class="pad"><Skeleton lines={4} /></div>
    {:else if search.data && !search.data.units.length}
      <p class="muted empty">{t('groups.brreg.none', { q: searched })}</p>
    {:else if search.data}
      <ul class="hits" aria-label={t('groups.brreg.hits')}>
        {#each search.data.units as u (u.org_number)}
          <li>
            <button type="button" class="hit" class:sub={u.kind === 'sub'} onclick={() => pick(u)}>
              <span class="hit-text">
                <span class="hit-name">{u.name}</span>
                <span class="small muted">{meta(u)}</span>
                {#if u.kind === 'sub' && u.parent}
                  <span class="small muted">
                    {t('groups.brreg.subOf', {
                      name: u.parent.name ?? orgNumberText(u.parent.org_number)
                    })}
                  </span>
                {/if}
                {#if u.deleted || u.bankrupt || u.winding_up}
                  <span class="flags">{@render flags(u)}</span>
                {/if}
              </span>
              <ChevronRight class="go" aria-hidden="true" />
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {:else}
    <FormError message={failure} />
    {#if lookupError}
      <FormError message={lookupError} />
      <Button icon={Search} onclick={back}>{t('groups.brreg.byName')}</Button>
    {:else if !unit}
      <div class="pad"><Skeleton lines={5} /></div>
    {:else}
      <div class="unit">
        <div class="unit-text">
          <span class="unit-name">{unit.name}</span>
          <span class="small muted">{meta(unit)}</span>
          {#if unit.kind === 'sub' && unit.parent}
            <span class="small muted">
              {t('groups.brreg.subOf', {
                name: unit.parent.name ?? orgNumberText(unit.parent.org_number)
              })}
            </span>
          {/if}
          {#if facts(unit)}<span class="small muted">{facts(unit)}</span>{/if}
        </div>
        <Button size="sm" variant="ghost" icon={fromSearch ? ArrowLeft : Search} onclick={back}>
          {fromSearch ? t('groups.brreg.other') : t('groups.brreg.byName')}
        </Button>
      </div>
      {#each warnings(unit) as w (w)}
        <p class="warning" role="alert"><TriangleAlert aria-hidden="true" />{w}</p>
      {/each}
      {#if offered.length}
        <section class="compare" aria-label={t('groups.brreg.what')}>
          <h3 class="what">{t('groups.brreg.what')}</h3>
          <ul class="rows">
            {#each offered as row (row.key)}
              {@const Icon = ICONS[row.key]}
              <li class="row">
                <Checkbox
                  label={LABELS[row.key]()}
                  hideLabel
                  bind:checked={() => ticked(row), (v: boolean) => (ticks[row.key] = v)}
                />
                <span class="row-icon"><Icon aria-hidden="true" /></span>
                <div class="row-text">
                  <span class="row-title">
                    {LABELS[row.key]()}
                    {#if row.state === 'differs'}
                      <Tag tone="accent">{t('groups.brreg.differs')}</Tag>
                    {:else}
                      <Tag tone="primary">{t('groups.brreg.new')}</Tag>
                    {/if}
                  </span>
                  <dl class="values">
                    <dt>{t('groups.brreg.register')}</dt>
                    <dd class="next">{shown(row.key, row.next)}</dd>
                    {#if row.now}
                      <dt>{t('groups.brreg.now')}</dt>
                      <dd class="now">{shown(row.key, row.now)}</dd>
                    {/if}
                  </dl>
                </div>
              </li>
            {/each}
          </ul>
        </section>
      {:else}
        <p class="muted empty">{t('groups.brreg.nothingNew', { name: group.name })}</p>
      {/if}
      {#if same.length}
        <p class="small muted same">
          {t('groups.brreg.same', { list: formatList(same.map((r) => LABELS[r.key]())) })}
        </p>
      {/if}
    {/if}
  {/if}
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    {#if step === 'compare'}
      <Button
        variant="primary"
        loading={save.isPending}
        disabled={!unit || !anyTicked}
        onclick={submit}
      >
        {t('groups.sheet.save')}
      </Button>
    {/if}
  {/snippet}
</Sheet>

<style>
  .find {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--s2);
    align-items: start;
    margin-bottom: var(--s3);
  }

  .pad {
    padding: var(--s2) 0;
  }

  .muted {
    color: var(--text-2);
  }

  .small {
    font-size: var(--t-sm);
  }

  .empty {
    padding: var(--s3) 0;
  }

  .hits,
  .rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .hits li + li {
    border-top: var(--hairline) solid var(--border);
  }

  .hit {
    display: flex;
    gap: var(--s3);
    align-items: center;
    width: 100%;
    min-height: var(--tap);
    padding: var(--s3) var(--s2);
    border-radius: var(--radius-md);
    text-align: start;
  }

  /* A sub-unit right after its main unit sits under it */
  .hit.sub {
    padding-inline-start: var(--s6);
  }

  .hit:hover {
    background: var(--surface-hover);
  }

  .hit:focus-visible {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }

  .hit-text,
  .unit-text,
  .row-text {
    display: grid;
    gap: calc(var(--s1) / 2);
    flex: 1;
    min-width: 0;
  }

  .hit-name,
  .unit-name {
    font-weight: 550;
    overflow-wrap: anywhere;
  }

  .unit-name {
    font-size: var(--t-md);
  }

  .flags {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1);
    padding-top: var(--s1);
  }

  .hit :global(.go) {
    flex-shrink: 0;
    width: var(--icon-sm);
    height: var(--icon-sm);
    color: var(--text-3);
  }

  .unit {
    display: flex;
    gap: var(--s3);
    align-items: flex-start;
    padding: var(--s3);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .warning {
    display: flex;
    gap: var(--s2);
    align-items: flex-start;
    margin-top: var(--s3);
    padding: var(--s3);
    border-radius: var(--radius-md);
    background: var(--bad-subtle);
    color: var(--bad);
    font-size: var(--t-sm);
  }

  .warning :global(svg) {
    flex-shrink: 0;
    width: var(--icon-sm);
    height: var(--icon-sm);
    margin-top: calc(var(--s1) / 2);
  }

  .compare {
    margin-top: var(--s4);
  }

  .what {
    margin: 0 0 var(--s1);
    color: var(--text-2);
    font-size: var(--t-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .row {
    display: flex;
    gap: var(--s3);
    align-items: flex-start;
    padding: var(--s3) 0;
    border-top: var(--hairline) solid var(--border);
  }

  .row :global(.check) {
    min-height: 0;
    padding-top: calc(var(--s1) / 2);
  }

  .row-icon {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    padding-top: calc(var(--s1) / 2);
    color: var(--text-3);
  }

  .row-icon :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .row-title {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    align-items: center;
    font-weight: 550;
  }

  /* «Brønnøysund» and «Nå» as a small table: the label column as wide as the longer word */
  .values {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: calc(var(--s1) / 2) var(--s3);
    margin: 0;
    font-size: var(--t-sm);
  }

  dt {
    color: var(--text-3);
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .now {
    color: var(--text-2);
  }

  .same {
    margin-top: var(--s3);
  }
</style>
