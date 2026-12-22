<!--
  «Om <navn>» (draft 02): the facts about a person in one card. Bursdag, «Bor» (address, map
  and household; always there, with shortcuts to add one), work and school named by what the group is («Skole: Lilleby skole · 4A»),
  the rest of their groups on one «Grupper» line (each with a pencil for the role and dates, and
  «+» to add one, MembershipSheet), what they like and their labels as small
  chips, other relationships, how you met, Kontaktinfo with its quick field, and the note.
  Facts with nothing in them are left out; Kontaktinfo is always there, since that is where
  a pasted number or link goes. On a computer it sits in the column beside the timeline, on a
  phone under the «Om» tab.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import AtSign from '@lucide/svelte/icons/at-sign';
  import Cake from '@lucide/svelte/icons/cake';
  import Handshake from '@lucide/svelte/icons/handshake';
  import Heart from '@lucide/svelte/icons/heart';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Plus from '@lucide/svelte/icons/plus';
  import TagIcon from '@lucide/svelte/icons/tag';
  import Users from '@lucide/svelte/icons/users';
  import UsersRound from '@lucide/svelte/icons/users-round';
  import type {
    ContactAddress,
    ContactField,
    ContactGroupLink,
    ContactProfile,
    GroupType,
    Permissions,
    ProfileRelation
  } from '#contracts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import Fact from '#lib/ui/Fact.svelte';
  import { formatLongDate } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import ContactInfo from './ContactInfo.svelte';
  import { groupIcon } from './groups.ts';
  import { fullName, relationLabel } from './people.ts';
  import { allowed, deniedText } from './permissions.ts';
  import PersonHome from './PersonHome.svelte';

  let {
    data,
    onedit,
    canEdit = true,
    onfield,
    onaddress,
    onlabels,
    onrelation,
    permissions,
    ongroup
  }: {
    data: ContactProfile;
    /** PersonSheet: name, birthday, how you met, the note … */
    onedit: () => void;
    /** False when the role may not change this person: the button is greyed out. */
    canEdit?: boolean;
    onfield: (field: ContactField) => void;
    /** AddressSheet on an address, or on a new one. */
    onaddress: (start: ContactAddress | 'new') => void;
    /** The sheet that adds and removes labels. */
    onlabels: () => void;
    /** RelationSheet: a relationship to change or remove, or none to add one. */
    onrelation: (relation?: ProfileRelation) => void;
    /**
     * The role's permissions (/auth/me): anyone who may change people at all may add a
     * relationship, also «Bare egne»; one is changed by who added it, or with «Alle».
     */
    permissions?: Permissions;
    /** MembershipSheet: a membership to change, or none to add one (of this kind when new). */
    ongroup?: (link?: ContactGroupLink, type?: GroupType) => void;
  } = $props();

  const mayRelate = $derived(allowed(permissions, 'contacts.edit'));
  const mayChange = (r: ProfileRelation) => allowed(permissions, 'contacts.edit', r.mine);

  const person = $derived(data.person);

  const birthday = $derived.by(() => {
    if (!person.birth_day || !person.birth_month) {
      return person.birth_year ? String(person.birth_year) : null;
    }
    const date = new Date(person.birth_year ?? 2000, person.birth_month - 1, person.birth_day);
    return formatLongDate(date, Boolean(person.birth_year));
  });

  /** Work and school get a line each, named by what they are; the rest share «Grupper». */
  function kindOf(g: ContactGroupLink): 'work' | 'school' | 'other' {
    if (g.company_type === 'company') return 'work';
    if (g.company_type === 'school' || g.company_type === 'class') return 'school';
    return 'other';
  }
  const work = $derived(data.groups.filter((g) => kindOf(g) === 'work'));
  const school = $derived(data.groups.filter((g) => kindOf(g) === 'school'));
  const otherGroups = $derived(data.groups.filter((g) => kindOf(g) === 'other'));

  function groupExtra(g: ContactGroupLink): string {
    const parts = [g.title];
    if (g.end_date) {
      parts.push(t('people.about.until', { year: new Date(g.end_date).getFullYear() }));
    }
    return parts.filter(Boolean).join(' · ');
  }

  const interests = $derived(data.labels.filter((l) => l.category === 'interest'));
  const labels = $derived(data.labels.filter((l) => l.category !== 'interest'));
  const others = $derived(data.relations.filter((r) => r.category !== 'family'));
</script>

{#snippet groupLines(groups: ContactGroupLink[])}
  <ul class="rels">
    {#each groups as g (g.link_id)}
      <li>
        <span class="who">
          <a href={resolve('/groups/[uuid=uuid]', { uuid: g.company_uuid })}>{g.company_name}</a>
          {#if groupExtra(g)}<span class="quiet">· {groupExtra(g)}</span>{/if}
        </span>
        {#if ongroup}
          <IconButton
            icon={Pencil}
            size="sm"
            label={t('groups.membership.edit')}
            onclick={() => ongroup(g)}
          />
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet addGroup(label: string, type: GroupType)}
  {#if ongroup}
    <IconButton icon={Plus} size="sm" {label} onclick={() => ongroup(undefined, type)} />
  {/if}
{/snippet}

<Card title={t('people.profile.about', { name: person.first_name })}>
  {#snippet action()}
    <Button
      size="sm"
      variant="ghost"
      icon={Pencil}
      disabled={!canEdit}
      title={canEdit ? undefined : deniedText()}
      onclick={onedit}
    >
      {t('people.edit.edit')}
    </Button>
  {/snippet}
  <div class="facts">
    {#if birthday}
      <Fact icon={Cake} label={t('people.profile.birthday')}>{birthday}</Fact>
    {/if}
    <PersonHome
      {person}
      addresses={data.addresses}
      household={data.household}
      family={data.family_homes}
      {canEdit}
      {onaddress}
    />
    {#if work.length}
      <Fact icon={groupIcon('company')} label={t('people.about.work')}>
        {#snippet end()}{@render addGroup(t('groups.membership.addWork'), 'company')}{/snippet}
        {@render groupLines(work)}
      </Fact>
    {/if}
    {#if school.length}
      <Fact icon={groupIcon('school')} label={t('people.about.school')}>
        {#snippet end()}{@render addGroup(t('groups.membership.addSchool'), 'class')}{/snippet}
        {@render groupLines(school)}
      </Fact>
    {/if}
    {#if otherGroups.length}
      <Fact icon={UsersRound} label={t('people.about.groups')}>
        {#snippet end()}{@render addGroup(t('groups.membership.add'), 'club')}{/snippet}
        {@render groupLines(otherGroups)}
      </Fact>
    {/if}
    {#if interests.length}
      <Fact icon={Heart} label={t('people.about.likes')}>
        {#snippet end()}
          {#if !labels.length}
            <IconButton
              icon={Pencil}
              size="sm"
              label={t('people.labels.edit')}
              onclick={onlabels}
            />
          {/if}
        {/snippet}
        <span class="chips">
          {#each interests as label (label.id)}<Tag>{label.name}</Tag>{/each}
        </span>
      </Fact>
    {/if}
    {#if labels.length}
      <Fact icon={TagIcon} label={t('labels.title')}>
        {#snippet end()}
          <IconButton icon={Pencil} size="sm" label={t('people.labels.edit')} onclick={onlabels} />
        {/snippet}
        <span class="chips">
          {#each labels as label (label.id)}<Tag>{label.name}</Tag>{/each}
        </span>
      </Fact>
    {/if}
    {#if others.length}
      <Fact icon={Users} label={t('people.about.relations')}>
        {#snippet end()}
          <IconButton
            icon={Plus}
            size="sm"
            label={t('people.relation.add')}
            disabled={!mayRelate}
            title={mayRelate ? undefined : deniedText()}
            onclick={() => onrelation()}
          />
        {/snippet}
        <ul class="rels">
          {#each others as r (r.relationship_id)}
            <li>
              <span class="who">
                <a href={resolve('/contacts/[uuid=uuid]', { uuid: r.person.uuid })}>
                  {fullName(r.person)}
                </a>
                <span class="quiet">{relationLabel(r.type).toLocaleLowerCase()}</span>
              </span>
              <IconButton
                icon={Pencil}
                size="sm"
                label={t('people.relation.edit')}
                disabled={!mayChange(r)}
                title={mayChange(r)
                  ? undefined
                  : mayRelate
                    ? t('people.relation.notYours')
                    : deniedText()}
                onclick={() => onrelation(r)}
              />
            </li>
          {/each}
        </ul>
      </Fact>
    {/if}
    {#if person.how_we_met}
      <Fact icon={Handshake} label={t('people.about.howWeMet')}>
        <span class="text">{person.how_we_met}</span>
      </Fact>
    {/if}
    <Fact icon={AtSign} label={t('people.info.title')}>
      <ContactInfo uuid={person.uuid} fields={data.fields} onedit={onfield} />
    </Fact>
  </div>
  {#if person.notes}
    <div class="note">
      <p>{person.notes}</p>
      <span>{t('people.profile.note')}</span>
    </div>
  {/if}
</Card>

<style>
  .facts {
    display: grid;
    gap: var(--s4);
    padding: var(--s2) var(--card-pad) var(--card-pad);
  }

  .quiet {
    color: var(--text-3);
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1);
    margin-top: var(--s1);
  }

  .text {
    white-space: pre-line;
  }

  .rels {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .rels li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2);
  }

  .who {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--s2);
    min-width: 0;
  }

  .note {
    margin: 0 var(--card-pad) var(--card-pad);
    padding: var(--s3) var(--s4);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    font-size: var(--t-sm);
    line-height: 1.55;
  }

  .note p {
    margin: 0;
    white-space: pre-line;
  }

  .note span {
    display: block;
    margin-top: var(--s1);
    color: var(--text-3);
    font-size: var(--t-xs);
  }
</style>
