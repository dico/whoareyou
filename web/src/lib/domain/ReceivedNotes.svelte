<!--
  «Fått» (draft 03c, C, and the owner's notes of 8 Dec): what the family got, written down as
  fast as on paper. One column: a heading per family member (and one for the grown-ups
  together), a line per giver, «Mormor og morfar: ullgenser, bok». «+ Legg til gave» by a
  heading opens a row across the page: «Fra» (WhoPicker; a name that is nobody yet is kept as
  typed and can be linked later, «Koble»), «Gave» (several with commas), a photo, Enter saves.
  With «Fra» empty, «Mormor: ullgenser» in «Gave» works too. «+ Mottaker» adds someone outside
  the family. «Per giver» turns it around («Til» in the row). A gift in a line opens its menu:
  change it, link or change its product, merge the product with another.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import Camera from '@lucide/svelte/icons/camera';
  import Link2 from '@lucide/svelte/icons/link-2';
  import Merge from '@lucide/svelte/icons/merge';
  import Package from '@lucide/svelte/icons/package';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import X from '@lucide/svelte/icons/x';
  import type { GiftCard, GiftFamilyPerson, PlanRecipient } from '#contracts';
  import { addReceived, deleteGift, uploadGiftPhoto } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatList } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import Segmented from '#lib/ui/Segmented.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import WhoPicker from './WhoPicker.svelte';
  import {
    byGiver,
    byRecipient,
    familyFromText,
    giftTitle,
    giverKey,
    giverLabel,
    normalName,
    parseLine,
    type NoteLine,
    type NoteSection,
    type OtherRecipient,
    type Who
  } from './gift-plan.ts';
  import { fullName } from './people.ts';

  let {
    event,
    received,
    family,
    recipients,
    onedit,
    onswap,
    onmerge,
    onlink
  }: {
    event: string;
    received: readonly GiftCard[];
    family: readonly GiftFamilyPerson[];
    /** The occasion's list, offered first as givers. */
    recipients: readonly PlanRecipient[];
    onedit: (gift: GiftCard) => void;
    onswap: (gift: GiftCard) => void;
    onmerge: (gift: GiftCard) => void;
    onlink: (name: string) => void;
  } = $props();

  const add = createMutation(() => addReceived);
  const photo = createMutation(() => uploadGiftPhoto);
  const remove = createMutation(() => deleteGift);

  let view = $state<'to' | 'from'>('to');
  const views = $derived([
    { value: 'to' as const, label: t('gifts.planner.got.perRecipient') },
    { value: 'from' as const, label: t('gifts.planner.got.perGiver') }
  ]);

  /** Added with «+ Mottaker» / «+ Giver» and with nothing yet. */
  let otherRecipients = $state<OtherRecipient[]>([]);
  let otherGivers = $state<Who[]>([]);
  /** The «+ Mottaker» / «+ Giver» picker at the bottom is open. */
  let picking = $state(false);
  let picked = $state<Who[]>([]);

  const familyKeys = $derived.by(() => {
    const adults = family
      .filter((p) => p.adult)
      .map((p) => p.uuid)
      .sort();
    return new Set([
      ...(adults.length > 1 ? [`r:${adults.join(',')}`] : []),
      ...family.map((p) => `r:${p.uuid}`)
    ]);
  });

  const sections = $derived.by((): NoteSection[] => {
    if (view === 'to') {
      const extra = new Set(otherRecipients.map((o) => `r:${o.uuid}`));
      return byRecipient(received, family, otherRecipients).filter(
        (s) => s.lines.length || familyKeys.has(s.key) || extra.has(s.key)
      );
    }
    const known = byGiver(received, family);
    const keys = new Set(known.map((s) => s.key));
    return [
      ...known,
      ...otherGivers
        .filter((w) => !keys.has(w.type === 'name' ? `n:${normalName(w.name)}` : `p:${w.uuid}`))
        .map((w) => ({ key: `x:${w.uuid}`, title: w.name, to: [], from: null, lines: [] }))
    ];
  });

  const givers = $derived(new Set(received.map(giverKey)).size);

  /** Offered first as givers: the people on the occasion's list. */
  const listed = $derived.by((): Who[] =>
    recipients.flatMap((r) =>
      r.members.map((m) =>
        m.type === 'contact'
          ? { type: 'contact' as const, uuid: m.uuid, name: fullName(m), avatar: m.avatar }
          : { type: 'company' as const, uuid: m.uuid, name: m.name, avatar: m.avatar }
      )
    )
  );
  /** Givers typed before that are nobody yet («Tante Berit»). */
  const typed = $derived([
    ...new Set(received.flatMap((g) => (!g.givers.length && g.giver_name ? [g.giver_name] : [])))
  ]);
  const familyWho = $derived(
    family.map((p): Who => ({ type: 'contact', uuid: p.uuid, name: fullName(p), avatar: p.avatar }))
  );

  const familyNames = $derived(
    formatList([...family.map((p) => p.first_name), t('gifts.planner.got.us')])
  );

  // ── The row for a new gift ───────────────────────────────────────────────
  /** The section whose row is open, what is picked (Fra or Til) and typed. */
  let adding = $state<string | null>(null);
  let who = $state<Who[]>([]);
  let text = $state('');
  let whoInput = $state<HTMLInputElement>();
  let textInput = $state<HTMLInputElement>();

  function open(s: NoteSection) {
    adding = s.key;
    who = [];
    text = '';
    requestAnimationFrame(() => whoInput?.focus());
  }

  type Target = {
    recipient_uuids: string[];
    giver_text?: string | null;
    giver_uuids?: string[];
    giver_company_uuids?: string[];
  };

  /** Picked givers, as the API takes them. */
  function giversOf(list: readonly Who[]): Omit<Target, 'recipient_uuids'> {
    return {
      giver_text: list.find((w) => w.type === 'name')?.name ?? null,
      giver_uuids: list.filter((w) => w.type === 'contact').map((w) => w.uuid),
      giver_company_uuids: list.filter((w) => w.type === 'company').map((w) => w.uuid)
    };
  }

  /** The giver of a section «Per giver»: the people, or the name as typed. */
  function giverOf(s: NoteSection): Omit<Target, 'recipient_uuids'> {
    const g = s.from;
    if (!g) {
      const w = otherGivers.find((x) => `x:${x.uuid}` === s.key);
      return w ? giversOf([w]) : { giver_text: s.title };
    }
    if (!g.givers.length) return { giver_text: g.giver_name };
    return {
      giver_text: g.giver_name,
      giver_uuids: g.givers.filter((p) => p.type === 'contact').map((p) => p.uuid),
      giver_company_uuids: g.givers.filter((p) => p.type === 'company').map((p) => p.uuid)
    };
  }

  const split = (s: string) =>
    s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);

  /**
   * Who to and from, and the gifts. With nothing picked, «Mormor: ullgenser» in the field
   * names the giver (or, «Per giver», who got it). null: not understood (and said so).
   */
  function read(s: NoteSection, needItems: boolean) {
    const line = who.length ? null : parseLine(text);
    const items = line ? line.items : split(text);
    if (needItems && !items.length) return null;
    if (view === 'to') {
      const from = who.length ? giversOf(who) : { giver_text: line?.who ?? null };
      return { target: { recipient_uuids: s.to, ...from }, items };
    }
    const to = who.length ? who.map((w) => w.uuid) : line ? familyFromText(line.who, family) : null;
    if (!to?.length) {
      toast(
        line
          ? t('gifts.planner.got.needTo', { who: line.who, names: familyNames })
          : t('gifts.planner.got.pickTo'),
        { tone: 'bad' }
      );
      return null;
    }
    return { target: { recipient_uuids: to, ...giverOf(s) }, items };
  }

  function done(s: NoteSection) {
    if (s.key.startsWith('x:')) otherGivers = otherGivers.filter((w) => `x:${w.uuid}` !== s.key);
    who = [];
    text = '';
    requestAnimationFrame(() => whoInput?.focus());
  }

  async function submit(s: NoteSection, e: SubmitEvent) {
    e.preventDefault();
    const what = read(s, true);
    if (!what) return;
    const res = await add.mutateAsync({ event, values: { ...what.target, titles: what.items } });
    const giver =
      view === 'to' ? (what.target.giver_text ?? formatList(who.map((w) => w.name))) : s.title;
    const typedOnly = view === 'to' && !res.linked && what.target.giver_text;
    done(s);
    if (typedOnly && giver)
      toast(t('gifts.planner.got.notLinked', { name: giver }), {
        action: { label: t('gifts.planner.got.link'), run: () => onlink(giver) }
      });
    else
      toast(
        t('gifts.planner.got.added', {
          giver: giver || t('gifts.planner.got.unknownGiver'),
          gifts: what.items.join(', ')
        })
      );
  }

  /** A photo is enough: the gift is the picture, with what the field says if anything. */
  async function addPhoto(s: NoteSection, input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const what = read(s, false);
    if (!what) return;
    const res = await add.mutateAsync({
      event,
      values: { ...what.target, titles: [what.items.join(', ')] }
    });
    const uuid = res.uuids[0];
    if (uuid) await photo.mutateAsync({ uuid, file });
    done(s);
    toast(t('gifts.planner.got.photoAdded'));
  }

  // ── «+ Mottaker» / «+ Giver» ───────────────────────────────────────────
  function addSection(w: Who) {
    picked = [];
    picking = false;
    if (view === 'to') {
      if (!otherRecipients.some((o) => o.uuid === w.uuid))
        otherRecipients = [...otherRecipients, { uuid: w.uuid, name: w.name }];
      adding = `r:${w.uuid}`;
    } else {
      if (!otherGivers.some((o) => o.uuid === w.uuid)) otherGivers = [...otherGivers, w];
      adding = `x:${w.uuid}`;
    }
    who = [];
    text = '';
    requestAnimationFrame(() => (view === 'to' ? whoInput : textInput)?.focus());
  }

  // ── Lines ────────────────────────────────────────────────────────────────
  async function removeLine(line: NoteLine, s: NoteSection) {
    const title = line.gifts.map(giftTitle).join(', ');
    const ok = await confirmDialog({
      title: t('gifts.planner.got.removeConfirm', { title }),
      text: t('gifts.planner.got.removeText', { giver: view === 'to' ? line.label : s.title }),
      confirmLabel: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    await Promise.all(line.gifts.map((g) => remove.mutateAsync({ uuid: g.uuid })));
    toast(t('gifts.planner.got.removed', { title }));
  }

  async function removeOne(g: GiftCard) {
    const title = giftTitle(g);
    const ok = await confirmDialog({
      title: t('gifts.planner.got.removeConfirm', { title }),
      text: t('gifts.planner.got.removeText', { giver: giverLabel(g) }),
      confirmLabel: t('common.delete'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { uuid: g.uuid },
      { onSuccess: () => toast(t('gifts.planner.got.removed', { title })) }
    );
  }

  function giftMenu(g: GiftCard): MenuItem[] {
    return [
      { label: t('gifts.planner.got.edit'), icon: PenLine, onselect: () => onedit(g) },
      {
        label: g.product_uuid ? t('gifts.swapProduct') : t('gifts.planner.got.linkProduct'),
        icon: Package,
        onselect: () => onswap(g)
      },
      ...(g.product_uuid
        ? [{ label: t('gifts.planner.got.mergeProduct'), icon: Merge, onselect: () => onmerge(g) }]
        : []),
      { separator: true } as const,
      {
        label: t('gifts.planner.got.remove', { title: giftTitle(g) }),
        icon: Trash2,
        danger: true,
        onselect: () => void removeOne(g)
      }
    ];
  }

  /** The typed name of a line's giver, when it is not linked to anyone yet. */
  const unlinked = (gifts: readonly GiftCard[]) =>
    gifts.find((g) => !g.givers.length && g.giver_name)?.giver_name ?? null;
</script>

<Card>
  <div class="notes">
    <div class="top">
      <span class="count">
        {t('gifts.planner.got.summary', { count: received.length, givers })}
      </span>
      <Segmented label={t('gifts.planner.received')} options={views} bind:value={view} size="sm" />
    </div>

    {#if !received.length && view === 'to'}
      <p class="empty">{t('gifts.planner.got.empty')}</p>
    {/if}

    {#each sections as s (s.key)}
      {@const link = view === 'from' && s.from ? unlinked([s.from]) : null}
      {@const canAdd = view === 'from' || s.to.length > 0}
      <section class="sec">
        <div class="head">
          <h3>{s.title}</h3>
          {#if link}
            <button type="button" class="link" onclick={() => onlink(link)}>
              <Link2 />{t('gifts.planner.got.link')}
            </button>
          {/if}
          {#if canAdd && adding !== s.key}
            <button
              type="button"
              class="add-gift"
              aria-label={view === 'to'
                ? t('gifts.planner.got.fieldTo', { names: s.title })
                : t('gifts.planner.got.fieldFrom', { name: s.title })}
              onclick={() => open(s)}
            >
              <Plus />{t('gifts.planner.got.addGift')}
            </button>
          {/if}
        </div>
        {#each s.lines as line (line.key)}
          {@const name = view === 'to' ? unlinked(line.gifts) : null}
          <div class="line">
            <span class="w">
              <b>{line.label}:</b>
              {#each line.gifts as g, j (g.uuid)}
                <Menu label={giftTitle(g)} items={giftMenu(g)} align="start">
                  {#snippet trigger(props)}
                    <button type="button" class="gift" class:photo={!g.title} {...props}>
                      {#if !g.title}<Camera />{/if}{giftTitle(g)}
                    </button>{j < line.gifts.length - 1 ? ',' : ''}
                  {/snippet}
                </Menu>
              {/each}
              {#if name}
                <button type="button" class="link" onclick={() => onlink(name)}>
                  <Link2 />{t('gifts.planner.got.link')}
                </button>
              {/if}
            </span>
            <IconButton
              icon={X}
              size="sm"
              label={t('gifts.planner.got.remove', {
                title: line.gifts.map(giftTitle).join(', ')
              })}
              onclick={() => void removeLine(line, s)}
            />
          </div>
        {/each}
        {#if canAdd && adding === s.key}
          <form
            class="row"
            aria-label={view === 'to'
              ? t('gifts.planner.got.fieldTo', { names: s.title })
              : t('gifts.planner.got.fieldFrom', { name: s.title })}
            onsubmit={(e) => void submit(s, e)}
            onkeydown={(e) => {
              if (e.key === 'Escape' && !text && !who.length) adding = null;
            }}
          >
            <div class="from">
              {#if view === 'to'}
                <WhoPicker
                  label={t('gifts.planner.got.giver')}
                  placeholder={t('gifts.planner.got.giverPlaceholder')}
                  multiple={false}
                  allowNew
                  first={listed}
                  names={typed}
                  bind:value={who}
                  bind:input={whoInput}
                  onpick={() => requestAnimationFrame(() => textInput?.focus())}
                />
              {:else}
                <WhoPicker
                  label={t('gifts.planner.got.to')}
                  placeholder={t('gifts.planner.got.toPlaceholder')}
                  groups={false}
                  first={familyWho}
                  bind:value={who}
                  bind:input={whoInput}
                />
              {/if}
            </div>
            <div class="what">
              <Input
                label={t('gifts.planner.got.gift')}
                placeholder={who.length || view === 'from'
                  ? t('gifts.planner.got.giftPlaceholder')
                  : t('gifts.planner.got.linePlaceholder')}
                bind:value={text}
                bind:element={textInput}
                autocomplete="off"
                autocapitalize="sentences"
                enterkeyhint="done"
                disabled={add.isPending}
              />
            </div>
            <label class="camera" title={t('gifts.planner.got.photo')}>
              <Camera />
              <span class="sr">{t('gifts.planner.got.photo')}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onchange={(e) => void addPhoto(s, e.currentTarget)}
              />
            </label>
            <Button type="submit" variant="primary" loading={add.isPending} disabled={!text.trim()}>
              {t('common.save')}
            </Button>
            <IconButton icon={X} label={t('common.close')} onclick={() => (adding = null)} />
          </form>
        {/if}
      </section>
    {/each}

    <div class="more">
      {#if picking}
        <div class="pick">
          <WhoPicker
            label={view === 'to' ? t('gifts.planner.recipient') : t('gifts.planner.got.giver')}
            hideLabel
            placeholder={view === 'to'
              ? t('gifts.planner.got.recipientPlaceholder')
              : t('gifts.planner.got.giverPlaceholder')}
            multiple={false}
            groups={view === 'from'}
            allowNew={view === 'from'}
            names={view === 'from' ? typed : []}
            exclude={view === 'to' ? family.map((p) => p.uuid) : []}
            bind:value={picked}
            onpick={addSection}
          />
          <IconButton icon={X} label={t('common.close')} onclick={() => (picking = false)} />
        </div>
      {:else}
        <button type="button" class="add-gift" onclick={() => (picking = true)}>
          <Plus />{view === 'to' ? t('gifts.planner.recipient') : t('gifts.planner.got.newGiver')}
        </button>
      {/if}
    </div>
  </div>
</Card>

<style>
  .notes {
    max-width: 52rem;
    padding: var(--s4) var(--s6) var(--s4);
  }

  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--s3);
    margin-bottom: var(--s4);
  }

  .count {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .empty {
    margin: 0 0 var(--s4);
    color: var(--text-3);
    font-size: var(--t-sm);
  }

  .sec {
    padding-bottom: var(--s5);
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
    margin-bottom: var(--s1);
  }

  h3 {
    margin: 0;
    font-size: var(--t-lg);
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
  }

  .add-gift {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    padding: var(--s1) var(--s2);
    border-radius: var(--radius-sm);
    color: var(--primary);
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .head .add-gift {
    margin-left: auto;
  }

  .add-gift:hover {
    background: var(--primary-subtle);
  }

  .add-gift :global(.lucide) {
    width: 15px;
    height: 15px;
  }

  .line {
    display: flex;
    align-items: flex-start;
    gap: var(--s1);
    padding: var(--s1) 0;
    line-height: 1.45;
  }

  .line :global(.icon-btn) {
    opacity: 0;
  }

  .line:hover :global(.icon-btn),
  .line :global(.icon-btn:focus-visible) {
    opacity: 1;
  }

  .w {
    flex: 1;
    min-width: 0;
  }

  .w b {
    font-weight: 600;
  }

  .gift {
    display: inline;
    padding: 0;
    border-radius: var(--radius-sm);
    text-align: left;
    text-decoration: underline dotted var(--border-strong);
    text-underline-offset: 3px;
  }

  .gift:hover {
    background: var(--surface-hover);
    text-decoration-color: var(--text-2);
  }

  .gift.photo {
    color: var(--text-2);
  }

  .gift :global(.lucide) {
    width: 14px;
    height: 14px;
    margin-right: var(--s1);
    vertical-align: -2px;
  }

  .link {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    margin-left: var(--s2);
    padding: 0 var(--s1);
    border-radius: var(--radius-sm);
    color: var(--primary);
    font-size: var(--t-xs);
    font-weight: 600;
    letter-spacing: 0;
  }

  .link:hover {
    background: var(--primary-subtle);
  }

  .link :global(.lucide) {
    width: 13px;
    height: 13px;
  }

  /* The row for a new gift: across the whole column, Fra · Gave · photo · Lagre. */
  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr) auto auto auto;
    gap: var(--s2);
    align-items: end;
    margin-top: var(--s2);
    padding: var(--s3);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .from,
  .what {
    min-width: 0;
  }

  .camera input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }

  .camera {
    position: relative;
    display: grid;
    place-items: center;
    width: var(--control-h);
    height: var(--control-h);
    border: var(--hairline) solid var(--border-strong);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text-2);
    cursor: pointer;
  }

  .camera:hover,
  .camera:focus-within {
    color: var(--primary);
  }

  .camera :global(.lucide) {
    width: 18px;
    height: 18px;
  }

  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .more {
    padding-bottom: var(--s2);
  }

  .pick {
    display: flex;
    align-items: center;
    gap: var(--s2);
    max-width: 28rem;
  }

  .pick > :global(:first-child) {
    flex: 1;
  }

  @media (width <= 767px) {
    .notes {
      padding: var(--s4) var(--s4) var(--s2);
    }

    .row {
      grid-template-columns: auto minmax(0, 1fr) auto;
    }

    .from,
    .what {
      grid-column: 1 / -1;
    }

    .line :global(.icon-btn) {
      opacity: 1;
    }
  }
</style>
