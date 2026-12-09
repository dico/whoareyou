<!--
  A group's own fields in a Sheet: a new group, the same fields for one that exists (from its
  page also «Vis familier»), or only its note («Bursdager: hele klassen …»). The group list and
  the group page use the same sheet. «Ligger under» puts it under another group (or at the top).
  A company, an association or a club shows the org number (with «Slå opp» in
  Brønnøysundregistrene, which fills in the name, industry, address and website), industry,
  address, website, phone and email; other kinds have them behind «+ Org.nr., adresse og
  kontaktinfo», open when one is filled in. The address is looked up on the server and gives
  the group its pin on the map.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Plus from '@lucide/svelte/icons/plus';
  import Search from '@lucide/svelte/icons/search';
  import { GROUP_TYPES, type GroupPatch, type GroupRef } from '#contracts';
  import { ApiError } from '#lib/api/client.ts';
  import { groupDirectoryQuery, lookUpBrreg, saveGroup } from '#lib/api/queries/groups.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import FieldRow from '#lib/ui/FieldRow.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import GroupPicker from './GroupPicker.svelte';
  import { ORGANISATION_TYPES, selfAndBelow, typeLabel, type PickedGroup } from './groups.ts';
  import { errorText, fieldErrors } from './error-text.ts';

  type Group = {
    uuid: string;
    name: string;
    type: string;
    description: string | null;
    notes: string | null;
    /** Whether its page shows «Familier»; only the group page knows (and offers the switch). */
    show_families?: boolean;
    /** The groups above it, from the top: the last is its parent. */
    path?: readonly GroupRef[];
    org_number?: string | null;
    industry?: string | null;
    address?: string | null;
    website?: string | null;
    phone?: string | null;
    email?: string | null;
  };

  let {
    open = $bindable(false),
    mode = 'edit',
    group,
    onsaved
  }: {
    open: boolean;
    /** new: a new group; edit: its fields; note: only the note. */
    mode?: 'new' | 'edit' | 'note';
    group?: Group;
    onsaved?: (uuid: string) => void;
  } = $props();

  const save = createMutation(() => saveGroup);
  const directory = createQuery(() => ({
    ...groupDirectoryQuery(),
    enabled: open && mode !== 'note'
  }));
  const groups = $derived(directory.data?.groups ?? []);

  let name = $state('');
  let type = $state('class');
  let description = $state('');
  let notes = $state('');
  let families = $state(false);
  let parent = $state<PickedGroup | null>(null);
  /** Whether `parent` holds the group's parent yet (it needs the directory, which has its logo). */
  let parentReady = $state(false);
  let org = $state({
    org_number: '',
    industry: '',
    address: '',
    website: '',
    phone: '',
    email: ''
  });
  let more = $state(false);
  let errors = $state<Record<string, string>>({});
  let failure = $state('');
  let looking = $state(false);
  let found = $state('');

  const fresh = $derived(mode === 'new');

  // Fill the form each time the sheet opens, from the group as it is now.
  $effect(() => {
    if (!open) return;
    name = fresh ? '' : (group?.name ?? '');
    type = fresh ? 'class' : (group?.type ?? 'other');
    description = fresh ? '' : (group?.description ?? '');
    notes = group?.notes ?? '';
    families = group?.show_families ?? false;
    // Built apart and then set: reading `org` here would run this again on every keystroke
    const filled = {
      org_number: fresh ? '' : (group?.org_number ?? ''),
      industry: fresh ? '' : (group?.industry ?? ''),
      address: fresh ? '' : (group?.address ?? ''),
      website: fresh ? '' : (group?.website ?? ''),
      phone: fresh ? '' : (group?.phone ?? ''),
      email: fresh ? '' : (group?.email ?? '')
    };
    org = filled;
    more = Object.values(filled).some(Boolean);
    parentReady = false;
    errors = {};
    failure = '';
    found = '';
  });

  // The parent as a picked group, once the directory is there (it has the logo and path).
  const parentRef = $derived(fresh ? undefined : group?.path?.at(-1));
  $effect(() => {
    if (!open || parentReady) return;
    const ref = parentRef;
    if (!ref) {
      parent = null;
      parentReady = true;
      return;
    }
    const known = groups.find((g) => g.uuid === ref.uuid);
    if (!known) return;
    parent = { group: known };
    parentReady = true;
  });

  const types = $derived(
    // A type v1 made that v2 has no word for is kept as it is.
    [...GROUP_TYPES, ...(GROUP_TYPES.includes(type as never) ? [] : [type])].map((value) => ({
      value,
      label: typeLabel(value)
    }))
  );

  /** Never under itself or one of its own subgroups (the server says no as well). */
  const notUnder = $derived(group && !fresh ? selfAndBelow(groups, group.uuid) : []);
  const showOrg = $derived(more || ORGANISATION_TYPES.includes(type));

  const title = $derived(
    fresh
      ? t('groups.sheet.new')
      : mode === 'note'
        ? t('groups.sheet.note', { name: group?.name ?? '' })
        : t('groups.sheet.edit', { name: group?.name ?? '' })
  );

  /** A web address without https:// gets it, as in v1. */
  const withScheme = (url: string) => (url && !/^https?:\/\//i.test(url) ? `https://${url}` : url);

  function values(): GroupPatch {
    if (mode === 'note') return { notes: notes || null };
    const chosen = parent && 'group' in parent ? parent.group.uuid : null;
    const before = parentRef?.uuid ?? null;
    return {
      name,
      ...(GROUP_TYPES.includes(type as never) ? { type: type as GroupPatch['type'] } : {}),
      description: description || null,
      ...(parentReady && chosen !== before ? { parent_uuid: chosen } : {}),
      ...(showOrg
        ? {
            org_number: org.org_number.replace(/\s/g, '') || null,
            industry: org.industry || null,
            website: withScheme(org.website.trim()) || null,
            phone: org.phone || null,
            email: org.email || null,
            // Sent only when changed: a new address is looked up on the map
            ...(org.address.trim() !== (group?.address ?? '') || fresh
              ? { address: org.address || null }
              : {})
          }
        : {}),
      // Only when changed: untouched, it keeps following the kind of group
      ...(mode === 'edit' && group?.show_families !== undefined && families !== group.show_families
        ? { show_families: families }
        : {})
    };
  }

  async function brreg() {
    const nr = org.org_number.replace(/\s/g, '');
    errors = { ...errors, org_number: '' };
    found = '';
    if (!/^\d{9}$/.test(nr)) {
      errors = { ...errors, org_number: t('groups.form.brregInvalid') };
      return;
    }
    looking = true;
    try {
      const company = await lookUpBrreg(nr);
      // The register's name («FOSEN IKT AS») only when the group has none yet
      name = name.trim() || company.name;
      org = {
        ...org,
        org_number: company.org_number || nr,
        industry: company.industry ?? org.industry,
        address: company.address || org.address,
        website: company.website ?? org.website
      };
      found = t('groups.form.brregFound', { name: company.name });
    } catch (error) {
      errors = {
        ...errors,
        org_number:
          error instanceof ApiError && error.status === 404
            ? t('groups.form.brregNotFound', { nr })
            : t('groups.form.brregFailed')
      };
    } finally {
      looking = false;
    }
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    errors = {};
    failure = '';
    if (mode !== 'note' && !name.trim()) {
      errors = { name: t('groups.sheet.nameMissing') };
      return;
    }
    save.mutate(
      { uuid: fresh ? undefined : group?.uuid, values: values() },
      {
        onSuccess: (uuid) => {
          open = false;
          toast(t('groups.sheet.saved'), { tone: 'ok' });
          onsaved?.(uuid);
        },
        onError: (error) => {
          if (error instanceof ApiError && error.fields) errors = fieldErrors(error);
          else failure = t('people.edit.failed', { reason: errorText(error) });
        }
      }
    );
  }
</script>

<Sheet bind:open {title}>
  <form id="group-form" class="form" onsubmit={submit} novalidate>
    <FormError message={failure} />
    {#if mode === 'note'}
      <Textarea
        label={t('groups.page.note')}
        hideLabel
        rows={6}
        placeholder={t('groups.page.noteEmpty')}
        bind:value={notes}
        error={errors.notes}
      />
    {:else}
      <Input label={t('groups.sheet.name')} bind:value={name} error={errors.name} required />
      <Select label={t('groups.sheet.type')} bind:value={type} options={types} />
      <Textarea
        label={t('groups.sheet.description')}
        optional
        bind:value={description}
        error={errors.description}
      />
      <GroupPicker
        label={t('groups.form.parent')}
        hint={t('groups.form.parentHint')}
        {groups}
        exclude={notUnder}
        bind:value={parent}
        error={errors.parent_uuid}
      />
      {#if showOrg}
        <div class="org">
          <div class="lookup">
            <Input
              label={t('groups.info.orgNumber')}
              optional
              inputmode="numeric"
              autocomplete="off"
              bind:value={org.org_number}
              error={errors.org_number || undefined}
              hint={found || undefined}
            />
            <Button
              icon={Search}
              loading={looking}
              disabled={!org.org_number.trim()}
              title={t('groups.form.brregLabel', { nr: org.org_number })}
              onclick={brreg}
            >
              {t('groups.form.brreg')}
            </Button>
          </div>
          <Input
            label={t('groups.info.industry')}
            optional
            bind:value={org.industry}
            error={errors.industry}
          />
          <Input
            label={t('groups.info.address')}
            optional
            hint={t('groups.form.addressHint')}
            autocomplete="street-address"
            bind:value={org.address}
            error={errors.address}
          />
          <Input
            label={t('groups.info.website')}
            optional
            type="url"
            inputmode="url"
            bind:value={org.website}
            error={errors.website}
          />
          <FieldRow>
            <Input
              label={t('groups.info.phone')}
              optional
              type="tel"
              bind:value={org.phone}
              error={errors.phone}
            />
            <Input
              label={t('groups.info.email')}
              optional
              type="email"
              bind:value={org.email}
              error={errors.email}
            />
          </FieldRow>
        </div>
      {:else}
        <button type="button" class="more" onclick={() => (more = true)}>
          <Plus />{t('groups.form.more')}
        </button>
      {/if}
      {#if mode === 'edit' && group?.show_families !== undefined}
        <Toggle
          label={t('groups.sheet.showFamilies')}
          hint={t('groups.sheet.showFamiliesHint')}
          bind:checked={families}
        />
      {/if}
    {/if}
  </form>
  {#snippet footer()}
    <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
    <Button variant="primary" type="submit" form="group-form" loading={save.isPending}>
      {fresh ? t('groups.sheet.create') : t('groups.sheet.save')}
    </Button>
  {/snippet}
</Sheet>

<style>
  .form,
  .org {
    display: grid;
    gap: var(--s4);
  }

  /* Org.nr. and «Slå opp» on one line, the button level with the field */
  .lookup {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: var(--s2);
  }

  .lookup > :global(:last-child) {
    margin-top: calc(var(--t-sm) * 1.5 + var(--s2));
  }

  .more {
    display: inline-flex;
    align-items: center;
    justify-self: start;
    gap: var(--s1);
    min-height: var(--control-h-sm);
    padding: 0 var(--s3);
    border: var(--hairline) dashed var(--border-strong);
    border-radius: var(--radius-full);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .more:hover {
    border-color: var(--primary);
    background: var(--surface-2);
    color: var(--text);
  }

  .more :global(svg) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }
</style>
