<!--
  «Fått» (draft 03c, C, and the owner's note of 8 Dec): what the family got, written down as
  fast as on paper. One column: a heading per family member (and one for the grown-ups
  together), a line per giver, «Mormor og morfar: ullgenser, bok», and under each a field
  where the next line is typed and Enter saves it. A photo of the gift is enough too (the
  camera). The giver is found among people and groups; a name that is nobody yet is kept as
  typed and can be linked later («Koble»). «Per giver» turns it around. A gift in a line
  opens its menu: change it, link or change its product, merge the product with another.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import Camera from '@lucide/svelte/icons/camera';
  import Link2 from '@lucide/svelte/icons/link-2';
  import Merge from '@lucide/svelte/icons/merge';
  import Package from '@lucide/svelte/icons/package';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import X from '@lucide/svelte/icons/x';
  import type { GiftCard, GiftFamilyPerson, PlanRecipient } from '#contracts';
  import { addReceived, deleteGift, uploadGiftPhoto } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatList } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import Segmented from '#lib/ui/Segmented.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import {
    byGiver,
    byRecipient,
    familyFromText,
    giftTitle,
    giverKey,
    giverLabel,
    normalName,
    parseLine,
    recipientName,
    type NoteLine,
    type NoteSection
  } from './gift-plan.ts';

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
    /** The occasion's list, for the giver suggestions. */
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

  /** Givers typed in «Ny giver» that have no gift yet. */
  let extra = $state<string[]>([]);
  let newGiver = $state('');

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
    if (view === 'to')
      return byRecipient(received, family).filter((s) => s.lines.length || familyKeys.has(s.key));
    const known = byGiver(received, family);
    const keys = new Set(known.map((s) => s.key));
    return [
      ...known,
      ...extra
        .filter((name) => !keys.has(`n:${normalName(name)}`))
        .map((name) => ({ key: `x:${name}`, title: name, to: [], from: null, lines: [] }))
    ];
  });

  const givers = $derived(new Set(received.map(giverKey)).size);

  /** Names to suggest before the colon: the occasion's list and the givers so far. */
  const suggestions = $derived([
    ...new Set([...recipients.map(recipientName), ...received.map(giverLabel)].filter(Boolean))
  ]);

  const familyNames = $derived(
    formatList([...family.map((p) => p.first_name), t('gifts.planner.got.us')])
  );

  // ── Adding ──────────────────────────────────────────────────────────────
  type Target = {
    recipient_uuids: string[];
    giver_text?: string | null;
    giver_uuids?: string[];
    giver_company_uuids?: string[];
  };

  /** The giver of a section «Per giver»: the people, or the name as typed. */
  function giverOf(s: NoteSection): Omit<Target, 'recipient_uuids'> {
    const g = s.from;
    if (!g) return { giver_text: s.title };
    if (!g.givers.length) return { giver_text: g.giver_name };
    return {
      giver_text: g.giver_name,
      giver_uuids: g.givers.filter((p) => p.type === 'contact').map((p) => p.uuid),
      giver_company_uuids: g.givers.filter((p) => p.type === 'company').map((p) => p.uuid)
    };
  }

  /** What a line typed in a section means: who to and from, and the gifts. null: not understood. */
  function read(s: NoteSection, text: string, needItems = true) {
    const line = parseLine(text);
    if (!line) {
      if (needItems) {
        toast(t('gifts.planner.got.needColon'));
        return null;
      }
      const target = base(s, null);
      return target ? { target, items: text.trim() ? [text.trim()] : [] } : null;
    }
    const target = base(s, line.who);
    return target ? { target, items: line.items } : null;
  }
  function base(s: NoteSection, who: string | null): Target | null {
    if (view === 'to') return { recipient_uuids: s.to, giver_text: who };
    if (!who) return { recipient_uuids: [], ...giverOf(s) };
    const to = familyFromText(who, family);
    if (!to) {
      toast(t('gifts.planner.got.needTo', { who, names: familyNames }), { tone: 'bad' });
      return null;
    }
    return { recipient_uuids: to, ...giverOf(s) };
  }

  let drafts = $state<Record<string, string>>({});

  async function submit(s: NoteSection, e: SubmitEvent) {
    e.preventDefault();
    const text = (drafts[s.key] ?? '').trim();
    if (!text) return;
    const what = read(s, text);
    if (!what) return;
    const res = await add.mutateAsync({ event, values: { ...what.target, titles: what.items } });
    drafts[s.key] = '';
    if (s.key.startsWith('x:')) extra = extra.filter((n) => `x:${n}` !== s.key);
    const giver = what.target.giver_text ?? s.title;
    if (!res.linked && view === 'to')
      toast(t('gifts.planner.got.notLinked', { name: giver }), {
        action: { label: t('gifts.planner.got.link'), run: () => onlink(giver) }
      });
    else toast(t('gifts.planner.got.added', { giver, gifts: what.items.join(', ') }));
  }

  /** A photo is enough: the gift is the picture, with what the field says if anything. */
  async function addPhoto(s: NoteSection, input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const what = read(s, drafts[s.key] ?? '', false);
    if (!what) return;
    const title = what.items.join(', ');
    const res = await add.mutateAsync({ event, values: { ...what.target, titles: [title] } });
    const uuid = res.uuids[0];
    if (uuid) await photo.mutateAsync({ uuid, file });
    drafts[s.key] = '';
    toast(t('gifts.planner.got.photoAdded'));
  }

  function addGiver(e: SubmitEvent) {
    e.preventDefault();
    const name = newGiver.trim();
    if (!name) return;
    if (!extra.includes(name)) extra = [...extra, name];
    newGiver = '';
    requestAnimationFrame(() => document.getElementById(fieldId(`x:${name}`))?.focus());
  }

  const fieldId = (key: string) => `got-${key.replace(/[^a-z0-9]/gi, '-')}`;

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

    <datalist id="got-givers">
      {#each suggestions as name (name)}
        <option value="{name}: "></option>
      {/each}
    </datalist>

    {#each sections as s, i (s.key)}
      {@const link = view === 'from' && s.from ? unlinked([s.from]) : null}
      <section class="sec">
        <h3>
          {s.title}
          {#if link}
            <button type="button" class="link" onclick={() => onlink(link)}>
              <Link2 />{t('gifts.planner.got.link')}
            </button>
          {/if}
        </h3>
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
        {#if view === 'from' || s.to.length}
          <form class="field" onsubmit={(e) => void submit(s, e)}>
            <input
              id={fieldId(s.key)}
              bind:value={() => drafts[s.key] ?? '', (v) => (drafts[s.key] = v)}
              placeholder={view === 'from'
                ? t('gifts.planner.got.placeholderFrom')
                : i === 0 && !received.length
                  ? t('gifts.planner.got.placeholderFirst')
                  : t('gifts.planner.got.placeholder')}
              aria-label={view === 'from'
                ? t('gifts.planner.got.fieldFrom', { name: s.title })
                : t('gifts.planner.got.fieldTo', { names: s.title })}
              list={view === 'to' ? 'got-givers' : undefined}
              autocomplete="off"
              autocapitalize="sentences"
              enterkeyhint="done"
              disabled={add.isPending}
            />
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
          </form>
        {/if}
      </section>
    {/each}

    {#if view === 'from'}
      <section class="sec">
        <h3 class="faint">{t('gifts.planner.got.newGiver')}</h3>
        <form class="field" onsubmit={addGiver}>
          <input
            bind:value={newGiver}
            placeholder={t('gifts.planner.got.newGiverPlaceholder')}
            aria-label={t('gifts.planner.got.newGiver')}
            autocomplete="off"
            autocapitalize="words"
            enterkeyhint="done"
          />
        </form>
      </section>
    {/if}
  </div>
</Card>

<style>
  .notes {
    max-width: 44rem;
    padding: var(--s4) var(--s6) var(--s2);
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

  h3 {
    display: flex;
    align-items: center;
    gap: var(--s2);
    margin: 0 0 var(--s1);
    font-size: var(--t-lg);
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
  }

  h3.faint {
    color: var(--text-3);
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

  .field {
    display: flex;
    align-items: center;
    gap: var(--s1);
  }

  .camera input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }

  .field input:not([type='file']) {
    flex: 1;
    min-width: 0;
    min-height: 34px;
    padding: 0 var(--s1);
    border: 0;
    border-bottom: var(--hairline) dashed var(--border-strong);
    border-radius: 0;
    outline: none;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: var(--t-sm);
  }

  .field input:not([type='file']):focus {
    border-bottom-style: solid;
    border-bottom-color: var(--primary);
  }

  .field input::placeholder {
    color: var(--text-3);
  }

  .camera {
    position: relative;
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border-radius: var(--radius-md);
    color: var(--text-3);
    cursor: pointer;
  }

  .camera:hover,
  .camera:focus-within {
    background: var(--surface-hover);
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

  @media (width <= 767px) {
    .notes {
      padding: var(--s4) var(--s4) var(--s1);
    }

    .field input:not([type='file']) {
      font-size: var(--t-lg);
    }

    .line :global(.icon-btn) {
      opacity: 1;
    }
  }
</style>
