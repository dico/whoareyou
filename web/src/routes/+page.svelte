<!-- Hjem. Placeholder until phase 4 builds the real page (design 01). Shows that the
     shared login, the contracts and realtime work, so they can be checked on a phone. -->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { realtime, type RealtimeStatus } from '#lib/api/realtime.svelte.ts';
  import { ApiError } from '#lib/api/client.ts';
  import { formatTime } from '#lib/ui/format.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import V1Link from '#lib/domain/V1Link.svelte';

  const me = createQuery(meQuery);

  const REALTIME_TEXT: Record<RealtimeStatus, string> = {
    connecting: 'Kobler til …',
    open: 'Tilkoblet',
    retrying: 'Mistet forbindelsen, prøver igjen …',
    'signed-out': 'Ikke innlogget'
  };
  const REALTIME_TONE: Record<RealtimeStatus, 'ok' | 'warn' | 'bad'> = {
    connecting: 'warn',
    open: 'ok',
    retrying: 'warn',
    'signed-out': 'bad'
  };

  const signedOut = $derived(me.error instanceof ApiError && me.error.status === 401);
</script>

<PageHeader title="WhoareYou v2" showOnPhone />

<section class="intro">
  <p>Den nye versjonen bygges her, side for side. Til den er klar, bruker du den gamle.</p>

  <dl class="checks">
    <dt>Innlogging</dt>
    <dd role="status">
      {#if me.isPending}
        <span class="dot warn"></span> Henter …
      {:else if signedOut}
        <span class="dot bad"></span> Logg inn i den gamle versjonen først, og kom tilbake hit.
      {:else if me.isError}
        <span class="dot bad"></span> Får ikke kontakt med serveren: {me.error.message}
      {:else}
        <span class="dot ok"></span>
        {me.data.user.first_name}
        {me.data.user.last_name}{me.data.user.tenant_name ? `, ${me.data.user.tenant_name}` : ''}
      {/if}
    </dd>

    <dt>Sanntid</dt>
    <dd role="status">
      <span class="dot {REALTIME_TONE[realtime.status]}"></span>
      {REALTIME_TEXT[realtime.status]}
    </dd>
  </dl>

  {#if realtime.recent.length}
    <div class="recent">
      <h2>Siste meldinger fra serveren</h2>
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

  <p class="hint">
    Endre noe i den gamle versjonen i en annen fane eller på en annen enhet. Da dukker det opp her
    uten at du laster siden på nytt.
  </p>

  <V1Link path="/" label="Gå til den gamle versjonen" />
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
