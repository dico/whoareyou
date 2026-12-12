<!--
  Systemadministrasjon → IP og land: who may reach the app at all (every request: sign-in,
  info screens, shared wish lists, the portal and files; docs/security-network.md). Only some
  addresses, or else only some countries (looked up at ipgeolocation.io, with a key that can
  be tested here). Saving asks first and says what will happen; the server refuses a list that
  would shut out this browser's own address, and a country list without a key.
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import Globe from '@lucide/svelte/icons/globe';
  import Network from '@lucide/svelte/icons/network';
  import Plus from '@lucide/svelte/icons/plus';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import { ApiError } from '#lib/api/client.ts';
  import { accessSettingsQuery, saveAccessSettings, testGeo } from '#lib/api/queries/system.ts';
  import { intlLocale, t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import Combobox from '#lib/ui/Combobox.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import FormError from '#lib/ui/FormError.svelte';
  import { formatList } from '#lib/ui/format.ts';
  import Input from '#lib/ui/Input.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import {
    addToList,
    countryName,
    type Country,
    matchCountries,
    networkOf,
    splitList
  } from './system.ts';
  import { errorText, fieldText } from './error-text.ts';

  const access = createQuery(() => accessSettingsQuery());
  const save = createMutation(() => saveAccessSettings);
  const geo = createMutation(() => testGeo);

  let ipOn = $state(false);
  let ips = $state('');
  let countryOn = $state(false);
  let countries = $state<string[]>([]);
  let key = $state('');
  let query = $state('');
  let loaded = $state(false);
  let ipError = $state('');
  let countryError = $state('');
  let keyError = $state('');
  let failure = $state('');
  let tested = $state<{ ok: boolean; text: string } | null>(null);

  $effect(() => {
    const data = access.data;
    if (!data || loaded) return;
    ips = data.login_ip_whitelist;
    ipOn = data.login_ip_whitelist.trim() !== '';
    countries = splitList(data.login_country_whitelist.toUpperCase());
    countryOn = countries.length > 0;
    key = data.ipgeo_api_key;
    loaded = true;
  });

  const clientIp = $derived(access.data?.client_ip ?? '');
  const net = $derived(networkOf(clientIp));
  const locale = $derived(intlLocale());
  const nameOf = (code: string) => countryName(code, locale);

  /** What would be saved. */
  const next = $derived({
    login_ip_whitelist: ipOn ? splitList(ips).join(', ') : '',
    login_country_whitelist: countryOn ? countries.join(', ') : '',
    ipgeo_api_key: key.trim()
  });
  const changed = $derived(
    loaded &&
      !!access.data &&
      (next.login_ip_whitelist !== splitList(access.data.login_ip_whitelist).join(', ') ||
        next.login_country_whitelist !==
          splitList(access.data.login_country_whitelist.toUpperCase()).join(', ') ||
        next.ipgeo_api_key !== access.data.ipgeo_api_key.trim())
  );
  const keyMissing = $derived(countryOn && !ipOn && !key.trim());
  const chips = $derived(countries.map((code) => ({ key: code, label: nameOf(code) })));
  const matches = $derived(matchCountries(query, countries, locale));

  function clearErrors() {
    ipError = '';
    countryError = '';
    keyError = '';
    failure = '';
  }

  /** The server's refusals, in the user's words. */
  function showError(err: Error) {
    const fields = err instanceof ApiError ? (err.fields ?? {}) : {};
    if (err instanceof ApiError && err.status === 409) {
      if (fields.login_ip_whitelist) {
        ipError = t('system.access.lockedOut', { ip: clientIp });
      } else {
        const code = / is in ([A-Z]{2})\b/.exec(fields.login_country_whitelist ?? '')?.[1];
        countryError = code
          ? t('system.access.lockedOutCountry', { country: nameOf(code) })
          : t('system.access.lockedOutLookup', { ip: clientIp });
      }
      return;
    }
    if (fields.login_ip_whitelist) {
      const entry = fields.login_ip_whitelist.split(': ').at(-1) ?? '';
      ipError = t('system.access.badEntry', { entry });
    } else if (fields.ipgeo_api_key) {
      keyError = t('system.access.keyMissing');
    } else if (fields.login_country_whitelist) {
      countryError = fieldText(fields.login_country_whitelist);
    } else {
      failure = t('account.failed', { reason: errorText(err) });
    }
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    clearErrors();
    if (ipOn && !splitList(ips).length) {
      ipError = t('system.access.noIps');
      return;
    }
    if (countryOn && !countries.length) {
      countryError = t('system.access.noCountries');
      return;
    }
    if (keyMissing) {
      keyError = t('system.access.keyMissing');
      return;
    }
    // Limiting who gets in is said out loud first; lifting a limit is not.
    const limits = next.login_ip_whitelist
      ? t('system.access.confirmIps', { list: formatList(splitList(next.login_ip_whitelist)) })
      : next.login_country_whitelist
        ? t('system.access.confirmCountries', { list: formatList(countries.map(nameOf)) })
        : '';
    const before = access.data;
    const tighter =
      limits &&
      (next.login_ip_whitelist !== splitList(before?.login_ip_whitelist ?? '').join(', ') ||
        (!next.login_ip_whitelist &&
          next.login_country_whitelist !==
            splitList((before?.login_country_whitelist ?? '').toUpperCase()).join(', ')));
    if (tighter) {
      const ok = await confirmDialog({
        title: t('system.access.confirmTitle'),
        text: `${limits} ${t('system.access.confirmRest', { ip: clientIp })}`,
        confirmLabel: t('system.access.confirm')
      });
      if (!ok) return;
    }
    save.mutate(next, {
      onSuccess: () => {
        loaded = false;
        toast(t('system.access.saved'), { tone: 'ok' });
      },
      onError: showError
    });
  }

  function runTest() {
    tested = null;
    keyError = '';
    geo.mutate(
      { api_key: key.trim() || undefined },
      {
        onSuccess: (r) => {
          // In the reader's language; the service answers in English.
          const country = /^[A-Z]{2}$/.test(r.country_code)
            ? nameOf(r.country_code)
            : (r.country_name ?? r.country_code);
          tested = {
            ok: true,
            text: t(r.is_local_network ? 'system.access.testLocal' : 'system.access.testResult', {
              ip: r.tested_ip,
              country
            })
          };
        },
        onError: (err) =>
          (tested = {
            ok: false,
            text:
              err instanceof ApiError && err.fields?.api_key
                ? t('system.access.keyRejected')
                : t('system.access.testFailed', { reason: errorText(err) })
          })
      }
    );
  }

  function pick(code: string) {
    countries = [...countries, code];
    query = '';
    countryError = '';
  }
</script>

{#if access.data}
  <form class="cards" onsubmit={submit} novalidate>
    <Card title={t('system.tabs.access')} icon={ShieldCheck} pad>
      <div class="stack">
        <p class="text">{t('system.access.intro')}</p>
        <p class="you">
          <span class="label">{t('system.access.yourAddress')}</span>
          <code>{clientIp}</code>
        </p>
      </div>
    </Card>

    <Card title={t('system.access.ipTitle')} icon={Network} pad>
      <div class="stack">
        <Toggle
          label={t('system.access.ipToggle')}
          hint={t('system.access.ipToggleHint')}
          bind:checked={ipOn}
          onchange={() => (ipError = '')}
        />
        {#if ipOn}
          <Input
            label={t('system.access.ipLabel')}
            bind:value={ips}
            error={ipError || undefined}
            placeholder="192.168.1.0/24, 203.0.113.7"
            autocomplete="off"
            spellcheck={false}
          />
          <div class="add">
            <Button
              size="sm"
              icon={Plus}
              disabled={splitList(ips).includes(clientIp)}
              onclick={() => (ips = addToList(ips, clientIp))}
            >
              {t('system.access.addMine')}
            </Button>
            {#if net}
              <Button
                size="sm"
                icon={Plus}
                disabled={splitList(ips).includes(net)}
                onclick={() => (ips = addToList(ips, net))}
              >
                {t('system.access.addNet', { net })}
              </Button>
            {/if}
          </div>
        {/if}
      </div>
    </Card>

    <Card title={t('system.access.countryTitle')} icon={Globe} pad>
      <div class="stack">
        <Toggle
          label={t('system.access.countryToggle')}
          hint={t('system.access.countryToggleHint')}
          bind:checked={countryOn}
          onchange={() => (countryError = '')}
        />
        {#if countryOn}
          {#if ipOn}<p class="note">{t('system.access.countryIgnored')}</p>{/if}
          <Combobox
            label={t('system.access.countries')}
            bind:query
            items={matches}
            key={(c: Country) => c.code}
            text={(c: Country) => c.name}
            onselect={(c: Country) => pick(c.code)}
            {chips}
            onremove={(code) => (countries = countries.filter((c) => c !== code))}
            placeholder={t('system.access.countrySearch')}
            error={countryError || undefined}
          >
            {#snippet item(c: Country)}
              <span class="country">{c.name} <span class="code">{c.code}</span></span>
            {/snippet}
          </Combobox>
          <Input
            label={t('system.access.key')}
            bind:value={key}
            error={keyError || undefined}
            hint={t('system.access.keyHint')}
            autocomplete="off"
            spellcheck={false}
          >
            {#snippet end()}
              <Button size="sm" onclick={runTest} loading={geo.isPending} disabled={!key.trim()}>
                {t('system.access.test')}
              </Button>
            {/snippet}
          </Input>
          {#if keyMissing && !keyError}
            <p class="warn">{t('system.access.keyMissing')}</p>
          {/if}
          {#if tested}
            <p class="result" class:bad={!tested.ok} role="status">{tested.text}</p>
          {/if}
        {/if}
      </div>
    </Card>

    <FormError message={failure} />
    <div class="actions">
      <Button type="submit" variant="primary" loading={save.isPending} disabled={!changed}>
        {t('system.access.save')}
      </Button>
    </div>
  </form>
{:else if access.isError}
  <Card>
    <EmptyState compact title={errorText(access.error)} />
  </Card>
{:else}
  <Card pad><div aria-hidden="true"><Skeleton lines={5} /></div></Card>
{/if}

<style>
  .cards,
  .stack {
    display: grid;
    gap: var(--s4);
  }

  .text,
  .note {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  .you {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--s2);
  }

  .label {
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  code {
    font-weight: 600;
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

  .result {
    color: var(--ok);
    font-size: var(--t-sm);
  }

  .result.bad {
    color: var(--bad);
  }

  .actions {
    display: flex;
    justify-content: flex-end;
  }
</style>
