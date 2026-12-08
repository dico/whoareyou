<!--
  «Flytt til en person» and «Flytt til en gruppe» for a post (v1's «Flytt innlegg»): pick
  the person (or a new one by name) or the group, and «Flytt». The post then shows on their
  page instead of where it was; «Angre» in the receipt puts it back. Opened from the card's
  ⋯ through PostSheets.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Users from '@lucide/svelte/icons/users';
  import X from '@lucide/svelte/icons/x';
  import type { DirectoryGroup, TimelinePost } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { directoryQuery, savePerson } from '#lib/api/queries/contacts.ts';
  import { changePost } from '#lib/api/queries/posts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Combobox from '#lib/ui/Combobox.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import IconTile from '#lib/ui/IconTile.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { groupIcon, typeLabel } from './groups.ts';
  import { fold, fullName, type Picked } from './people.ts';
  import PersonPicker from './PersonPicker.svelte';
  import type { MoveTo } from './post-sheets.svelte.ts';
  import { splitName } from './relations.ts';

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
  const directory = createQuery(() => ({ ...directoryQuery(), enabled: open }));
  const change = createMutation(() => changePost);
  const create = createMutation(() => savePerson);

  let person = $state<Picked | null>(null);
  let group = $state<DirectoryGroup | null>(null);
  let groupQuery = $state('');
  let failure = $state('');

  $effect.pre(() => {
    if (!open) return;
    person = null;
    group = null;
    groupQuery = '';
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
  const groups = $derived.by(() => {
    const q = fold(groupQuery.trim());
    if (!q) return [];
    return (directory.data?.groups ?? [])
      .filter((g) => g.uuid !== post.group?.uuid && fold(g.name).includes(q))
      .slice(0, 8);
  });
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
          failure = error instanceof Error ? error.message : String(error);
          return;
        }
      }
    } else {
      if (!group) {
        failure = t('timeline.move.pickGroup');
        return;
      }
      target = { uuid: group.uuid, name: group.name, kind: 'company_uuid' };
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
    {:else if group}
      <div class="picked">
        <IconTile icon={groupIcon(group.type)} src={mediaUrl(group.logo)} size="sm" />
        <span class="name">{group.name}</span>
        <IconButton icon={X} size="sm" label={t('ui.clear')} onclick={() => (group = null)} />
      </div>
    {:else}
      <Combobox
        label={t('timeline.move.group')}
        icon={Users}
        bind:query={groupQuery}
        items={groups}
        key={(g: DirectoryGroup) => g.uuid}
        text={(g: DirectoryGroup) => g.name}
        onselect={(g: DirectoryGroup) => (group = g)}
      >
        {#snippet item(g: DirectoryGroup)}
          <span class="option">
            <IconTile icon={groupIcon(g.type)} src={mediaUrl(g.logo)} size="sm" />
            <span class="text">
              <span class="name">{g.name}</span>
              <span class="sub">{typeLabel(g.type)}</span>
            </span>
          </span>
        {/snippet}
      </Combobox>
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

  .picked,
  .option {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-width: 0;
  }

  .picked {
    min-height: var(--control-h);
    padding: var(--s1) var(--s1) var(--s1) var(--s3);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
  }

  .text {
    display: grid;
    min-width: 0;
  }

  .name {
    overflow: hidden;
    font-weight: 550;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .picked .name {
    flex: 1;
  }

  .sub {
    color: var(--text-3);
    font-size: var(--t-sm);
  }
</style>
