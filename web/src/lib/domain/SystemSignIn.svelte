<!--
  Systemadministrasjon → Innlogging: «Glemt passordet?» on the sign-in page, open
  registration (v1 only) and the family portal (v1). Each switch is saved at once. Below,
  «Logg ut alle»: every session and portal guest in the installation, except this device.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import LogIn from '@lucide/svelte/icons/log-in';
  import LogOut from '@lucide/svelte/icons/log-out';
  import type { SystemSettingsPatch } from '#contracts';
  import {
    endAllSessions,
    mailSettingsQuery,
    saveSystemSettings,
    systemSettingsQuery
  } from '#lib/api/queries/system.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { errorText } from './error-text.ts';

  const settings = createQuery(() => systemSettingsQuery());
  const mail = createQuery(() => mailSettingsQuery());
  const save = createMutation(() => saveSystemSettings);

  const resetHint = $derived(
    mail.data && !mail.data.configured
      ? `${t('system.signIn.passwordResetHint')}. ${t('system.signIn.needsMail')}.`
      : t('system.signIn.passwordResetHint')
  );

  function set(patch: SystemSettingsPatch) {
    save.mutate(patch);
  }

  const endAll = createMutation(() => endAllSessions);

  async function signOutEveryone() {
    const ok = await confirmDialog({
      title: t('system.signOutAll.confirm'),
      text: t('system.signOutAll.confirmText'),
      confirmLabel: t('system.signOutAll.button'),
      danger: true
    });
    if (!ok) return;
    endAll.mutate(undefined, {
      onSuccess: (ended) => toast(t('system.signOutAll.done', ended), { tone: 'ok' })
    });
  }
</script>

<Card title={t('system.signIn.title')} icon={LogIn} pad>
  {#if settings.data}
    {@const s = settings.data}
    <div class="toggles">
      <Toggle
        label={t('system.signIn.passwordReset')}
        hint={resetHint}
        checked={s.password_reset_enabled}
        onchange={(e: Event & { currentTarget: HTMLInputElement }) =>
          set({ password_reset_enabled: e.currentTarget.checked })}
      />
      <Toggle
        label={t('system.signIn.registration')}
        hint={t('system.signIn.registrationHint')}
        checked={s.registration_enabled}
        onchange={(e: Event & { currentTarget: HTMLInputElement }) =>
          set({ registration_enabled: e.currentTarget.checked })}
      />
      <Toggle
        label={t('system.signIn.portal')}
        hint={t('system.signIn.portalHint')}
        checked={s.portal_enabled}
        onchange={(e: Event & { currentTarget: HTMLInputElement }) =>
          set({ portal_enabled: e.currentTarget.checked })}
      />
    </div>
  {:else if settings.isError}
    <EmptyState compact title={errorText(settings.error)} />
  {:else}
    <div aria-hidden="true"><Skeleton lines={3} /></div>
  {/if}
</Card>

<Card title={t('system.signOutAll.title')} icon={LogOut} pad>
  <div class="row">
    <p class="text">{t('system.signOutAll.hint')}</p>
    <Button variant="danger" loading={endAll.isPending} onclick={signOutEveryone}>
      {t('system.signOutAll.button')}
    </Button>
  </div>
</Card>

<style>
  .toggles {
    display: grid;
    gap: var(--s4);
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s3);
    align-items: center;
    justify-content: space-between;
  }

  .text {
    flex: 1;
    color: var(--text-2);
    font-size: var(--t-sm);
  }
</style>
