<!--
  Shown instead of the page when there is no login. v2 has no sign-in screen until phase 6,
  so it sends the user to v1's. A login in another tab brings this page back by itself
  (lib/api/session.svelte.ts).
-->
<script lang="ts">
  import LogIn from '@lucide/svelte/icons/log-in';
  import Card from '#lib/ui/Card.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Button from '#lib/ui/Button.svelte';
  import { t } from '#lib/i18n/i18n.svelte.ts';
</script>

<div class="signed-out">
  <Card>
    <EmptyState
      icon={LogIn}
      title={t('shell.signedOut.title')}
      text={t('shell.signedOut.text')}
      level={1}
    >
      {#snippet action()}
        <!-- v1's login page, outside the /v2 base: a full page load. -->
        <Button variant="primary" href="/login" data-sveltekit-reload>
          {t('shell.signedOut.action')}
        </Button>
      {/snippet}
    </EmptyState>
  </Card>
</div>

<style>
  .signed-out {
    max-width: 30rem;
    margin: var(--s8) auto 0;
  }
</style>
