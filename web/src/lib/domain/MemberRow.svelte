<!--
  Someone on a group's page («Personer», «Andre i gruppen») or an address's page: face, name, the line about them
  (role, whose parent they are), a tag for you and your family, and a ⋯ menu when there is
  something to do. The whole row opens the quick view (PersonPeek), marked while it is open;
  ⌘/Ctrl-click opens the person's page. The menu sits on top. Built like PersonRow.
-->
<script lang="ts">
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import type { GroupPerson } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import Tag from '#lib/ui/Tag.svelte';
  import { peeking, peekLink } from './peek.svelte.ts';
  import { fullName } from './people.ts';

  let {
    person,
    href,
    sub,
    menu = []
  }: {
    /** A group's person, or anyone with a face (the address page knows less about them). */
    person: Pick<GroupPerson, 'uuid' | 'first_name' | 'last_name' | 'avatar'> &
      Partial<Pick<GroupPerson, 'deceased' | 'is_self' | 'family'>>;
    href: string;
    sub?: string;
    menu?: MenuItem[];
  } = $props();

  const name = $derived(fullName(person));
</script>

<li class="member-row" class:dead={person.deceased} class:peeked={peeking(person.uuid)}>
  <Avatar {name} src={mediaUrl(person.avatar)} />
  <span class="who">
    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved by the caller -->
    <a class="name" {href} onclick={peekLink(person.uuid)}>{name}</a>
    {#if sub}<span class="sub">{sub}</span>{/if}
  </span>
  {#if person.is_self}
    <Tag tone="primary">{t('groups.page.you')}</Tag>
  {:else if person.family}
    <Tag tone="accent">{t('people.familyTag')}</Tag>
  {/if}
  {#if menu.length}
    <span class="menu">
      <Menu items={menu} label={t('people.profile.more', { name })}>
        {#snippet trigger(props)}
          <IconButton icon={Ellipsis} label={t('people.profile.more', { name })} {...props} />
        {/snippet}
      </Menu>
    </span>
  {/if}
</li>

<style>
  .member-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-height: var(--tap);
    padding: var(--s2) var(--card-pad);
    transition: background var(--fast);
  }

  .member-row:hover {
    background: var(--surface-hover);
  }

  /* The one shown in the quick view */
  .member-row.peeked {
    background: var(--primary-subtle);
  }

  .member-row:has(.name:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }

  .who {
    display: grid;
    flex: 1;
    min-width: 0;
  }

  .name {
    overflow: hidden;
    font-weight: 600;
    white-space: nowrap;
    text-overflow: ellipsis;
    outline: none;
  }

  /* The name's link covers the whole row; the menu sits above it. */
  .name::after {
    content: '';
    position: absolute;
    inset: 0;
  }

  .sub {
    overflow: hidden;
    color: var(--text-2);
    font-size: var(--t-sm);
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .menu {
    position: relative;
  }

  .dead .name {
    color: var(--text-2);
  }
</style>
