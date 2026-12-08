<!--
  The reminder about a person while it is active (lib/domain/life.ts), as one line under their
  name: what, and when («i morgen»), with «+1» when more are active. It opens the reminder;
  the check marks it done. Not shown at all the rest of the time.
-->
<script lang="ts">
  import { createMutation } from '@tanstack/svelte-query';
  import BellRing from '@lucide/svelte/icons/bell-ring';
  import Check from '@lucide/svelte/icons/check';
  import type { ProfileReminder } from '#contracts';
  import { completeReminder } from '#lib/api/queries/reminders.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { reminderWhen } from './life.ts';

  let {
    reminders,
    today,
    onopen
  }: {
    /** The active ones, the next first. */
    reminders: readonly ProfileReminder[];
    /** YYYY-MM-DD */
    today: string;
    onopen: (reminder: ProfileReminder) => void;
  } = $props();

  const complete = createMutation(() => completeReminder);
  const first = $derived(reminders[0]);
  const overdue = $derived(first ? first.next_date < today : false);

  function done() {
    if (!first) return;
    const title = first.title;
    complete.mutate(
      { id: first.id },
      { onSuccess: () => toast(t('people.reminder.done', { title }), { tone: 'ok' }) }
    );
  }
</script>

{#if first}
  <span class="reminder" class:overdue>
    <button type="button" class="open" onclick={() => onopen(first)}>
      <BellRing />
      <span class="what">{first.title}</span>
      <span class="when">· {reminderWhen(first.next_date, today)}</span>
      {#if reminders.length > 1}<span class="more">+{reminders.length - 1}</span>{/if}
    </button>
    <IconButton
      icon={Check}
      size="sm"
      label={t('people.reminder.markDone', { title: first.title })}
      onclick={done}
      disabled={complete.isPending}
    />
  </span>
{/if}

<style>
  .reminder {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    max-width: 100%;
    padding-left: var(--s2);
    border-radius: var(--radius-full);
    background: var(--primary-subtle);
    color: var(--primary);
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .overdue {
    background: var(--accent-subtle);
    color: var(--accent);
  }

  .open {
    display: inline-flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
    padding: var(--s1) 0;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  .open :global(.lucide) {
    flex-shrink: 0;
    width: var(--icon-sm);
    height: var(--icon-sm);
  }

  .what {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .when,
  .more {
    flex-shrink: 0;
    font-weight: 500;
    opacity: 0.85;
  }

  .reminder :global(.icon-btn) {
    color: inherit;
  }
</style>
