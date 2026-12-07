<!--
  Language and theme as two SettingRows, for a Card: «Språk og utseende» on Profil and
  «Hurtiginnstillinger» on the settings hub. Both change at once, without a reload. The
  language is saved for the user's other devices too; the theme is for this device.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import { saveLanguage } from '#lib/api/queries/account.ts';
  import { isLocale, locale, setLocale, t } from '#lib/i18n/i18n.svelte.ts';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Select from '#lib/ui/Select.svelte';
  import SettingRow from '#lib/ui/SettingRow.svelte';
  import { setTheme, theme, type Theme } from '#lib/ui/theme.svelte.ts';

  const language = createMutation(() => saveLanguage);

  const languages = [
    { value: 'nb' as const, label: 'Norsk' },
    { value: 'en' as const, label: 'English' }
  ];
  const themes: { value: Theme; label: string }[] = $derived([
    { value: 'light', label: t('ui.theme.light') },
    { value: 'dark', label: t('ui.theme.dark') },
    { value: 'auto', label: t('ui.theme.auto') }
  ]);

  function chooseLanguage(event: Event & { currentTarget: HTMLSelectElement }) {
    const next = event.currentTarget.value;
    if (!isLocale(next)) return;
    void setLocale(next);
    language.mutate({ language: next });
  }
</script>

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
