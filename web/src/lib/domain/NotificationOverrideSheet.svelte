<!--
  Exceptions for one person (Varsler → Unntak): per type, as usual (the general rule, named
  under the type), always notify or never notify. At the top, whether they are «Nære» (when
  the page knows), what «Nære» means and where the general rules are. Saving sends only what
  changed.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Info from '@lucide/svelte/icons/info';
  import type { NotificationOverride } from '#contracts';
  import { prefsQuery, saveOverrides } from '#lib/api/queries/notifications.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import SettingRow from '#lib/ui/SettingRow.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { v2Path } from './nav.ts';
  import { NOTIFICATION_TYPES, notificationIcon, scopeShort, typeLabel } from './notifications.ts';
  import { errorText } from './error-text.ts';

  type Mode = 'rule' | 'always' | 'never';

  let {
    open = $bindable(false),
    person,
    current,
    closeness,
    settingsLink = true
  }: {
    open: boolean;
    person: { uuid: string; name: string; avatar: string | null };
    /** This person's overrides as they are now. */
    current: readonly NotificationOverride[];
    /** Why they are «Nære» or not, when the page knows (a person page). */
    closeness?: 'family' | 'followed' | 'none';
    /** A link to the general rules; off on the page that has them. */
    settingsLink?: boolean;
  } = $props();

  const save = createMutation(() => saveOverrides);
  // The general rules, to say what «Som vanlig» is for each type.
  const prefs = createQuery(() => ({ ...prefsQuery(), enabled: open }));
  let modes = $state<Record<string, Mode>>({});
  let failure = $state('');

  $effect(() => {
    if (!open) return;
    modes = Object.fromEntries(
      NOTIFICATION_TYPES.map((type) => [type, current.find((o) => o.type === type)?.mode ?? 'rule'])
    );
    failure = '';
  });

  const options = $derived([
    { value: 'rule' as const, label: t('notifications.modeDefault') },
    { value: 'always' as const, label: t('account.notifications.always') },
    { value: 'never' as const, label: t('account.notifications.never') }
  ]);

  /** «Som vanlig: Nære», once the rules are loaded. */
  function usual(type: string): string | undefined {
    const scope = prefs.data?.prefs.find((p) => p.type === type)?.scope;
    return scope ? t('notifications.usualRule', { rule: scopeShort(scope) }) : undefined;
  }

  const firstName = $derived(person.name.split(' ')[0] ?? person.name);

  function setAll(mode: Mode) {
    modes = Object.fromEntries(NOTIFICATION_TYPES.map((type) => [type, mode]));
  }

  function submit() {
    failure = '';
    save.mutate(
      {
        contactUuid: person.uuid,
        modes: Object.fromEntries(
          Object.entries(modes).map(([type, mode]) => [type, mode === 'rule' ? null : mode])
        ),
        current: [...current]
      },
      {
        onSuccess: () => {
          open = false;
          toast(t('account.notifications.overridesSaved', { name: person.name }), { tone: 'ok' });
        },
        onError: (error) => {
          failure = t('account.failed', { reason: errorText(error) });
        }
      }
    );
  }
</script>

<Sheet bind:open title={t('notifications.contactModalTitle')}>
  <div class="head">
    <Avatar name={person.name} src={mediaUrl(person.avatar)} size="lg" />
    <div>
      <div class="name">{person.name}</div>
      {#if closeness}
        <div class="hint">{t(`notifications.personClose.${closeness}`, { name: firstName })}</div>
      {/if}
    </div>
  </div>
  <p class="about">
    <Info aria-hidden="true" />
    <span>
      {t('notifications.closeExplained')}
      {t('notifications.neverHidesUpcoming')}
      {#if settingsLink}
        {t('notifications.rulesWhere')}
        <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- v2Path resolves it -->
        <a href={v2Path('/settings/notifications')}>{t('notifications.rulesLink')}</a>.
      {/if}
    </span>
  </p>
  <FormError message={failure} />
  <div class="quick">
    <Button size="sm" onclick={() => setAll('never')}>{t('notifications.muteContact')}</Button>
    <Button size="sm" variant="ghost" onclick={() => setAll('rule')}>
      {t('notifications.resetContact')}
    </Button>
  </div>
  <div class="types">
    {#each NOTIFICATION_TYPES as type (type)}
      <SettingRow label={typeLabel(type)} hint={usual(type)} icon={notificationIcon(type)}>
        {#snippet control()}
          <Segmented
            {options}
            value={modes[type] ?? 'rule'}
            label={typeLabel(type)}
            size="sm"
            onchange={(mode: Mode) => (modes = { ...modes, [type]: mode })}
          />
        {/snippet}
      </SettingRow>
    {/each}
  </div>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" loading={save.isPending} onclick={submit}>{t('account.save')}</Button>
  {/snippet}
</Sheet>

<style>
  .head {
    display: flex;
    align-items: center;
    gap: var(--s3);
    margin-bottom: var(--s3);
  }

  .name {
    font-weight: 650;
  }

  .hint {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .quick {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
    margin-bottom: var(--s2);
  }

  .about {
    display: flex;
    align-items: flex-start;
    gap: var(--s2);
    margin-bottom: var(--s3);
    padding: var(--s3);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  /* The icon in the middle of the first line */
  .about > :global(svg) {
    flex: none;
    width: var(--icon-sm);
    height: var(--icon-sm);
    margin-top: calc((1lh - var(--icon-sm)) / 2);
  }

  .about a {
    color: var(--primary);
    font-weight: 550;
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .about a:hover {
    text-decoration-thickness: 2px;
  }
</style>
