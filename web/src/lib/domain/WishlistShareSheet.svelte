<!--
  Share wishlists with a link (grandparents and others without a login), in a Sheet. «Del» on
  the page lists the links there are first (copy, «Endre»), so they are not on the page all
  the time (the owner's notes, 8 Dec). A new link: pick whose lists it shows, then «Lag lenke». Then, or for a link that exists: copy it
  with one tap, send it with the phone's share sheet, change whose lists it shows (the link
  stays the same), or stop sharing so the link no longer works. A note on each link («Delt med
  bestemor», set when made and under «Endre») is what the list shows first, so the right one is
  easy to find; only the household sees it. Writes go through
  domain/gifts/service.ts (/api/gifts/wishlist-shares).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation } from '@tanstack/svelte-query';
  import Copy from '@lucide/svelte/icons/copy';
  import Link from '@lucide/svelte/icons/link';
  import PenLine from '@lucide/svelte/icons/pen-line';
  import Share from '@lucide/svelte/icons/share-2';
  import Unlink from '@lucide/svelte/icons/unlink';
  import type { WishlistShareList } from '#contracts';
  import { createShare, deleteShare, updateShare } from '#lib/api/queries/gifts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { canShare, copyText, shareLink } from '#lib/ui/clipboard.ts';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatList, formatLongDate } from '#lib/ui/format.ts';
  import FormError from '#lib/ui/FormError.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Input from '#lib/ui/Input.svelte';
  import List from '#lib/ui/List.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { shareTitle, shareUrl } from './gifts.ts';
  import { fullName } from './people.ts';
  import { errorText } from './error-text.ts';

  type ShareLink = WishlistShareList['shares'][number];
  type Person = { uuid: string; first_name: string; last_name: string | null };

  let {
    open = $bindable(false),
    people,
    share: initial = null,
    links = [],
    preselect = []
  }: {
    open: boolean;
    /** Whose lists can be shared: the family and everyone with a wishlist. */
    people: readonly Person[];
    /** A link that exists; null for a new one. */
    share?: ShareLink | null;
    /** The links there are: listed over a new one, each to copy or open («Del» on the page). */
    links?: readonly ShareLink[];
    /** A new link's people. */
    preselect?: readonly string[];
  } = $props();

  const create = createMutation(() => createShare);
  const update = createMutation(() => updateShare);
  const remove = createMutation(() => deleteShare);

  /** The link the sheet is about (one from the list, once «Endre» is pressed). */
  let share = $state<ShareLink | null>(null);
  let chosen = $state<string[]>([]);
  /** Who got the link, for the household («Delt med bestemor»). */
  let note = $state('');
  /** The link made in this sheet. */
  let made = $state<{ uuid: string; token: string } | null>(null);
  let failure = $state('');

  $effect.pre(() => {
    if (!open) return;
    untrack(() => edit(initial));
  });

  function edit(link: ShareLink | null) {
    share = link;
    chosen = link ? link.contacts.map((c) => c.uuid) : [...preselect];
    note = link?.note ?? '';
    made = null;
    failure = '';
  }

  async function copyLink(link: ShareLink) {
    if (await copyText(shareUrl(link.token))) toast(t('gifts.sharing.copied'), { tone: 'ok' });
    else toast(t('gifts.sharing.copyFailed'), { tone: 'bad' });
  }

  function choose(uuid: string, on: boolean) {
    chosen = on ? [...chosen, uuid] : chosen.filter((c) => c !== uuid);
  }

  /** The chosen people, in the order of the list. */
  const picked = $derived(people.filter((p) => chosen.includes(p.uuid)));
  const token = $derived(share?.token ?? made?.token ?? null);
  const url = $derived(token ? shareUrl(token) : '');
  /** Whether a link shows the lists of the people chosen now. */
  const sameLists = (link: ShareLink) =>
    link.contacts
      .map((c) => c.uuid)
      .sort()
      .join() === [...chosen].sort().join();
  const changed = $derived(!!share && (!sameLists(share) || (share.note ?? '') !== note.trim()));

  function make() {
    failure = '';
    if (!picked.length) {
      failure = t('gifts.sharing.needPeople');
      return;
    }
    create.mutate(
      { contact_uuids: picked.map((p) => p.uuid), note: note.trim() || null },
      {
        onSuccess: (result) => (made = result),
        onError: (error) => (failure = t('ui.failed', { reason: errorText(error) }))
      }
    );
  }

  function save() {
    if (!share) return;
    failure = '';
    if (!picked.length) {
      failure = t('gifts.sharing.needPeople');
      return;
    }
    const before = share;
    const saved = { ...before, contacts: picked, note: note.trim() || null };
    update.mutate(
      { uuid: before.uuid, contact_uuids: picked.map((p) => p.uuid), note: saved.note },
      {
        onSuccess: () => {
          // What is saved is what the sheet compares with now, so «Lagre» goes away
          if (share?.uuid === before.uuid) share = saved;
          toast(sameLists(before) ? t('gifts.sharing.noteSaved') : t('gifts.sharing.saved'), {
            tone: 'ok'
          });
        }
      }
    );
  }

  async function copy() {
    if (await copyText(url)) toast(t('gifts.sharing.copied'), { tone: 'ok' });
    else toast(t('gifts.sharing.copyFailed'), { tone: 'bad' });
  }

  async function stop() {
    const uuid = share?.uuid ?? made?.uuid;
    if (!uuid) return;
    const ok = await confirmDialog({
      title: t('gifts.sharing.stop'),
      text: t('gifts.sharing.stopText'),
      confirmLabel: t('gifts.sharing.stop'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { uuid },
      {
        onSuccess: () => {
          open = false;
          toast(t('gifts.sharing.stopped'));
        }
      }
    );
  }
</script>

<Sheet
  bind:open
  title={token ? t('gifts.sharing.titleShared') : t('gifts.sharing.title')}
  description={t('gifts.sharing.about')}
  remove={token
    ? {
        label: t('gifts.sharing.stop'),
        icon: Unlink,
        onclick: () => void stop(),
        loading: remove.isPending
      }
    : undefined}
>
  <div class="form">
    <FormError message={failure} />
    {#if !token && links.length}
      <section class="links" aria-label={t('gifts.sharing.links')}>
        <h3>{t('gifts.sharing.links')}</h3>
        <List>
          {#each links as link (link.uuid)}
            {@const names = formatList(link.contacts.map((c) => c.first_name))}
            {@const since = t('gifts.sharing.since', {
              date: formatLongDate(new Date(link.created_at))
            })}
            <!-- With a note, the note is what tells the links apart; whose lists come under it -->
            <Row title={link.note ?? names} sub={link.note ? `${names} · ${since}` : since}>
              {#snippet end()}
                <IconButton
                  icon={Copy}
                  size="sm"
                  label={t('gifts.sharing.copy')}
                  onclick={() => void copyLink(link)}
                />
                <Button size="sm" icon={PenLine} onclick={() => edit(link)}>
                  {t('gifts.sharing.change')}
                </Button>
              {/snippet}
            </Row>
          {/each}
        </List>
      </section>
    {/if}
    {#if token}
      <div class="link">
        <span class="url"><Link /><span>{url}</span></span>
        {#if share}
          <span class="since">
            {t('gifts.sharing.since', { date: formatLongDate(new Date(share.created_at)) })}
          </span>
        {/if}
        <div class="actions">
          <Button variant="primary" icon={Copy} onclick={copy}>{t('gifts.sharing.copy')}</Button>
          {#if canShare()}
            <Button
              icon={Share}
              onclick={() => void shareLink(url, shareTitle(picked.map((p) => p.first_name)))}
            >
              {t('gifts.sharing.send')}
            </Button>
          {/if}
        </div>
      </div>
    {/if}

    {#if !made}
      <!-- Under the shared links, a new link is a section of its own: its heading, then which lists -->
      {@const fresh = !token && links.length > 0}
      <fieldset class="people" class:fresh>
        {#if fresh}<h3 class="new">{t('gifts.sharing.newLink')}</h3>{/if}
        <legend class:hint={fresh}>
          {fresh ? t('gifts.sharing.whoseHint') : t('gifts.sharing.whose')}
        </legend>
        {#each people as person (person.uuid)}
          <Toggle
            label={fullName(person)}
            bind:checked={
              () => chosen.includes(person.uuid), (on: boolean) => choose(person.uuid, on)
            }
          />
        {/each}
      </fieldset>
      <Input
        label={t('gifts.sharing.note')}
        bind:value={note}
        placeholder={t('gifts.sharing.notePlaceholder')}
        maxlength={200}
        optional
        autocomplete="off"
      />
    {/if}
  </div>
  {#snippet footer()}
    {#if token}
      {#if changed}
        <Button variant="primary" onclick={save} loading={update.isPending}>
          {t('gifts.sheet.save')}
        </Button>
      {/if}
      <Button onclick={() => (open = false)}>{t('gifts.sharing.done')}</Button>
    {:else}
      <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
      <Button variant="primary" icon={Link} onclick={make} loading={create.isPending}>
        {t('gifts.sharing.make')}
      </Button>
    {/if}
  {/snippet}
</Sheet>

<style>
  /* One column as wide as the sheet: a link's long line («names · Delt siden …») is cut, it does
     not make the column, and the fields in it, wider than the sheet */
  .form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s4);
  }

  .links {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s2);
  }

  h3 {
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .link {
    display: grid;
    gap: var(--s2);
    padding: var(--s4);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .url {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
    font-size: var(--t-sm);
    font-weight: 550;
  }

  .url span {
    overflow-wrap: anywhere;
  }

  .url :global(svg) {
    flex-shrink: 0;
    width: var(--icon-sm);
    height: var(--icon-sm);
    color: var(--text-3);
  }

  .since {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin-top: var(--s1);
  }

  .people {
    display: grid;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .people.fresh {
    padding-top: var(--s4);
    border-top: 1px solid var(--border);
  }

  legend {
    margin-bottom: var(--s1);
    padding: 0;
    font-size: var(--t-sm);
    font-weight: 600;
  }

  /* The legend comes first in a fieldset's box; under «Ny lenke» it reads as the hint below it */
  .new {
    margin-bottom: var(--s1);
  }

  legend.hint {
    float: left;
    width: 100%;
    color: var(--text-2);
    font-weight: 400;
  }
</style>
