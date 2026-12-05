<!--
  Profil: who you are (name, e-mail, picture from your own person page), language and theme,
  sensitive content on this device, the households you belong to, and «Logg ut».
  Everything saves at once; language and theme change without a reload.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Camera from '@lucide/svelte/icons/camera';
  import LogOut from '@lucide/svelte/icons/log-out';
  import Pencil from '@lucide/svelte/icons/pencil';
  import { setAccessToken } from '#lib/api/auth.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import {
    saveLanguage,
    setSensitiveMode,
    switchTenant,
    tenantsQuery
  } from '#lib/api/queries/account.ts';
  import { queryClient } from '#lib/api/query-client.ts';
  import { signOut } from '#lib/api/session.svelte.ts';
  import { v2Path } from '#lib/domain/nav.ts';
  import ProfileSheet from '#lib/domain/ProfileSheet.svelte';
  import {
    sensitiveIsForever,
    sensitiveMinutes,
    type SensitiveDuration
  } from '#lib/domain/settings.ts';
  import { isLocale, locale, setLocale, t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { formatDateTime } from '#lib/ui/format.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Select from '#lib/ui/Select.svelte';
  import SettingRow from '#lib/ui/SettingRow.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import { setTheme, theme, type Theme } from '#lib/ui/theme.svelte.ts';
  import Toggle from '#lib/ui/Toggle.svelte';

  const me = createQuery(() => meQuery());
  const tenants = createQuery(() => tenantsQuery());
  const language = createMutation(() => saveLanguage);
  const sensitive = createMutation(() => setSensitiveMode);
  const switching = createMutation(() => switchTenant);

  const user = $derived(me.data?.user);
  const name = $derived(user ? `${user.first_name} ${user.last_name}`.trim() : '');
  let editing = $state(false);
  let duration = $state<SensitiveDuration>('240');
  let leaving = $state(false);

  const back = $derived({ href: v2Path('/settings'), label: t('shell.nav.settings') });

  const languages = [
    { value: 'nb' as const, label: 'Norsk' },
    { value: 'en' as const, label: 'English' }
  ];
  const themes: { value: Theme; label: string }[] = $derived([
    { value: 'light', label: t('ui.theme.light') },
    { value: 'dark', label: t('ui.theme.dark') },
    { value: 'auto', label: t('ui.theme.auto') }
  ]);
  const durations: { value: SensitiveDuration; label: string }[] = $derived([
    { value: '240', label: t('sensitive.duration_4h') },
    { value: 'midnight', label: t('sensitive.duration_midnight') },
    { value: '10080', label: t('sensitive.duration_1w') },
    { value: 'forever', label: t('sensitive.duration_forever') }
  ]);

  const sensitiveStatus = $derived.by(() => {
    if (!user?.show_sensitive || !user.sensitive_until) return t('account.profile.sensitiveOff');
    return sensitiveIsForever(user.sensitive_until)
      ? t('sensitive.activeForever')
      : t('sensitive.activeUntil', { time: formatDateTime(new Date(user.sensitive_until)) });
  });

  // The language changes here at once, and is saved for the user's other devices.
  function chooseLanguage(event: Event & { currentTarget: HTMLSelectElement }) {
    const next = event.currentTarget.value;
    if (!isLocale(next)) return;
    void setLocale(next);
    language.mutate({ language: next });
  }

  function toggleSensitive(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget;
    const enabled = input.checked;
    sensitive.mutate(
      enabled ? { enabled, durationMinutes: sensitiveMinutes(duration) } : { enabled },
      {
        onError: () => {
          input.checked = !enabled;
        }
      }
    );
  }

  // Another household: a new token, then the app starts over in it (as v1 does).
  function switchTo(tenantUuid: string) {
    switching.mutate(
      { tenantUuid },
      {
        onSuccess: (result) => {
          setAccessToken(result.token);
          window.location.assign(resolve('/'));
        }
      }
    );
  }

  async function logOut() {
    leaving = true;
    await signOut(queryClient);
  }
</script>

<PageHeader title={t('account.sections.profile')} {back} />

<div class="cards">
  <Card>
    {#if user}
      <div class="me">
        <Avatar {name} src={mediaUrl(user.avatar)} size="xl" />
        <div class="who">
          <h2 class="name">{name}</h2>
          {#if user.email}<div class="email">{user.email}</div>{/if}
          <div class="tags">
            {#if user.tenant_name}<Tag>{user.tenant_name}</Tag>{/if}
            <Tag tone={user.role === 'admin' ? 'primary' : 'neutral'}>
              {t(
                user.role === 'admin' ? 'account.profile.roleAdmin' : 'account.profile.roleMember'
              )}
            </Tag>
          </div>
        </div>
      </div>
      <div class="actions">
        <Button icon={Pencil} onclick={() => (editing = true)}>{t('settings.editProfile')}</Button>
        {#if user.linked_contact_uuid}
          <Button icon={Camera} href={v2Path(`/contacts/${user.linked_contact_uuid}`)}>
            {t('account.profile.photo')}
          </Button>
        {/if}
      </div>
    {:else}
      <div class="me" aria-hidden="true">
        <Skeleton shape="circle" size="56px" />
        <Skeleton lines={2} />
      </div>
    {/if}
  </Card>

  <Card title={t('account.profile.appearance')}>
    <SettingRow label={t('settings.language')} hint={t('account.profile.languageHint')}>
      {#snippet control()}
        <Select
          label={t('settings.language')}
          hideLabel
          value={locale()}
          options={languages}
          onchange={chooseLanguage}
        />
      {/snippet}
    </SettingRow>
    <SettingRow label={t('ui.theme.label')} hint={t('account.profile.themeHint')}>
      {#snippet control()}
        <Segmented
          options={themes}
          value={theme.choice}
          label={t('ui.theme.label')}
          onchange={setTheme}
        />
      {/snippet}
    </SettingRow>
  </Card>

  <Card title={t('sensitive.title')} pad>
    <div class="stack">
      <p class="desc">{t('sensitive.desc')}</p>
      <Toggle
        label={t('sensitive.show')}
        hint={sensitiveStatus}
        checked={user?.show_sensitive ?? false}
        disabled={!user || sensitive.isPending}
        onchange={toggleSensitive}
      />
      {#if !user?.show_sensitive}
        <Select
          label={t('account.profile.sensitiveFor')}
          bind:value={duration}
          options={durations}
        />
      {/if}
    </div>
  </Card>

  {#if tenants.data && tenants.data.tenants.length > 1}
    <Card title={t('settings.households')}>
      {#each tenants.data.tenants as tenant (tenant.uuid)}
        <SettingRow
          label={tenant.name}
          hint={t(
            tenant.role === 'admin' ? 'account.profile.roleAdmin' : 'account.profile.roleMember'
          )}
        >
          {#snippet control()}
            {#if tenant.uuid === tenants.data?.current_uuid}
              <Tag tone="primary">{t('settings.current')}</Tag>
            {:else}
              <Button size="sm" loading={switching.isPending} onclick={() => switchTo(tenant.uuid)}>
                {t('settings.switchTo')}
              </Button>
            {/if}
          {/snippet}
        </SettingRow>
      {/each}
    </Card>
  {/if}

  <Card>
    <SettingRow label={t('nav.logout')} hint={t('account.profile.logoutHint')}>
      {#snippet control()}
        <Button icon={LogOut} loading={leaving} onclick={logOut}>{t('nav.logout')}</Button>
      {/snippet}
    </SettingRow>
  </Card>
</div>

{#if user}
  <ProfileSheet bind:open={editing} {user} />
{/if}

<style>
  .cards {
    display: grid;
    gap: var(--s4);
  }

  .me {
    display: flex;
    align-items: center;
    gap: var(--s4);
    padding: var(--card-pad);
  }

  .who {
    display: grid;
    gap: var(--s1);
    min-width: 0;
  }

  .name {
    font-size: var(--t-lg);
    font-weight: 650;
  }

  .email {
    overflow-wrap: anywhere;
    color: var(--text-2);
  }

  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s1);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    padding: 0 var(--card-pad) var(--card-pad);
  }

  .stack {
    display: grid;
    gap: var(--s3);
  }

  .desc {
    color: var(--text-2);
    font-size: var(--t-sm);
  }
</style>
