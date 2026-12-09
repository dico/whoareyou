<!--
  «Flytt til en person» and «Flytt til en gruppe» for a post (v1's «Flytt innlegg»): pick
  the person (or a new one by name) or the group, and «Flytt». The post then shows on their
  page instead of where it was; «Angre» in the receipt puts it back. Opened from the card's
  ⋯ through PostSheets.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import type { TimelinePost } from '#contracts';
  import { directoryQuery, savePerson } from '#lib/api/queries/contacts.ts';
  import { groupDirectoryQuery } from '#lib/api/queries/groups.ts';
  import { changePost } from '#lib/api/queries/posts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import GroupPicker from './GroupPicker.svelte';
  import type { PickedGroup } from './groups.ts';
  import { fullName, type Picked } from './people.ts';
  import PersonPicker from './PersonPicker.svelte';
  import type { MoveTo } from './post-sheets.svelte.ts';
  import { splitName } from './relations.ts';
  import { errorText } from './error-text.ts';

  let {
    open = $bindable(false),
    post,
    to
  }: {
    open: boolean;
    post: TimelinePost;
    to: MoveTo;
  } = $props();

  const formId = $props.id();
  const directory = createQuery(() => ({ ...directoryQuery(), enabled: open && to === 'person' }));
  const groupList = createQuery(() => ({
    ...groupDirectoryQuery(),
    enabled: open && to === 'group'
  }));
  const change = createMutation(() => changePost);
  const create = createMutation(() => savePerson);

  let person = $state<Picked | null>(null);
  let group = $state<PickedGroup | null>(null);
  let failure = $state('');

  $effect.pre(() => {
    if (!open) return;
    person = null;
    group = null;
    failure = '';
  });

  const people = $derived(
    (directory.data?.people ?? []).map((p) => ({
      uuid: p.uuid,
      first_name: p.first_name,
      last_name: p.last_name,
      avatar: p.avatar
    }))
  );
  const busy = $derived(change.isPending || create.isPending);

  /** Where the post is now, to put it back with «Angre». */
  const before = $derived({
    about_contact_uuid: post.about?.uuid ?? null,
    company_uuid: post.group?.uuid ?? null
  });

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    let target: { uuid: string; name: string; kind: 'about_contact_uuid' | 'company_uuid' };
    if (to === 'person') {
      if (!person) {
        failure = t('timeline.move.pickPerson');
        return;
      }
      if ('person' in person) {
        target = {
          uuid: person.person.uuid,
          name: fullName(person.person),
          kind: 'about_contact_uuid'
        };
      } else {
        const name = person.newName;
        try {
          const uuid = await create.mutateAsync({ values: splitName(name) });
          target = { uuid, name, kind: 'about_contact_uuid' };
        } catch (error) {
          failure = t('people.edit.failed', { reason: errorText(error) });
          return;
        }
      }
    } else {
      if (!group || !('group' in group)) {
        failure = t('timeline.move.pickGroup');
        return;
      }
      target = { uuid: group.group.uuid, name: group.group.name, kind: 'company_uuid' };
    }
    const back = before;
    change.mutate(
      { uuid: post.uuid, change: { [target.kind]: target.uuid } },
      {
        onSuccess: () => {
          open = false;
          toast(t('timeline.move.moved', { name: target.name }), {
            tone: 'ok',
            action: {
              label: t('ui.undo'),
              run: () => change.mutate({ uuid: post.uuid, change: back })
            }
          });
        }
      }
    );
  }
</script>

<Sheet
  bind:open
  title={to === 'person' ? t('timeline.move.toPerson') : t('timeline.move.toGroup')}
  description={to === 'person' ? t('timeline.move.personText') : t('timeline.move.groupText')}
>
  <form id={formId} class="form" onsubmit={submit} novalidate>
    {#if to === 'person'}
      <PersonPicker
        label={t('timeline.move.person')}
        {people}
        exclude={post.about ? [post.about.uuid] : []}
        bind:value={person}
      />
    {:else}
      <GroupPicker
        label={t('timeline.move.group')}
        groups={groupList.data?.groups ?? []}
        exclude={post.group ? [post.group.uuid] : []}
        bind:value={group}
      />
    {/if}
    <FormError message={failure} />
  </form>

  {#snippet footer()}
    <Button onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form={formId} loading={busy}>
      {t('timeline.move.submit')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: grid;
    gap: var(--s3);
  }
</style>
