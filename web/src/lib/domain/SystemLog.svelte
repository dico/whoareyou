<!--
  Systemadministrasjon → Logg: who signed in (people and AI keys), when, from where and on
  what, what they changed, and what was refused or failed. On top, the last 7 days in
  numbers and what in them is worth a look (sign-ins from abroad, repeated wrong passwords
  from one address, a stolen session, refused AI keys); a click on one filters the list.
  The list folds runs of the same thing («×12») and loads 50 more at a time. The server
  (backend domain/auth/audit-log.ts) decides what is in it.
-->
<script lang="ts">
  import { createInfiniteQuery } from '@tanstack/svelte-query';
  import ScrollText from '@lucide/svelte/icons/scroll-text';
  import ShieldAlert from '@lucide/svelte/icons/shield-exclamation-point';
  import ChartColumn from '@lucide/svelte/icons/chart-column';
  import type { AuditEntry, AuditFlag, AuditKind, AuditPlace } from '#contracts';
  import { auditLogQuery } from '#lib/api/queries/system.ts';
  import { hasMessage, intlLocale, t, type MessageKey } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Status from '#lib/ui/Status.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { actionKey, areaKey, groupEntries, verbKey } from './audit-log.ts';
  import { errorText } from './error-text.ts';
  import { countryName } from './system.ts';

  let kind = $state<AuditKind | ''>('');
  let user = $state('');
  let ipText = $state('');
  let ip = $state('');
  let problems = $state(false);

  // The address filter follows the field after a short pause, not on every key.
  $effect(() => {
    const next = ipText.trim();
    const timer = setTimeout(() => (ip = next), 400);
    return () => clearTimeout(timer);
  });

  const log = createInfiniteQuery(() => auditLogQuery({ kind, user, ip, problems }));
  const first = $derived(log.data?.pages[0]);
  const summary = $derived(first?.summary ?? null);
  const groups = $derived(groupEntries(log.data?.pages.flatMap((p) => p.entries) ?? []));
  const filtered = $derived(kind !== '' || user !== '' || ip !== '' || problems);

  const locale = $derived(intlLocale());
  const country = (code: string | null) =>
    code ? countryName(code, locale) : t('system.log.unknownCountry');

  const KINDS: { value: AuditKind | ''; label: string }[] = $derived([
    { value: '', label: t('system.log.kinds.all') },
    { value: 'signin', label: t('system.log.kinds.signin') },
    { value: 'activity', label: t('system.log.kinds.activity') },
    { value: 'ai', label: t('system.log.kinds.ai') },
    { value: 'security', label: t('system.log.kinds.security') },
    { value: 'household', label: t('system.log.kinds.household') },
    { value: 'system', label: t('system.log.kinds.system') }
  ]);
  const people = $derived([
    { value: '', label: t('system.log.everyone') },
    ...(first?.people ?? []).map((p) => ({ value: p.uuid, label: p.name }))
  ]);

  const when = (iso: string) =>
    new Date(iso).toLocaleString(locale, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    });
  const clock = (iso: string) =>
    new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });

  function place(p: AuditPlace | null): string {
    if (!p) return '';
    return p.local ? t('system.log.local') : country(p.country);
  }

  /** What happened, in words. */
  function what(e: AuditEntry): string {
    const d = e.details;
    if (e.action === 'activity.write') {
      const area = areaKey(d.path);
      const text = `${t(verbKey(d.method))} · ${area ? t(area) : String(d.path ?? '')}`;
      return typeof d.status === 'number' && d.status >= 400
        ? `${text} ${t('system.log.failedStatus', { status: d.status })}`
        : text;
    }
    const key = actionKey(e.action);
    const text = key ? t(key, { token: e.token ?? '' }) : e.action;
    const reason = typeof d.reason === 'string' ? d.reason : null;
    if (reason) {
      const rk = `system.log.reasons.${reason}`;
      return `${text}: ${hasMessage(rk) ? t(rk) : reason}`;
    }
    if (e.action === 'login.success' && typeof d.method === 'string') {
      const mk = `system.log.methods.${d.method.replace('+', '_')}`;
      return `${text} (${hasMessage(mk) ? t(mk) : d.method})`;
    }
    return text;
  }

  /** The facts under the line: the path, the e-mail typed at a failed sign-in, the status. */
  function facts(e: AuditEntry): string {
    const d = e.details;
    const parts: string[] = [];
    if (typeof d.email === 'string' && !e.user) parts.push(d.email);
    if (
      typeof d.method === 'string' &&
      typeof d.path === 'string' &&
      e.action !== 'activity.write'
    ) {
      parts.push(`${d.method} ${d.path}`);
    } else if (e.action === 'activity.write' && typeof d.path === 'string') {
      parts.push(`${String(d.method ?? '')} ${d.path}`);
    }
    if (typeof d.status === 'number' && e.action.startsWith('api_token.'))
      parts.push(String(d.status));
    return parts.join(' · ');
  }

  function who(e: AuditEntry): string {
    if (e.user) return e.user.name;
    if (typeof e.details.email === 'string') return t('system.log.unknownUser');
    return t('system.log.nobody');
  }

  function flagText(f: AuditFlag): string {
    const params = {
      count: f.count,
      ip: f.ip ?? '',
      country: f.country ? country(f.country) : t('system.log.unknownCountry'),
      who: f.user?.name ?? t('system.log.nobody'),
      token: f.token ?? ''
    };
    return t(FLAG_TEXT[f.kind], params);
  }

  function showFlag(f: AuditFlag) {
    kind = '';
    problems = false;
    user = f.user && f.kind !== 'foreign' ? f.user.uuid : '';
    ipText = ip = f.ip ?? '';
    if (f.kind === 'token_denied') kind = 'ai';
    if (f.kind === 'denied' || f.kind === 'refresh_reuse') problems = true;
  }

  function filterIp(value: string | null) {
    if (value) ipText = ip = value;
  }

  function clearFilters() {
    kind = '';
    user = '';
    ipText = ip = '';
    problems = false;
  }

  const TONE = { ok: 'ok', warn: 'warn', bad: 'bad', none: 'none' } as const;

  const FLAG_TEXT: Record<AuditFlag['kind'], MessageKey> = {
    failed_logins: 'system.log.flags.failedLogins',
    foreign: 'system.log.flags.foreign',
    refresh_reuse: 'system.log.flags.refreshReuse',
    token_denied: 'system.log.flags.tokenDenied',
    blocked: 'system.log.flags.blocked',
    denied: 'system.log.flags.denied'
  };
</script>

{#if summary}
  <Card title={t('system.log.summaryTitle', { days: summary.days })} icon={ChartColumn} pad>
    <dl class="stats">
      <div>
        <dt>{t('system.log.stats.signins')}</dt>
        <dd>{summary.signins}</dd>
      </div>
      <div class:bad={summary.failed > 0}>
        <dt>{t('system.log.stats.failed')}</dt>
        <dd>{summary.failed}</dd>
      </div>
      <div class:bad={summary.blocked > 0}>
        <dt>{t('system.log.stats.blocked')}</dt>
        <dd>{summary.blocked}</dd>
      </div>
      <div class:bad={summary.denied > 0}>
        <dt>{t('system.log.stats.denied')}</dt>
        <dd>{summary.denied}</dd>
      </div>
      <div>
        <dt>{t('system.log.stats.writes')}</dt>
        <dd>{summary.writes}</dd>
      </div>
      <div>
        <dt>{t('system.log.stats.ai')}</dt>
        <dd>{summary.ai_requests}</dd>
      </div>
    </dl>
    {#if summary.countries.length}
      <p class="text">
        {t('system.log.from')}
        {summary.countries.map((c) => `${country(c.country)} ${c.count}`).join(' · ')}
      </p>
    {/if}
    {#if !summary.geo}
      <p class="text">{t('system.log.noGeo')}</p>
    {/if}
  </Card>

  <Card title={t('system.log.flagsTitle')} icon={ShieldAlert} pad>
    {#if summary.flags.length}
      <ul class="flags">
        {#each summary.flags as f, i (i)}
          <li>
            <Status tone={f.kind === 'foreign' ? 'warn' : 'bad'}>{flagText(f)}</Status>
            <span class="flag-end">
              <span class="muted">{when(f.last_at)}</span>
              <Button size="sm" onclick={() => showFlag(f)}>{t('system.log.show')}</Button>
            </span>
          </li>
        {/each}
      </ul>
    {:else}
      <Status tone="ok">{t('system.log.noFlags', { days: summary.days })}</Status>
    {/if}
  </Card>
{/if}

<Card title={t('system.log.title')} icon={ScrollText} pad>
  <div class="filters">
    <Select label={t('system.log.kind')} bind:value={kind} options={KINDS} />
    <Select label={t('system.log.person')} bind:value={user} options={people} />
    <Input
      label={t('system.log.ip')}
      bind:value={ipText}
      placeholder="84.212."
      inputmode="decimal"
      autocomplete="off"
      spellcheck={false}
    />
    <div class="toggle">
      <Toggle label={t('system.log.problems')} bind:checked={problems} />
    </div>
  </div>
  {#if filtered}
    <div><Button size="sm" onclick={clearFilters}>{t('system.log.clear')}</Button></div>
  {/if}

  {#if log.isPending}
    <div aria-hidden="true"><Skeleton lines={8} /></div>
  {:else if log.isError}
    <EmptyState compact title={errorText(log.error)} />
  {:else if !groups.length}
    <EmptyState compact title={t('system.log.empty')} />
  {:else}
    <ul class="entries">
      {#each groups as g (g.entry.id)}
        {@const e = g.entry}
        {@const detail = facts(e)}
        <li class="entry">
          <time datetime={e.at} title={new Date(e.at).toLocaleString(locale)}>
            {when(e.at)}{#if g.count > 1}–{clock(g.firstAt)}{/if}
          </time>
          <div class="main">
            <span class="line">
              <span class="dot {TONE[e.tone]}" aria-hidden="true"></span>
              <span class="what">{what(e)}</span>
              {#if g.count > 1}<span class="count">×{g.count}</span>{/if}
            </span>
            {#if detail}<span class="muted mono">{detail}</span>{/if}
          </div>
          <div class="who">
            {#if e.user}
              <button type="button" class="link" onclick={() => e.user && (user = e.user.uuid)}>
                {who(e)}
              </button>
            {:else}
              <span>{who(e)}</span>
            {/if}
            {#if e.token}<span class="muted">
                {t('system.log.viaToken', { token: e.token })}
              </span>{/if}
            {#if e.household}<span class="muted">{e.household}</span>{/if}
          </div>
          <div class="where">
            {#if e.place}
              <span class:warn={e.tone === 'warn' && !e.place.local}>{place(e.place)}</span>
            {/if}
            {#if e.ip}
              <button type="button" class="link mono" onclick={() => filterIp(e.ip)}>{e.ip}</button>
            {/if}
            {#if e.device}<span class="muted">{e.device}</span>{/if}
          </div>
        </li>
      {/each}
    </ul>
    {#if log.hasNextPage}
      <div class="more">
        <Button loading={log.isFetchingNextPage} onclick={() => log.fetchNextPage()}>
          {t('system.log.more')}
        </Button>
      </div>
    {/if}
  {/if}
</Card>

<style>
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
    gap: var(--s3);
    margin: 0;
  }

  .stats div {
    display: grid;
    gap: var(--s1);
  }

  .stats dt {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .stats dd {
    margin: 0;
    font-size: var(--t-xl);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .stats .bad dd {
    color: var(--bad);
  }

  .text {
    margin-top: var(--s3);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .flags,
  .entries {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .flags {
    gap: var(--s3);
  }

  .flags li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--s2) var(--s3);
  }

  .flag-end {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }

  .filters {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
    align-items: end;
    gap: var(--s3);
    margin-bottom: var(--s3);
  }

  .toggle {
    padding-bottom: var(--s2);
  }

  .entry {
    display: grid;
    grid-template-columns: 7.5rem minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1.2fr);
    align-items: start;
    gap: var(--s1) var(--s3);
    padding: var(--s3) 0;
    border-top: 1px solid var(--border);
    font-size: var(--t-sm);
  }

  .entry:first-child {
    border-top: 0;
  }

  time {
    color: var(--text-2);
    font-variant-numeric: tabular-nums;
  }

  .main,
  .who,
  .where {
    display: grid;
    gap: var(--s1);
    min-width: 0;
  }

  .line {
    display: flex;
    align-items: baseline;
    gap: var(--s2);
  }

  .what {
    font-weight: 500;
  }

  .count {
    color: var(--text-2);
    font-variant-numeric: tabular-nums;
  }

  .dot {
    flex: none;
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: var(--border);
    transform: translateY(-0.05rem);
  }

  .dot.ok {
    background: var(--ok);
  }

  .dot.warn {
    background: var(--warn);
  }

  .dot.bad {
    background: var(--bad);
  }

  .warn {
    color: var(--warn);
    font-weight: 500;
  }

  .muted {
    overflow: hidden;
    color: var(--text-2);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mono {
    font-size: var(--t-xs);
    font-variant-numeric: tabular-nums;
  }

  .link {
    justify-self: start;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    text-align: left;
    text-decoration: underline;
    text-decoration-color: var(--border);
    text-underline-offset: 0.2em;
    cursor: pointer;
  }

  .link:hover {
    text-decoration-color: currentColor;
  }

  .more {
    display: flex;
    justify-content: center;
    margin-top: var(--s3);
  }

  @media (width <= 767px) {
    .entry {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
