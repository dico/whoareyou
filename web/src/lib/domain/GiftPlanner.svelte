<!--
  Gaver (draft 03c, C): the plan for one occasion. On top the occasion (a menu to switch it),
  when it is, and ⋯ for the rare things. Then «Gitt | Fått | Forslag» and one line: what is spent
  of the budget, what the family got, or how many suggestions and what they cost. «Gitt» is the
  plan of what is bought and given: the recipients, a row each, with their gifts (every gift on a
  row counts; «Idé» is only its first step), the budget (changed right in the row) and the status
  in five steps; a row opens in place, on a phone in a sheet. Under them «Legg til mottaker»
  and the grid for everyone at once.
  «Fått» has the same shape: a card per family member with a row per gift (ReceivedNotes),
  and the bar says how many gifts from how many givers, with «Per mottaker | Per giver».
  «Forslag» (?modus=forslag; the old ?modus=ideer still works) is the products found for no one
  yet (SharedIdeas: found in a shop, kept for this kind of occasion from year to year, given to
  someone later with «Gi til …»), as a table to sort and search. «Gitt» does not mention them:
  its field finds any product. The occasion's «Retning» decides which tabs there are: only
  «Fått» for one that only receives (a birthday), «Gitt» and «Forslag» for one that only gives.
  The occasion's page under Gaver › Anledninger (/gifts/events/<uuid>; /gifts leads here for
  the next one). The occasion is the heading, and its ⌄ switches to another, with «Ny anledning»
  at the bottom; when it is over and nothing is coming, «Planlegg Jul 2026» stands by ⋯. ?modus=fatt opens
  «Fått» (the default from the occasion's day on), ?modus=forslag «Forslag», ?add=gift (the + sheet) the gift sheet, and
  ?person=<uuid> (the person page's gift card) opens that person's row and scrolls to it, or
  shows their history in a sheet when they are not on the list. ⋯ also has «Last ned CSV» and
  «Skriv ut» (gift-export.ts, GiftPrint). How the household's gifts show (only theirs, never
  anyone else's: docs/gifts.md «Blurring») is chosen in ⋯: «Vis dem», «Gjør uskarpe» (the
  first time) or «Skjul dem» (secret.svelte.ts). The eye beside ⋯ goes round the three. At
  «Skjul» the household's rows and the private ideas are gone. The rows, the grid, the phone's
  sheet, the file and the paper all follow it.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import { MediaQuery, SvelteSet } from 'svelte/reactivity';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Download from '@lucide/svelte/icons/download';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import Eye from '@lucide/svelte/icons/eye';
  import EyeDashed from '@lucide/svelte/icons/eye-dashed';
  import EyeOff from '@lucide/svelte/icons/eye-off';
  import Gift from '@lucide/svelte/icons/gift';
  import Info from '@lucide/svelte/icons/info';
  import List from '@lucide/svelte/icons/list';
  import ListPlus from '@lucide/svelte/icons/list-plus';
  import Plus from '@lucide/svelte/icons/plus';
  import Printer from '@lucide/svelte/icons/printer';
  import Settings2 from '@lucide/svelte/icons/settings-2';
  import Wallet from '@lucide/svelte/icons/wallet';
  import type { GiftCard, GiftOccasion, PlanRecipient } from '#contracts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import {
    addRecipients,
    deleteRecipient,
    historyQuery,
    planningQuery,
    saveGift,
    saveRecipient,
    type RecipientValues
  } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { downloadCsv } from '#lib/ui/data-table.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatKroner } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Popover from '#lib/ui/Popover.svelte';
  import {
    GIFT_LEVELS,
    giftLevel,
    giftVeil,
    nextLevel,
    setGiftLevel,
    useGiftLevel
  } from '#lib/ui/secret.svelte.ts';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import EventSheet from './EventSheet.svelte';
  import { exportCsv, exportDate, exportRows } from './gift-export.ts';
  import GiftHistory from './GiftHistory.svelte';
  import GiftPrint from './GiftPrint.svelte';
  import GiftSheet from './GiftSheet.svelte';
  import GiftsNav from './GiftsNav.svelte';
  import LinkGiverSheet from './LinkGiverSheet.svelte';
  import MergeProductSheet from './MergeProductSheet.svelte';
  import PlanBudget from './PlanBudget.svelte';
  import PlanDetail from './PlanDetail.svelte';
  import PlanGrid from './PlanGrid.svelte';
  import PlanRow from './PlanRow.svelte';
  import PlanSteps from './PlanSteps.svelte';
  import { peekGift, productPeekOpen } from './product-peek.svelte.ts';
  import ReceivedNotes from './ReceivedNotes.svelte';
  import RecipientSheet from './RecipientSheet.svelte';
  import SharedIdeas from './SharedIdeas.svelte';
  import SwapProductSheet from './SwapProductSheet.svelte';
  import TakeOverSheet from './TakeOverSheet.svelte';
  import {
    focusAddField,
    formatNumber,
    giverKey,
    giverless,
    isReady,
    kroner,
    membersOf,
    recipientName,
    stepSaves,
    stepSummary,
    type Step
  } from './gift-plan.ts';
  import { nextChristmas, occasionIcon, occasionLabel, occasionLine } from './gifts.ts';
  import { fullName } from './people.ts';
  import { errorText } from './error-text.ts';

  let { event }: { event: string } = $props();

  const plan = createQuery(() => planningQuery(event));
  const data = $derived(plan.data);
  const occasion = $derived(data?.occasion ?? null);
  const allRecipients = $derived(data?.recipients ?? []);

  // ── How much of the gifts shows (the eye by ⋯, secret.svelte.ts) ─────────────
  const me = createQuery(() => meQuery());
  $effect.pre(() => {
    if (me.data) useGiftLevel(me.data.user.uuid);
  });
  const level = $derived(giftLevel());
  /**
   * At «Skjul» the household's own rows are gone as well (the owner's note, 9 Dec: hide it
   * quickly when they come into the room), and the sums and counts are without them.
   */
  const recipients = $derived(
    level === 'hide' ? allRecipients.filter((r) => !r.hidden_from) : allRecipients
  );

  const phone = new MediaQuery('(width <= 767px)');

  // ── Links ─────────────────────────────────────────────────────────────────
  type Modus = 'gitt' | 'fatt' | 'forslag';
  type Change = { event?: string | null; modus?: Modus | null };
  function hrefWith(change: Change): string {
    // A one-off copy to build a link from, not state.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const next = new URLSearchParams(page.url.search);
    next.delete('add');
    next.delete('person');
    if (change.modus !== undefined) {
      if (change.modus) next.set('modus', change.modus);
      else next.delete('modus');
    }
    if (change.event !== undefined) next.delete('modus');
    const target = change.event === undefined ? event : change.event;
    next.delete('event');
    const path = target
      ? resolve('/gifts/events/[uuid=uuid]', { uuid: target })
      : resolve('/gifts/events');
    const query = next.toString();
    return path + (query ? `?${query}` : '');
  }
  function go(change: Change, replace = false) {
    // eslint-disable-next-line svelte/no-navigation-without-resolve -- hrefWith resolves the path
    return goto(hrefWith(change), { replace, reset: false });
  }

  // ── Gitt | Fått | Forslag ───────────────────────────────────────────────────
  /** Today as YYYY-MM-DD, the way the plan has its dates. */
  function todayKey(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
  /** From the occasion's day on, what the family got is what is written down. */
  const isPast = $derived(Boolean(occasion?.date && occasion.date.slice(0, 10) <= todayKey()));
  /**
   * Over, and nothing coming: Gaver opened the last occasion (Julen 2025), so the next one is
   * offered right by the heading, not only in ⌄ and on the list (the owner's note, 9 Dec).
   */
  const nothingComing = $derived(
    isPast && !(data?.occasions ?? []).some((o) => o.date && o.date.slice(0, 10) >= todayKey())
  );
  /**
   * The occasion's direction decides the tabs (the owner's decision, 20 Dec): «Kun mottatte
   * gaver» (a birthday at home) has only «Fått»; «Kun gitte gaver» has «Gitt» and «Forslag».
   */
  const gives = $derived((occasion?.directions ?? 'both') !== 'incoming');
  const gets = $derived((occasion?.directions ?? 'both') !== 'outgoing');
  const allowed = $derived<Modus[]>([
    ...(gives ? (['gitt'] as const) : []),
    ...(gets ? (['fatt'] as const) : []),
    ...(gives ? (['forslag'] as const) : [])
  ]);
  /** The tab without ?modus: «Fått» from the occasion's day on, or the only one there is. */
  const firstModus = $derived<Modus>(!gives ? 'fatt' : !gets ? 'gitt' : isPast ? 'fatt' : 'gitt');
  const modus = $derived.by((): Modus => {
    let param = page.url.searchParams.get('modus');
    // Links from before the tab was «Forslag».
    if (param === 'ideer') param = 'forslag';
    return allowed.find((m) => m === param) ?? firstModus;
  });
  /** At «Skjul» the private ideas are gone (and not counted); everyone's ideas stay. */
  const ideas = $derived(
    (data?.shared_ideas ?? []).filter(
      (i) => giftVeil(`idea:${i.uuid}`, i.visibility === 'private') !== 'hide'
    )
  );
  const modes = $derived(
    [
      { value: 'gitt' as const, label: `${t('gifts.planner.given')} ${recipients.length}` },
      {
        value: 'fatt' as const,
        label: `${t('gifts.planner.received')} ${data?.received.length ?? 0}`
      },
      { value: 'forslag' as const, label: `${t('gifts.planner.ideaTab.tab')} ${ideas.length}` }
    ].filter((m) => allowed.includes(m.value))
  );
  /**
   * «Forslag»: what they cost together, of those that show now (a blurred one's price is
   * hidden with it).
   */
  const ideaTotal = $derived(
    ideas.reduce(
      (sum, i) =>
        giftVeil(`idea:${i.uuid}`, i.visibility === 'private') === 'none'
          ? sum + Number(i.price ?? 0)
          : sum,
      0
    )
  );

  /** «Fått»: per family member, or per giver. */
  let gotView = $state<'to' | 'from'>('to');
  const gotViews = $derived([
    { value: 'to' as const, label: t('gifts.planner.got.perRecipient') },
    { value: 'from' as const, label: t('gifts.planner.got.perGiver') }
  ]);
  const givers = $derived(new Set((data?.received ?? []).map(giverKey)).size);

  // ── Money ───────────────────────────────────────────────────────────────
  const money = $derived(
    level === 'hide' && data
      ? {
          budget: recipients.reduce((sum, r) => sum + Number(r.budget ?? 0), 0),
          spent: recipients.reduce((sum, r) => sum + r.spent, 0),
          planned: recipients.reduce((sum, r) => sum + r.planned, 0)
        }
      : (data?.money ?? { budget: 0, spent: 0, planned: 0 })
  );
  const cap = $derived(kroner(occasion?.budget));
  /**
   * What the bar at the top measures against: the occasion's own budget when it has one (the
   * owner's decision, 14 Dec), else the sum of the recipients' budgets.
   */
  const target = $derived(cap ?? money.budget);
  /** Without any budget it only says what is spent: no bar, nothing «over». */
  const hasBudget = $derived(target > 0);
  const left = $derived(target - money.spent);
  const ready = $derived(recipients.filter(isReady).length);
  const max = $derived(Math.max(target, money.spent + money.planned, 1));

  // ── Rows: open in place, on a phone in a sheet ─────────────────────────
  const open = new SvelteSet<string>();
  let sheetKey = $state<string | null>(null);
  const sheetRow = $derived(recipients.find((r) => r.key === sheetKey) ?? null);
  function toggle(r: PlanRecipient) {
    if (phone.current) {
      sheetKey = r.key;
      return;
    }
    if (open.has(r.key)) open.delete(r.key);
    else open.add(r.key);
  }

  // Gifts nobody is written down as giving (the owner's note, 9 Dec): «2 uten giver» in
  // the summary shows only their rows, opened, each with «fra?» on the gift.
  const giverlessCount = $derived(
    occasion ? recipients.reduce((n, r) => n + giverless(r, occasion.uuid).length, 0) : 0
  );
  let onlyGiverless = $state(false);
  const filtering = $derived(onlyGiverless && giverlessCount > 0);
  const shown = $derived(
    filtering && occasion
      ? recipients.filter((r) => giverless(r, occasion.uuid).length)
      : recipients
  );
  function showGiverless() {
    onlyGiverless = !filtering;
    if (onlyGiverless && !phone.current) for (const r of shown) open.add(r.key);
  }

  // A new occasion starts closed.
  $effect(() => {
    void occasion?.uuid;
    untrack(() => {
      open.clear();
      sheetKey = null;
      onlyGiverless = false;
    });
  });
  // A product's or a gift's panel cannot be used under the phone's row sheet: the sheet gives
  // way, and comes back when the panel is closed (after «Slett gaven» too, without the gift).
  let resumeKey: string | null = null;
  $effect(() => {
    const peeking = productPeekOpen();
    untrack(() => {
      if (peeking && sheetKey) {
        resumeKey = sheetKey;
        sheetKey = null;
      } else if (!peeking && resumeKey) {
        if (phone.current) sheetKey = resumeKey;
        resumeKey = null;
      }
    });
  });

  const addRecs = createMutation(() => addRecipients);
  const saveRec = createMutation(() => saveRecipient);
  const removeRec = createMutation(() => deleteRecipient);
  const save = createMutation(() => saveGift);

  /** A change to a recipient: their row, or a row made for one who has none yet. */
  async function change(r: PlanRecipient, values: RecipientValues) {
    if (r.uuid) return saveRec.mutateAsync({ uuid: r.uuid, values });
    if (!occasion) return;
    return addRecs.mutateAsync({
      event: occasion.uuid,
      recipients: [{ ...membersOf(r), ...values }]
    });
  }
  const setBudget = (r: PlanRecipient, budget: number | null) => change(r, { budget });
  const setComment = (r: PlanRecipient, comment: string | null) => change(r, { comment });

  async function add(values: RecipientValues) {
    if (!occasion) return;
    await addRecs.mutateAsync({ event: occasion.uuid, recipients: [values] });
  }

  /** The steps in the phone's sheet (PlanRow has the same on its line). */
  function setStep(r: PlanRecipient, step: Step, onlyBehind: boolean) {
    if (!occasion) return;
    for (const change of stepSaves(r, occasion.uuid, step, onlyBehind)) save.mutate(change);
  }

  // ── Rename ───────────────────────────────────────────────────────────────
  let renameOpen = $state(false);
  let renaming = $state<PlanRecipient | null>(null);
  let renameText = $state('');
  function rename(r: PlanRecipient) {
    renaming = r;
    renameText = r.label ?? '';
    sheetKey = null;
    renameOpen = true;
  }
  async function saveName(e: SubmitEvent) {
    e.preventDefault();
    if (!renaming) return;
    await change(renaming, { label: renameText.trim() || null });
    renameOpen = false;
  }

  /** Off the list, with their gifts at the occasion (it says how many first). */
  async function remove(r: PlanRecipient) {
    if (!r.uuid) return;
    const name = recipientName(r);
    const count = r.gifts.filter((g) => g.event_uuid === occasion?.uuid).length;
    const ok = await confirmDialog({
      title: t('gifts.planner.removeConfirm', { name }),
      text:
        count === 0
          ? t('gifts.planner.removeTextNone', { name })
          : count === 1
            ? t('gifts.planner.removeTextOne', { name })
            : t('gifts.planner.removeText', { name, count }),
      confirmLabel: t('gifts.planner.remove'),
      danger: true
    });
    if (!ok) return;
    removeRec.mutate(
      { uuid: r.uuid },
      {
        onSuccess: () => {
          sheetKey = null;
          toast(t('gifts.planner.removed', { name }));
        }
      }
    );
  }

  // ── ?person=<uuid>: from the person page's gift card ─────────────────────
  /** Someone asked for who is not on the list: their history, in a sheet. */
  let historyFor = $state<string | null>(null);
  /** The row just opened for them, marked for a moment. */
  let flash = $state<string | null>(null);
  const historyOf = createQuery(() => ({
    ...historyQuery(historyFor ?? ''),
    enabled: Boolean(historyFor)
  }));

  function showRow(r: PlanRecipient) {
    if (phone.current) sheetKey = r.key;
    else open.add(r.key);
    flash = r.key;
    setTimeout(() => (flash = null), 2400);
    requestAnimationFrame(() =>
      document
        .getElementById(`plan-row-${r.key}`)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    );
  }

  $effect(() => {
    const asked = page.url.searchParams.get('person');
    if (!asked || !data) return;
    untrack(() => {
      const r = recipients.find((x) => x.members.some((m) => m.uuid === asked));
      if (r) showRow(r);
      else historyFor = asked;
      void go(r && modus !== 'gitt' ? { modus: 'gitt' } : {}, true);
    });
  });

  async function addAsked() {
    const uuid = historyFor;
    if (!uuid || !occasion) return;
    await add({ contact_uuids: [uuid] });
    historyFor = null;
    const fresh = (await plan.refetch()).data?.recipients ?? [];
    const r = fresh.find((x) => x.members.some((m) => m.uuid === uuid));
    if (r) showRow(r);
  }

  const LEVEL_ICONS = { show: Eye, blur: EyeDashed, hide: EyeOff } as const;
  const levelLabel = $derived(
    t('gifts.planner.levelNow', {
      title: t('gifts.planner.level'),
      level: t(`gifts.planner.levelIs.${level}`)
    })
  );
  /** The eye goes round: Vis → Uskarpt → Skjul → Vis. */
  const quickLevel = $derived(nextLevel(level));
  const levelItems: MenuItem[] = $derived([
    { separator: true } as const,
    { heading: t('gifts.planner.level') },
    ...GIFT_LEVELS.map((l) => ({
      label: t(`gifts.planner.levels.${l}`),
      hint: t(`gifts.planner.levelHints.${l}`),
      icon: LEVEL_ICONS[l],
      selected: level === l,
      onselect: () => setGiftLevel(l)
    }))
  ]);

  // ── CSV and print ───────────────────────────────────────────────────────
  /** Blurred or hidden now: such a recipient's gifts stay hidden in the file and on paper. */
  const veiled = (r: PlanRecipient) => giftVeil(r.key, Boolean(r.hidden_from)) !== 'none';
  const rows = $derived(data ? exportRows(data, veiled) : []);
  function hiddenNote() {
    if (rows.some((r) => r.secret)) toast(t('gifts.export.hiddenNote'));
  }
  function exportFile() {
    if (!data?.occasion) return;
    downloadCsv(data.occasion.name, exportCsv(data, rows));
    hiddenNote();
  }
  /** «Skriv ut»: the list is drawn first, then the browser prints it (GiftPrint). */
  let printing = $state(false);
  async function printList() {
    hiddenNote();
    printing = true;
    await tick();
    window.print();
  }

  // ── Sheets (one at a time) ────────────────────────────────────────────────
  let giftOpen = $state(false);
  let giftCopy = $state<GiftCard | null>(null);
  let swapOpen = $state(false);
  let swapGift = $state<GiftCard | null>(null);
  let mergeOpen = $state(false);
  let mergeGift = $state<GiftCard | null>(null);
  let linkOpen = $state(false);
  let linkName = $state('');
  let eventOpen = $state(false);
  let eventEdit = $state<GiftOccasion | null>(null);
  let takeOpen = $state(false);
  let addOpen = $state(false);

  function addGift() {
    giftCopy = null;
    giftOpen = true;
  }
  /** A gift in someone's history (not on the list): its panel, in place of the sheet. */
  function openPastGift(gift: GiftCard) {
    historyFor = null;
    peekGift(gift, { plan: occasion ? { event: occasion.uuid, row: null } : null });
  }
  /** «Dupliser»: the same gift as a new one, for someone else or another occasion. */
  function copyGift(gift: GiftCard) {
    sheetKey = null;
    giftCopy = gift;
    giftOpen = true;
  }
  function swapProduct(gift: GiftCard) {
    giftOpen = false;
    swapGift = gift;
    swapOpen = true;
  }
  function mergeProduct(gift: GiftCard) {
    mergeGift = gift;
    mergeOpen = true;
  }
  function linkGiver(name: string) {
    linkName = name;
    linkOpen = true;
  }
  function newEvent() {
    eventEdit = null;
    eventOpen = true;
  }
  function editEvent() {
    eventEdit = occasion;
    eventOpen = true;
  }

  // The + sheet links here with ?add=gift: a new gift for the occasion shown, once it is known.
  $effect(() => {
    if (page.url.searchParams.get('add') !== 'gift' || !data) return;
    untrack(() => {
      addGift();
      void go({}, true);
    });
  });

  const occasionItems: MenuItem[] = $derived([
    ...(data?.occasions ?? []).slice(0, 12).map((o) => ({
      label: occasionLabel(o),
      icon: occasionIcon(o.event_type),
      selected: o.uuid === occasion?.uuid,
      onselect: () => void go({ event: o.uuid })
    })),
    { separator: true } as const,
    { label: t('gifts.planner.allOccasions'), icon: List, href: resolve('/gifts/events') },
    { label: t('gifts.planner.newOccasion'), icon: Plus, onselect: newEvent }
  ]);

  // «Ta med fra tidligere år»: the last three years, not only the same occasion last year.
  // Only where the family gives: an occasion that only receives has no list and no budget.
  const moreItems: MenuItem[] = $derived([
    ...(gives
      ? [
          {
            label: t('gifts.planner.takeOverEarlier'),
            icon: ListPlus,
            onselect: () => (takeOpen = true)
          },
          {
            label: cap === null ? t('gifts.planner.capSet') : t('gifts.planner.capEdit'),
            icon: Wallet,
            onselect: editEvent
          }
        ]
      : []),
    { label: t('gifts.export.csv'), icon: Download, onselect: exportFile },
    { label: t('gifts.export.print'), icon: Printer, onselect: () => void printList() },
    { separator: true } as const,
    { label: t('gifts.planner.editOccasion'), icon: Settings2, onselect: editEvent },
    { label: t('gifts.planner.newOccasion'), icon: Plus, onselect: newEvent },
    ...levelItems
  ]);

  const christmas = $derived(nextChristmas());
  const OccasionIcon = $derived(occasionIcon(occasion?.event_type ?? 'other'));
  const tip = $derived(
    [
      t('gifts.planner.info'),
      cap === null
        ? t('gifts.planner.infoSum')
        : money.budget > 0
          ? t('gifts.planner.infoCap', { sum: formatNumber(money.budget) })
          : t('gifts.planner.infoCapOnly')
    ]
      .filter(Boolean)
      .join(' ')
  );
</script>

<GiftsNav current="events" />
<PageHeader
  title={occasion?.name ?? t('gifts.title')}
  phoneTitle={t('gifts.title')}
  back={{ href: resolve('/gifts/events'), label: t('gifts.planner.occasions') }}
  showOnPhone
>
  {#snippet titleEnd()}
    {#if data?.occasions.length}
      <Menu label={t('gifts.planner.switchOccasion')} items={occasionItems} align="start">
        {#snippet trigger(props)}
          <IconButton icon={ChevronDown} label={t('gifts.planner.switchOccasion')} {...props} />
        {/snippet}
      </Menu>
    {/if}
  {/snippet}
  {#if occasion}
    <span class="when"><OccasionIcon />{occasionLine(occasion)}</span>
  {/if}
  {#snippet actions()}
    {#if occasion}
      {#if nothingComing}
        <Button icon={Plus} onclick={newEvent}>
          {t('gifts.plan.planChristmas', { name: christmas.name })}
        </Button>
      {/if}
      <IconButton
        icon={LEVEL_ICONS[level]}
        label={t(`gifts.planner.quick.${quickLevel}`)}
        title={levelLabel}
        onclick={() => setGiftLevel(quickLevel)}
      />
      <Menu label={t('ui.moreActions')} items={moreItems}>
        {#snippet trigger(props)}
          <IconButton icon={Ellipsis} label={t('ui.moreActions')} {...props} />
        {/snippet}
      </Menu>
    {/if}
  {/snippet}
</PageHeader>

{#if !data && plan.error}
  <Card>
    <EmptyState compact title={errorText(plan.error)}>
      {#snippet action()}
        <Button onclick={() => plan.refetch()}>{t('ui.retry')}</Button>
      {/snippet}
    </EmptyState>
  </Card>
{:else if !data}
  <div class="loading" aria-busy="true">
    <Skeleton lines={2} />
    <Skeleton lines={5} />
  </div>
{:else if !occasion}
  <Card>
    <EmptyState icon={Gift} title={t('gifts.plan.noneTitle')} text={t('gifts.plan.noneText')}>
      {#snippet action()}
        <Button variant="primary" onclick={newEvent}>
          {t('gifts.plan.planChristmas', { name: christmas.name })}
        </Button>
      {/snippet}
    </EmptyState>
  </Card>
{:else}
  <div class="cbar">
    {#if modes.length > 1}
      <Segmented
        label={t('gifts.title')}
        options={modes}
        value={modus}
        onchange={(v: Modus) => void go({ modus: v === firstModus ? null : v }, true)}
      />
    {/if}
    {#if modus === 'gitt'}
      <div class="sum" class:over={hasBudget && left < 0}>
        {#if hasBudget}
          <span class="b">
            <b>{formatNumber(money.spent)}</b>
            <span class="muted">
              {t('gifts.planner.budgetOf', { budget: formatNumber(target) })}
            </span>
          </span>
          <span class="bar" class:over={left < 0} aria-hidden="true">
            <span class="fill" style:width="{(money.spent / max) * 100}%"></span>
            <span class="planned" style:width="{(money.planned / max) * 100}%"></span>
          </span>
          <span class="b" class:bad={left < 0}>
            {left < 0
              ? t('gifts.planner.over', { amount: formatNumber(-left) })
              : t('gifts.planner.left', { amount: formatNumber(left) })}
          </span>
        {:else}
          <span class="b">
            <span class="muted">{t('gifts.planner.spentLabel')}</span>
            <b>{formatNumber(money.spent)}</b>
          </span>
          <span class="spacer"></span>
        {/if}
        {#if recipients.length}
          <span class="b muted wide">
            · {t('gifts.planner.ready', { ready, count: recipients.length })}
          </span>
        {/if}
        {#if giverlessCount}
          <button
            type="button"
            class="b no-giver"
            aria-pressed={filtering}
            title={t('gifts.planner.noGiverFilter')}
            onclick={showGiverless}
          >
            · {t('gifts.planner.noGiverCount', { count: giverlessCount })}
          </button>
        {/if}
        <Popover label={t('gifts.planner.colBudget')} align="end" width="20rem">
          {#snippet trigger(props)}
            <IconButton icon={Info} label={t('gifts.planner.colBudget')} size="sm" {...props} />
          {/snippet}
          <p class="tip">{tip}</p>
          {#if money.planned}
            <p class="tip">
              {t('gifts.planner.notOrdered', { amount: formatNumber(money.planned) })}
            </p>
          {/if}
        </Popover>
      </div>
      <Button variant="primary" icon={Plus} onclick={() => (addOpen = true)}>
        {t('gifts.planner.recipient')}
      </Button>
    {:else if modus === 'forslag'}
      <div class="sum">
        <span class="b" class:muted={!ideas.length}>
          {ideas.length === 0
            ? t('gifts.planner.ideaTab.none')
            : ideas.length === 1
              ? t('gifts.planner.ideaTab.countOne')
              : t('gifts.planner.ideaTab.count', { count: ideas.length })}
        </span>
        {#if ideaTotal > 0}
          <span class="b muted">
            · {t('gifts.planner.ideaTab.total', { amount: formatKroner(ideaTotal) })}
          </span>
        {/if}
        <Popover label={t('gifts.planner.shared')} align="start" width="20rem">
          {#snippet trigger(props)}
            <IconButton icon={Info} label={t('gifts.planner.shared')} size="sm" {...props} />
          {/snippet}
          <p class="tip">{t('gifts.planner.sharedLead')}</p>
        </Popover>
      </div>
    {:else}
      <div class="sum">
        <span class="b" class:muted={!data.received.length}>
          {data.received.length
            ? t('gifts.planner.got.summary', { count: data.received.length, givers })
            : t('gifts.planner.got.none')}
        </span>
        <Popover label={t('gifts.planner.received')} align="start" width="20rem">
          {#snippet trigger(props)}
            <IconButton icon={Info} label={t('gifts.planner.received')} size="sm" {...props} />
          {/snippet}
          <p class="tip">{t('gifts.planner.got.help')}</p>
        </Popover>
        <span class="spacer"></span>
        <Segmented
          label={t('gifts.planner.received')}
          options={gotViews}
          bind:value={gotView}
          size="sm"
        />
      </div>
    {/if}
  </div>

  {#if modus === 'forslag'}
    <SharedIdeas event={occasion.uuid} {ideas} {recipients} family={data.family} />
  {:else if modus === 'fatt'}
    <ReceivedNotes
      event={occasion.uuid}
      honorees={occasion.honorees.map((h) => ({ uuid: h.uuid, name: fullName(h) }))}
      received={data.received}
      family={data.family}
      view={gotView}
      {recipients}
      oncopy={copyGift}
      onswap={swapProduct}
      onmerge={mergeProduct}
      onlink={linkGiver}
    />
  {:else if !recipients.length}
    <Card>
      <div class="empty">
        <IconTile icon={ListPlus} />
        <h2>{t('gifts.planner.emptyTitle')}</h2>
        <div class="empty-actions">
          <Button variant="primary" icon={ListPlus} onclick={() => (takeOpen = true)}>
            {t('gifts.planner.takeOverEarlier')}
          </Button>
          <Button icon={Plus} onclick={() => (addOpen = true)}>
            {t('gifts.planner.recipient')}
          </Button>
        </div>
      </div>
    </Card>
  {:else}
    <div class="head" aria-hidden="true">
      <span></span><span></span>
      <span>{t('gifts.planner.colWho')}</span>
      <span>{t('gifts.planner.colGift')}</span>
      <span>{t('gifts.planner.colBudget')}</span>
      <span>{t('gifts.planner.colStatus')}</span>
    </div>
    <div class="rows">
      {#each shown as r (r.key)}
        <PlanRow
          {r}
          highlight={flash === r.key}
          event={occasion.uuid}
          family={data.family}
          open={open.has(r.key) || sheetKey === r.key}
          inline={!phone.current}
          ontoggle={() => toggle(r)}
          onbudget={setBudget}
          onrename={rename}
          onremove={remove}
          oncopy={copyGift}
          onmerge={mergeProduct}
        />
      {/each}
    </div>
    <button type="button" class="add-row" onclick={() => (addOpen = true)}>
      <Plus />{t('gifts.planner.addRecipient')}
    </button>
    <PlanGrid {recipients} onbudget={setBudget} oncomment={setComment} />
  {/if}
{/if}

{#if occasion}
  <RecipientSheet bind:open={addOpen} onadd={add} />
{/if}

{#if data?.occasion}
  <GiftPrint bind:printing plan={data} {rows} date={exportDate(data)} />
{/if}

<!-- Someone from their person page who is not on the list: what they got and gave. -->
<Sheet
  open={Boolean(historyFor)}
  title={historyOf.data ? fullName(historyOf.data.person) : t('gifts.history')}
  description={occasion ? t('gifts.planner.notOnList', { name: occasion.name }) : undefined}
  onclose={() => (historyFor = null)}
>
  {#if historyFor}
    <GiftHistory
      uuid={historyFor}
      {occasion}
      head={false}
      family={data?.family ?? []}
      onedit={openPastGift}
    />
  {/if}
  {#snippet footer()}
    <Button onclick={() => (historyFor = null)}>{t('common.close')}</Button>
    {#if occasion}
      <Button variant="primary" icon={Plus} loading={addRecs.isPending} onclick={addAsked}>
        {t('gifts.planner.addToList')}
      </Button>
    {/if}
  {/snippet}
</Sheet>

{#if phone.current && occasion}
  <Sheet
    open={Boolean(sheetRow)}
    title={sheetRow ? recipientName(sheetRow) : ''}
    onclose={() => (sheetKey = null)}
  >
    {#if sheetRow}
      <div class="sheet-top">
        <PlanBudget
          spent={sheetRow.spent}
          planned={sheetRow.planned}
          budget={kroner(sheetRow.budget)}
          name={recipientName(sheetRow)}
          hideSpent={giftVeil(sheetRow.key, Boolean(sheetRow.hidden_from)) === 'hide'}
          onsave={(b: number | null) => setBudget(sheetRow, b)}
        />
        {#if !stepSummary(sheetRow).several}
          <PlanSteps
            step={sheetRow.status}
            name={recipientName(sheetRow)}
            onset={(s: Step) => setStep(sheetRow, s, false)}
            onadvance={(s: Step) => setStep(sheetRow, s, true)}
            onopen={() => focusAddField(sheetRow.key)}
          />
        {/if}
      </div>
      <PlanDetail
        r={sheetRow}
        event={occasion.uuid}
        family={data?.family ?? []}
        inSheet
        oncopy={copyGift}
        onmerge={(g: GiftCard) => {
          sheetKey = null;
          mergeProduct(g);
        }}
      />
    {/if}
  </Sheet>
{/if}

<Sheet bind:open={renameOpen} title={t('gifts.planner.rename')}>
  <form id="recipient-name" onsubmit={saveName}>
    <Input
      label={t('gifts.planner.renameLabel')}
      bind:value={renameText}
      autocomplete="off"
      autofocus
    />
  </form>
  {#snippet footer()}
    <Button onclick={() => (renameOpen = false)}>{t('common.cancel')}</Button>
    <Button variant="primary" type="submit" form="recipient-name">{t('common.save')}</Button>
  {/snippet}
</Sheet>

{#if occasion}
  <TakeOverSheet bind:open={takeOpen} event={occasion.uuid} {recipients} />
{/if}
{#if occasion}
  <LinkGiverSheet bind:open={linkOpen} event={occasion.uuid} name={linkName} />
{/if}
<MergeProductSheet bind:open={mergeOpen} gift={mergeGift} />
<GiftSheet
  bind:open={giftOpen}
  copyOf={giftCopy}
  occasion={occasion?.uuid ?? null}
  occasions={data?.occasions ?? []}
/>
<SwapProductSheet bind:open={swapOpen} gift={swapGift} />
<EventSheet
  bind:open={eventOpen}
  event={eventEdit}
  onsaved={(uuid: string) => void go({ event: uuid })}
  ondeleted={() => void go({ event: null })}
/>

<style>
  .when {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .when :global(.lucide) {
    width: 15px;
    height: 15px;
    color: var(--primary);
  }

  .loading {
    display: grid;
    gap: var(--s6);
  }

  .cbar {
    display: flex;
    align-items: center;
    gap: var(--s3);
    margin-bottom: var(--s5);
  }

  /* The summary line: plain, quiet text beside the switch, not a box that looks like a field
     (design §6, the owner's note, 9 Dec). */
  .sum {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--s3);
    min-width: 0;
    min-height: var(--control-h);
    padding-left: var(--s2);
    color: var(--text-2);
    font-size: var(--t-sm);
    font-variant-numeric: tabular-nums;
  }

  .b {
    white-space: nowrap;
  }

  .b b {
    color: var(--text);
    font-weight: 650;
  }

  /* Over the budget: amber, visible without alarm (the owner's note, 8 Dec) */
  .sum.over .b:first-child b,
  .bad {
    color: var(--warn);
  }

  /* «2 uten giver»: amber like over budget; on, it filters the rows. */
  .no-giver {
    color: var(--warn);
  }

  .no-giver:hover,
  .no-giver[aria-pressed='true'] {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .muted {
    color: var(--text-3);
  }

  .bar {
    position: relative;
    display: flex;
    flex: 1;
    min-width: 48px;
    height: 6px;
    overflow: hidden;
    border-radius: var(--radius-full);
    background: var(--surface-2);
  }

  .fill {
    background: var(--primary);
  }

  .bar.over .fill {
    background: var(--warn);
  }

  .planned {
    background: repeating-linear-gradient(
      135deg,
      color-mix(in sRGB, var(--primary) 55%, transparent) 0 3px,
      transparent 3px 6px
    );
  }

  .tip {
    margin: 0;
    padding: var(--s1) var(--s2);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .head {
    display: grid;
    grid-template-columns: 16px 40px minmax(130px, 1fr) minmax(0, 1.5fr) 124px 180px 30px;
    gap: var(--s3);
    padding: 0 var(--s2) var(--s2) calc(var(--card-pad) + var(--hairline));
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 650;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }

  .rows {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
  }

  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--s3);
    padding: var(--s10) var(--s6);
    text-align: center;
  }

  .empty h2 {
    font-size: var(--t-xl);
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
  }

  .empty-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--s2);
  }

  .spacer {
    flex: 1;
  }

  .add-row {
    display: flex;
    align-items: center;
    gap: var(--s2);
    width: 100%;
    min-height: var(--tap);
    margin-top: var(--s2);
    padding: 0 var(--card-pad);
    border: var(--hairline) dashed var(--border-strong);
    border-radius: var(--radius-lg);
    color: var(--text-2);
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .add-row:hover {
    border-color: var(--primary);
    background: var(--surface);
    color: var(--primary);
  }

  .add-row :global(.lucide) {
    width: 18px;
    height: 18px;
  }

  .sheet-top {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: var(--s4);
    align-items: center;
    margin-bottom: var(--s4);
  }

  @media (width <= 1100px) {
    .head {
      grid-template-columns: 16px 40px minmax(110px, 1fr) minmax(0, 1fr) 110px auto 30px;
    }
  }

  @media (width <= 767px) {
    .cbar {
      flex-direction: column;
      align-items: stretch;
      gap: var(--s2);
      margin-bottom: var(--s4);
    }

    .sum {
      gap: var(--s2);
      padding-left: 0;
    }

    .wide,
    .head {
      display: none;
    }
  }
</style>
