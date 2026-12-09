<!--
  A group tagged on a post, in the line over it («Robert med FOSEN UTVIKLING AS»): the name
  links to the group, and the small people button next to it opens «Medlemmer på den tiden»,
  who was in the group on the post's day by their memberships' dates. Worked out by the
  backend when opened, never stored, so a large group costs nothing until someone asks.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { createQuery } from '@tanstack/svelte-query';
  import UsersRound from '@lucide/svelte/icons/users-round';
  import type { PostGroup } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { postGroupMembersQuery } from '#lib/api/queries/posts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import { formatLongDate, parseDay } from '#lib/ui/format.ts';
  import Popover from '#lib/ui/Popover.svelte';
  import { fullName } from './people.ts';
  import { errorText } from './error-text.ts';

  let { post, group }: { post: string; group: PostGroup } = $props();

  let open = $state(false);
  const members = createQuery(() => ({
    ...postGroupMembersQuery(post, group.uuid),
    enabled: open
  }));
  const title = $derived(t('timeline.post.membersThen', { name: group.name }));
</script>

<a class="name" href={resolve('/groups/[uuid=uuid]', { uuid: group.uuid })}>{group.name}</a><Popover
  label={title}
  bind:open
  width="18rem"
>
  {#snippet trigger(props)}
    <button type="button" class="then" aria-label={title} {title} {...props}>
      <UsersRound />
    </button>
  {/snippet}
  {#snippet children({ close }: { close: () => void })}
    <div class="box">
      <p class="head">{t('timeline.post.membersThenTitle')}</p>
      {#if members.data}
        <p class="sub">
          {group.name} · {formatLongDate(parseDay(members.data.date))}
        </p>
        {#if members.data.members.length}
          <ul class="list">
            {#each members.data.members as person (person.uuid)}
              <li>
                <a class="person" href={resolve('/contacts/[uuid=uuid]', { uuid: person.uuid })}>
                  <Avatar name={fullName(person)} src={mediaUrl(person.avatar)} size="sm" />
                  <span class="who">
                    <span class="person-name">{fullName(person)}</span>
                    {#if person.title}<span class="role">{person.title}</span>{/if}
                  </span>
                </a>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="quiet">{t('timeline.post.membersThenNone')}</p>
        {/if}
      {:else if members.isError}
        <p class="quiet">{errorText(members.error)}</p>
      {:else}
        <p class="quiet">{t('ui.loading')}</p>
      {/if}
      <a
        class="open"
        href={resolve('/groups/[uuid=uuid]', { uuid: group.uuid })}
        onclick={() => close()}
      >
        {t('timeline.post.openGroup')}
      </a>
    </div>
  {/snippet}
</Popover>

<style>
  .name {
    color: var(--text);
    font-weight: 600;
  }

  .name:hover {
    text-decoration: underline;
  }

  .then {
    display: inline-flex;
    align-items: center;
    margin-left: var(--s1);
    padding: var(--s1);
    vertical-align: middle;
    border-radius: var(--radius-sm);
    color: var(--text-3);
  }

  .then:hover {
    background: var(--surface-hover);
    color: var(--text);
  }

  .then :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .box {
    display: grid;
    gap: var(--s2);
  }

  .head {
    font-weight: 600;
  }

  .sub,
  .quiet,
  .role {
    color: var(--text-3);
  }

  .list {
    display: grid;
    gap: var(--s1);
    max-height: 18rem;
    margin: 0;
    padding: 0;
    overflow: auto;
    list-style: none;
  }

  .person {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
    color: var(--text);
  }

  .who {
    display: grid;
    min-width: 0;
  }

  .person-name {
    font-weight: 550;
  }

  .person:hover .person-name {
    text-decoration: underline;
  }

  .role {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .open {
    color: var(--primary);
    font-weight: 550;
  }
</style>
