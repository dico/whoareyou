<!--
  Eksport (admins), what v1's «Eksporter data» did: the data as JSON now, or a full backup
  with every picture made in the background and fetched once; a password the exports are
  encrypted with (skippable per download); and the log of who exported what. What a backup
  holds is in docs/export.md.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Archive from '@lucide/svelte/icons/archive';
  import DatabaseBackup from '@lucide/svelte/icons/database-backup';
  import Download from '@lucide/svelte/icons/download';
  import Lock from '@lucide/svelte/icons/lock';
  import type { ExportLogEntry, ExportLogStatus } from '#contracts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import {
    downloadData,
    downloadFull,
    exportEncryptionQuery,
    exportJobQuery,
    exportLogQuery,
    setExportPassword,
    startFullExport
  } from '#lib/api/queries/export.ts';
  import ExportPasswordSheet from '#lib/domain/ExportPasswordSheet.svelte';
  import { v2Path } from '#lib/domain/nav.ts';
  import { allowed } from '#lib/domain/permissions.ts';
  import { isAdmin } from '#lib/domain/settings.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { formatDateTime, formatFileSize } from '#lib/ui/format.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Progress from '#lib/ui/Progress.svelte';
  import SettingRow from '#lib/ui/SettingRow.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Status from '#lib/ui/Status.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import Toggle from '#lib/ui/Toggle.svelte';

  const me = createQuery(() => meQuery());
  // Exporting is for admins and whoever the household's roles let; the encryption password,
  // skipping it and the log stay with admins (the server says the same).
  const admin = $derived(isAdmin(me.data?.user));
  const may = $derived(allowed(me.data?.permissions, 'export'));
  const encryption = createQuery(() => ({ ...exportEncryptionQuery(), enabled: may }));
  const log = createQuery(() => ({ ...exportLogQuery(), enabled: admin }));
  const encrypted = $derived(encryption.data?.configured ?? false);

  const back = $derived({ href: v2Path('/settings'), label: t('shell.nav.settings') });

  let skipEncryption = $state(false);
  let passwordOpen = $state(false);

  // The data only: fetched and saved at once.
  const getData = createMutation(() => downloadData);
  function saveData() {
    getData.mutate(
      { skipEncryption: encrypted && skipEncryption },
      { onSuccess: (name) => toast(t('export.downloaded', { name }), { tone: 'ok' }) }
    );
  }

  // The full backup: started, followed while it is made, then fetched once.
  let jobId = $state<string | null>(null);
  let savedAs = $state<string | null>(null);
  const start = createMutation(() => startFullExport);
  const getFull = createMutation(() => downloadFull);
  const job = createQuery(() => ({ ...exportJobQuery(jobId ?? ''), enabled: jobId !== null }));

  const full = $derived.by(() => {
    if (jobId === null) return 'idle';
    if (savedAs) return 'saved';
    if (job.data?.status === 'complete') return 'ready';
    if (job.data?.status === 'failed' || job.isError) return 'failed';
    return 'running';
  });
  const percent = $derived(job.data?.progress ?? 0);

  function startFull() {
    savedAs = null;
    start.mutate(
      { skipEncryption: encrypted && skipEncryption },
      { onSuccess: (started) => (jobId = started.jobId) }
    );
  }

  function saveFull() {
    if (!jobId) return;
    getFull.mutate({ jobId }, { onSuccess: (name) => (savedAs = name) });
  }

  // Turning encryption off asks first: older files still need the password.
  const turnOff = createMutation(() => setExportPassword);
  async function stopEncrypting() {
    const ok = await confirmDialog({
      title: t('export.disableTitle'),
      text: t('export.disableText'),
      confirmLabel: t('export.disableEncryption'),
      danger: true
    });
    if (!ok) return;
    turnOff.mutate(
      { password: '' },
      {
        onSuccess: () => {
          skipEncryption = false;
          toast(t('export.disabledToast'), { tone: 'ok' });
        },
        onError: (error) => toast(t('ui.failed', { reason: errorText(error) }), { tone: 'bad' })
      }
    );
  }

  const TONE: Record<ExportLogStatus, 'ok' | 'idea' | 'bad' | 'none'> = {
    started: 'none',
    ready: 'idea',
    downloaded: 'ok',
    failed: 'bad'
  };

  const typeOf = (entry: ExportLogEntry) =>
    entry.export_type === 'full' ? t('export.types.full') : t('export.types.data');

  /** «8. des. 2026, 10:12 · Ola Nordby · 1,2 MB · kryptert · 192.168.1.10 (NO)» */
  function details(entry: ExportLogEntry): string {
    const parts = [
      formatDateTime(entry.created_at),
      [entry.user_first, entry.user_last].filter(Boolean).join(' ')
    ];
    if (entry.file_size) parts.push(formatFileSize(entry.file_size));
    if (entry.encrypted) parts.push(t('export.encryptedTag'));
    if (entry.ip_address) {
      const country = entry.country_code ? ` (${entry.country_code.toUpperCase()})` : '';
      parts.push(`${entry.ip_address}${country}`);
    }
    return parts.join(' · ');
  }
</script>

<PageHeader title={t('export.title')} {back} />

<div class="cards">
  {#if me.data && !may}
    <Card>
      <EmptyState
        icon={DatabaseBackup}
        title={t('export.adminOnly')}
        text={t('export.adminOnlyText')}
      />
    </Card>
  {:else}
    <Card pad>
      <p class="intro">{t('export.intro')}</p>
    </Card>

    <Card title={t('export.backupTitle')}>
      <SettingRow label={t('export.dataOnly')} hint={t('export.dataOnlyHint')}>
        {#snippet control()}
          <Button size="sm" icon={Download} loading={getData.isPending} onclick={saveData}>
            {t('export.download')}
          </Button>
        {/snippet}
      </SettingRow>

      <SettingRow label={t('export.fullBackup')} hint={t('export.fullHint')}>
        {#snippet control()}
          {#if full === 'idle' || full === 'failed'}
            <Button size="sm" icon={Archive} loading={start.isPending} onclick={startFull}>
              {t('export.startExport')}
            </Button>
          {:else if full === 'ready'}
            <Button
              size="sm"
              variant="primary"
              icon={Download}
              loading={getFull.isPending}
              onclick={saveFull}
            >
              {t('export.downloadFile')}
            </Button>
          {:else if full === 'saved'}
            <Button size="sm" onclick={startFull} loading={start.isPending}>
              {t('export.newExport')}
            </Button>
          {/if}
        {/snippet}
        {#if full === 'running'}
          <div class="job" aria-live="polite">
            <Progress value={percent} max={100} label={t('export.fullBackup')} />
            <span>{t('export.running', { percent })}</span>
          </div>
        {:else if full === 'ready'}
          <div class="job row" aria-live="polite">
            <span class="ok">{t('export.ready')}</span>
            {#if job.data?.encrypted}<Tag>{t('export.encryptedTag')}</Tag>{/if}
          </div>
        {:else if full === 'saved' && savedAs}
          <p class="job ok">{t('export.downloaded', { name: savedAs })}</p>
        {:else if full === 'failed'}
          <p class="job bad" role="alert">{t('export.failed')}</p>
        {/if}
      </SettingRow>

      {#if encrypted && admin}
        <div class="skip">
          <Toggle
            label={t('export.skipEncryption')}
            hint={t('export.skipHint')}
            bind:checked={skipEncryption}
          />
        </div>
      {/if}
    </Card>

    {#if admin}
      <Card title={t('export.encryption')}>
        {#if encryption.data}
          <SettingRow
            label={encrypted ? t('export.encryptionOn') : t('export.encryptionOff')}
            hint={encrypted ? t('export.encryptionEnabled') : t('export.encryptionDisabled')}
          >
            {#snippet control()}
              {#if encrypted}
                <Button size="sm" onclick={() => (passwordOpen = true)}>
                  {t('export.changePassword')}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  loading={turnOff.isPending}
                  onclick={stopEncrypting}
                >
                  {t('export.disableEncryption')}
                </Button>
              {:else}
                <Button
                  size="sm"
                  variant="tinted"
                  icon={Lock}
                  onclick={() => (passwordOpen = true)}
                >
                  {t('export.enableEncryption')}
                </Button>
              {/if}
            {/snippet}
          </SettingRow>
        {:else if encryption.isError}
          <EmptyState compact title={errorText(encryption.error)} />
        {:else}
          <div class="loading" aria-hidden="true"><Skeleton lines={2} /></div>
        {/if}
      </Card>

      <Card title={t('export.log')}>
        {#if log.data}
          {#each log.data.logs as entry, i (i)}
            <SettingRow label={typeOf(entry)} hint={details(entry)}>
              {#snippet control()}
                <Status tone={TONE[entry.status]}>{t(`export.status.${entry.status}`)}</Status>
              {/snippet}
            </SettingRow>
          {:else}
            <p class="none">{t('export.noLogs')}</p>
          {/each}
        {:else if log.isError}
          <EmptyState compact title={errorText(log.error)} />
        {:else}
          <div class="loading" aria-hidden="true"><Skeleton lines={3} /></div>
        {/if}
      </Card>
    {/if}
  {/if}
</div>

<ExportPasswordSheet bind:open={passwordOpen} />

<style>
  .cards {
    display: grid;
    gap: var(--s4);
  }

  .intro {
    color: var(--text-2);
  }

  .job {
    display: grid;
    gap: var(--s1);
    margin-top: var(--s2);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .job.row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s2);
  }

  .ok {
    color: var(--ok);
  }

  .bad {
    color: var(--bad);
  }

  .skip {
    padding: var(--s1) var(--card-pad) var(--s2);
    border-top: var(--hairline) solid var(--border);
  }

  .none {
    padding: var(--s2) var(--card-pad) var(--s3);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .loading {
    padding: var(--s3) var(--card-pad);
  }
</style>
