<!--
  An occasion's gifts on paper («Skriv ut» in the occasion's ⋯, GiftPlanner): the name and
  date, then «Gitt» (to whom, what, from whom, status, price) and «Fått» (to whom, what, from
  whom), as plain tables. Only there while printing (so the page has no hidden copy of every
  gift); then it is all the page shows. The rows come from gift-export.ts, so the household's
  blurred gifts stay «Skjult gave».
  «Skriv ut» sets `printing` and waits for the list before it opens the browser's print, so
  nothing else on the page is flushed inside the print. The browser's own print (Ctrl+P) draws
  it on beforeprint. The list has its own boundary: if it cannot be drawn, the paper says so
  and the page behind stays (the owner's note, 9 Dec: a white sheet and a 500 behind it).
-->
<script lang="ts">
  import { flushSync } from 'svelte';
  import type { GiftPlanning } from '#contracts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import { formatKroner } from '#lib/ui/format.ts';
  import type { ExportRow } from './gift-export.ts';

  let {
    plan,
    rows,
    date,
    printing = $bindable(false)
  }: {
    plan: GiftPlanning;
    rows: readonly ExportRow[];
    date: string;
    /** The list is drawn: set by «Skriv ut» before it prints, and on the browser's beforeprint. */
    printing?: boolean;
  } = $props();

  /* A past occasion where nothing was given prints only what came. */
  const given = $derived(
    rows.some((r) => r.direction === 'given' && r.gift)
      ? rows.filter((r) => r.direction === 'given')
      : []
  );
  const received = $derived(rows.filter((r) => r.direction === 'received'));

  function beforePrint() {
    if (!printing) flushSync(() => (printing = true));
  }
</script>

<svelte:window onbeforeprint={beforePrint} onafterprint={() => (printing = false)} />

{#if printing}
  <svelte:boundary onerror={(error) => console.error(error)}>
    {@render paper()}
    {#snippet failed()}
      <section class="gift-print" aria-hidden="true">
        <p>{t('gifts.export.printFailed')}</p>
      </section>
    {/snippet}
  </svelte:boundary>
{/if}

{#snippet paper()}
  <section class="gift-print" aria-hidden="true">
    <h1>{plan.occasion?.name ?? t('gifts.title')}</h1>
    {#if date}<p class="date">{date}</p>{/if}

    {#if given.length}
      <h2>{t('gifts.planner.given')}</h2>
      <table>
        <thead>
          <tr>
            <th>{t('gifts.export.to')}</th>
            <th>{t('gifts.export.gift')}</th>
            <th>{t('gifts.export.from')}</th>
            <th>{t('gifts.export.status')}</th>
            <th class="num">{t('gifts.export.price')}</th>
          </tr>
        </thead>
        <tbody>
          {#each given as r, i (i)}
            <tr>
              <td>{i === 0 || given[i - 1]?.to !== r.to ? r.to : ''}</td>
              <td class:muted={!r.gift || r.secret}>{r.gift || t('gifts.planner.noIdea')}</td>
              <td>{r.from}</td>
              <td>{r.status}</td>
              <td class="num">{r.price === null ? '' : formatKroner(r.price)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}

    {#if received.length}
      <h2>{t('gifts.planner.received')}</h2>
      <table>
        <thead>
          <tr>
            <th>{t('gifts.export.to')}</th>
            <th>{t('gifts.export.gift')}</th>
            <th>{t('gifts.export.from')}</th>
          </tr>
        </thead>
        <tbody>
          {#each received as r, i (i)}
            <tr>
              <td>{r.to}</td>
              <td>{r.gift}</td>
              <td>{r.from}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </section>
{/snippet}

<style>
  .gift-print {
    display: none;
  }

  @media print {
    /* Only the list: the page around it (header, rows, the dock) is not printed. */
    :global(main.page:has(> .gift-print) > :not(.gift-print)) {
      display: none !important;
    }

    /* Paper is white whatever the theme: dark mode's light text would vanish on it. */
    .gift-print {
      display: block;
      color-scheme: light;
      color: CanvasText;
      font-size: 11pt;
    }

    h1 {
      font-size: 18pt;
    }

    .date {
      margin: 2pt 0 12pt;
      color: GrayText;
    }

    h2 {
      margin: 14pt 0 4pt;
      font-size: 13pt;
    }

    table {
      width: 100%;
      border-collapse: collapse;
    }

    th,
    td {
      padding: 3pt 6pt 3pt 0;
      border-bottom: 0.5pt solid GrayText;
      text-align: left;
      vertical-align: top;
    }

    th {
      font-size: 9pt;
      text-transform: uppercase;
    }

    tr {
      break-inside: avoid;
    }

    .num {
      text-align: right;
      white-space: nowrap;
    }

    .muted {
      color: GrayText;
      font-style: italic;
    }
  }
</style>
