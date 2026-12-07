<!--
  An invitation link, shown once after it is made (InviteSheet, ResendInviteSheet): whether
  the e-mail went out, the link itself and a button to copy it, to share some other way.
-->
<script lang="ts">
  import Copy from '@lucide/svelte/icons/copy';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  let { link, sent, name, email }: { link: string; sent: boolean; name: string; email: string } =
    $props();

  async function copy() {
    await navigator.clipboard.writeText(link);
    toast(t('household.copied'), { tone: 'ok' });
  }
</script>

<div class="stack">
  <p class="text">
    {sent ? t('household.invitedSent', { email, name }) : t('household.invitedNotSent', { name })}
  </p>
  {#if sent}<p class="text">{t('household.invitedShare')}</p>{/if}
  <div class="link">
    <code data-testid="invite-link">{link}</code>
    <Button size="sm" icon={Copy} onclick={copy}>{t('household.copy')}</Button>
  </div>
</div>

<style>
  .stack {
    display: grid;
    gap: var(--s3);
  }

  .text {
    color: var(--text-2);
  }

  .link {
    display: grid;
    justify-items: start;
    gap: var(--s2);
    padding: var(--s3);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  code {
    font-size: var(--t-sm);
    overflow-wrap: anywhere;
  }
</style>
