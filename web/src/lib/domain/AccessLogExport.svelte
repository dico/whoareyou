<!--
  «Hva ble lest» (S-10): pick an account, AI token or portal guest and a period, and save what
  they read as CSV (time, route, ids, rows, address, country, browser; never the content).
  `system`: every household (Systemadministrasjon → Logg). `household`: the admin's own
  (Husstand → Sikkerhet). The server decides who may (backend domain/auth/access-log.ts).
-->
<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import Download from '@lucide/svelte/icons/download';
  import FileSearch from '@lucide/svelte/icons/file-search';
  import {
    accessLogActorsQuery,
    fetchAccessLog,
    type AccessLogScope
  } from '#lib/api/queries/access-log.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { downloadCsv } from '#lib/ui/data-table.ts';
  import DateInput from '#lib/ui/DateInput.svelte';
  import FieldRow from '#lib/ui/FieldRow.svelte';
  import { isoDay } from '#lib/ui/format.ts';
  import Select from '#lib/ui/Select.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { accessLogCsv, actorLabel, actorValue, periodQuery } from './access-log.ts';
  import { errorText } from './error-text.ts';
  import GeoCredit from './GeoCredit.svelte';

  let { scope }: { scope: AccessLogScope } = $props();

  const actors = createQuery(() => accessLogActorsQuery(scope));
  const options = $derived([
    { value: '', label: t('accessLog.pick') },
    ...(actors.data?.actors ?? []).map((a) => ({ value: actorValue(a), label: actorLabel(a) }))
  ]);

  const today = isoDay(new Date());
  let who = $state('');
  let from = $state<string | null>(today);
  let to = $state<string | null>(today);
  let busy = $state(false);
  let whoError = $state('');
  let periodError = $state('');

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    whoError = who ? '' : t('accessLog.pickFirst');
    const query = periodQuery(who, from ?? '', to ?? '');
    periodError = query || !who ? '' : t('accessLog.badPeriod');
    if (!query) return;
    busy = true;
    try {
      const log = await fetchAccessLog(scope, query);
      if (!log.rows.length) {
        toast(t('accessLog.empty'));
        return;
      }
      const name = options.find((o) => o.value === who)?.label ?? '';
      downloadCsv(
        t('accessLog.fileName', { name, from: from ?? '', to: to ?? '' }),
        accessLogCsv(log.rows)
      );
      if (log.truncated)
        toast(t('accessLog.truncated', { count: log.rows.length }), { duration: 10_000 });
      else toast(t('accessLog.saved', { count: log.rows.length }), { tone: 'ok' });
    } catch (err) {
      toast(t('account.failed', { reason: errorText(err) }), { tone: 'bad' });
    } finally {
      busy = false;
    }
  }
</script>

<Card title={t('accessLog.title')} icon={FileSearch} pad>
  <form class="form" onsubmit={submit} novalidate>
    <p class="text">{t('accessLog.desc')}</p>
    <Select
      label={t('accessLog.who')}
      bind:value={who}
      {options}
      error={whoError || (actors.isError ? errorText(actors.error) : undefined)}
      disabled={!actors.data}
    />
    <FieldRow>
      <DateInput label={t('accessLog.from')} bind:value={from} max={today} required />
      <DateInput
        label={t('accessLog.to')}
        bind:value={to}
        max={today}
        error={periodError || undefined}
        required
      />
    </FieldRow>
    <div class="actions">
      <Button type="submit" variant="primary" icon={Download} loading={busy}>
        {t('accessLog.download')}
      </Button>
    </div>
    <GeoCredit />
  </form>
</Card>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .text {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
  }
</style>
