<!-- Hjem. Placeholder until phase 4 builds the real page (design 01). Shows that the
     shared login, the contracts and realtime work, so they can be checked on a phone. -->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { realtime, type RealtimeStatus } from '#lib/api/realtime.svelte.ts';
  import { ApiError } from '#lib/api/client.ts';
  import { t, type MessageKey } from '#lib/i18n/i18n.svelte.ts';
  import { formatTime } from '#lib/ui/format.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import V1Link from '#lib/domain/V1Link.svelte';

  const me = createQuery(meQuery);

  const REALTIME_TEXT: Record<RealtimeStatus, MessageKey> = {
    connecting: 'shell.preview.connecting',
    open: 'shell.preview.open',
    retrying: 'shell.preview.retrying',
    'signed-out': 'shell.preview.signedOut'
  };
  const REALTIME_TONE: Record<RealtimeStatus, 'ok' | 'warn' | 'bad'> = {
    connecting: 'warn',
    open: 'ok',
    retrying: 'warn',
    'signed-out': 'bad'
  };

  const signedOut = $derived(me.error instanceof ApiError && me.error.status === 401);
</script>

<PageHeader title={t('shell.preview.title')} showOnPhone />

<section class="intro">
  <p>{t('shell.preview.intro')}</p>

  <dl class="checks">
    <dt>{t('shell.preview.login')}</dt>
    <dd role="status">
      {#if me.isPending}
        <span class="dot warn"></span> {t('shell.preview.fetching')}
      {:else if signedOut}
        <span class="dot bad"></span> {t('shell.signedOut.title')}
      {:else if me.isError}
        <span class="dot bad"></span> {t('shell.preview.loginError', { message: me.error.message })}
      {:else}
        <span class="dot ok"></span>
        {me.data.user.first_name}
        {me.data.user.last_name}{me.data.user.tenant_name ? `, ${me.data.user.tenant_name}` : ''}
      {/if}
    </dd>

    <dt>{t('shell.preview.realtime')}</dt>
    <dd role="status">
      <span class="dot {REALTIME_TONE[realtime.status]}"></span>
      {t(REALTIME_TEXT[realtime.status])}
    </dd>
  </dl>

  {#if realtime.recent.length}
    <div class="recent">
      <h2>{t('shell.preview.recent')}</h2>
      <ul>
        {#each realtime.recent as entry (entry)}
          <li>
            <time>{formatTime(entry.at)}</time>
            <code>{entry.message.type}</code>
            {entry.message.keys.map((key) => key.join('/')).join(', ')}
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  <p class="hint">{t('shell.preview.hint')}</p>

  <V1Link path="/" label={t('shell.v1.goTo')} />
</section>

<style>
  .intro {
    display: grid;
    gap: var(--s4);
    max-width: 36rem;
  }

  p {
    color: var(--text-2);
  }

  .checks {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--s2) var(--s4);
    font-size: var(--t-sm);
  }

  dt {
    color: var(--text-3);
  }

  dd {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }

  .recent {
    display: grid;
    gap: var(--s2);
    font-size: var(--t-sm);
  }

  h2 {
    font-size: var(--t-sm);
    font-weight: 600;
    color: var(--text-3);
  }

  ul {
    display: grid;
    gap: var(--s1);
  }

  li {
    display: flex;
    gap: var(--s2);
    color: var(--text-2);
  }

  time {
    font-variant-numeric: tabular-nums;
    color: var(--text-3);
  }

  .hint {
    font-size: var(--t-sm);
  }

  .dot {
    flex: none;
    width: var(--s2);
    height: var(--s2);
    border-radius: var(--radius-full);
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
</style>
