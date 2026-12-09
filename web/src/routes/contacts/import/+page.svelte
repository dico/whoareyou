<!--
  «Hent fra profil» (/contacts/import#p=…): where the Chrome extension («Legg til i
  WhoareYou») sends what it read in the owner's own browser. A LinkedIn or Facebook profile
  (extension/extract-profile.js) goes straight to ProfileImport. A search on a phone directory
  (1881, Gule Sider, 180, 1850; extension/extract-directory.js) lists its hits first: many
  have the same name, so a hit with the phone or address of someone you have is picked, and
  the one picked goes to ProfileImport with its phone numbers and address. The fragment is
  read once and dropped from the address, like /gifts/add.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { replaceState } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import Check from '@lucide/svelte/icons/check';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import Phone from '@lucide/svelte/icons/phone';
  import Puzzle from '@lucide/svelte/icons/puzzle';
  import type { ContactProfile } from '#contracts';
  import { profileQuery } from '#lib/api/queries/contacts.ts';
  import { graphQuery } from '#lib/api/queries/relationships.ts';
  import { fullName, type PickPerson } from '#lib/domain/people.ts';
  import ProfileImport from '#lib/domain/ProfileImport.svelte';
  import {
    addressText,
    DIRECTORY_NAMES,
    directoryFromHash,
    hitMatch,
    hitProfile,
    hitsFor,
    nameMatches,
    profileFromHash
  } from '#lib/domain/profile-import.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Card from '#lib/ui/Card.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tag from '#lib/ui/Tag.svelte';

  // Read once: the fragment is dropped below, so a reload does not offer it again.
  const profile = untrack(() => profileFromHash(page.url.hash));
  const results = untrack(() => (profile ? null : directoryFromHash(page.url.hash)));

  $effect(() => {
    if (!page.url.hash) return;
    untrack(() => {
      void replaceState(resolve('/contacts/import'), page.state);
    });
  });

  const site = results ? DIRECTORY_NAMES[results.source] : '';
  const hits = results ? hitsFor(results) : [];

  const graph = createQuery(() => ({ ...graphQuery(), enabled: !!results }));
  const people = $derived<PickPerson[]>(
    (graph.data?.people ?? []).map((p) => ({
      uuid: p.uuid,
      first_name: p.first_name,
      last_name: p.last_name,
      avatar: p.avatar
    }))
  );

  // The people named as a hit is: what WhoareYou has about them, to find their phone or address
  const candidates = $derived.by(() => {
    const seen: PickPerson[] = [];
    for (const hit of hits) {
      for (const p of nameMatches(hit.name, people)) {
        if (!seen.some((s) => s.uuid === p.uuid)) seen.push(p);
      }
    }
    return seen.slice(0, 8);
  });
  const client = useQueryClient();
  let profiles = $state<Record<string, ContactProfile>>({});
  $effect(() => {
    const wanted = candidates;
    untrack(() => {
      for (const p of wanted) {
        if (profiles[p.uuid]) continue;
        client
          .fetchQuery(profileQuery(p.uuid))
          .then((data) => (profiles[p.uuid] = data))
          .catch(() => {});
      }
    });
  });

  const matches = $derived(
    hits.map((hit) => {
      for (const p of candidates) {
        const have = profiles[p.uuid];
        if (!have) continue;
        const kind = hitMatch(hit, { fields: have.fields, addresses: have.addresses });
        if (kind) return { person: p, kind };
      }
      return null;
    })
  );

  /** The owner's pick; null follows the one hit that matches someone. */
  let picked = $state<number | null>(null);
  const matched = $derived(matches.flatMap((m, i) => (m ? [i] : [])));
  const chosen = $derived(
    picked ?? (matched.length === 1 ? matched[0] : hits.length === 1 ? 0 : null)
  );
  const settled = $derived(graph.isSuccess);
</script>

<PageHeader
  title={t('people.import.title')}
  phoneTitle={t('people.title')}
  showOnPhone
  back={{ href: resolve('/contacts'), label: t('people.title') }}
/>

{#if profile}
  <ProfileImport incoming={profile} />
{:else if results}
  <div class="layout">
    <Card title={t('people.import.hits', { site })}>
      <div class="hits">
        {#if !hits.length}
          <p class="note">{t('people.import.hitsNone', { site })}</p>
        {:else if !settled}
          <Skeleton lines={3} />
        {:else}
          <p class="muted">{t('people.import.hitsHint')}</p>
          <div class="choices" role="radiogroup" aria-label={t('people.import.hits', { site })}>
            {#each hits as hit, i (i)}
              {@const selected = chosen === i}
              {@const match = matches[i]}
              <button
                type="button"
                class="choice"
                class:selected
                role="radio"
                aria-checked={selected}
                onclick={() => (picked = i)}
              >
                <span class="choice-text">
                  <span class="choice-name">{hit.name}</span>
                  {#if hit.address}
                    <span class="line small">
                      <MapPin aria-hidden="true" />{addressText(hit.address)}
                    </span>
                  {/if}
                  {#if hit.phones.length}
                    <span class="line small">
                      <Phone aria-hidden="true" />{hit.phones.join(', ')}
                    </span>
                  {/if}
                </span>
                {#if match}
                  <Tag tone="primary">
                    {t(
                      match.kind === 'phone'
                        ? 'people.import.samePhone'
                        : 'people.import.sameAddress',
                      {
                        name: fullName(match.person)
                      }
                    )}
                  </Tag>
                {/if}
                {#if selected}<Check class="tick" aria-hidden="true" />{/if}
              </button>
            {/each}
          </div>
        {/if}
      </div>
    </Card>

    {#if chosen !== null && hits[chosen] && settled}
      {@const match = matches[chosen]}
      {#key `${chosen}:${match?.person.uuid ?? ''}`}
        <ProfileImport
          incoming={hitProfile(results, hits[chosen])}
          prefer={match?.person ?? null}
        />
      {/key}
    {:else if hits.length && settled}
      <p class="muted">{t('people.import.pickHit')}</p>
    {/if}
  </div>
{:else}
  <Card>
    <EmptyState icon={Puzzle} title={t('people.import.none')} text={t('people.import.noneText')} />
  </Card>
{/if}

<style>
  .layout {
    display: grid;
    gap: var(--s4);
    max-width: 44rem;
  }

  .hits {
    display: grid;
    gap: var(--s3);
    padding: 0 var(--card-pad) var(--card-pad);
  }

  .hits > p {
    margin: 0;
  }

  .muted {
    color: var(--text-2);
  }

  .small {
    font-size: var(--t-sm);
  }

  .note {
    padding: var(--s3);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    color: var(--text-2);
  }

  .choices {
    display: grid;
    gap: var(--s2);
  }

  .choice {
    display: flex;
    gap: var(--s3);
    align-items: center;
    width: 100%;
    min-height: 3.25rem;
    padding: var(--s2) var(--s3);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    text-align: start;
    cursor: pointer;
  }

  .choice:hover {
    background: var(--surface-2);
  }

  .choice.selected {
    border-color: var(--primary);
    background: var(--primary-subtle);
  }

  .choice :global(.tick) {
    flex-shrink: 0;
    width: var(--icon-md, 18px);
    height: var(--icon-md, 18px);
    color: var(--primary);
  }

  .choice-text {
    display: grid;
    flex: 1;
    gap: var(--s1);
    min-width: 0;
  }

  .choice-name {
    font-weight: 550;
  }

  .line {
    display: flex;
    gap: var(--s2);
    align-items: center;
    color: var(--text-2);
  }

  .line :global(svg) {
    flex-shrink: 0;
    width: var(--icon-sm);
    height: var(--icon-sm);
  }
</style>
