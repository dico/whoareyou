<!--
  What the + sheet opens where you are (nav.ts ADD_ACTIONS with `sheet`): a new person (then
  their page), or a reminder or life event about someone, asked for first. On a person's page
  that person is picked already. Receipts say whose it was, with a way to their page.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { createQuery } from '@tanstack/svelte-query';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import LifeEventSheet from './LifeEventSheet.svelte';
  import { withoutBase, type QuickAddSheet } from './nav.ts';
  import type { PickPerson } from './people.ts';
  import PersonSheet from './PersonSheet.svelte';
  import ReminderSheet from './ReminderSheet.svelte';

  let { sheet = $bindable(null) }: { sheet: QuickAddSheet | null } = $props();

  let personOpen = $state(false);
  let reminderOpen = $state(false);
  let eventOpen = $state(false);

  // The person whose page you are on, picked from the start.
  const hereUuid = $derived(/^\/contacts\/([^/]+)$/.exec(withoutBase(page.url.pathname))?.[1]);
  const directory = createQuery(() => ({ ...directoryQuery(), enabled: Boolean(hereUuid) }));
  const here = $derived(directory.data?.people.find((p) => p.uuid === hereUuid) ?? null);
  let start = $state<PickPerson | null>(null);

  // A sheet asked for opens once; closing it is the end of it.
  $effect(() => {
    if (!sheet) return;
    start = here;
    if (sheet === 'person') personOpen = true;
    else if (sheet === 'reminder') reminderOpen = true;
    else eventOpen = true;
    sheet = null;
  });

  const toPerson = (uuid: string) => resolve('/contacts/[uuid=uuid]', { uuid });

  /** «Påminnelse lagret for Mormor», with «Vis» unless you are on her page. */
  function saved(key: 'quickAdd.reminderSaved' | 'quickAdd.eventSaved') {
    return (uuid: string, firstName: string) => {
      const onTheirPage = withoutBase(page.url.pathname) === `/contacts/${uuid}`;
      toast(t(key, { name: firstName }), {
        tone: 'ok',
        action: onTheirPage
          ? undefined
          : { label: t('quickAdd.show'), run: () => void goto(toPerson(uuid)) }
      });
    };
  }
</script>

<PersonSheet bind:open={personOpen} onsaved={(uuid: string) => void goto(toPerson(uuid))} />
<ReminderSheet bind:open={reminderOpen} {start} onsaved={saved('quickAdd.reminderSaved')} />
<LifeEventSheet bind:open={eventOpen} {start} onsaved={saved('quickAdd.eventSaved')} />
