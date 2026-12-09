<!--
  «Send ny lenke» for an invited member (also after it expired or was withdrawn): the admin
  chooses how long the new link lasts; the old one stops working. The new link is shown once.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import type { InvitationSent, MemberAccount } from '#contracts';
  import { resendInvitation } from '#lib/api/queries/household.ts';
  import { locale, t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { lifetimeDays, lifetimeOptions, type InviteLifetime } from './household.ts';
  import InviteLink from './InviteLink.svelte';
  import { errorText } from './error-text.ts';

  let { open = $bindable(false), member }: { open: boolean; member: MemberAccount | null } =
    $props();

  const resend = createMutation(() => resendInvitation);

  let lifetime = $state<InviteLifetime>('7');
  let failure = $state('');
  let sent = $state<InvitationSent | null>(null);

  $effect(() => {
    if (!open) return;
    lifetime = '7';
    failure = '';
    sent = null;
  });

  const lifetimes = $derived(lifetimeOptions());

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!member) return;
    failure = '';
    resend.mutate(
      { uuid: member.uuid, expires_in_days: lifetimeDays(lifetime), language: locale() },
      {
        onSuccess: (result) => (sent = result),
        onError: (error) => (failure = t('account.failed', { reason: errorText(error) }))
      }
    );
  }
</script>

<Sheet
  bind:open
  title={sent
    ? t('household.invitedTitle')
    : t('household.resendTitle', { name: member?.first_name ?? '' })}
>
  {#if sent && member}
    <InviteLink
      link={sent.invite_link}
      sent={sent.email_sent}
      name={member.first_name}
      email={member.email ?? ''}
    />
  {:else}
    <form id="resend-form" class="form" onsubmit={submit} novalidate>
      <FormError message={failure} />
      <p class="text">{t('household.resendText')}</p>
      <div class="field">
        <span class="label">{t('household.lifetime')}</span>
        <Segmented options={lifetimes} bind:value={lifetime} label={t('household.lifetime')} />
      </div>
    </form>
  {/if}
  {#snippet footer()}
    {#if sent}
      <Button variant="primary" onclick={() => (open = false)}>{t('household.done')}</Button>
    {:else}
      <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
      <Button variant="primary" type="submit" form="resend-form" loading={resend.isPending}>
        {t('household.sendInvite')}
      </Button>
    {/if}
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s4);
  }

  .text {
    color: var(--text-2);
  }

  .field {
    display: grid;
    gap: var(--s2);
  }

  .label {
    font-size: var(--t-sm);
    font-weight: 550;
  }
</style>
