<!--
  «Legg til mottaker» on the gift plan (draft 03c): type a name and pick a person or a group.
  Several together are one recipient: «Marte &» keeps Marte and waits for the next name, so
  «Marte & Thomas» is a couple. A name that is nobody becomes a recipient with just that name
  («Naboen»). Arrow keys move in the list, Enter picks, Escape clears.
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import UserPlus from '@lucide/svelte/icons/user-plus';
  import Users from '@lucide/svelte/icons/users';
  import type { PlanRecipient } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import type { RecipientValues } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import { fold, fullName } from './people.ts';

  let {
    recipients,
    onadd,
    autofocus = false
  }: {
    recipients: readonly PlanRecipient[];
    onadd: (values: RecipientValues) => Promise<unknown>;
    autofocus?: boolean;
  } = $props();

  const directory = createQuery(() => directoryQuery());

  type Pick = {
    type: 'contact' | 'company';
    uuid: string;
    name: string;
    avatar: string | null;
    sub: string;
  };

  let text = $state('');
  let picked = $state<Pick[]>([]);
  let active = $state(0);
  let busy = $state(false);
  let input = $state<HTMLInputElement>();

  /** Alone on the list already: not offered again on their own. */
  const alone = $derived(
    new Set(recipients.filter((r) => r.members.length === 1).map((r) => r.members[0]?.uuid))
  );

  const everyone = $derived.by((): Pick[] => {
    const d = directory.data;
    if (!d) return [];
    return [
      ...d.people.map((p) => ({
        type: 'contact' as const,
        uuid: p.uuid,
        name: fullName(p),
        avatar: p.avatar,
        sub: ''
      })),
      ...d.groups.map((g) => ({
        type: 'company' as const,
        uuid: g.uuid,
        name: g.name,
        avatar: null,
        sub: t('gifts.planner.peopleAndGroups')
      }))
    ];
  });

  const query = $derived(fold(text.trim()));
  const options = $derived.by(() => {
    if (!query) return [];
    const words = query.split(/\s+/);
    const taken = new Set(picked.map((p) => p.uuid));
    return everyone
      .filter((p) => !taken.has(p.uuid) && !(picked.length === 0 && alone.has(p.uuid)))
      .filter((p) => words.every((w) => fold(p.name).includes(w)))
      .sort(
        (a, b) => Number(!fold(a.name).startsWith(query)) - Number(!fold(b.name).startsWith(query))
      )
      .slice(0, 6);
  });
  /** The list: the matches, then «Ny: …». */
  const count = $derived(options.length + 1);

  async function create(members: Pick[], label: string | null) {
    busy = true;
    try {
      await onadd({
        contact_uuids: members.filter((m) => m.type === 'contact').map((m) => m.uuid),
        company_uuids: members.filter((m) => m.type === 'company').map((m) => m.uuid),
        label
      });
      picked = [];
      text = '';
      active = 0;
      input?.focus();
    } finally {
      busy = false;
    }
  }

  function choose(i: number) {
    const option = options[i];
    if (option) void create([...picked, option], null);
    else if (text.trim()) void create(picked, text.trim());
    else if (picked.length) void create(picked, null);
  }

  /** «Marte &» or «Marte og »: keep the best match and wait for the next name. */
  function keepAndContinue() {
    const option = options[active] ?? options[0];
    if (!option) return false;
    picked = [...picked, option];
    text = '';
    active = 0;
    return true;
  }

  function oninput() {
    active = 0;
    if (/\s*(&|\+)\s*$/.test(text) || / og $/i.test(text)) {
      const before = text.replace(/\s*(&|\+)\s*$|\s+og\s+$/i, '');
      text = before;
      if (!keepAndContinue()) text = before;
    }
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      active = (active + 1) % count;
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      active = (active - 1 + count) % count;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!busy) choose(text.trim() ? active : -1);
    } else if (e.key === 'Escape') {
      text = '';
      picked = [];
    } else if (e.key === 'Backspace' && !text && picked.length) {
      picked = picked.slice(0, -1);
    }
  }
</script>

<div class="add">
  <label class="field">
    <UserPlus />
    {#each picked as p (p.uuid)}
      <Chip label={p.name} onremove={() => (picked = picked.filter((x) => x.uuid !== p.uuid))} />
    {/each}
    <!-- svelte-ignore a11y_autofocus -->
    <input
      bind:this={input}
      bind:value={text}
      {oninput}
      {onkeydown}
      {autofocus}
      placeholder={picked.length ? t('gifts.planner.addHint') : t('gifts.planner.addRecipient')}
      aria-label={t('gifts.planner.addRecipient')}
      autocomplete="off"
      role="combobox"
      aria-expanded={Boolean(text.trim())}
      aria-controls="recipient-options"
      disabled={busy}
    />
  </label>
  {#if text.trim()}
    <ul class="options" id="recipient-options" role="listbox">
      {#each options as o, i (o.uuid)}
        <li role="option" aria-selected={i === active}>
          <button
            type="button"
            class:active={i === active}
            onmousedown={(e) => e.preventDefault()}
            onclick={() => choose(i)}
          >
            {#if o.type === 'contact'}
              <Avatar name={o.name} src={mediaUrl(o.avatar)} size="xs" />
            {:else}
              <span class="group"><Users /></span>
            {/if}
            <span class="name">{o.name}</span>
            {#if o.sub}<span class="sub">{o.sub}</span>{/if}
          </button>
        </li>
      {/each}
      <li role="option" aria-selected={active === options.length}>
        <button
          type="button"
          class:active={active === options.length}
          onmousedown={(e) => e.preventDefault()}
          onclick={() => choose(-1)}
        >
          <span class="group"><UserPlus /></span>
          <span class="name">{t('gifts.planner.newRecipient', { name: text.trim() })}</span>
        </button>
      </li>
    </ul>
  {/if}
</div>

<style>
  .add {
    position: relative;
    margin-top: var(--s2);
  }

  .field {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
    min-height: var(--tap);
    padding: var(--s1) var(--s3) var(--s1) var(--card-pad);
    border: var(--hairline) dashed var(--border-strong);
    border-radius: var(--radius-lg);
    color: var(--text-3);
  }

  .field:focus-within {
    border-style: solid;
    border-color: var(--primary);
    background: var(--surface);
  }

  .field > :global(.lucide) {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
  }

  input {
    flex: 1;
    min-width: 10rem;
    min-height: 36px;
    border: 0;
    outline: none;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: var(--t-md);
  }

  .options {
    position: absolute;
    z-index: 5;
    top: calc(100% + var(--s1));
    left: 0;
    width: min(26rem, 100%);
    margin: 0;
    padding: var(--s1);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    list-style: none;
    filter: drop-shadow(0 6px 16px color-mix(in sRGB, var(--text) 14%, transparent));
  }

  .options button {
    display: flex;
    align-items: center;
    gap: var(--s2);
    width: 100%;
    min-height: 36px;
    padding: var(--s1) var(--s2);
    border-radius: var(--radius-sm);
    text-align: left;
  }

  .options button.active,
  .options button:hover {
    background: var(--surface-hover);
  }

  .group {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    color: var(--text-2);
  }

  .group :global(.lucide) {
    width: 16px;
    height: 16px;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: var(--t-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sub {
    color: var(--text-3);
    font-size: var(--t-xs);
  }

  @media (width <= 767px) {
    input {
      font-size: var(--t-lg);
    }
  }
</style>
