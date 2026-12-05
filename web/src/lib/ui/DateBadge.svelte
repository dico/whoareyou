<!--
  A day on a small calendar leaf: «17» over «DES». For events and birthdays in a list.
  Design: _design/a-oversikt/07-gruppe.html ".ev .when".
-->
<script lang="ts">
  import { formatLongDate, formatMonthShort } from './format.ts';

  let { date }: { date: Date } = $props();
</script>

<span class="when" title={formatLongDate(date, false)}>
  <b>{date.getDate()}</b>
  <span class="mon">{formatMonthShort(date)}</span>
</span>

<style>
  .when {
    display: inline-grid;
    flex-shrink: 0;
    min-width: 44px;
    padding: 6px var(--s2);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    line-height: 1;
    text-align: center;
  }

  b {
    font-size: var(--t-lg);
  }

  .mon {
    margin-top: 2px;
    color: var(--text-2);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }
</style>
