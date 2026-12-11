<!--
  Kontaktinfo in «Om»: each way to reach the person, which opens (call, mail, the profile)
  or is copied with one press, and a field to add one quickly: paste or type an e-mail
  address, a phone number or a link, the type is guessed (lib/domain/contact-info.ts), and
  Enter saves. A wrong guess is changed before saving, or afterwards from the item's menu.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import AtSign from '@lucide/svelte/icons/at-sign';
  import ChevronDown from '@lucide/svelte/icons/chevron-down';
  import Copy from '@lucide/svelte/icons/copy';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import Globe from '@lucide/svelte/icons/globe';
  import Mail from '@lucide/svelte/icons/mail';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Phone from '@lucide/svelte/icons/phone';
  import Plus from '@lucide/svelte/icons/plus';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import type { Component } from 'svelte';
  import type { ContactField, ContactFieldType } from '#contracts';
  import { fieldTypesQuery, removeField, saveField } from '#lib/api/queries/contacts.ts';
  import { hasMessage, t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { copyText } from '#lib/ui/clipboard.ts';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import { detectFieldType, fieldHref, fieldText, fieldValue } from './contact-info.ts';
  import { errorText } from './error-text.ts';

  let {
    uuid,
    fields,
    onedit
  }: {
    /** The person. */
    uuid: string;
    fields: readonly ContactField[];
    /** Opens the field in ContactFieldSheet (value, label, remove). */
    onedit: (field: ContactField) => void;
  } = $props();

  const types = createQuery(() => fieldTypesQuery());
  const save = createMutation(() => saveField);
  const remove = createMutation(() => removeField);

  /** «Slett» in the ⋯ menu: asked first, as in the field's sheet. */
  async function drop(field: ContactField) {
    const ok = await confirmDialog({
      title: t('people.edit.removeField', { value: fieldText(field) }),
      confirmLabel: t('people.info.remove'),
      danger: true
    });
    if (!ok) return;
    remove.mutate(
      { uuid, fieldId: field.id },
      {
        onSuccess: () =>
          toast(t('people.info.removed', { value: fieldText(field) }), { tone: 'ok' })
      }
    );
  }
  const typeList: ContactFieldType[] = $derived(types.data?.types ?? []);

  function typeName(name: string): string {
    const key = `fieldTypes.${name}`;
    return hasMessage(key) ? t(key) : name;
  }

  function iconOf(type: string): Component {
    if (type === 'phone') return Phone;
    if (type === 'email') return Mail;
    if (type === 'website') return Globe;
    return AtSign;
  }

  async function copy(field: ContactField) {
    const ok = await copyText(field.value);
    toast(ok ? t('people.info.copied', { value: fieldText(field) }) : t('people.info.copyFailed'), {
      tone: ok ? 'ok' : 'bad'
    });
  }

  function retype(field: ContactField, type: ContactFieldType) {
    if (type.name === field.type) return;
    save.mutate(
      { uuid, fieldId: field.id, values: { field_type_id: type.id } },
      {
        onError: (error) =>
          toast(t('people.edit.failed', { reason: errorText(error) }), { tone: 'bad' })
      }
    );
  }

  function menuFor(field: ContactField): MenuItem[] {
    const href = fieldHref(field);
    return [
      ...(href ? [{ label: t('people.info.open'), icon: ExternalLink, href }] : []),
      { label: t('people.info.copy'), icon: Copy, onselect: () => void copy(field) },
      { separator: true },
      { heading: t('people.edit.fieldType') },
      ...typeList.map((ty) => ({
        label: typeName(ty.name),
        selected: ty.name === field.type,
        onselect: () => retype(field, ty)
      })),
      { separator: true },
      { label: t('people.info.edit'), icon: Pencil, onselect: () => onedit(field) },
      {
        label: t('people.info.remove'),
        icon: Trash2,
        danger: true,
        onselect: () => void drop(field)
      }
    ];
  }

  // The quick field hides behind «+ Legg til» until it is wanted, as in v1.
  let adding = $state(false);
  let input = $state<HTMLInputElement>();
  $effect(() => {
    if (adding) input?.focus();
  });

  // The quick field: the type follows the text until someone picks one.
  let text = $state('');
  let picked = $state<string | null>(null);
  let failure = $state('');
  const guessed = $derived(detectFieldType(text));
  const kind = $derived(picked ?? guessed);
  const kindType = $derived(typeList.find((ty) => ty.name === kind));

  const kindMenu: MenuItem[] = $derived(
    typeList.map((ty) => ({
      label: typeName(ty.name),
      selected: ty.name === kind,
      onselect: () => (picked = ty.name)
    }))
  );

  function add() {
    failure = '';
    if (!text.trim()) return;
    if (!kindType) {
      failure = t('people.info.pickType');
      return;
    }
    save.mutate(
      {
        uuid,
        values: { field_type_id: kindType.id, value: fieldValue(kindType.name, text) }
      },
      {
        onSuccess: () => {
          text = '';
          picked = null;
          adding = false;
        },
        onError: (error) => (failure = t('people.edit.failed', { reason: errorText(error) }))
      }
    );
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      add();
    } else if (event.key === 'Escape') {
      close();
    }
  }

  function close() {
    text = '';
    picked = null;
    failure = '';
    adding = false;
  }

  // Leaving an empty field folds it away again; typed text stays until saved or Esc.
  function onfocusout(event: FocusEvent) {
    const next = event.relatedTarget as Node | null;
    if (!text.trim() && !(next && (event.currentTarget as Node).contains(next))) adding = false;
  }
</script>

<div class="info">
  {#if fields.length}
    <ul class="items" aria-label={t('people.info.title')}>
      {#each fields as field (field.id)}
        {@const Icon = iconOf(field.type)}
        {@const href = fieldHref(field)}
        {@const external = href?.startsWith('http')}
        <li>
          <Icon />
          <div class="what">
            {#if href}
              <!-- eslint-disable svelte/no-navigation-without-resolve -- tel:, mailto: or another site -->
              <a
                {href}
                target={external ? '_blank' : undefined}
                rel={external ? 'noopener noreferrer' : undefined}
              >
                {fieldText(field)}
              </a>
              <!-- eslint-enable svelte/no-navigation-without-resolve -->
            {:else}
              <span>{fieldText(field)}</span>
            {/if}
            <span class="type">{field.label || typeName(field.type)}</span>
          </div>
          <IconButton
            icon={Copy}
            size="sm"
            label={t('people.info.copyValue', { value: fieldText(field) })}
            onclick={() => void copy(field)}
          />
          <Menu label={t('people.info.more', { value: fieldText(field) })} items={menuFor(field)}>
            {#snippet trigger(props)}
              <IconButton
                icon={Ellipsis}
                size="sm"
                label={t('people.info.more', { value: fieldText(field) })}
                {...props}
              />
            {/snippet}
          </Menu>
        </li>
      {/each}
    </ul>
  {/if}
  {#if !adding}
    <div class="add">
      <Button size="sm" variant="ghost" icon={Plus} onclick={() => (adding = true)}>
        {t('people.info.add')}
      </Button>
    </div>
  {:else}
    <div class="quick" {onfocusout}>
      <Input
        bind:element={input}
        label={t('people.info.add')}
        hideLabel
        icon={Plus}
        placeholder={t('people.info.placeholder')}
        bind:value={text}
        error={failure || undefined}
        autocomplete="off"
        spellcheck="false"
        enterkeyhint="done"
        oninput={() => {
          failure = '';
          if (!text.trim()) picked = null;
        }}
        {onkeydown}
      >
        {#snippet end()}
          {#if text.trim()}
            <Menu label={t('people.edit.fieldType')} items={kindMenu}>
              {#snippet trigger(props)}
                <Chip
                  label={kindType ? typeName(kindType.name) : t('people.info.type')}
                  iconEnd={ChevronDown}
                  active={picked !== null}
                  {...props}
                />
              {/snippet}
            </Menu>
          {/if}
        {/snippet}
      </Input>
    </div>
  {/if}
</div>

<style>
  .info {
    display: grid;
    gap: var(--s2);
  }

  /* The ghost button's padding would push «+ Legg til» off the column's left edge. */
  .add {
    margin-left: calc(-1 * var(--s2));
  }

  .items {
    display: grid;
    gap: var(--s1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    gap: var(--s2);
    min-width: 0;
  }

  li > :global(.lucide) {
    flex-shrink: 0;
    width: var(--icon-sm);
    height: var(--icon-sm);
    color: var(--text-3);
  }

  .what {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    line-height: 1.3;
  }

  .what a,
  .what span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .what a {
    color: var(--primary);
    font-weight: 500;
  }

  .type {
    color: var(--text-3);
    font-size: var(--t-xs);
  }
</style>
