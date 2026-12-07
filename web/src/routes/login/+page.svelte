<!--
  /login: the sign-in screen at its own address. Signed in already, or once signed in: on to
  Hjem. (On any other page the layout shows the same screen while nobody is signed in.)
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { session } from '#lib/api/session.svelte.ts';
  import SignIn from '#lib/domain/SignIn.svelte';

  $effect(() => {
    if (!session.signedOut) void goto(resolve('/'), { replace: true });
  });
</script>

{#if session.signedOut}<SignIn />{/if}
