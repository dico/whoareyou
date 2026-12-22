<!--
  «Fått» (draft 03c, C, and the owner's notes of 8 Dec): what the family got, shaped like
  «Gitt». A card per family member (and one for the grown-ups together) with avatar, name and
  how many gifts, then a row per gift: who gave it (avatar and name), the gift with its
  picture (it opens the gift's panel, peekGift: its product and its own fields together; ⌘/Ctrl-
  click opens the product's page), and ⋯ (change it, link or change its product, merge the
  product, delete).
  «+ Legg til gave» on a card opens a row in it: «Fra» (WhoPicker; a name that is nobody yet
  is kept as typed and can be linked later, «Koble»), «Gave» (several with commas), a photo,
  Enter saves. With «Fra» empty, «Mormor: ullgenser» in «Gave» works too. «Legg til
  mottaker» at the bottom adds someone outside the family. An occasion about someone
  (`honorees`: Teo's birthday) has their card first and no empty household cards and no «Legg
  til mottaker» (the owner's decision, 20 Dec). «Per giver» (`view`, switched in
  the page's bar) turns it around: a card per giver, a row per gift with who got it.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { createMutation } from '@tanstack/svelte-query';
  import Camera from '@lucide/svelte/icons/camera';
  import Copy from '@lucide/svelte/icons/copy';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import Link2 from '@lucide/svelte/icons/link-2';
  import Merge from '@lucide/svelte/icons/merge';
  import Package from '@lucide/svelte/icons/package';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import X from '@lucide/svelte/icons/x';
  import type { GiftCard, GiftFamilyPerson, GiftParticipant, PlanRecipient } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { savePerson } from '#lib/api/queries/contacts.ts';
  import { addReceived, deleteGift, uploadGiftPhoto } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatList } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import Thumb from '#lib/ui/Thumb.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import ProductPicker from './ProductPicker.svelte';
  import WhoPicker from './WhoPicker.svelte';
  import type { PickedThing, ProductRef } from './gifts.ts';
  import {
    byGiver,
    byRecipient,
    familyFromText,
    giftLabel,
    giftTitle,
    giverLabel,
    normalName,
    parseLine,
    setKey,
    type NoteSection,
    type OtherRecipient,
    type Who
  } from './gift-plan.ts';
  import { fullName } from './people.ts';
  import { giftPeekLink, peekGift } from './product-peek.svelte.ts';

  let {
    event,
    honorees = [],
    received,
    family,
    recipients,
    view = 'to',
    oncopy,
    onswap,
    onmerge,
    onlink
  }: {
    event: string;
    /** Whom the occasion is about (Teo's birthday): then the card is theirs, not the household's. */
    honorees?: readonly OtherRecipient[];
    received: readonly GiftCard[];
    family: readonly GiftFamilyPerson[];
    /** The occasion's list, offered first as givers. */
    recipients: readonly PlanRecipient[];
    /** Per mottaker (to) or per giver (from); switched in the page's bar. */
    view?: 'to' | 'from';
    /** «Dupliser»: the same gift for someone else, or another occasion (GiftSheet). */
    oncopy: (gift: GiftCard) => void;
    onswap: (gift: GiftCard) => void;
    onmerge: (gift: GiftCard) => void;
    onlink: (name: string) => void;
  } = $props();

  const add = createMutation(() => addReceived);
  const photo = createMutation(() => uploadGiftPhoto);
  const remove = createMutation(() => deleteGift);

  /** Added with «Legg til mottaker» / «Legg til giver» and with nothing yet. */
  /** Each one card: one person, or several who got something together («Ailo og Veronica»). */
  let otherRecipients = $state<OtherRecipient[][]>([]);
  let otherGivers = $state<Who[]>([]);
  /** The picker at the bottom is open. */
  let picking = $state(false);
  let picked = $state<Who[]>([]);
  const person = createMutation(() => savePerson);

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

  /** The honorees' card (one for a couple at their wedding), first and always there. */
  const honoreeKey = $derived(
    honorees.length
      ? setKey(
          honorees.map((h) => h.uuid),
          family
        )
      : null
  );

  const sections = $derived.by((): NoteSection[] => {
    if (view === 'to') {
      const extra = new Set(
        otherRecipients.map((set) =>
          setKey(
            set.map((o) => o.uuid),
            family
          )
        )
      );
      const all = byRecipient(received, family, [
        ...(honorees.length ? [honorees] : []),
        ...otherRecipients
      ]);
      // With honorees, the household's empty cards are not offered: it is their day.
      const shown = all.filter(
        (s) =>
          s.lines.length ||
          extra.has(s.key) ||
          (honoreeKey ? s.key === honoreeKey : familyKeys.has(s.key))
      );
      return [
        ...shown.filter((s) => s.key === honoreeKey),
        ...shown.filter((s) => s.key !== honoreeKey)
      ];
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

  // ── Faces ────────────────────────────────────────────────────────────────
  type Face = { uuid: string; name: string; avatar: string | null };
  const faceOf = (p: GiftParticipant): Face => ({
    uuid: p.uuid,
    name: p.type === 'contact' ? p.first_name : p.name,
    avatar: p.avatar
  });

  /** The people a card is about: who got it (per mottaker), or who gave it (per giver). */
  function facesOf(s: NoteSection): Face[] {
    if (view === 'from') {
      if (s.giver) return [faceOf(s.giver)];
      const w = otherGivers.find((x) => `x:${x.uuid}` === s.key);
      return w && w.type !== 'name' ? [{ uuid: w.uuid, name: w.name, avatar: w.avatar }] : [];
    }
    const gifts = s.lines.flatMap((l) => l.gifts);
    return s.to.flatMap((uuid): Face[] => {
      const p = family.find((f) => f.uuid === uuid);
      if (p) return [{ uuid, name: p.first_name, avatar: p.avatar }];
      const other = gifts.flatMap((g) => g.recipients).find((r) => r.uuid === uuid);
      if (other) return [faceOf(other)];
      const added = otherRecipients.flat().find((o) => o.uuid === uuid);
      return added ? [{ uuid, name: added.name, avatar: null }] : [];
    });
  }

  /** The other side of a gift's row: who gave it, or (per giver) who got it. */
  function rowFaces(g: GiftCard): Face[] {
    if (view === 'to') return g.givers.map(faceOf);
    const ours = new Set(family.map((p) => p.uuid));
    const people = g.recipients.filter((p) => p.type === 'contact');
    const mine = people.filter((p) => ours.has(p.uuid));
    return (mine.length ? mine : people).map(faceOf);
  }

  // ── The row for a new gift ───────────────────────────────────────────────
  /** The card whose row is open, what is picked (Fra or Til) and typed. */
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

  /** The giver of a card «Per giver»: the people, or the name as typed. */
  function giverOf(s: NoteSection): Omit<Target, 'recipient_uuids'> {
    const g = s.from;
    if (s.giver)
      return s.giver.type === 'contact'
        ? { giver_uuids: [s.giver.uuid] }
        : { giver_company_uuids: [s.giver.uuid] };
    if (!g) {
      const w = otherGivers.find((x) => `x:${x.uuid}` === s.key);
      return w ? giversOf([w]) : { giver_text: s.title };
    }
    if (!g.givers.length) return { giver_text: g.giver_name };
    // Linked people are the giver; the name once typed for them is not carried along.
    return {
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
  function read(s: NoteSection, needItems: boolean, product = false) {
    const line = who.length || product ? null : parseLine(text);
    const items = product ? [text] : line ? line.items : split(text);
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

  /** The «Gave» field: a product picked, or what was typed (Enter, «Lagre»). */
  function pickGift(s: NoteSection, thing: PickedThing) {
    if ('product' in thing) void save(s, thing.product);
    else {
      text = thing.title;
      void save(s);
    }
  }

  async function save(s: NoteSection, product?: ProductRef) {
    if (add.isPending) return;
    if (product) text = product.name;
    const what = read(s, true, Boolean(product));
    if (!what) return;
    const res = await add.mutateAsync({
      event,
      values: { ...what.target, titles: what.items, product_uuid: product?.uuid }
    });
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

  // ── «Legg til mottaker» / «Legg til giver» ─────────────────────────────
  /**
   * The picked ones become a card: per mottaker one card for all of them («Ailo og
   * Veronica» got it together), per giver a card each. A name that is nobody yet becomes a
   * new person when it is a recipient (a gift is always to someone).
   */
  async function addSection() {
    const list = picked;
    const w = list[0];
    if (!w) return;
    let key: string;
    if (view === 'to') {
      const set: OtherRecipient[] = [];
      for (const one of list) {
        if (one.type !== 'name') set.push({ uuid: one.uuid, name: one.name });
        else {
          const [first, ...rest] = one.name.trim().split(/\s+/);
          const uuid = await person.mutateAsync({
            values: { first_name: first ?? one.name, last_name: rest.join(' ') || null }
          });
          set.push({ uuid, name: one.name });
        }
      }
      key = setKey(
        set.map((o) => o.uuid),
        family
      );
      otherRecipients = [...otherRecipients, set];
    } else {
      const fresh = list.filter((w) => !otherGivers.some((o) => o.uuid === w.uuid));
      otherGivers = [...otherGivers, ...fresh];
      // The first one's card: the one they have already, or the new one.
      const known = w.type === 'name' ? `n:${normalName(w.name)}` : `p:${w.uuid}`;
      key = sections.some((s) => s.key === known) ? known : `x:${w.uuid}`;
    }
    picked = [];
    picking = false;
    adding = key;
    who = [];
    text = '';
    requestAnimationFrame(() => (view === 'to' ? whoInput : textInput)?.focus());
  }

  // ── A gift's row ─────────────────────────────────────────────────────────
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

  /** A gift's panel, as opened from «Fått» on this occasion. */
  const at = $derived({ plan: { event, row: null } });

  /** The typed name of a gift's giver, when it is not linked to anyone yet. */
  const unlinked = (g: GiftCard | null) =>
    g && !g.givers.length && g.giver_name ? g.giver_name : null;

  /**
   * «Én gave til»: the card's row, with the gift's other side filled in (its givers, or per
   * giver who got it), so the next gift groups with this one without typing «Fra» again.
   */
  function oneMore(s: NoteSection, g: GiftCard) {
    const people = view === 'to' ? g.givers : g.recipients;
    const list: Who[] = people.map((p) => ({
      type: p.type,
      uuid: p.uuid,
      name: p.type === 'contact' ? [p.first_name, p.last_name].filter(Boolean).join(' ') : p.name,
      avatar: p.avatar
    }));
    const name = view === 'to' ? unlinked(g) : null;
    if (name) list.push({ type: 'name', uuid: `n:${name}`, name, avatar: null });
    adding = s.key;
    who = list;
    text = '';
    requestAnimationFrame(() => textInput?.focus());
  }

  function giftMenu(g: GiftCard, s: NoteSection): MenuItem[] {
    const name = unlinked(g);
    return [
      ...(view === 'from' || s.to.length > 0
        ? [{ label: t('gifts.planner.got.oneMore'), icon: Plus, onselect: () => oneMore(s, g) }]
        : []),
      { label: t('gifts.planner.got.edit'), icon: PenLine, onselect: () => peekGift(g, at) },
      { label: t('gifts.sheet.copy'), icon: Copy, onselect: () => oncopy(g) },
      {
        label: g.product_uuid ? t('gifts.swapProduct') : t('gifts.planner.got.linkProduct'),
        icon: Package,
        onselect: () => onswap(g)
      },
      ...(g.product_uuid
        ? [{ label: t('gifts.planner.got.mergeProduct'), icon: Merge, onselect: () => onmerge(g) }]
        : []),
      ...(name
        ? [{ label: t('gifts.planner.got.link'), icon: Link2, onselect: () => onlink(name) }]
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

  const countOf = (s: NoteSection) => s.lines.reduce((n, l) => n + l.gifts.length, 0);
</script>

{#snippet faces(list: Face[], fallback: string, size: 'xs' | 'sm')}
  <span class="faces" class:pair={list.length > 1}>
    {#if list.length}
      {#each list.slice(0, 2) as f (f.uuid)}
        <Avatar name={f.name} src={mediaUrl(f.avatar)} size={list.length > 1 ? 'xs' : size} />
      {/each}
    {:else}
      <Avatar name={fallback} {size} />
    {/if}
  </span>
{/snippet}

<div class="cards">
  {#each sections as s (s.key)}
    {@const link = view === 'from' ? unlinked(s.from) : null}
    {@const canAdd = view === 'from' || s.to.length > 0}
    {@const count = countOf(s)}
    <article class="card">
      <header class="top">
        {@render faces(facesOf(s), s.title, 'sm')}
        <span class="who">
          <span class="name" title={s.title}>{s.title}</span>
          <span class="sub">
            {count === 1
              ? t('gifts.planner.got.countOne')
              : count
                ? t('gifts.giftsCount', { count })
                : t('gifts.planner.got.none')}
          </span>
        </span>
        {#if link}
          <Button size="sm" variant="ghost" icon={Link2} onclick={() => onlink(link)}>
            {t('gifts.planner.got.linkShort')}
          </Button>
        {/if}
        {#if canAdd && adding !== s.key}
          <Button
            size="sm"
            icon={Plus}
            aria-label={view === 'to'
              ? t('gifts.planner.got.fieldTo', { names: s.title })
              : t('gifts.planner.got.fieldFrom', { name: s.title })}
            onclick={() => open(s)}
          >
            {t('gifts.planner.got.addGift')}
          </Button>
        {/if}
      </header>

      {#if count}
        <ul class="gifts">
          {#each s.lines as line (line.key)}
            {#each line.gifts as g, j (g.uuid)}
              {@const typedName = view === 'to' ? unlinked(g) : null}
              <li class="gift" class:cont={j > 0}>
                {#if j === 0}
                  {@render faces(rowFaces(g), line.label, 'xs')}
                  <span class="from" title={line.label}>
                    <span class="n">{line.label}</span>
                    {#if typedName}
                      <button type="button" class="link" onclick={() => onlink(typedName)}>
                        <Link2 />{t('gifts.planner.got.linkShort')}
                      </button>
                    {/if}
                  </span>
                {:else}
                  <span></span><span></span>
                {/if}
                {#if g.product_uuid}
                  <!-- The gift's panel; ⌘/Ctrl-click opens the product's page. -->
                  <a
                    class="what"
                    href={resolve('/gifts/products/[uuid=uuid]', { uuid: g.product_uuid })}
                    onclick={giftPeekLink(g, at)}
                    title={giftLabel(g)}
                  >
                    <Thumb size="sm" src={mediaUrl(g.image)} />
                    <span class="t">{giftLabel(g)}</span>
                  </a>
                {:else}
                  <button type="button" class="what" onclick={() => peekGift(g, at)}>
                    <Thumb size="sm" src={mediaUrl(g.image)} icon={g.title ? undefined : Camera} />
                    <span class="t" class:quiet={!g.title}>{giftTitle(g)}</span>
                  </button>
                {/if}
                <span class="menu">
                  <Menu
                    label={t('gifts.planner.got.more', { title: giftTitle(g) })}
                    items={giftMenu(g, s)}
                  >
                    {#snippet trigger(props)}
                      <IconButton
                        icon={Ellipsis}
                        size="sm"
                        label={t('gifts.planner.got.more', { title: giftTitle(g) })}
                        {...props}
                      />
                    {/snippet}
                  </Menu>
                </span>
              </li>
            {/each}
          {/each}
        </ul>
      {/if}

      {#if canAdd && adding === s.key}
        <!-- Escape in the row closes it (the fields inside take the keys). -->
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <form
          class="row"
          aria-label={view === 'to'
            ? t('gifts.planner.got.fieldTo', { names: s.title })
            : t('gifts.planner.got.fieldFrom', { name: s.title })}
          onsubmit={(e) => {
            e.preventDefault();
            void save(s);
          }}
          onkeydown={(e) => {
            if (e.key === 'Escape' && !text && !who.length) adding = null;
          }}
        >
          <div class="from-field">
            {#if view === 'to'}
              <WhoPicker
                label={t('gifts.planner.got.giver')}
                placeholder={t('gifts.planner.got.giverPlaceholder')}
                allowNew
                oneLine
                first={listed}
                names={typed}
                near={[...s.to, ...honorees.map((h) => h.uuid)]}
                bind:value={who}
                bind:input={whoInput}
              />
            {:else}
              <WhoPicker
                label={t('gifts.planner.got.to')}
                placeholder={t('gifts.planner.got.toPlaceholder')}
                groups={false}
                oneLine
                first={familyWho}
                bind:value={who}
                bind:input={whoInput}
              />
            {/if}
          </div>
          <div class="what-field">
            <ProductPicker
              label={t('gifts.planner.got.gift')}
              placeholder={who.length || view === 'from'
                ? t('gifts.planner.got.giftPlaceholder')
                : t('gifts.planner.got.linePlaceholder')}
              newText={(title: string) => t('gifts.pick.typed', { title })}
              bind:query={text}
              bind:input={textInput}
              disabled={add.isPending}
              onpick={(thing: PickedThing) => pickGift(s, thing)}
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
    </article>
  {/each}

  {#if picking}
    <!-- One or several («Ailo» and «Veronica» together), then Enter or «Legg til». -->
    <div class="pick">
      <WhoPicker
        label={view === 'to' ? t('gifts.planner.recipient') : t('gifts.planner.got.giver')}
        hideLabel
        placeholder={view === 'to'
          ? t('gifts.planner.got.recipientPlaceholder')
          : t('gifts.planner.got.giverPlaceholder')}
        groups={view === 'from'}
        allowNew
        first={view === 'to' ? familyWho : listed}
        names={view === 'from' ? typed : []}
        bind:value={picked}
        onkeydown={(e: KeyboardEvent) => {
          if (e.key === 'Enter' && picked.length) {
            e.preventDefault();
            void addSection();
          } else if (e.key === 'Escape') picking = false;
        }}
      />
      <Button
        variant="primary"
        icon={Plus}
        disabled={!picked.length}
        loading={person.isPending}
        onclick={() => void addSection()}
      >
        {t('common.add')}
      </Button>
      <IconButton icon={X} label={t('common.close')} onclick={() => (picking = false)} />
    </div>
  {:else if view === 'from' || !honoreeKey}
    <!-- With honorees there is nobody else to add per recipient: the gifts are theirs. -->
    <button type="button" class="add-row" onclick={() => (picking = true)}>
      <Plus />{view === 'to' ? t('gifts.planner.addRecipient') : t('gifts.planner.got.addGiver')}
    </button>
  {/if}
</div>

<style>
  .cards {
    display: flex;
    flex-direction: column;
    gap: var(--s2);
  }

  .card {
    overflow: hidden;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--surface);
  }

  /* The card's line: like a row in «Gitt» (avatar, name, count, then the action). */
  .top {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: 56px;
    padding: var(--s2) var(--s3) var(--s2) var(--card-pad);
  }

  .faces {
    position: relative;
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 40px;
    height: 40px;
  }

  .gift .faces {
    width: 32px;
    height: 32px;
  }

  .faces.pair > :global(:first-child) {
    position: absolute;
    inset: calc(var(--s1) / 2) auto auto calc(var(--s1) / 2);
  }

  .faces.pair > :global(:last-child) {
    position: absolute;
    inset: auto calc(var(--s1) / 2) calc(var(--s1) / 2) auto;
    outline: 2px solid var(--surface);
  }

  .gift .faces.pair > :global(:first-child) {
    inset: 0 auto auto 0;
  }

  .gift .faces.pair > :global(:last-child) {
    inset: auto 0 0 auto;
  }

  .who {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .name {
    overflow: hidden;
    font-weight: 600;
    line-height: 1.3;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sub {
    color: var(--text-3);
    font-size: var(--t-xs);
  }

  .gifts {
    margin: 0;
    padding: 0 0 var(--s1);
    border-top: var(--hairline) solid var(--border);
    list-style: none;
  }

  /* One gift: who (avatar, name) · the gift with its picture · ⋯ */
  .gift {
    display: grid;
    grid-template-columns: 32px minmax(8rem, 15rem) minmax(0, 1fr) 30px;
    gap: var(--s3);
    align-items: center;
    min-height: 48px;
    padding: var(--s1) var(--s3) var(--s1) calc(var(--card-pad) + var(--s1));
  }

  .gift:not(.cont) + .gift:not(.cont),
  .gift.cont + .gift:not(.cont) {
    border-top: var(--hairline) solid var(--border);
  }

  .from {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--s2);
    min-width: 0;
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .from .n {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .what {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
    margin: 0 calc(-1 * var(--s2));
    padding: var(--s1) var(--s2);
    border-radius: var(--radius-md);
    color: inherit;
    font-size: var(--t-sm);
    text-align: left;
  }

  .what:hover {
    background: var(--surface-hover);
  }

  .menu {
    display: flex;
    justify-content: center;
  }

  .t {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .t.quiet {
    color: var(--text-2);
  }

  .link {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    padding: var(--hairline) var(--s2);
    border: var(--hairline) solid color-mix(in sRGB, var(--primary) 35%, transparent);
    border-radius: var(--radius-full);
    color: var(--primary);
    font-size: var(--t-xs);
    font-weight: 600;
  }

  .link:hover {
    background: var(--primary-subtle);
  }

  .link :global(.lucide) {
    width: 12px;
    height: 12px;
  }

  /* The row for a new gift: across the card, Fra · Gave · photo · Lagre. */
  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr) auto auto auto;
    gap: var(--s2);
    align-items: end;
    padding: var(--s3) var(--s3) var(--s3) var(--card-pad);
    border-top: var(--hairline) solid var(--border);
    background: color-mix(in sRGB, var(--surface-2) 40%, var(--surface));
  }

  .from-field,
  .what-field {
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

  .pick {
    display: flex;
    align-items: center;
    gap: var(--s2);
    padding: var(--s2) var(--s3) var(--s2) var(--card-pad);
    border: var(--hairline) solid var(--primary);
    border-radius: var(--radius-lg);
    background: var(--surface);
  }

  .pick > :global(:first-child) {
    flex: 1;
    max-width: 28rem;
  }

  .add-row {
    display: flex;
    align-items: center;
    gap: var(--s2);
    width: 100%;
    min-height: var(--tap);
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

  @media (width <= 767px) {
    .top {
      padding: var(--s2) var(--s2) var(--s2) var(--s3);
    }

    .top :global(.btn .label) {
      display: none;
    }

    .gift {
      grid-template-columns: 32px minmax(0, 1fr) 30px;
      grid-template-areas:
        'face from menu'
        'face what menu';
      row-gap: 0;
      padding: var(--s2) var(--s2) var(--s2) var(--s3);
    }

    .gift > :nth-child(1) {
      grid-area: face;
      align-self: start;
    }

    .gift > :nth-child(2) {
      grid-area: from;
    }

    .gift .what {
      grid-area: what;
    }

    .gift .menu {
      grid-area: menu;
    }

    .gift.cont > :nth-child(-n + 2) {
      display: none;
    }

    .from {
      color: var(--text-2);
      font-size: var(--t-xs);
    }

    .row {
      grid-template-columns: auto minmax(0, 1fr) auto;
      padding: var(--s3);
    }

    .from-field,
    .what-field {
      grid-column: 1 / -1;
    }
  }
</style>
