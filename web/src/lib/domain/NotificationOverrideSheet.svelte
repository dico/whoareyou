<!--
  Exceptions for one person (Varsler → Unntak): per type, follow the general rule, always
  notify or never notify. Saving sends only what changed.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import type { NotificationOverride } from '#contracts';
  import { saveOverrides } from '#lib/api/queries/notifications.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import SettingRow from '#lib/ui/SettingRow.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { NOTIFICATION_TYPES, notificationIcon, typeLabel } from './notifications.ts';

  type Mode = 'rule' | 'always' | 'never';

  let {
    open = $bindable(false),
    person,
    current
  }: {
    open: boolean;
    person: { uuid: string; name: string; avatar: string | null };
    /** This person's overrides as they are now. */
    current: readonly NotificationOverride[];
  } = $props();

  const save = createMutation(() => saveOverrides);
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
          failure = t('account.failed', { message: error.message });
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
      <div class="hint">{t('notifications.overridesPerType')}</div>
    </div>
  </div>
  <FormError message={failure} />
  <div class="quick">
    <Button size="sm" onclick={() => setAll('never')}>{t('notifications.muteContact')}</Button>
    <Button size="sm" variant="ghost" onclick={() => setAll('rule')}>
      {t('notifications.resetContact')}
    </Button>
  </div>
  <div class="types">
    {#each NOTIFICATION_TYPES as type (type)}
      <SettingRow label={typeLabel(type)} icon={notificationIcon(type)}>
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
</style>
