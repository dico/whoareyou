<!--
  The search behind Ctrl K and the search icon: v1's search (people, groups, posts) shown in
  SearchPalette. Results open the v2 path; pages v2 does not have yet link on to v1.
-->
<script lang="ts">
  import { createQuery, keepPreviousData } from '@tanstack/svelte-query';
  import type { Component } from 'svelte';
  import Building2 from '@lucide/svelte/icons/building-2';
  import GraduationCap from '@lucide/svelte/icons/graduation-cap';
  import Trophy from '@lucide/svelte/icons/trophy';
  import UsersRound from '@lucide/svelte/icons/users-round';
  import MessageCircle from '@lucide/svelte/icons/message-circle';
  import SearchPalette, { type SearchGroup, type SearchStatus } from '#lib/ui/SearchPalette.svelte';
  import { globalSearchQuery } from '#lib/api/queries/search.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import { v2Path } from './nav.ts';

  let { open = $bindable(false) }: { open: boolean } = $props();

  let query = $state('');
  let settled = $state('');
  const trimmed = $derived(query.trim());

  // Search when typing pauses, not on every key.
  $effect(() => {
    const next = trimmed;
    const timer = setTimeout(() => (settled = next), 180);
    return () => clearTimeout(timer);
  });

  const search = createQuery(() => ({
    ...globalSearchQuery(settled),
    enabled: open && settled.length >= 2,
    placeholderData: keepPreviousData
  }));

  const GROUP_ICONS: Record<string, Component> = {
    company: Building2,
    school: GraduationCap,
    class: GraduationCap,
    team: Trophy
  };

  const fullName = (p: { first_name: string; last_name: string | null }) =>
    [p.first_name, p.last_name].filter(Boolean).join(' ');

  const groups: SearchGroup[] = $derived.by(() => {
    const data = trimmed.length >= 2 ? search.data : undefined;
    if (!data) return [];
    return [
      {
        label: t('shell.search.people'),
        results: data.contacts.map((c) => ({
          key: c.uuid,
          href: v2Path(`/contacts/${c.uuid}`),
          title: fullName(c),
          sub: c.nickname ?? undefined,
          avatar: { name: fullName(c), src: mediaUrl(c.avatar) }
        }))
      },
      {
        label: t('shell.search.groups'),
        results: data.companies.map((g) => ({
          key: g.uuid,
          href: v2Path(`/groups/${g.uuid}`),
          title: g.name,
          sub: g.industry ?? undefined,
          icon: GROUP_ICONS[g.type] ?? UsersRound
        }))
      },
      {
        label: t('shell.search.posts'),
        results: data.posts.map((p) => ({
          key: p.uuid,
          href: p.about
            ? `${v2Path(`/contacts/${p.about.uuid}`)}?post=${p.uuid}`
            : `${v2Path('/timeline')}?post=${p.uuid}`,
          title: p.body,
          sub: p.about ? fullName(p.about) : undefined,
          icon: MessageCircle
        }))
      }
    ];
  });

  const status: SearchStatus = $derived.by(() => {
    if (trimmed.length < 2) return 'short';
    if (search.isError) return 'error';
    if (settled !== trimmed && !search.data) return 'loading';
    return search.data ? 'done' : 'loading';
  });
</script>

<SearchPalette
  bind:open
  bind:query
  {groups}
  {status}
  placeholder={t('shell.search.placeholder')}
  messages={{
    short: t('shell.search.typeMore'),
    none: t('shell.search.noResults', { query: trimmed }),
    failed: t('shell.search.failed'),
    keys: t('shell.search.keys')
  }}
/>
