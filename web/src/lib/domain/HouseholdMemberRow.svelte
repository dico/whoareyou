<!--
  A member on «Husstand og medlemmer»: face, name, role, whether they can sign in (or the
  invitation), and a ⋯ menu. The name opens their person page when they have one; the row
  is the link, and the menu sits on top (as MemberRow). A suggested person to link them to
  is shown under the name.
-->
<script lang="ts">
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import type { MemberAccount } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import { formatAgoInline, formatLongDate } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import Status from '#lib/ui/Status.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import { memberState } from './household.ts';
  import { fullName } from './people.ts';

  let {
    member,
    href,
    self = false,
    menu = []
  }: {
    member: MemberAccount;
    /** Their person page, when they have one. */
    href?: string;
    self?: boolean;
    menu?: MenuItem[];
  } = $props();

  const name = $derived(fullName(member));
  const state = $derived(memberState(member));

  const line = $derived.by(() => {
    const parts = [member.role === 'admin' ? t('household.roleAdmin') : t('household.roleMember')];
    if (state === 'invited' && member.invitation) {
      const until = member.invitation.expires_at;
      parts.push(
        until
          ? t('household.inviteUntil', { date: formatLongDate(new Date(until), false) })
          : t('household.inviteNoExpiry')
      );
    } else if (state === 'active' || state === 'inactive') {
      if (member.email) parts.push(member.email);
      if (state === 'active') {
        parts.push(
          member.last_login_at
            ? t('household.lastLogin', { when: formatAgoInline(member.last_login_at) })
            : t('household.neverLoggedIn')
        );
      }
    }
    if (!member.managed_here) parts.push(t('household.otherHome'));
    return parts.join(' · ');
  });

  const STATUS = {
    invited: { tone: 'idea', label: 'household.invitePending' },
    expired: { tone: 'warn', label: 'household.inviteExpired' },
    revoked: { tone: 'none', label: 'household.inviteRevoked' },
    noLogin: { tone: 'none', label: 'household.noLogin' },
    inactive: { tone: 'bad', label: 'household.inactive' }
  } as const;
  const status = $derived(state === 'active' ? null : STATUS[state]);
</script>

<li class="member" class:linked={href}>
  <span class="face"><Avatar {name} src={mediaUrl(member.avatar)} /></span>
  <span class="who">
    {#if href}
      <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved by the caller -->
      <a class="name" {href}>{name}</a>
    {:else}
      <span class="name">{name}</span>
    {/if}
    <span class="sub">{line}</span>
    {#if member.suggested_contact}
      <span class="sub hint">
        {t('household.suggestion', { name: fullName(member.suggested_contact) })}
      </span>
    {/if}
  </span>
  {#if self || member.totp_enabled || status}
    <span class="tags">
      {#if self}<Tag tone="primary">{t('household.you')}</Tag>{/if}
      {#if member.totp_enabled}<Tag>{t('household.twoFactor')}</Tag>{/if}
      {#if status}<Status tone={status.tone}>{t(status.label)}</Status>{/if}
    </span>
  {/if}
  {#if menu.length}
    <span class="menu">
      <Menu items={menu} label={t('household.more', { name })}>
        {#snippet trigger(props)}
          <IconButton icon={Ellipsis} label={t('household.more', { name })} {...props} />
        {/snippet}
      </Menu>
    </span>
  {/if}
</li>

<style>
  .member {
    position: relative;
    display: grid;
    grid-template-areas: 'face who tags menu';
    grid-template-columns: auto minmax(0, 1fr) auto auto;
    align-items: center;
    gap: var(--s1) var(--s3);
    min-height: var(--tap);
    padding: var(--s2) var(--card-pad);
    transition: background var(--fast);
  }

  .linked:hover {
    background: var(--surface-hover);
  }

  .member:has(.name:focus-visible) {
    outline: 2px solid var(--primary);
    outline-offset: -2px;
  }

  .face {
    display: flex;
    grid-area: face;
  }

  .who {
    display: grid;
    grid-area: who;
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
  a.name::after {
    content: '';
    position: absolute;
    inset: 0;
  }

  .sub {
    color: var(--text-2);
    font-size: var(--t-sm);
    overflow-wrap: anywhere;
  }

  .hint {
    color: var(--text-3);
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    grid-area: tags;
    align-items: center;
    gap: var(--s2);
  }

  .menu {
    position: relative;
    grid-area: menu;
  }

  /* On a phone the tags go under the name. */
  @media (width <= 479px) {
    .member {
      grid-template-areas:
        'face who menu'
        '. tags tags';
      grid-template-columns: auto minmax(0, 1fr) auto;
    }
  }
</style>
