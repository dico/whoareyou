<!--
  Opprydding (admins): v1's clean-up tools in six tabs (?tab=). Personer: people who may be
  the same, merged in a sheet that shows what the merge will do. Adresser: the same address
  stored more than once. Familie: family links that seem to be missing, answered «Ja» or «Nei»
  (or added as another kind from ⋯: a stepparent, not a parent); the tree button before «Ja»
  shows the link in the family tree first (SuggestionTreeSheet). Relasjoner: rows that do not
  add up, turned around or deleted; a guess from the rest of the family lists the rows it builds
  on («Bygger på»). Like innlegg: the same moment stored once per child (the
  MomentGarden import), with a small picture when it has photos; a row opens the copies side by
  side (PostDuplicatesSheet), and they are merged into the oldest post. Like grupper: two
  groups with the same name, side by side, merged in a sheet where you choose which stays. Merging and deleting ask first and say
  exactly what they change; the rest («Ja», «Nei», «Snu», «not the same») happens at once,
  with «Angre». A name opens the person in the quick view (PersonPeek); ⌘/Ctrl-click opens
  their page.
-->
<script lang="ts">
  import { page } from '$app/state';
  import { resolve } from '$app/paths';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
  import Check from '@lucide/svelte/icons/check';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import ImageIcon from '@lucide/svelte/icons/image';
  import Merge from '@lucide/svelte/icons/merge';
  import Network from '@lucide/svelte/icons/network';
  import Replace from '@lucide/svelte/icons/replace';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import Undo2 from '@lucide/svelte/icons/undo-2';
  import X from '@lucide/svelte/icons/x';
  import type {
    CleanupGroup,
    CleanupPerson,
    DuplicateGroup,
    DuplicatePair,
    DuplicatePerson,
    FamilySuggestion,
    PostDuplicateGroup,
    PostMedia
  } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import {
    acceptSuggestion,
    addressDuplicatesQuery,
    consistencyQuery,
    dismissedDuplicatesQuery,
    dismissedGroupDuplicatesQuery,
    dismissedSuggestionsQuery,
    familySuggestionsQuery,
    groupDuplicatesQuery,
    mergeAddresses,
    mergePosts,
    peopleDuplicatesQuery,
    postDuplicatesQuery,
    setDuplicateAside,
    setGroupDuplicateAside,
    setSuggestionAside,
    swapRelation
  } from '#lib/api/queries/cleanup.ts';
  import { removeRelation } from '#lib/api/queries/relationships.ts';
  import {
    addressLine,
    addressMergePlan,
    addressMergeQuestion,
    allAddressesQuestion,
    allPostsQuestion,
    copyText,
    groupFacts,
    groupWhere,
    issueReason,
    postGroupText,
    postMergeQuestion,
    postsMergedText,
    reasonsText,
    relationSentence,
    suggestionReason,
    tabFrom,
    typeWord,
    type CleanupTab
  } from '#lib/domain/cleanup.ts';
  import GroupMergeSheet from '#lib/domain/GroupMergeSheet.svelte';
  import { groupIcon } from '#lib/domain/groups.ts';
  import MergeSheet from '#lib/domain/MergeSheet.svelte';
  import { v2Path } from '#lib/domain/nav.ts';
  import { peekLink } from '#lib/domain/peek.svelte.ts';
  import { fullName } from '#lib/domain/people.ts';
  import PostDuplicatesSheet from '#lib/domain/PostDuplicatesSheet.svelte';
  import { displayPathOf, isVideo, plainText } from '#lib/domain/posts.ts';
  import type { RelationChoice } from '#lib/domain/relations.ts';
  import { isAdmin } from '#lib/domain/settings.ts';
  import SuggestAsSheet from '#lib/domain/SuggestAsSheet.svelte';
  import SuggestionTreeSheet from '#lib/domain/SuggestionTreeSheet.svelte';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatDateTime, listSeparators } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tabs from '#lib/ui/Tabs.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  const me = createQuery(() => meQuery());
  const admin = $derived(isAdmin(me.data?.user));
  const base = v2Path('/settings/cleanup');
  const tab: CleanupTab = $derived(tabFrom(page.url.searchParams.get('tab')));
  const people = createQuery(() => ({ ...peopleDuplicatesQuery(), enabled: admin }));
  const addresses = createQuery(() => ({ ...addressDuplicatesQuery(), enabled: admin }));
  const family = createQuery(() => ({ ...familySuggestionsQuery(), enabled: admin }));
  const relations = createQuery(() => ({ ...consistencyQuery(), enabled: admin }));
  const posts = createQuery(() => ({ ...postDuplicatesQuery(), enabled: admin }));
  const groups = createQuery(() => ({ ...groupDuplicatesQuery(), enabled: admin }));

  let showAside = $state(false);
  const asidePeople = createQuery(() => ({
    ...dismissedDuplicatesQuery(),
    enabled: admin && showAside && tab === 'people'
  }));
  const asideFamily = createQuery(() => ({
    ...dismissedSuggestionsQuery(),
    enabled: admin && showAside && tab === 'family'
  }));
  const asideGroups = createQuery(() => ({
    ...dismissedGroupDuplicatesQuery(),
    enabled: admin && showAside && tab === 'groups'
  }));

  const setPairAside = createMutation(() => setDuplicateAside);
  const setGroupPairAside = createMutation(() => setGroupDuplicateAside);
  const mergeAddressGroup = createMutation(() => mergeAddresses);
  const accept = createMutation(() => acceptSuggestion);
  const setSuggestion = createMutation(() => setSuggestionAside);
  const swap = createMutation(() => swapRelation);
  const remove = createMutation(() => removeRelation);
  const mergePostGroups = createMutation(() => mergePosts);

  const tabs = $derived(
    [
      { tab: 'people' as const, count: people.data?.duplicates.length },
      { tab: 'addresses' as const, count: addresses.data?.total },
      { tab: 'family' as const, count: family.data?.suggestions.length },
      { tab: 'relations' as const, count: relations.data?.issues.length },
      { tab: 'posts' as const, count: posts.data?.groups.length },
      { tab: 'groups' as const, count: groups.data?.duplicates.length }
    ].map(({ tab: to, count }) => ({
      href: to === 'people' ? base : `${base}?tab=${to}`,
      label: t(`cleanup.tabs.${to}`),
      count,
      current: tab === to
    }))
  );

  const back = $derived({ href: v2Path('/settings'), label: t('shell.nav.settings') });
  const personHref = (uuid: string) => resolve('/contacts/[uuid=uuid]', { uuid });

  // ---- People ----

  let merging = $state(false);
  let pair = $state<readonly [DuplicatePerson, DuplicatePerson] | null>(null);

  function openMerge(d: DuplicatePair) {
    pair = [d.contact1, d.contact2];
    merging = true;
  }

  /** Happens at once, with «Angre» in the toast: nothing about the people changes. */
  function setPair(a: CleanupPerson, b: CleanupPerson, restore: boolean) {
    const names = { a: fullName(a), b: fullName(b) };
    setPairAside.mutate(
      { contact1_uuid: a.uuid, contact2_uuid: b.uuid, restore },
      {
        onSuccess: () =>
          toast(t(restore ? 'cleanup.people.restored' : 'cleanup.people.asideDone', names), {
            action: { label: t('ui.undo'), run: () => setPair(a, b, !restore) }
          })
      }
    );
  }
  const notSame = (a: CleanupPerson, b: CleanupPerson) => setPair(a, b, false);
  const sameAgain = (a: CleanupPerson, b: CleanupPerson) => setPair(a, b, true);

  /** v1's flat «set aside» rows as two people. */
  const flatPair = (d: {
    contact1_uuid: string;
    contact1_first: string;
    contact1_last: string | null;
    contact1_avatar: string | null;
    contact2_uuid: string;
    contact2_first: string;
    contact2_last: string | null;
    contact2_avatar: string | null;
  }): [CleanupPerson, CleanupPerson] => [
    {
      uuid: d.contact1_uuid,
      first_name: d.contact1_first,
      last_name: d.contact1_last,
      avatar: d.contact1_avatar
    },
    {
      uuid: d.contact2_uuid,
      first_name: d.contact2_first,
      last_name: d.contact2_last,
      avatar: d.contact2_avatar
    }
  ];

  // ---- Addresses ----

  async function mergeGroup(index: number) {
    const group = addresses.data?.duplicates[index];
    if (!group) return;
    const question = addressMergeQuestion(group);
    const ok = await confirmDialog({ ...question, confirmLabel: t('cleanup.addresses.merge') });
    if (!ok) return;
    const plan = addressMergePlan(group);
    mergeAddressGroup.mutate(
      { keep: plan.keep, merge: plan.merge },
      { onSuccess: () => toast(t('cleanup.addresses.done'), { tone: 'ok' }) }
    );
  }

  let mergingAll = $state(false);
  async function mergeAll() {
    const groups = addresses.data?.duplicates ?? [];
    if (!groups.length) return;
    const ok = await confirmDialog({
      ...allAddressesQuestion(groups),
      confirmLabel: t('cleanup.addresses.mergeAll')
    });
    if (!ok) return;
    mergingAll = true;
    let merged = 0;
    try {
      for (const group of groups) {
        const plan = addressMergePlan(group);
        await mergeAddressGroup.mutateAsync({ keep: plan.keep, merge: plan.merge });
        merged++;
      }
    } catch {
      // the mutation shows the error; what was merged stays merged
    } finally {
      mergingAll = false;
    }
    if (merged) toast(t('cleanup.addresses.doneAll', { n: merged }), { tone: 'ok' });
  }

  // ---- The same post more than once ----

  let comparing = $state(false);
  let postGroup = $state<PostDuplicateGroup | null>(null);

  function openPosts(group: PostDuplicateGroup) {
    postGroup = group;
    comparing = true;
  }

  /** The row's small square: the photo's own small version (sharp at this size), or a video's poster. */
  const smallOf = (m: PostMedia) =>
    mediaUrl(
      isVideo(m) ? (m.thumbnail_path ?? m.medium_path) : (m.thumbnail_path ?? displayPathOf(m))
    );

  async function mergePostGroup(index: number) {
    const group = posts.data?.groups[index];
    const first = group?.posts[0];
    if (!group || !first) return;
    const ok = await confirmDialog({
      ...postMergeQuestion(group),
      confirmLabel: t('cleanup.posts.merge')
    });
    if (!ok) return;
    mergePostGroups.mutate(
      { uuids: [first.uuid] },
      { onSuccess: (report) => toast(postsMergedText(report), { tone: 'ok' }) }
    );
  }

  async function mergeAllPosts() {
    const groups = posts.data?.groups ?? [];
    if (!groups.length) return;
    const ok = await confirmDialog({
      ...allPostsQuestion(groups),
      confirmLabel: t('cleanup.posts.mergeAll')
    });
    if (!ok) return;
    mergePostGroups.mutate(
      { uuids: groups.flatMap((g) => g.posts.slice(0, 1).map((p) => p.uuid)) },
      { onSuccess: (report) => toast(postsMergedText(report), { tone: 'ok' }) }
    );
  }

  // ---- Groups with the same name ----

  let mergingGroups = $state(false);
  let groupPair = $state<readonly [DuplicateGroup, DuplicateGroup] | null>(null);
  const groupHref = (uuid: string) => resolve('/groups/[uuid=uuid]', { uuid });

  function openGroupMerge(a: DuplicateGroup, b: DuplicateGroup) {
    groupPair = [a, b];
    mergingGroups = true;
  }

  /** «Ikke samme gruppe»: at once, with «Angre» in the toast. Nothing about the groups changes. */
  function setGroupPair(a: CleanupGroup, b: CleanupGroup, restore: boolean) {
    setGroupPairAside.mutate(
      { group1_uuid: a.uuid, group2_uuid: b.uuid, restore },
      {
        onSuccess: () =>
          toast(
            t(restore ? 'cleanup.groups.restored' : 'cleanup.groups.asideDone', { name: a.name }),
            { action: { label: t('ui.undo'), run: () => setGroupPair(a, b, !restore) } }
          )
      }
    );
  }

  // ---- Family ----

  type Suggestion = { contact1: CleanupPerson; contact2: CleanupPerson; suggested_type: string };

  /**
   * «Ja», or «Legg til som …» with another kind: «contact1 is contact2's choice». Happens at
   * once (the row goes), with «Angre» in the toast, which deletes the new relationship again.
   */
  function add(
    s: Suggestion,
    choice: RelationChoice = { type: s.suggested_type, inverse: false },
    word = choice.type
  ) {
    const sentence = relationSentence(s.contact1, word, s.contact2);
    accept.mutate(
      { contact1: s.contact1.uuid, contact2: s.contact2.uuid, ...choice },
      {
        onSuccess: ({ id }) =>
          toast(t('cleanup.family.added', { sentence }), {
            tone: 'ok',
            action: {
              label: t('ui.undo'),
              run: () =>
                remove.mutate(
                  { id },
                  { onSuccess: () => toast(t('cleanup.family.undone', { sentence })) }
                )
            }
          })
      }
    );
  }

  let addingAs = $state(false);
  let addAs = $state<Suggestion | null>(null);
  function openAddAs(s: Suggestion) {
    addAs = s;
    addingAs = true;
  }
  function addAsChoice(choice: RelationChoice, word: string) {
    if (addAs) add(addAs, choice, word);
  }

  /** The suggestion in the family tree, with «Ja» and «Nei» there too. */
  let showingTree = $state(false);
  let treeOf = $state<FamilySuggestion | null>(null);
  function openTree(s: FamilySuggestion) {
    treeOf = s;
    showingTree = true;
  }

  /** «Nei»: set aside at once, with «Angre» in the toast. No relation changes. */
  function suggestionAside(s: Suggestion, restore = false) {
    const sentence = relationSentence(s.contact1, s.suggested_type, s.contact2);
    setSuggestion.mutate(
      {
        contact1_uuid: s.contact1.uuid,
        contact2_uuid: s.contact2.uuid,
        suggested_type: s.suggested_type,
        restore
      },
      {
        onSuccess: () =>
          toast(t(restore ? 'cleanup.family.restored' : 'cleanup.family.asideDone', { sentence }), {
            action: { label: t('ui.undo'), run: () => suggestionAside(s, !restore) }
          })
      }
    );
  }

  // ---- Relationships ----

  type Issue = {
    rel_id: number;
    contact1: CleanupPerson;
    contact2: CleanupPerson;
    rel_type: string;
  };

  /** As stored: «contact2 is contact1's type». */
  const storedSentence = (i: Issue) => relationSentence(i.contact2, i.rel_type, i.contact1);

  /** Happens at once, with «Angre» in the toast, which turns it back. */
  function turnAround(i: Issue, back = false) {
    const sentence = back
      ? storedSentence(i)
      : relationSentence(i.contact1, i.rel_type, i.contact2);
    const done = back ? 'cleanup.relations.swappedBack' : 'cleanup.relations.swapped';
    swap.mutate(
      { id: i.rel_id },
      {
        onSuccess: () =>
          toast(t(done, { sentence }), {
            tone: back ? 'info' : 'ok',
            action: { label: t('ui.undo'), run: () => turnAround(i, !back) }
          })
      }
    );
  }

  async function deleteRelation(i: Issue) {
    const ok = await confirmDialog({
      title: t('cleanup.relations.removeQuestion', { sentence: storedSentence(i) }),
      text: t('cleanup.relations.removeText'),
      confirmLabel: t('cleanup.relations.remove'),
      danger: true
    });
    if (ok)
      remove.mutate(
        { id: i.rel_id },
        { onSuccess: () => toast(t('cleanup.relations.removed'), { tone: 'ok' }) }
      );
  }
</script>

{#snippet who(p: CleanupPerson)}
  <a class="who" href={personHref(p.uuid)} onclick={peekLink(p.uuid)}>
    <Avatar name={fullName(p)} src={mediaUrl(p.avatar)} size="sm" />
    <span class="name">{fullName(p)}</span>
  </a>
{/snippet}

{#snippet nameLink(p: CleanupPerson)}
  <a class="name-link" href={personHref(p.uuid)} onclick={peekLink(p.uuid)}>{fullName(p)}</a>
{/snippet}

{#snippet groupWho(g: CleanupGroup & { type?: string })}
  <a class="who" href={groupHref(g.uuid)}>
    <IconTile icon={groupIcon(g.type ?? 'other')} src={mediaUrl(g.logo)} size="sm" />
    <span class="name">{g.name}</span>
  </a>
{/snippet}

{#snippet loading()}
  <div class="loading" aria-hidden="true"><Skeleton lines={3} /></div>
{/snippet}

{#snippet asideToggle()}
  <Button size="sm" variant="ghost" onclick={() => (showAside = !showAside)}>
    {showAside ? t('cleanup.hideDismissed') : t('cleanup.showDismissed')}
  </Button>
{/snippet}

<PageHeader title={t('cleanup.title')} {back} />

<div class="cards">
  {#if me.data && !admin}
    <Card>
      <EmptyState
        icon={Sparkles}
        title={t('household.adminOnly')}
        text={t('household.adminOnlyText')}
      />
    </Card>
  {:else}
    <p class="intro">{t('cleanup.intro')}</p>
    <Tabs items={tabs} label={t('cleanup.tabs.label')} />

    {#if tab === 'people'}
      <Card
        title={t('cleanup.people.title')}
        count={people.data?.duplicates.length}
        action={asideToggle}
      >
        {#if people.data}
          <ul class="rows">
            {#each people.data.duplicates as d (`${d.contact1.uuid}-${d.contact2.uuid}`)}
              <li class="row">
                <span class="what">
                  <span class="pair">
                    {@render who(d.contact1)}
                    <span class="and" aria-hidden="true">·</span>
                    {@render who(d.contact2)}
                  </span>
                  <span class="sub">
                    <Tag tone={d.score >= 80 ? 'accent' : 'neutral'}>
                      {t('cleanup.people.sure', { n: d.score })}
                    </Tag>
                    {reasonsText(d.reasons)}
                  </span>
                </span>
                <span class="actions">
                  <Button size="sm" icon={Merge} onclick={() => openMerge(d)}>
                    {t('cleanup.people.merge')}
                  </Button>
                  <Menu
                    label={fullName(d.contact1)}
                    items={[
                      {
                        label: t('cleanup.people.notSame'),
                        icon: Undo2,
                        onselect: () => void notSame(d.contact1, d.contact2)
                      }
                    ]}
                  >
                    {#snippet trigger(props)}
                      <IconButton
                        icon={Ellipsis}
                        label={t('cleanup.more', {
                          name: `${fullName(d.contact1)} · ${fullName(d.contact2)}`
                        })}
                        {...props}
                      />
                    {/snippet}
                  </Menu>
                </span>
              </li>
            {:else}
              <li class="none">{t('cleanup.people.none')}</li>
            {/each}
          </ul>
        {:else if people.isError}
          <EmptyState compact title={errorText(people.error)} />
        {:else}
          {@render loading()}
        {/if}
      </Card>

      {#if showAside}
        <Card title={t('cleanup.dismissed')} count={asidePeople.data?.dismissed.length}>
          {#if asidePeople.data}
            <ul class="rows">
              {#each asidePeople.data.dismissed.map(flatPair) as [a, b] (`${a.uuid}-${b.uuid}`)}
                <li class="row">
                  <span class="pair">
                    {@render who(a)}
                    <span class="and" aria-hidden="true">·</span>
                    {@render who(b)}
                  </span>
                  <span class="actions">
                    <Button size="sm" icon={Undo2} onclick={() => sameAgain(a, b)}>
                      {t('cleanup.restore')}
                    </Button>
                  </span>
                </li>
              {:else}
                <li class="none">{t('cleanup.noDismissed')}</li>
              {/each}
            </ul>
          {:else}
            {@render loading()}
          {/if}
        </Card>
      {/if}
    {:else if tab === 'addresses'}
      <Card title={t('cleanup.addresses.title')} count={addresses.data?.total}>
        {#snippet action()}
          {#if (addresses.data?.total ?? 0) > 1}
            <Button size="sm" loading={mergingAll} onclick={mergeAll}>
              {t('cleanup.addresses.mergeAll')}
            </Button>
          {/if}
        {/snippet}
        {#if addresses.data}
          <ul class="rows">
            {#each addresses.data.duplicates as group, index (group.addresses
              .map((a) => a.id)
              .join('-'))}
              <li class="row">
                <span class="what">
                  <span class="title">{addressLine(group)}</span>
                  {#each group.addresses as copy, n (copy.id)}
                    <span class="sub">{copyText(copy, n + 1)}</span>
                  {/each}
                </span>
                <span class="actions">
                  <Button
                    size="sm"
                    icon={Merge}
                    disabled={mergingAll}
                    onclick={() => mergeGroup(index)}
                  >
                    {t('cleanup.addresses.merge')}
                  </Button>
                </span>
              </li>
            {:else}
              <li class="none">{t('cleanup.addresses.none')}</li>
            {/each}
          </ul>
        {:else if addresses.isError}
          <EmptyState compact title={errorText(addresses.error)} />
        {:else}
          {@render loading()}
        {/if}
      </Card>
    {:else if tab === 'family'}
      <Card
        title={t('cleanup.family.title')}
        count={family.data?.suggestions.length}
        action={asideToggle}
      >
        {#if family.data}
          <ul class="rows">
            {#each family.data.suggestions as s (`${s.contact1.uuid}-${s.contact2.uuid}-${s.suggested_type}`)}
              {@const sentence = relationSentence(s.contact1, s.suggested_type, s.contact2)}
              <li class="row">
                <span class="what">
                  <span class="pair">
                    {@render who(s.contact1)}
                    <span class="rel">
                      {t('relationships.isRelationTo', { type: typeWord(s.suggested_type) })}
                    </span>
                    {@render who(s.contact2)}
                  </span>
                  <span class="sub">
                    <span>
                      {suggestionReason(
                        s.reason
                      )}{#if s.via.length}{` · ${t('cleanup.family.via')}`}
                        {#each s.via as p, i (p.uuid)}{listSeparators(s.via.length)[
                            i
                          ]}{@render nameLink(p)}{/each}{/if}
                    </span>
                  </span>
                </span>
                <span class="actions">
                  <IconButton
                    icon={Network}
                    label={t('cleanup.family.showTree', { sentence })}
                    aria-haspopup="dialog"
                    onclick={() => openTree(s)}
                  />
                  <Button
                    size="sm"
                    icon={Check}
                    disabled={s.type_id === null}
                    title={s.type_id === null ? t('cleanup.family.noType') : undefined}
                    aria-label={t('cleanup.family.yesLabel', { sentence })}
                    onclick={() => add(s)}
                  >
                    {t('cleanup.family.yes')}
                  </Button>
                  <Button
                    size="sm"
                    icon={X}
                    aria-label={t('cleanup.family.noLabel', { sentence })}
                    onclick={() => suggestionAside(s)}
                  >
                    {t('cleanup.family.no')}
                  </Button>
                  <Menu
                    label={sentence}
                    items={[
                      {
                        label: t('cleanup.family.addAs'),
                        icon: Replace,
                        onselect: () => openAddAs(s)
                      }
                    ]}
                  >
                    {#snippet trigger(props)}
                      <IconButton
                        icon={Ellipsis}
                        label={t('cleanup.more', { name: sentence })}
                        {...props}
                      />
                    {/snippet}
                  </Menu>
                </span>
              </li>
            {:else}
              <li class="none">{t('cleanup.family.none')}</li>
            {/each}
          </ul>
        {:else if family.isError}
          <EmptyState compact title={errorText(family.error)} />
        {:else}
          {@render loading()}
        {/if}
      </Card>

      {#if showAside}
        <Card title={t('cleanup.dismissed')} count={asideFamily.data?.dismissed.length}>
          {#if asideFamily.data}
            <ul class="rows">
              {#each asideFamily.data.dismissed as d (`${d.contact1_uuid}-${d.contact2_uuid}-${d.suggested_type}`)}
                {@const [a, b] = flatPair(d)}
                <li class="row">
                  <span class="what">
                    <span class="title">{relationSentence(a, d.suggested_type, b)}</span>
                  </span>
                  <span class="actions">
                    <Button
                      size="sm"
                      icon={Undo2}
                      onclick={() =>
                        suggestionAside(
                          { contact1: a, contact2: b, suggested_type: d.suggested_type },
                          true
                        )}
                    >
                      {t('cleanup.restore')}
                    </Button>
                  </span>
                </li>
              {:else}
                <li class="none">{t('cleanup.noDismissed')}</li>
              {/each}
            </ul>
          {:else}
            {@render loading()}
          {/if}
        </Card>
      {/if}
    {:else if tab === 'posts'}
      <Card title={t('cleanup.posts.title')} count={posts.data?.groups.length}>
        {#snippet action()}
          {#if (posts.data?.groups.length ?? 0) > 1}
            <Button size="sm" loading={mergePostGroups.isPending} onclick={mergeAllPosts}>
              {t('cleanup.posts.mergeAll')}
            </Button>
          {/if}
        {/snippet}
        {#if posts.data}
          <ul class="rows">
            {#each posts.data.groups as group, index (group.posts.map((p) => p.uuid).join('-'))}
              <li class="row post-row">
                <span class="what">
                  <!-- Covers the whole row (::after); the names and «Slå sammen» lie above it -->
                  <button
                    type="button"
                    class="title excerpt open"
                    aria-haspopup="dialog"
                    onclick={() => openPosts(group)}
                  >
                    {plainText(group.body)}
                  </button>
                  <span class="sub">
                    {formatDateTime(group.post_date)} · {postGroupText(group)}
                  </span>
                  {#if group.people.length}
                    <span class="pair">
                      {#each group.people as p (p.uuid)}
                        {@render who(p)}
                      {/each}
                    </span>
                  {/if}
                </span>
                {#if group.cover}
                  <Thumb src={smallOf(group.cover)} size="lg" icon={ImageIcon} />
                {/if}
                <span class="actions">
                  <Button
                    size="sm"
                    icon={Merge}
                    disabled={mergePostGroups.isPending}
                    onclick={() => mergePostGroup(index)}
                  >
                    {t('cleanup.posts.merge')}
                  </Button>
                </span>
              </li>
            {:else}
              <li class="none">{t('cleanup.posts.none')}</li>
            {/each}
          </ul>
        {:else if posts.isError}
          <EmptyState compact title={errorText(posts.error)} />
        {:else}
          {@render loading()}
        {/if}
      </Card>
    {:else if tab === 'groups'}
      <Card
        title={t('cleanup.groups.title')}
        count={groups.data?.duplicates.length}
        action={asideToggle}
      >
        {#if groups.data}
          <ul class="rows">
            {#each groups.data.duplicates as d (`${d.group1.uuid}-${d.group2.uuid}`)}
              <li class="row">
                <span class="sides">
                  {#each [d.group1, d.group2] as g (g.uuid)}
                    <span class="side">
                      {@render groupWho(g)}
                      <span class="sub">{groupFacts(g)}</span>
                      <span class="sub">{groupWhere(g)}</span>
                    </span>
                  {/each}
                </span>
                <span class="actions">
                  <Button size="sm" icon={Merge} onclick={() => openGroupMerge(d.group1, d.group2)}>
                    {t('cleanup.groups.merge')}
                  </Button>
                  <Menu
                    label={d.group1.name}
                    items={[
                      {
                        label: t('cleanup.groups.notSame'),
                        icon: Undo2,
                        onselect: () => setGroupPair(d.group1, d.group2, false)
                      }
                    ]}
                  >
                    {#snippet trigger(props)}
                      <IconButton
                        icon={Ellipsis}
                        label={t('cleanup.more', { name: d.group1.name })}
                        {...props}
                      />
                    {/snippet}
                  </Menu>
                </span>
              </li>
            {:else}
              <li class="none">{t('cleanup.groups.none')}</li>
            {/each}
          </ul>
        {:else if groups.isError}
          <EmptyState compact title={errorText(groups.error)} />
        {:else}
          {@render loading()}
        {/if}
      </Card>

      {#if showAside}
        <Card title={t('cleanup.dismissed')} count={asideGroups.data?.dismissed.length}>
          {#if asideGroups.data}
            <ul class="rows">
              {#each asideGroups.data.dismissed as d (`${d.group1.uuid}-${d.group2.uuid}`)}
                <li class="row">
                  <span class="pair">
                    {@render groupWho(d.group1)}
                    <span class="and" aria-hidden="true">·</span>
                    {@render groupWho(d.group2)}
                  </span>
                  <span class="actions">
                    <Button
                      size="sm"
                      icon={Undo2}
                      onclick={() => setGroupPair(d.group1, d.group2, true)}
                    >
                      {t('cleanup.restore')}
                    </Button>
                  </span>
                </li>
              {:else}
                <li class="none">{t('cleanup.noDismissed')}</li>
              {/each}
            </ul>
          {:else}
            {@render loading()}
          {/if}
        </Card>
      {/if}
    {:else}
      <Card title={t('cleanup.relations.title')} count={relations.data?.issues.length}>
        {#if relations.data}
          <ul class="rows">
            {#each relations.data.issues as issue, n (`${issue.rel_id}-${issue.type}-${n}`)}
              <li class="row">
                <span class="what">
                  <span class="pair">
                    {@render who(issue.contact2)}
                    <span class="rel">
                      {t('consistency.isTypeOf', { type: typeWord(issue.rel_type) })}
                    </span>
                    {@render who(issue.contact1)}
                  </span>
                  <span class="sub">
                    <Tag tone={issue.severity === 'high' ? 'accent' : 'neutral'}>
                      {t(`consistency.severity.${issue.severity}`)}
                    </Tag>
                    {issueReason(issue)}
                  </span>
                  {#if issue.evidence?.length}
                    <span class="evidence">
                      <span class="evidence-head" aria-hidden="true">
                        {t('cleanup.relations.evidence')}
                      </span>
                      <span role="list" aria-label={t('cleanup.relations.evidence')}>
                        {#each issue.evidence as ev (ev.rel_id)}
                          <span class="evidence-row" role="listitem">
                            {@render nameLink(ev.contact2)}
                            {t('consistency.isTypeOf', { type: typeWord(ev.rel_type) })}
                            {@render nameLink(ev.contact1)}
                          </span>
                        {/each}
                      </span>
                    </span>
                  {/if}
                </span>
                <span class="actions">
                  {#if issue.suggest_swap}
                    <Button size="sm" icon={ArrowLeftRight} onclick={() => turnAround(issue)}>
                      {t('cleanup.relations.swap')}
                    </Button>
                  {:else if issue.type === 'self' || issue.type === 'duplicate'}
                    <Button
                      size="sm"
                      variant="danger"
                      icon={Trash2}
                      onclick={() => deleteRelation(issue)}
                    >
                      {t('cleanup.relations.remove')}
                    </Button>
                  {/if}
                  <Menu
                    label={storedSentence(issue)}
                    items={[
                      ...(issue.suggest_swap
                        ? []
                        : [
                            {
                              label: t('cleanup.relations.swap'),
                              icon: ArrowLeftRight,
                              onselect: () => void turnAround(issue)
                            }
                          ]),
                      {
                        label: t('cleanup.relations.remove'),
                        icon: Trash2,
                        danger: true,
                        onselect: () => void deleteRelation(issue)
                      }
                    ]}
                  >
                    {#snippet trigger(props)}
                      <IconButton
                        icon={Ellipsis}
                        label={t('cleanup.more', { name: storedSentence(issue) })}
                        {...props}
                      />
                    {/snippet}
                  </Menu>
                </span>
              </li>
            {:else}
              <li class="none">
                <Check size={16} aria-hidden="true" />
                {t('consistency.noIssues')}
              </li>
            {/each}
          </ul>
        {:else if relations.isError}
          <EmptyState compact title={errorText(relations.error)} />
        {:else}
          {@render loading()}
        {/if}
      </Card>
    {/if}
  {/if}
</div>

<MergeSheet bind:open={merging} {pair} />
<GroupMergeSheet bind:open={mergingGroups} pair={groupPair} />
<PostDuplicatesSheet bind:open={comparing} group={postGroup} />
<SuggestAsSheet bind:open={addingAs} suggestion={addAs} onadd={addAsChoice} />
<SuggestionTreeSheet
  bind:open={showingTree}
  suggestion={treeOf}
  onyes={(s: FamilySuggestion) => add(s)}
  onno={(s: FamilySuggestion) => suggestionAside(s)}
/>

<style>
  .cards {
    display: grid;
    gap: var(--s4);
  }

  .intro {
    color: var(--text-2);
  }

  .rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .rows > li + li {
    border-top: var(--hairline) solid var(--border);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2) var(--s3);
    min-height: var(--tap);
    padding: var(--s2) var(--card-pad);
  }

  .what {
    display: grid;
    flex: 1 1 16rem;
    gap: var(--s1);
    min-width: 0;
  }

  .pair {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s1) var(--s2);
  }

  .who {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
    color: inherit;
    font-weight: 600;
    text-decoration: none;
  }

  .who:hover .name {
    text-decoration: underline;
  }

  .and,
  .rel {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .title {
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .excerpt {
    display: -webkit-box;
    overflow: hidden;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
  }

  .sub {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s1) var(--s2);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  /* The rows a «Middels» or «Lav» guess builds on, in the same words as the row */
  .evidence {
    display: grid;
    gap: var(--s1);
    padding-inline-start: var(--s2);
    border-inline-start: var(--hairline) solid var(--border);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .evidence-head {
    font-weight: 600;
  }

  .evidence-row {
    display: block;
  }

  .name-link {
    color: var(--text);
    font-weight: 600;
    text-decoration: none;
  }

  .name-link:hover {
    text-decoration: underline;
  }

  .actions {
    display: flex;
    align-items: center;
    gap: var(--s1);
    margin-left: auto;
  }

  /* Two groups with the same name, side by side (stacked on a phone) */
  .sides {
    display: grid;
    flex: 1 1 24rem;
    grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
    gap: var(--s2) var(--s4);
    min-width: 0;
  }

  .side {
    display: grid;
    align-content: start;
    gap: var(--s1);
    min-width: 0;
  }

  .none {
    display: flex;
    align-items: center;
    gap: var(--s2);
    padding: var(--s2) var(--card-pad) var(--s3);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .loading {
    padding: var(--s3) var(--card-pad);
  }

  /* The same post more than once: the text opens the copies, and so does the rest of the row */
  .post-row {
    position: relative;
    transition: background var(--fast);
  }

  .post-row:hover {
    background: var(--surface-hover);
  }

  .post-row:has(.open:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }

  .open {
    text-align: left;
    outline: none;
  }

  .open::after {
    content: '';
    position: absolute;
    inset: 0;
  }

  /* Room for the small picture beside the text on a phone; «Slå sammen» goes under them */
  .post-row .what {
    flex-basis: 12rem;
  }

  /* The names and «Slå sammen» lie above the text's cover */
  .post-row .who,
  .post-row .actions {
    position: relative;
  }
</style>
