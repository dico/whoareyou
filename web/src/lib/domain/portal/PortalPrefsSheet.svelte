<!--
  The guest's e-mail choices in the family portal (a digest at most every six hours): new posts
  and new comments, saved as they are switched. The family turns e-mail on for the guest
  (Innstillinger → Familieportal); until then the sheet says so.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import { portalPrefsQuery, savePortalPrefs } from '#lib/api/queries/portal.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { errorText } from '../error-text.ts';

  let { open = $bindable(false) }: { open: boolean } = $props();

  const prefs = createQuery(portalPrefsQuery);
  const save = createMutation(() => savePortalPrefs);
</script>

<Sheet bind:open title={t('portal.notificationsTitle')}>
  {#if prefs.isPending}
    <Skeleton lines={2} />
  {:else if prefs.isError}
    <p class="quiet">{errorText(prefs.error)}</p>
  {:else if !prefs.data.has_email}
    <p class="quiet">{t('portal.notificationsNoEmail')}</p>
  {:else if !prefs.data.enabled}
    <p class="quiet">{t('portal.notificationsDisabledByAdmin')}</p>
  {:else}
    <div class="prefs">
      <p class="quiet">{t('portal.notificationsIntro')}</p>
      <Toggle
        label={t('portal.notifyNewPost')}
        checked={prefs.data.prefs.new_post}
        onchange={(event: Event) =>
          save.mutate({ new_post: (event.currentTarget as HTMLInputElement).checked })}
      />
      <Toggle
        label={t('portal.notifyNewComment')}
        checked={prefs.data.prefs.new_comment}
        onchange={(event: Event) =>
          save.mutate({ new_comment: (event.currentTarget as HTMLInputElement).checked })}
      />
      {#if save.isSuccess}<p class="quiet" role="status">{t('portal.prefs.saved')}</p>{/if}
    </div>
  {/if}
</Sheet>

<style>
  .prefs {
    display: grid;
    gap: var(--s2);
  }

  .quiet {
    color: var(--text-2);
    font-size: var(--t-sm);
    line-height: var(--leading);
  }
</style>
