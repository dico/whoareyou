<!--
  Whether the login and realtime work, and the last messages from the server, so it can be
  checked on a phone (docs/conventions.md, Realtime), e.g. behind the proxy in prod. At the bottom of «Mer».
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { realtime, type RealtimeStatus } from '#lib/api/realtime.svelte.ts';
  import { ApiError } from '#lib/api/client.ts';
  import { t, type MessageKey } from '#lib/i18n/i18n.svelte.ts';
  import { formatTime } from '#lib/ui/format.ts';
  import { errorText } from './error-text.ts';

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

<section class="status" aria-labelledby="connection-title">
  <h2 id="connection-title">{t('shell.preview.title')}</h2>
  <dl class="checks">
    <dt>{t('shell.preview.login')}</dt>
    <dd role="status">
      {#if me.isPending}
        <span class="dot warn"></span> {t('shell.preview.fetching')}
      {:else if signedOut}
        <span class="dot bad"></span> {t('shell.signedOut.title')}
      {:else if me.isError}
        <span class="dot bad"></span>
        {t('shell.preview.loginError', { reason: errorText(me.error) })}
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
      <h3>{t('shell.preview.recent')}</h3>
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
</section>

<style>
  .status {
    display: grid;
    gap: var(--s3);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  h2,
  h3 {
    color: var(--text-3);
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .checks {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: var(--s2) var(--s4);
  }

  dt {
    color: var(--text-3);
  }

  dd {
    display: flex;
    align-items: center;
    gap: var(--s2);
  }

  .recent,
  ul {
    display: grid;
    gap: var(--s1);
  }

  li {
    display: flex;
    gap: var(--s2);
  }

  time {
    font-variant-numeric: tabular-nums;
    color: var(--text-3);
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
