<!--
  AI-tilgang (admins): short-lived keys an AI agent can use as you, limited to people, groups,
  addresses, relationships, life events, labels and gifts, never deleting. Make one (shown
  once), see what each did, and revoke it.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Bot from '@lucide/svelte/icons/bot';
  import Plus from '@lucide/svelte/icons/plus';
  import type { ApiToken } from '#contracts';
  import {
    apiTokenActivityQuery,
    apiTokensQuery,
    revokeApiToken
  } from '#lib/api/queries/account.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import ApiTokenSheet from '#lib/domain/ApiTokenSheet.svelte';
  import { v2Path } from '#lib/domain/nav.ts';
  import { isAdmin } from '#lib/domain/settings.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatAgoInline, formatDateTime } from '#lib/ui/format.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import SettingRow from '#lib/ui/SettingRow.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Status from '#lib/ui/Status.svelte';

  const me = createQuery(() => meQuery());
  const admin = $derived(isAdmin(me.data?.user));
  const tokens = createQuery(() => ({ ...apiTokensQuery(), enabled: admin }));
  const revoke = createMutation(() => revokeApiToken);

  const back = $derived({ href: v2Path('/settings'), label: t('shell.nav.settings') });

  let creating = $state(false);
  let logFor = $state<ApiToken | null>(null);
  let logOpen = $state(false);
  const activity = createQuery(() => ({
    ...apiTokenActivityQuery(logFor?.uuid ?? ''),
    enabled: logOpen && logFor !== null
  }));

  const TONE = { active: 'ok', expired: 'none', revoked: 'bad' } as const;

  function details(token: ApiToken): string {
    const parts = [
      token.scope === 'write' ? t('apiTokens.scopeWrite') : t('apiTokens.scopeRead'),
      `${token.token_prefix}…`
    ];
    if (token.status === 'active') {
      parts.push(t('apiTokens.expires', { date: formatDateTime(token.expires_at) }));
    }
    if (token.allowed_ips) parts.push(t('apiTokens.onlyFrom', { ips: token.allowed_ips }));
    parts.push(
      token.last_used_at
        ? t('apiTokens.lastUsed', {
            date: formatAgoInline(token.last_used_at),
            n: token.request_count
          })
        : t('apiTokens.neverUsed')
    );
    return parts.join(' · ');
  }

  function showLog(token: ApiToken) {
    logFor = token;
    logOpen = true;
  }

  async function revokeToken(token: ApiToken) {
    const ok = await confirmDialog({
      title: t('apiTokens.revokeConfirm'),
      text: token.name,
      confirmLabel: t('apiTokens.revoke'),
      danger: true
    });
    if (ok) revoke.mutate({ uuid: token.uuid });
  }

  /** «GET /api/contacts → 200», or the action when there is no request. */
  function describe(entry: { action: string; details: Record<string, unknown> | null }): string {
    const d = entry.details ?? {};
    if (typeof d.method === 'string' && typeof d.path === 'string') {
      const status = typeof d.status === 'number' ? ` → ${d.status}` : '';
      const reason = typeof d.reason === 'string' ? ` (${d.reason})` : '';
      return `${d.method} ${d.path}${status}${reason}`;
    }
    return entry.action;
  }
</script>

<PageHeader title={t('apiTokens.title')} {back}>
  {#snippet actions()}
    {#if admin}
      <Button variant="primary" icon={Plus} onclick={() => (creating = true)}>
        {t('apiTokens.create')}
      </Button>
    {/if}
  {/snippet}
</PageHeader>

<div class="cards">
  {#if me.data && !admin}
    <Card>
      <EmptyState
        icon={Bot}
        title={t('account.ai.adminOnly')}
        text={t('account.ai.adminOnlyText')}
      />
    </Card>
  {:else}
    <Card pad>
      <div class="intro">
        <p>{t('apiTokens.intro')}</p>
        <p class="limits">{t('apiTokens.limits')}</p>
        <div class="phone-create">
          <Button variant="primary" icon={Plus} onclick={() => (creating = true)}>
            {t('apiTokens.create')}
          </Button>
        </div>
      </div>
    </Card>

    <Card title={t('apiTokens.list')}>
      {#if tokens.data}
        {#each tokens.data.tokens as token (token.uuid)}
          <SettingRow label={token.name} hint={details(token)}>
            {#snippet control()}
              <Status tone={TONE[token.status]}>{t(`apiTokens.status.${token.status}`)}</Status>
              <Button size="sm" onclick={() => showLog(token)}>{t('apiTokens.activity')}</Button>
              {#if token.status === 'active'}
                <Button size="sm" variant="danger" onclick={() => revokeToken(token)}>
                  {t('apiTokens.revoke')}
                </Button>
              {/if}
            {/snippet}
          </SettingRow>
        {:else}
          <p class="none">{t('apiTokens.none')}</p>
        {/each}
      {:else if tokens.isError}
        <EmptyState compact title={errorText(tokens.error)} />
      {:else}
        <div class="loading" aria-hidden="true"><Skeleton lines={3} /></div>
      {/if}
    </Card>
  {/if}
</div>

{#if tokens.data}
  <ApiTokenSheet
    bind:open={creating}
    lifetimes={tokens.data.lifetimes}
    clientIp={tokens.data.client_ip}
  />
{/if}

<Sheet bind:open={logOpen} title={t('account.ai.logTitle', { name: logFor?.name ?? '' })} size="lg">
  {#if activity.data}
    {#if activity.data.activity.length}
      <ol class="log">
        {#each activity.data.activity as entry, i (i)}
          <li>
            <span class="when">{formatDateTime(entry.created_at)}</span>
            <span class="what">{describe(entry)}</span>
          </li>
        {/each}
      </ol>
    {:else}
      <p class="none">{t('apiTokens.noActivity')}</p>
    {/if}
  {:else if activity.isError}
    <p class="none">{errorText(activity.error)}</p>
  {:else}
    <Skeleton lines={5} />
  {/if}
</Sheet>

<style>
  .cards {
    display: grid;
    gap: var(--s4);
  }

  .intro {
    display: grid;
    gap: var(--s3);
    color: var(--text-2);
  }

  .limits {
    font-size: var(--t-sm);
  }

  .phone-create {
    display: none;
  }

  .none {
    padding: var(--s2) var(--card-pad) var(--s3);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .loading {
    padding: var(--s3) var(--card-pad);
  }

  .log {
    display: grid;
    gap: var(--s2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .log li {
    display: grid;
    gap: var(--s1);
    padding-bottom: var(--s2);
    border-bottom: var(--hairline) solid var(--border);
  }

  .when {
    color: var(--text-3);
    font-size: var(--t-xs);
  }

  .what {
    overflow-wrap: anywhere;
    font-size: var(--t-sm);
  }

  @media (width <= 767px) {
    .phone-create {
      display: block;
    }
  }
</style>
