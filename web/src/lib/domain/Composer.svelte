<!--
  Writing a post: text where «@» suggests people to mention (close people first), photos
  (PhotoInput), a place, and «Bare for meg». Opened from Hjem, the + sheet and a person's
  page (then the post is about that person). Mentions are saved as v1's @[uuid:Name], so v1
  shows them too.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import MapPin from '@lucide/svelte/icons/map-pin';
  import type { DirectoryPerson } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { sharePost, type NewPost } from '#lib/api/queries/posts.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import PhotoInput from '#lib/ui/PhotoInput.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { contextText, fullName } from './people.ts';
  import { mentionAt, mentionsIn, suggestPeople, toMarkup, type Mention } from './posts.ts';

  let {
    open = $bindable(false),
    about,
    photosFirst = false
  }: {
    open: boolean;
    /** The person the post is about (opened from their page). */
    about?: { uuid: string; first_name: string; last_name: string | null };
    /** Opened to upload photos: the photos come first. */
    photosFirst?: boolean;
  } = $props();

  const share = createMutation(() => sharePost);
  const directory = createQuery(() => ({ ...directoryQuery(), enabled: open }));
  const people: DirectoryPerson[] = $derived(directory.data?.people ?? []);

  let text = $state('');
  let mentions = $state<Mention[]>([]);
  let files = $state<File[]>([]);
  let place = $state('');
  let privateOnly = $state(false);
  let aboutKept = $state(true);
  let failure = $state('');
  let typing = $state<{ start: number; query: string } | null>(null);
  let active = $state(0);
  let area: HTMLTextAreaElement | null = null;

  // A fresh form each time the sheet opens
  $effect(() => {
    if (!open) return;
    text = '';
    mentions = [];
    files = [];
    place = '';
    privateOnly = false;
    aboutKept = true;
    failure = '';
    typing = null;
  });

  const suggestions = $derived(
    typing
      ? suggestPeople(
          people.filter((p) => p.uuid !== about?.uuid),
          typing.query
        )
      : []
  );
  const tagged = $derived(mentionsIn(text, mentions));

  /** The name written after @: the first name, unless someone else has it too. */
  function mentionName(person: DirectoryPerson): string {
    const same = people.filter((p) => p.first_name === person.first_name).length;
    return same > 1 ? fullName(person) : person.first_name;
  }

  function track(event: Event) {
    area = event.currentTarget as HTMLTextAreaElement;
    typing = mentionAt(area.value, area.selectionStart);
    active = 0;
  }

  function pick(person: DirectoryPerson) {
    if (!typing || !area) return;
    const name = mentionName(person);
    const caret = area.selectionStart;
    text = `${text.slice(0, typing.start)}@${name} ${text.slice(caret)}`;
    if (!mentions.some((m) => m.uuid === person.uuid)) {
      mentions = [...mentions, { uuid: person.uuid, name }];
    }
    const at = typing.start + name.length + 2;
    typing = null;
    const element = area;
    requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(at, at);
    });
  }

  function keys(event: KeyboardEvent) {
    if (!suggestions.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      active = (active + step + suggestions.length) % suggestions.length;
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      const person = suggestions[active];
      if (!person) return;
      event.preventDefault();
      pick(person);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      typing = null;
    }
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    const body = toMarkup(text, tagged).trim();
    if (!body && !files.length) {
      failure = t('timeline.composer.empty');
      return;
    }
    const post: NewPost = {
      body,
      contact_uuids: tagged.map((m) => m.uuid).filter((uuid) => uuid !== about?.uuid),
      place: place.trim() || null,
      visibility: privateOnly ? 'private' : 'shared'
    };
    if (about && aboutKept) post.about_contact_uuid = about.uuid;
    share.mutate(
      { post, files },
      {
        onSuccess: ({ photosError }) => {
          open = false;
          if (photosError) {
            toast(t('timeline.composer.photosFailed', { message: photosError }), { tone: 'bad' });
          } else {
            toast(t('timeline.composer.shared'), { tone: 'ok' });
          }
        },
        onError: (error) => (failure = t('timeline.composer.failed', { message: error.message }))
      }
    );
  }
</script>

<Sheet
  bind:open
  title={about && aboutKept
    ? t('timeline.composer.titleAbout', { name: about.first_name })
    : t('timeline.composer.title')}
>
  <form id="composer" class="form" class:photos-first={photosFirst} onsubmit={submit} novalidate>
    <FormError message={failure} />
    <div class="write">
      <Textarea
        label={t('timeline.composer.text')}
        hint={t('timeline.composer.textHint')}
        bind:value={text}
        rows={4}
        autofocus={!photosFirst}
        oninput={track}
        onclick={track}
        onkeydown={keys}
        onblur={() => (typing = null)}
      />
      {#if suggestions.length}
        <ul class="suggestions" aria-label={t('timeline.composer.suggestions')}>
          {#each suggestions as person, i (person.uuid)}
            <li>
              <button
                type="button"
                class="suggestion"
                class:active={i === active}
                onmousedown={(event) => event.preventDefault()}
                onclick={() => pick(person)}
              >
                <Avatar name={fullName(person)} src={mediaUrl(person.avatar)} size="sm" />
                <span class="who">
                  <span class="name">{fullName(person)}</span>
                  {#if person.context}<span class="sub">{contextText(person.context)}</span>{/if}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
      {#if (about && aboutKept) || tagged.length}
        <div class="chips" aria-label={t('timeline.composer.mentioned')} role="group">
          {#if about && aboutKept}
            <Chip
              label={t('timeline.composer.about', { name: about.first_name })}
              avatar={{ name: fullName(about) }}
              onremove={() => (aboutKept = false)}
            />
          {/if}
          {#each tagged as mention (mention.uuid)}
            <Chip
              label={mention.name}
              avatar={{ name: mention.name }}
              onremove={() => (mentions = mentions.filter((m) => m.uuid !== mention.uuid))}
            />
          {/each}
        </div>
      {/if}
    </div>
    <div class="photos">
      <PhotoInput label={t('timeline.composer.photos')} bind:files />
    </div>
    <Input
      label={t('timeline.composer.place')}
      placeholder={t('timeline.composer.placeHint')}
      bind:value={place}
      icon={MapPin}
      optional
      maxlength={200}
      autocomplete="off"
    />
    <Toggle
      label={t('timeline.composer.private')}
      hint={t('timeline.composer.privateHint')}
      bind:checked={privateOnly}
    />
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="composer" loading={share.isPending}>
      {t('timeline.composer.share')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form {
    display: flex;
    flex-direction: column;
    gap: var(--s4);
  }

  .photos-first .photos {
    order: -1;
  }

  .write {
    display: grid;
    gap: var(--s2);
  }

  .suggestions {
    display: grid;
    overflow: hidden;
    margin: 0;
    padding: 0;
    list-style: none;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
  }

  .suggestion {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    min-height: var(--tap);
    padding: var(--s1) var(--s3);
    text-align: left;
  }

  .suggestion:hover,
  .suggestion.active {
    background: var(--surface-hover);
  }

  .who {
    display: grid;
    min-width: 0;
  }

  .name {
    font-weight: 550;
  }

  .sub {
    overflow: hidden;
    color: var(--text-3);
    font-size: var(--t-sm);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }
</style>
