<!--
  A screen for Infoskjerm, new or changed: its name, whose posts it shows, and how (the same
  choices as v1's form), and where it may be shown from (addresses, or else countries; empty:
  anywhere). A new screen then shows its link, to copy or open on the TV.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Copy from '@lucide/svelte/icons/copy';
  import ExternalLink from '@lucide/svelte/icons/external-link';
  import type {
    SignageImageFit,
    SignageLayout,
    SignageMode,
    SignageMultiImage,
    SignageScreen,
    SignageVisibility
  } from '#contracts';
  import Plus from '@lucide/svelte/icons/plus';
  import { ApiError } from '#lib/api/client.ts';
  import { mediaUrl } from '#lib/api/media.ts';
  import { directoryQuery } from '#lib/api/queries/contacts.ts';
  import { saveScreen } from '#lib/api/queries/signage.ts';
  import { intlLocale, t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import Combobox from '#lib/ui/Combobox.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Select from '#lib/ui/Select.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import PersonPicker from './PersonPicker.svelte';
  import { fullName, type Picked } from './people.ts';
  import { INTERVALS, PERIODS, periodLabel, screenLink } from './signage.ts';
  import {
    addToList,
    countryName,
    type Country,
    matchCountries,
    networkOf,
    splitList
  } from './system.ts';
  import { errorText, fieldErrors } from './error-text.ts';

  let {
    open = $bindable(false),
    screen = null,
    clientIp = '',
    geoReady = true,
    onopen
  }: {
    open: boolean;
    /** Missing: a new screen. */
    screen?: SignageScreen | null;
    /** The address this browser comes from, to add to the address list. */
    clientIp?: string;
    /** Whether the server has its country database (without it a country list lets only the local network in). */
    geoReady?: boolean;
    /** Opens the screen in a new window, by its token. */
    onopen: (token: string) => void;
  } = $props();

  const directory = createQuery(() => ({ ...directoryQuery(), enabled: open }));
  const save = createMutation(() => saveScreen);

  let name = $state('');
  let people = $state<string[]>([]);
  let addPerson = $state<Picked | null>(null);
  let mode = $state<SignageMode>('slideshow');
  /** 0 for all time (a select has no null). */
  let days = $state(0);
  let interval = $state(15);
  let visibility = $state<SignageVisibility>('shared');
  let layout = $state<SignageLayout>('horizontal');
  let maxPosts = $state(3);
  let multi = $state<SignageMultiImage>('rotate');
  let fit = $state<SignageImageFit>('contain');
  let showNames = $state(true);
  let showBody = $state(false);
  let showDate = $state(true);
  let showReactions = $state(false);
  let showComments = $state(false);
  let shuffle = $state(false);
  let ips = $state('');
  let countries = $state<string[]>([]);
  let countryQuery = $state('');
  let created = $state<SignageScreen | null>(null);
  let errors = $state<Record<string, string>>({});
  let failure = $state('');

  $effect.pre(() => {
    if (open) untrack(reset);
    else created = null;
  });

  // The defaults are v1's
  function reset() {
    const s = screen;
    name = s?.name ?? '';
    people = s ? [...s.contact_uuids] : [];
    mode = s?.display_mode ?? 'slideshow';
    days = s?.days_back ?? 0;
    interval = s?.slide_interval ?? 15;
    visibility = s?.visibility_filter ?? 'shared';
    layout = s?.feed_layout ?? 'horizontal';
    maxPosts = s?.max_posts ?? 3;
    multi = s?.multi_image ?? 'rotate';
    fit = s?.image_fit ?? 'contain';
    showNames = s?.show_contact_name ?? true;
    showBody = s?.show_body ?? false;
    showDate = s?.show_date ?? true;
    showReactions = s?.show_reactions ?? false;
    showComments = s?.show_comments ?? false;
    shuffle = s?.shuffle ?? false;
    ips = s?.allowed_ips ?? '';
    countries = splitList(s?.allowed_countries ?? '');
    countryQuery = '';
    created = null;
    errors = {};
    failure = '';
  }

  const known = $derived(new Map((directory.data?.people ?? []).map((p) => [p.uuid, p])));
  // A person who is gone (deleted) is left out, as the server would refuse them
  const chosen = $derived(people.flatMap((uuid) => known.get(uuid) ?? []));

  $effect(() => {
    if (!addPerson) return;
    const picked = addPerson;
    addPerson = null;
    if (!('person' in picked)) return;
    const uuid = picked.person.uuid;
    if (!people.includes(uuid)) people = [...people, uuid];
    if (errors.people) errors = { ...errors, people: '' };
  });

  const modes = $derived([
    { value: 'slideshow' as const, label: t('signage.mode_slideshow') },
    { value: 'feed' as const, label: t('signage.mode_feed') }
  ]);
  const periods = $derived(PERIODS.map((d) => ({ value: d ?? 0, label: periodLabel(d) })));
  const intervals = $derived(
    INTERVALS.map((n) => ({ value: n, label: t('signage.seconds', { n }) }))
  );
  const visibilities = $derived([
    { value: 'shared' as const, label: t('signage.visibilityShared') },
    { value: 'shared_family' as const, label: t('signage.visibilityFamily') }
  ]);
  const layouts = $derived([
    { value: 'horizontal' as const, label: t('signage.layoutHorizontal') },
    { value: 'vertical' as const, label: t('signage.layoutVertical') }
  ]);
  const counts = [1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: String(n) }));
  const multis = $derived([
    { value: 'rotate' as const, label: t('signage.multiRotate') },
    { value: 'collage' as const, label: t('signage.multiCollage') },
    { value: 'first' as const, label: t('signage.multiFirst') }
  ]);
  const fits = $derived([
    { value: 'contain' as const, label: t('signage.fitContain') },
    { value: 'cover' as const, label: t('signage.fitCover') }
  ]);

  const link = $derived(created?.token ? screenLink(location.origin, created.token) : '');

  const locale = $derived(intlLocale());
  const net = $derived(networkOf(clientIp));
  const countryChips = $derived(
    countries.map((code) => ({ key: code, label: countryName(code, locale) }))
  );
  const countryMatches = $derived(matchCountries(countryQuery, countries, locale));
  /** The address list decides alone (as the system's whitelists). */
  const countriesIgnored = $derived(countries.length > 0 && splitList(ips).length > 0);

  function pickCountry(code: string) {
    countries = [...countries, code];
    countryQuery = '';
    if (errors.allowed_countries) errors = { ...errors, allowed_countries: '' };
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    failure = '';
    const ids = directory.data ? chosen.map((p) => p.uuid) : people;
    errors = {
      ...(name.trim() ? {} : { name: t('signage.needName') }),
      ...(ids.length ? {} : { people: t('signage.needPeople') })
    };
    if (errors.name || errors.people) return;
    save.mutate(
      {
        uuid: screen?.uuid,
        values: {
          name: name.trim(),
          contact_uuids: ids,
          display_mode: mode,
          days_back: days || null,
          slide_interval: interval,
          visibility_filter: visibility,
          feed_layout: layout,
          max_posts: maxPosts,
          multi_image: multi,
          image_fit: fit,
          show_contact_name: showNames,
          show_body: showBody,
          show_date: showDate,
          show_reactions: showReactions,
          show_comments: showComments,
          shuffle,
          allowed_ips: splitList(ips).join(', '),
          allowed_countries: countries.join(', ')
        }
      },
      {
        onSuccess: (result) => {
          if (screen) open = false;
          else created = result.screen;
        },
        onError: (error) => {
          if (error instanceof ApiError && error.fields) errors = fieldErrors(error);
          else failure = t('ui.failed', { reason: errorText(error) });
        }
      }
    );
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast(t('signage.linkCopied'), { tone: 'ok' });
    } catch {
      // No clipboard outside https; the link is on the screen to copy by hand
      toast(t('signage.copyFailed'), { tone: 'bad' });
    }
  }
</script>

<Sheet
  bind:open
  title={created
    ? t('signage.urlReady')
    : screen
      ? t('signage.editScreen')
      : t('signage.newScreen')}
>
  {#if created}
    <div class="stack">
      <p class="text">{t('signage.linkHint')}</p>
      <div class="link">
        <code data-testid="screen-link">{link}</code>
        <div class="link-actions">
          <Button size="sm" icon={Copy} onclick={copy}>{t('signage.copyLink')}</Button>
          <Button
            size="sm"
            icon={ExternalLink}
            onclick={() => created?.token && onopen(created.token)}
          >
            {t('signage.openScreen')}
          </Button>
        </div>
      </div>
    </div>
  {:else}
    <form id="signage-form" class="stack" onsubmit={submit} novalidate>
      <FormError message={failure} />
      <Input
        label={t('signage.fieldName')}
        bind:value={name}
        error={errors.name}
        maxlength={255}
        autocomplete="off"
        required
      />
      <fieldset class="people">
        <legend>{t('signage.fieldPeople')}</legend>
        {#if chosen.length}
          <div class="chips">
            {#each chosen as p (p.uuid)}
              <Chip
                label={fullName(p)}
                avatar={{ name: fullName(p), src: mediaUrl(p.avatar) }}
                onremove={() => (people = people.filter((uuid) => uuid !== p.uuid))}
              />
            {/each}
          </div>
        {/if}
        <PersonPicker
          label={t('signage.addPerson')}
          people={directory.data?.people ?? []}
          exclude={people}
          allowNew={false}
          error={errors.people}
          bind:value={addPerson}
        />
      </fieldset>
      <div class="field">
        <span class="label">{t('signage.fieldMode')}</span>
        <Segmented options={modes} bind:value={mode} label={t('signage.fieldMode')} />
      </div>
      {#if mode === 'feed'}
        <div class="field">
          <span class="label">{t('signage.fieldFeedLayout')}</span>
          <Segmented options={layouts} bind:value={layout} label={t('signage.fieldFeedLayout')} />
        </div>
        <Select label={t('signage.maxPosts')} bind:value={maxPosts} options={counts} />
      {/if}
      <Select label={t('signage.fieldDaysBack')} bind:value={days} options={periods} />
      <Select label={t('signage.fieldSlideInterval')} bind:value={interval} options={intervals} />
      <Select label={t('signage.fieldVisibility')} bind:value={visibility} options={visibilities} />
      <Select label={t('signage.fieldMultiImage')} bind:value={multi} options={multis} />
      <Select label={t('signage.fieldImageFit')} bind:value={fit} options={fits} />
      <fieldset class="toggles">
        <legend>{t('signage.fieldOverlays')}</legend>
        <Toggle label={t('signage.showContactName')} bind:checked={showNames} />
        <Toggle label={t('signage.showBody')} bind:checked={showBody} />
        <Toggle label={t('signage.showDate')} bind:checked={showDate} />
        <Toggle label={t('signage.showReactions')} bind:checked={showReactions} />
        <Toggle label={t('signage.showComments')} bind:checked={showComments} />
      </fieldset>
      <Toggle label={t('signage.shuffle')} bind:checked={shuffle} />
      <fieldset class="places">
        <legend>{t('signage.fieldPlaces')}</legend>
        <p class="text">{t('signage.placesHint')}</p>
        <Input
          label={t('signage.allowedIps')}
          bind:value={ips}
          error={errors.allowed_ips}
          hint={t('signage.allowedIpsHint')}
          placeholder="192.168.1.0/24, 203.0.113.7"
          optional
          maxlength={1000}
          autocomplete="off"
          spellcheck={false}
        />
        {#if clientIp}
          <div class="add">
            <Button
              size="sm"
              icon={Plus}
              disabled={splitList(ips).includes(clientIp)}
              onclick={() => (ips = addToList(ips, clientIp))}
            >
              {t('signage.addIp', { ip: clientIp })}
            </Button>
            {#if net}
              <Button
                size="sm"
                icon={Plus}
                disabled={splitList(ips).includes(net)}
                onclick={() => (ips = addToList(ips, net))}
              >
                {t('signage.addIp', { ip: net })}
              </Button>
            {/if}
          </div>
        {/if}
        <Combobox
          label={t('signage.allowedCountries')}
          bind:query={countryQuery}
          items={countryMatches}
          key={(c: Country) => c.code}
          text={(c: Country) => c.name}
          onselect={(c: Country) => pickCountry(c.code)}
          chips={countryChips}
          onremove={(code) => (countries = countries.filter((c) => c !== code))}
          placeholder={t('signage.countrySearch')}
          hint={t('signage.allowedCountriesHint')}
          error={errors.allowed_countries || undefined}
        >
          {#snippet item(c: Country)}
            <span class="country">{c.name} <span class="code">{c.code}</span></span>
          {/snippet}
        </Combobox>
        {#if countriesIgnored}
          <p class="text">{t('signage.countriesIgnored')}</p>
        {:else if countries.length && !geoReady}
          <p class="warn">{t('signage.geoMissing')}</p>
        {/if}
      </fieldset>
    </form>
  {/if}
  {#snippet footer()}
    {#if created}
      <Button variant="primary" onclick={() => (open = false)}>{t('signage.done')}</Button>
    {:else}
      <Button variant="ghost" onclick={() => (open = false)}>{t('ui.cancel')}</Button>
      <Button variant="primary" type="submit" form="signage-form" loading={save.isPending}>
        {screen ? t('signage.save') : t('signage.create')}
      </Button>
    {/if}
  {/snippet}
</Sheet>

<style>
  .stack {
    display: grid;
    gap: var(--s4);
  }

  .field {
    display: grid;
    gap: var(--s2);
  }

  .label,
  legend {
    font-size: var(--t-sm);
    font-weight: 600;
  }

  .people,
  .toggles,
  .places {
    display: grid;
    gap: var(--s2);
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    margin-bottom: var(--s2);
    padding: 0;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }

  .text {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .places {
    gap: var(--s3);
  }

  .add {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }

  .country {
    display: flex;
    gap: var(--s2);
  }

  .code {
    color: var(--text-3);
  }

  .warn {
    color: var(--warn);
    font-size: var(--t-sm);
  }

  .link {
    display: grid;
    gap: var(--s3);
    padding: var(--s3);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .link code {
    overflow-wrap: anywhere;
    font-size: var(--t-sm);
  }

  .link-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--s2);
  }
</style>
