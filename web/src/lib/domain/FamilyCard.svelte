<!--
  A child in a group with their parents: the child, then the parents you actually talk to,
  each with their role if they have one («Klassekontakt»), and «Legg til forelder» while there
  are fewer than two. Your own family is marked. A name opens the quick view (PersonPeek),
  marked while it is open; ⌘/Ctrl-click opens the person's page. On a phone the child and the parents sit side
  by side, so a class of 22 fits on a few screens.
  Design: _design/a-oversikt/07-gruppe.html ".fam".
-->
<script lang="ts">
  import Plus from '@lucide/svelte/icons/plus';
  import type { GroupPerson } from '#contracts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Avatar from '#lib/ui/Avatar.svelte';
  import Card from '#lib/ui/Card.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import { childLine, type FamilyCardView } from './groups.ts';
  import { peeking, peekLink } from './peek.svelte.ts';
  import { fullName } from './people.ts';

  let {
    card,
    hrefFor,
    onaddparent
  }: {
    card: FamilyCardView;
    hrefFor: (uuid: string) => string;
    /** Shows «Legg til forelder» while the child has fewer than two parents. */
    onaddparent?: (child: GroupPerson) => void;
  } = $props();

  const child = $derived(card.child);
  const line = $derived(childLine(child));
  const nameOf = (p: GroupPerson) => (p.is_self ? t('groups.page.you') : fullName(p));
</script>

<Card pad tone={card.mine ? 'highlight' : 'default'}>
  <div class="fam" data-family={child.uuid}>
    <!-- eslint-disable svelte/no-navigation-without-resolve -- hrefFor resolves the path -->
    <a
      class="kid"
      class:peeked={peeking(child.uuid)}
      href={hrefFor(child.uuid)}
      onclick={peekLink(child.uuid)}
    >
      <Avatar name={fullName(child)} src={mediaUrl(child.avatar)} />
      <span class="kid-text">
        <b>{nameOf(child)}</b>
        {#if line}<span class="small">{line}</span>{/if}
      </span>
    </a>
    <div class="parents">
      {#each card.parents as parent (parent.uuid)}
        <a
          class="parent"
          class:peeked={peeking(parent.uuid)}
          href={hrefFor(parent.uuid)}
          onclick={peekLink(parent.uuid)}
        >
          <Avatar name={fullName(parent)} src={mediaUrl(parent.avatar)} size="xs" />
          <span class="pname">{nameOf(parent)}</span>
          {#if parent.member?.title}<span class="role"><Tag>{parent.member.title}</Tag></span>{/if}
        </a>
      {/each}
      <!-- eslint-enable svelte/no-navigation-without-resolve -->
      {#if onaddparent && card.parents.length < 2}
        <button type="button" class="parent add" onclick={() => onaddparent(child)}>
          <span class="plus"><Plus /></span>
          {t('groups.page.addParent')}
        </button>
      {/if}
    </div>
  </div>
</Card>

<style>
  .fam {
    display: flex;
    flex-direction: column;
    gap: var(--s3);
  }

  .kid {
    display: flex;
    align-items: center;
    gap: var(--s3);
    min-width: 0;
  }

  .kid-text {
    display: grid;
    min-width: 0;
  }

  .kid b {
    overflow: hidden;
    font-weight: 600;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .kid:hover b {
    color: var(--primary);
  }

  .small {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .parents {
    display: flex;
    flex-direction: column;
    gap: var(--s1);
    padding-top: var(--s3);
    border-top: var(--hairline) solid var(--border);
  }

  .parent {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
    min-height: var(--control-h-sm);
    font-size: var(--t-sm);
    text-align: left;
  }

  .parent:hover {
    color: var(--primary);
  }

  /* The one shown in the quick view: a tint a little wider than the name, without moving it */
  .peeked {
    border-radius: var(--radius-md);
    background: var(--primary-subtle);
    outline: var(--s1) solid var(--primary-subtle);
  }

  .pname {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .role {
    margin-left: auto;
  }

  .add {
    color: var(--text-3);
  }

  .plus {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: var(--icon-lg);
    height: var(--icon-lg);
    border: var(--hairline) dashed var(--border-strong);
    border-radius: var(--radius-full);
  }

  .plus :global(svg) {
    width: var(--s3);
    height: var(--s3);
  }

  @media (width <= 767px) {
    .fam {
      flex-direction: row;
      align-items: center;
      margin: calc(-1 * var(--s1)) 0;
    }

    .kid {
      flex: 0 0 42%;
    }

    .kid b {
      font-size: var(--t-sm);
    }

    .parents {
      flex: 1;
      gap: 0;
      min-width: 0;
      padding: 0 0 0 var(--s3);
      border-top: 0;
      border-left: var(--hairline) solid var(--border);
    }

    .role {
      display: none;
    }
  }
</style>
