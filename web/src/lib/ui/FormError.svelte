<!--
  What went wrong with a whole form (the server said no, the network is gone), above its
  fields. Errors for one input go on that Field instead. Nothing is shown without a message.
-->
<script lang="ts">
  let { message }: { message: string | null | undefined } = $props();
</script>

{#if message}<p class="form-error" role="alert">{message}</p>{/if}

<style>
  .form-error {
    padding: var(--s3);
    border-radius: var(--radius-md);
    background: var(--bad-subtle);
    color: var(--bad);
    font-size: var(--t-sm);
  }
</style>
