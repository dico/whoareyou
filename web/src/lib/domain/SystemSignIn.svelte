<!--
  Systemadministrasjon → Innlogging: «Glemt passordet?» on the sign-in page, open
  registration (v1 only) and the family portal (v1). Each switch is saved at once.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import LogIn from '@lucide/svelte/icons/log-in';
  import type { SystemSettingsPatch } from '#contracts';
  import {
    mailSettingsQuery,
    saveSystemSettings,
    systemSettingsQuery
  } from '#lib/api/queries/system.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Card from '#lib/ui/Card.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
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

<style>
  .toggles {
    display: grid;
    gap: var(--s4);
  }
</style>
