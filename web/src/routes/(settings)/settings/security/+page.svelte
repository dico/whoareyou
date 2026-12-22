<!--
  Sikkerhet: password, two-factor sign-in, passkeys (this device is marked), your own recent
  sign-ins and failed attempts (Innlogginger, from the audit log) and the devices you are
  signed in on. Everything the server allows in v1, with the same checks. A new passkey
  is named after the browser and device («Chrome på Windows»), and the card says in short that
  a passkey stays on its device or password manager, and how a phone's signs in on a PC.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Fingerprint from '@lucide/svelte/icons/fingerprint';
  import History from '@lucide/svelte/icons/history';
  import KeyRound from '@lucide/svelte/icons/key-round';
  import LogOut from '@lucide/svelte/icons/log-out';
  import MonitorSmartphone from '@lucide/svelte/icons/monitor-smartphone';
  import Plus from '@lucide/svelte/icons/plus';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import {
    addPasskey,
    forgetPasskeyHere,
    passkeyHere,
    passkeysSupported,
    rememberPasskeyHere
  } from '#lib/api/passkey.ts';
  import type { AuditPlace } from '#contracts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import {
    loginHistoryQuery,
    passkeysQuery,
    removePasskey,
    revokeOtherSessions,
    revokeSession,
    sessionsQuery,
    twoFactorQuery
  } from '#lib/api/queries/account.ts';
  import { queryClient } from '#lib/api/query-client.ts';
  import { methodText, reasonText } from '#lib/domain/audit-log.ts';
  import GeoCredit from '#lib/domain/GeoCredit.svelte';
  import { v2Path } from '#lib/domain/nav.ts';
  import { passkeyName } from '#lib/domain/passkey-offer.ts';
  import PasswordSheet from '#lib/domain/PasswordSheet.svelte';
  import { countryName } from '#lib/domain/system.ts';
  import TwoFactorSheet from '#lib/domain/TwoFactorSheet.svelte';
  import { intlLocale, t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { formatAgoInline, formatLongDate } from '#lib/ui/format.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import SettingRow from '#lib/ui/SettingRow.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Status from '#lib/ui/Status.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  const me = createQuery(() => meQuery());
  const twoFactor = createQuery(() => twoFactorQuery());
  const passkeys = createQuery(() => passkeysQuery());
  const sessions = createQuery(() => sessionsQuery());
  const history = createQuery(() => loginHistoryQuery());
  const removeKey = createMutation(() => removePasskey);
  const revoke = createMutation(() => revokeSession);
  const revokeOthers = createMutation(() => revokeOtherSessions);

  const back = $derived({ href: v2Path('/settings'), label: t('shell.nav.settings') });
  const userUuid = $derived(me.data?.user.uuid ?? '');

  let passwordOpen = $state(false);
  let twoFactorOpen = $state(false);
  // Fixed when the sheet opens, so it stays on the backup codes after turning it on.
  let twoFactorMode = $state<'enable' | 'disable'>('enable');
  let adding = $state(false);
  let canPasskey = $state(false);
  onMount(() => {
    canPasskey = passkeysSupported();
  });

  const others = $derived((sessions.data?.sessions ?? []).filter((s) => !s.is_current));

  async function newPasskey() {
    adding = true;
    try {
      await addPasskey(userUuid, passkeyName(navigator.userAgent, navigator.maxTouchPoints));
      await queryClient.invalidateQueries({ queryKey: passkeysQuery().queryKey });
      toast(t('account.security.passkeyAdded'), { tone: 'ok' });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'InvalidStateError') {
        // This device already holds one for the user.
        rememberPasskeyHere(userUuid);
        toast(t('signIn.passkeyOffer.exists'));
      } else if (!(error instanceof DOMException && error.name === 'NotAllowedError')) {
        // (Cancelled in the system dialog: nothing to say.)
        console.warn('Passkey not made', error);
        toast(t('account.security.passkeyFailed'), { tone: 'bad' });
      }
    } finally {
      adding = false;
    }
  }

  async function deletePasskey(passkey: {
    id: number;
    credential_id: string;
    device_name: string | null;
  }) {
    const ok = await confirmDialog({
      title: t('settings.deletePasskeyConfirm'),
      text: passkey.device_name ?? undefined,
      confirmLabel: t('settings.deletePasskey'),
      danger: true
    });
    if (!ok) return;
    removeKey.mutate(
      { id: passkey.id },
      {
        onSuccess: () => {
          if (passkey.credential_id === passkeyHere(userUuid)) forgetPasskeyHere(userUuid);
        }
      }
    );
  }

  async function signOutOthers() {
    const ok = await confirmDialog({
      title: t('settings.revokeAllConfirm'),
      confirmLabel: t('settings.revokeAllSessions'),
      danger: true
    });
    if (ok) revokeOthers.mutate(undefined);
  }

  function where(s: { ip_address: string | null; country_code: string | null }): string {
    return [s.ip_address, s.country_code].filter(Boolean).join(' · ');
  }

  // Innlogginger: the newest few, the rest on request.
  const SHOWN = 8;
  let showAll = $state(false);
  const shownAttempts = $derived(
    showAll ? (history.data?.attempts ?? []) : (history.data?.attempts ?? []).slice(0, SHOWN)
  );
  const locale = $derived(intlLocale());
  function placeText(place: AuditPlace | null): string {
    if (!place) return '';
    if (place.local) return t('system.log.local');
    return place.country ? countryName(place.country, locale) : '';
  }
</script>

<PageHeader title={t('account.sections.security')} {back} />

<div class="cards">
  <Card title={t('auth.password')} icon={KeyRound}>
    <SettingRow label={t('settings.changePassword')} hint={t('account.security.passwordHint')}>
      {#snippet control()}
        <Button onclick={() => (passwordOpen = true)}>{t('settings.changePassword')}</Button>
      {/snippet}
    </SettingRow>
  </Card>

  <Card title={t('settings.twoFactor')} icon={ShieldCheck}>
    <SettingRow
      label={twoFactor.data?.enabled
        ? t('settings.twoFactorEnabled')
        : t('settings.twoFactorDisabled')}
      hint={t('settings.twoFactorDesc')}
    >
      {#snippet control()}
        {#if twoFactor.data}
          <Tag tone={twoFactor.data.enabled ? 'primary' : 'neutral'}>
            {twoFactor.data.enabled ? t('account.security.on') : t('account.security.off')}
          </Tag>
          <Button
            variant={twoFactor.data.enabled ? 'secondary' : 'primary'}
            onclick={() => {
              twoFactorMode = twoFactor.data?.enabled ? 'disable' : 'enable';
              twoFactorOpen = true;
            }}
          >
            {twoFactor.data.enabled ? t('settings.disable2fa') : t('settings.enable2fa')}
          </Button>
        {/if}
      {/snippet}
    </SettingRow>
  </Card>

  <Card title={t('settings.passkeys')} icon={Fingerprint}>
    {#snippet action()}
      {#if canPasskey}
        <Button size="sm" icon={Plus} loading={adding} onclick={newPasskey}>
          {t('settings.addPasskey')}
        </Button>
      {/if}
    {/snippet}
    <p class="hint">
      {canPasskey ? t('account.security.passkeysAbout') : t('settings.passkeyNotSupported')}
    </p>
    {#if passkeys.data}
      {#each passkeys.data.passkeys as passkey (passkey.id)}
        <SettingRow
          label={passkey.device_name ?? t('settings.unknownDevice')}
          hint={passkey.last_used_at
            ? t('account.security.passkeyUsed', {
                created: formatLongDate(new Date(passkey.created_at)),
                used: formatAgoInline(passkey.last_used_at)
              })
            : t('account.security.passkeyCreated', {
                created: formatLongDate(new Date(passkey.created_at))
              })}
        >
          {#snippet control()}
            {#if passkey.credential_id === passkeyHere(userUuid)}
              <Tag tone="primary">{t('settings.thisDevice')}</Tag>
            {/if}
            <IconButton
              icon={Trash2}
              label={t('settings.deletePasskey')}
              onclick={() => deletePasskey(passkey)}
            />
          {/snippet}
        </SettingRow>
      {:else}
        <p class="hint">{t('settings.noPasskeys')}</p>
      {/each}
    {:else if passkeys.isPending}
      <div class="loading" aria-hidden="true"><Skeleton lines={2} /></div>
    {/if}
  </Card>

  <Card title={t('account.security.history')} icon={History}>
    <p class="hint">{t('account.security.historyDesc')}</p>
    {#if history.data}
      {#each shownAttempts as attempt, i (i)}
        <SettingRow
          label={attempt.ok
            ? t('account.security.signedInWith', {
                method: attempt.method ? methodText(attempt.method) : '—'
              })
            : t('account.security.notSignedIn', {
                reason: attempt.reason ? reasonText(attempt.reason) : '—'
              })}
          hint={[
            formatAgoInline(attempt.at),
            attempt.ip_address,
            placeText(attempt.place),
            attempt.device
          ]
            .filter(Boolean)
            .join(' · ')}
        >
          {#snippet control()}
            <Status tone={attempt.ok ? 'ok' : 'bad'}>
              {attempt.ok ? t('account.security.loginOk') : t('account.security.loginFailed')}
            </Status>
          {/snippet}
        </SettingRow>
      {:else}
        <p class="hint">{t('account.security.noHistory')}</p>
      {/each}
      {#if history.data.attempts.length > SHOWN && !showAll}
        <div class="more">
          <Button size="sm" variant="ghost" onclick={() => (showAll = true)}>
            {t('account.security.showAll', { count: history.data.attempts.length })}
          </Button>
        </div>
      {/if}
      {#if history.data.attempts.length}<GeoCredit inset />{/if}
    {:else if history.isPending}
      <div class="loading" aria-hidden="true"><Skeleton lines={3} /></div>
    {/if}
  </Card>

  <Card title={t('settings.activeSessions')} icon={MonitorSmartphone}>
    {#snippet action()}
      {#if others.length}
        <Button size="sm" icon={LogOut} loading={revokeOthers.isPending} onclick={signOutOthers}>
          {t('account.security.signOutOthers')}
        </Button>
      {/if}
    {/snippet}
    <p class="hint">{t('settings.sessionsDesc')}</p>
    {#if sessions.data}
      {#each sessions.data.sessions as session (session.uuid)}
        <SettingRow
          label={session.device_label ?? t('settings.unknownDevice')}
          hint={[
            where(session),
            session.last_activity_at
              ? t('account.security.lastActive', {
                  when: formatAgoInline(session.last_activity_at)
                })
              : ''
          ]
            .filter(Boolean)
            .join(' · ')}
        >
          {#snippet control()}
            {#if session.is_current}
              <Tag tone="primary">{t('settings.thisDevice')}</Tag>
            {:else}
              <Button size="sm" onclick={() => revoke.mutate({ uuid: session.uuid })}>
                {t('settings.revoke')}
              </Button>
            {/if}
          {/snippet}
        </SettingRow>
      {:else}
        <p class="hint">{t('settings.noSessions')}</p>
      {/each}
    {:else if sessions.isPending}
      <div class="loading" aria-hidden="true"><Skeleton lines={3} /></div>
    {/if}
  </Card>
</div>

<PasswordSheet bind:open={passwordOpen} />
<TwoFactorSheet bind:open={twoFactorOpen} mode={twoFactorMode} />

<style>
  .cards {
    display: grid;
    gap: var(--s4);
  }

  .hint {
    padding: 0 var(--card-pad) var(--s3);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .loading {
    padding: var(--s3) var(--card-pad);
  }

  .more {
    padding: var(--s2) var(--card-pad) var(--s3);
  }
</style>
