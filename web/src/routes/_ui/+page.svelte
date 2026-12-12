<!--
  The style guide (web/README.md, Catalogue): every component in lib/ui in its states, in light and dark.
  Playwright screenshots each section (web/e2e/ui.spec.ts), so a change shows in the diff.
  Sample texts are written here directly: this page is for building v2, not for users.
  Works without a login.
-->
<script lang="ts">
  import { page } from '$app/state';
  import { resolve } from '$app/paths';
  import Plus from '@lucide/svelte/icons/plus';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import Star from '@lucide/svelte/icons/star';
  import Bell from '@lucide/svelte/icons/bell';
  import Ellipsis from '@lucide/svelte/icons/ellipsis';
  import ChevronRight from '@lucide/svelte/icons/chevron-right';
  import Phone from '@lucide/svelte/icons/phone';
  import Mail from '@lucide/svelte/icons/mail';
  import Gift from '@lucide/svelte/icons/gift';
  import Cake from '@lucide/svelte/icons/cake';
  import Images from '@lucide/svelte/icons/images';
  import UserPlus from '@lucide/svelte/icons/user-plus';
  import Link from '@lucide/svelte/icons/link';
  import Search from '@lucide/svelte/icons/search';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Button from '#lib/ui/Button.svelte';
  import IconButton from '#lib/ui/IconButton.svelte';
  import Card from '#lib/ui/Card.svelte';
  import List from '#lib/ui/List.svelte';
  import Row from '#lib/ui/Row.svelte';
  import Avatar from '#lib/ui/Avatar.svelte';
  import AvatarStack from '#lib/ui/AvatarStack.svelte';
  import Status from '#lib/ui/Status.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import Chip from '#lib/ui/Chip.svelte';
  import Tabs from '#lib/ui/Tabs.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import ScopeSwitch from '#lib/ui/ScopeSwitch.svelte';
  import HiddenNote from '#lib/ui/HiddenNote.svelte';
  import Progress from '#lib/ui/Progress.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Input from '#lib/ui/Input.svelte';
  import Textarea from '#lib/ui/Textarea.svelte';
  import Select from '#lib/ui/Select.svelte';
  import DateInput from '#lib/ui/DateInput.svelte';
  import Toggle from '#lib/ui/Toggle.svelte';
  import Combobox from '#lib/ui/Combobox.svelte';
  import Photo from '#lib/ui/Photo.svelte';
  import PhotoViewer from '#lib/ui/PhotoViewer.svelte';
  import Fact from '#lib/ui/Fact.svelte';
  import Heart from '@lucide/svelte/icons/heart';
  import PhotoGrid from '#lib/ui/PhotoGrid.svelte';
  import PhotoInput from '#lib/ui/PhotoInput.svelte';
  import Thumb from '#lib/ui/Thumb.svelte';
  import Secret from '#lib/ui/Secret.svelte';
  import Tile from '#lib/ui/Tile.svelte';
  import Sheet from '#lib/ui/Sheet.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import TreeCanvas from '#lib/ui/TreeCanvas.svelte';
  import TreeNode from '#lib/ui/TreeNode.svelte';
  import MapView from '#lib/ui/MapView.svelte';
  import type { MapMarker } from '#lib/ui/map.ts';
  import IconTile from '#lib/ui/IconTile.svelte';
  import DateBadge from '#lib/ui/DateBadge.svelte';
  import SettingRow from '#lib/ui/SettingRow.svelte';
  import ToggleGroup from '#lib/ui/ToggleGroup.svelte';
  import DataTable from '#lib/ui/DataTable.svelte';
  import type { Column, Picks, TableSort } from '#lib/ui/data-table.ts';
  import { TILE_COLOURS } from '#lib/ui/tile.ts';
  import School from '@lucide/svelte/icons/school';
  import Building2 from '@lucide/svelte/icons/building-2';
  import Trophy from '@lucide/svelte/icons/trophy';
  import Hand from '@lucide/svelte/icons/hand';
  import UserRound from '@lucide/svelte/icons/user-round';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import Bot from '@lucide/svelte/icons/bot';
  import Wrench from '@lucide/svelte/icons/wrench';
  import Palette from '@lucide/svelte/icons/palette';
  import BellRing from '@lucide/svelte/icons/bell-ring';
  import Smartphone from '@lucide/svelte/icons/smartphone';
  import MousePointerClick from '@lucide/svelte/icons/mouse-pointer-click';
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import { toast } from '#lib/ui/toast.svelte.ts';
  import ImageCropper from '#lib/ui/ImageCropper.svelte';
  import Toolbar from '#lib/ui/Toolbar.svelte';
  import { setTheme, theme, type Theme } from '#lib/ui/theme.svelte.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';

  type Person = { name: string };

  const people: Person[] = [
    'Kari Nordby',
    'Jonas Berg',
    'Marte Lien',
    'Ola Hansen',
    'Sofie Dahl',
    'Emil Strand',
    'Ingrid Moe'
  ].map((name) => ({ name }));

  const here = resolve('/_ui');
  const tab = $derived(page.url.searchParams.get('tab') ?? 'tidslinje');
  const tabs = $derived(
    [
      { key: 'tidslinje', label: 'Tidslinje', count: 24 },
      { key: 'familie', label: 'Familie', count: 12 },
      { key: 'gaver', label: 'Gaver', count: 3 },
      { key: 'bilder', label: 'Bilder' }
    ].map((item) => ({
      href: `${here}?tab=${item.key}`,
      label: item.label,
      count: item.count,
      current: tab === item.key
    }))
  );

  let scope = $state<'close' | 'all'>('close');
  let size = $state<'sm' | 'md'>('md');
  let following = $state(false);

  let name = $state('Kari');
  let email = $state('kari@');
  let note = $state('Liker te, ikke kaffe. Allergisk mot nøtter.');
  let relation = $state('mor');
  let date = $state('2026-12-24');
  let notify = $state(true);
  let digest = $state(false);
  let pickerQuery = $state('');
  let picked = $state<Person[]>([{ name: 'Marte Lien' }]);
  let oneLineQuery = $state('');
  let oneLinePicked = $state(['Aud Nordby', 'Leif Nordby', 'Mormor Ingeborg']);
  const matches = $derived(
    people.filter(
      (p) =>
        p.name.toLowerCase().includes(pickerQuery.trim().toLowerCase()) &&
        !picked.some((chosen) => chosen.name === p.name)
    )
  );

  let sheetOpen = $state(false);

  // SettingRow and ToggleGroup: one notification type, as on the notification settings.
  let scopeDemo = $state('all');
  let channels = $state({ app: true, push: true, email: false });
  const channelOptions = $derived([
    { value: 'app' as const, label: 'Appen', icon: BellRing, on: channels.app },
    { value: 'push' as const, label: 'Push', icon: Smartphone, on: channels.push },
    { value: 'email' as const, label: 'E-post', icon: Mail, on: channels.email }
  ]);
  const tileIcons = [UserRound, Bell, ShieldCheck, Bot, Palette, Wrench];

  // Stand-in photos: a gradient each, so the page needs no files.
  const photo = (from: string, to: string) =>
    'data:image/svg+xml,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/></svg>`
    );
  const snow = photo('#e4edf5', '#93acc4');
  const forest = photo('#7a9c6e', '#2f4a3a');
  const sunset = photo('#f6c27b', '#c0587e');
  const fjord = photo('#7fb0d0', '#2c4f6b');
  const photoLabel = (n: number, count: number) => `Bilde ${n} av ${count}`;
  let demoFiles = $state<File[]>([]);
  let viewerOpen = $state(false);
  // ImageCropper needs a picture with a size of its own: a wide logo, as a group might have.
  const wideLogo =
    'data:image/svg+xml,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="160" viewBox="0 0 480 160"><rect width="480" height="160" rx="24" fill="#1f3a5f"/><text x="240" y="100" font-family="sans-serif" font-size="56" font-weight="700" fill="#fff" text-anchor="middle">FOSEN AS</text></svg>`
    );
  const portrait =
    'data:image/svg+xml,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400"><rect width="600" height="400" fill="#93acc4"/><circle cx="300" cy="170" r="80" fill="#f2d4bd"/><rect x="190" y="270" width="220" height="160" rx="90" fill="#2f4a3a"/></svg>`
    );
  let toolbarFind = $state('');
  let toolbarShow = $state('close');

  // A small tree: TreeCanvas places the cards, TreeNode draws each one (the tree page works
  // out positions and lines in lib/domain/tree.ts).
  type DemoNode = {
    key: string;
    x: number;
    y: number;
    name: string;
    sub?: string;
    flag?: string;
    center?: boolean;
    selected?: boolean;
    dead?: boolean;
    ghost?: boolean;
  };
  let treeSelected = $state('per');
  const demoNodes: DemoNode[] = $derived(
    [
      { key: 'ghost', x: 40, y: 40, name: 'Pers foreldre', ghost: true },
      { key: 'tor', x: 176, y: 40, name: 'Tor Lie', sub: 'Besteforelder · † 2021', dead: true },
      { key: 'per', x: 40, y: 208, name: 'Per Nordby', sub: 'Forelder · 42' },
      { key: 'line', x: 176, y: 208, name: 'Line Nordby', sub: 'Forelder · 41' },
      {
        key: 'jonas',
        x: 108,
        y: 376,
        name: 'Jonas Nordby',
        sub: '9 år',
        flag: 'Midten',
        center: true
      },
      { key: 'ingrid', x: 260, y: 376, name: 'Ingrid Nordby', sub: 'Søsken · 6' }
    ].map((n) => ({ ...n, selected: n.key === treeSelected }))
  );
  const demoLinks = [
    { d: 'M102,136 V208', kind: 'ghost' },
    { d: 'M238,136 V208', kind: 'child' },
    { d: 'M164,256 H176', kind: 'partner' },
    { d: 'M170,256 V340 M170,340 H322 M170,340 V376 M322,340 V376', kind: 'child' },
    { d: 'M170,256 V340 V376', kind: 'lineage' }
  ];
  const selectDemo = (key: string) => (treeSelected = key);
  const demoHints = [
    { icon: MousePointerClick, text: 'Høyreklikk for å legge til' },
    { icon: Hand, text: 'Dra for å flytte' }
  ];
  let at = $state<{ x: number; y: number } | null>(null);

  const menuItems: MenuItem[] = [
    { heading: 'Jonas Berg' },
    { label: 'Rediger', icon: Pencil, kbd: 'E', onselect: () => toast('Rediger') },
    { label: 'Legg til relasjon', icon: UserPlus, onselect: () => toast('Legg til relasjon') },
    { label: 'Kopier lenke', icon: Link, onselect: () => toast('Lenke kopiert', { tone: 'ok' }) },
    { separator: true },
    { label: 'Slett', icon: Trash2, danger: true, onselect: () => void askDelete() }
  ];

  async function askDelete() {
    const ok = await confirmDialog({
      title: 'Slette Jonas Berg?',
      text: 'Innlegg om Jonas blir liggende, men koblingen til ham forsvinner.',
      confirmLabel: 'Slett',
      danger: true
    });
    if (ok) toast('Jonas Berg er slettet', { action: { label: t('ui.undo'), run: () => {} } });
  }

  const THEMES: { value: Theme; label: string }[] = $derived([
    { value: 'light', label: t('ui.theme.light') },
    { value: 'dark', label: t('ui.theme.dark') },
    { value: 'auto', label: t('ui.theme.auto') }
  ]);

  const swatches = [
    'bg',
    'surface',
    'surface-2',
    'border',
    'text',
    'text-2',
    'text-3',
    'primary',
    'primary-subtle',
    'accent',
    'accent-subtle',
    'ok',
    'warn',
    'bad'
  ];

  // DataTable: a class list where missing phone numbers can be filled in. Saving waits a
  // moment, as the API would. Age is worked out and cannot be changed; without parents
  // there is no one to give a number.
  type Pupil = {
    id: string;
    name: string;
    born: number | null;
    phones: string[];
    parents: { name: string; phone: string }[];
    town: string;
  };
  let pupils = $state<Pupil[]>([
    {
      id: 'ella',
      name: 'Ella Nordby',
      born: 2012,
      phones: ['911 11 111'],
      parents: [
        { name: 'Kari', phone: '922 22 222' },
        { name: 'Per', phone: '' }
      ],
      town: 'Trondheim'
    },
    {
      id: 'jonas',
      name: 'Jonas Berg',
      born: 2013,
      phones: [],
      parents: [{ name: 'Mona', phone: '933 33 333' }],
      town: 'Oppdal'
    },
    {
      id: 'ingrid',
      name: 'Ingrid Lie',
      born: null,
      phones: ['944 44 444', '73 00 00 00'],
      parents: [],
      town: ''
    },
    {
      id: 'sofie',
      name: 'Sofie Dahl',
      born: 2012,
      phones: [],
      parents: [{ name: 'Line', phone: '' }],
      town: 'Trondheim'
    },
    {
      id: 'emil',
      name: 'Emil Strand',
      born: 2013,
      phones: ['955 55 555'],
      parents: [{ name: 'Tor', phone: '966 66 666' }],
      town: 'Malvik'
    }
  ]);
  async function savePupil(id: string, change: (p: Pupil) => void) {
    await new Promise((done) => setTimeout(done, 150));
    const pupil = pupils.find((p) => p.id === id);
    if (pupil) change(pupil);
  }
  const ageOf = (p: Pupil) => (p.born ? 2026 - p.born : null);
  const pupilColumns: Column<Pupil>[] = [
    { key: 'name', label: 'Navn', text: (p) => p.name, fixed: true, width: 160 },
    {
      key: 'age',
      label: 'Alder',
      text: (p) => String(ageOf(p) ?? ''),
      sortValue: ageOf,
      numeric: true,
      missing: false,
      width: 90,
      locked: () => 'Regnes ut fra fødselsåret'
    },
    {
      key: 'born',
      label: 'Fødselsår',
      text: (p) => String(p.born ?? ''),
      sortValue: (p) => p.born,
      numeric: true,
      width: 110,
      edit: {
        parts: (p) => [{ key: 'born', value: String(p.born ?? ''), placeholder: 'f.eks. 2012' }],
        check: (value) => (/^\d{4}$/.test(value) ? null : 'Skriv et årstall, f.eks. 2012'),
        save: (p, changed) =>
          savePupil(p.id, (x) => (x.born = changed.born ? Number(changed.born) : null))
      }
    },
    {
      key: 'phone',
      label: 'Telefon',
      text: (p) => p.phones.join(', '),
      values: (p) => p.phones,
      width: 150,
      edit: {
        parts: (p) =>
          p.phones.length
            ? p.phones.map((value, i) => ({ key: String(i), value }))
            : [{ key: '0', value: '' }],
        save: (p, changed) =>
          savePupil(p.id, (x) => {
            const next = [...x.phones];
            for (const [i, value] of Object.entries(changed)) next[Number(i)] = value;
            x.phones = next.filter(Boolean);
          })
      }
    },
    {
      key: 'parents',
      label: 'Foresatte · telefon',
      group: 'Foresatte',
      text: (p) => p.parents.map((r) => `${r.name}: ${r.phone || '–'}`).join(', '),
      values: (p) => p.parents.flatMap((r) => (r.phone ? [r.phone] : [])),
      width: 220,
      locked: (p) => (p.parents.length ? null : 'Ingen foresatte registrert'),
      edit: {
        parts: (p) => p.parents.map((r, i) => ({ key: String(i), label: r.name, value: r.phone })),
        save: (p, changed) =>
          savePupil(p.id, (x) => {
            for (const [i, value] of Object.entries(changed)) {
              const parent = x.parents[Number(i)];
              if (parent) parent.phone = value;
            }
          })
      }
    },
    {
      key: 'town',
      label: 'Sted',
      text: (p) => p.town,
      width: 130,
      edit: {
        parts: (p) => [{ key: 'town', value: p.town }],
        save: (p, changed) => savePupil(p.id, (x) => (x.town = changed.town ?? ''))
      }
    }
  ];
  let pupilVisible = $state(['age', 'phone', 'parents', 'town']);
  let pupilSort = $state<TableSort>(null);
  let pupilPicks = $state<Picks>({});
  let pupilEditing = $state(false);

  // MapView: a few homes in Trondheim, two close enough to be gathered when zoomed out.
  let mapSelected = $state<string | null>(null);
  const demoPins: MapMarker[] = [
    {
      id: 'a1',
      lat: 63.4305,
      lng: 10.3951,
      label: 'Fjordgata 12: Marte og Thomas',
      text: 'MH',
      hue: 20,
      count: 2
    },
    {
      id: 'a2',
      lat: 63.4241,
      lng: 10.4402,
      label: 'Lillebyveien 4: Kari og Ola',
      text: 'KN',
      hue: 28
    },
    { id: 'a3', lat: 63.4166, lng: 10.4049, label: 'Elgeseter gate 3: Ida', text: 'IB', hue: 285 },
    {
      id: 'a4',
      lat: 63.4171,
      lng: 10.4061,
      label: 'Elgeseter gate 7: Sindre',
      text: 'SL',
      hue: 160
    },
    {
      id: 'g1',
      lat: 63.4389,
      lng: 10.4188,
      label: 'Lilleby skole',
      text: 'LS',
      hue: 230,
      shape: 'square'
    }
  ];
</script>

<PageHeader title="Stilguide" eyebrow="Komponentene i appen (lib/ui)" showOnPhone>
  {#snippet actions()}
    <Segmented
      options={THEMES}
      value={theme.choice}
      label={t('ui.theme.label')}
      onchange={setTheme}
    />
  {/snippet}
</PageHeader>

<div class="guide">
  <section data-section="colours" aria-labelledby="s-colours">
    <h2 id="s-colours">Farger og tekst</h2>
    <div class="swatches">
      {#each swatches as token (token)}
        <div class="swatch">
          <span class="chip-colour" style:background="var(--{token})"></span>
          <code>--{token}</code>
        </div>
      {/each}
    </div>
    <div class="type">
      <p class="display">Overskrift 34</p>
      <p class="lead">Mellomtittel 20 · Brødtekst 15 er standard i appen.</p>
      <p class="muted">
        Dempet tekst for detaljer, og <span class="faint">svak tekst</span> for det minst viktige.
      </p>
    </div>
  </section>

  <section data-section="buttons" aria-labelledby="s-buttons">
    <h2 id="s-buttons">Knapper</h2>
    <Segmented
      options={[
        { value: 'md', label: 'md' },
        { value: 'sm', label: 'sm' }
      ]}
      bind:value={size}
      label="Størrelse"
      size="sm"
    />
    <div class="row-wrap">
      <Button variant="primary" icon={Plus} {size}>Nytt innlegg</Button>
      <Button variant="tinted" {size}>Tonet</Button>
      <Button {size}>Sekundær</Button>
      <Button variant="ghost" {size}>Ghost</Button>
      <Button variant="danger" icon={Trash2} {size}>Slett</Button>
    </div>
    <div class="row-wrap">
      <Button icon={Star} pressed={following} onclick={() => (following = !following)} {size}>
        {following ? 'Følger' : 'Følg'}
      </Button>
      <Button variant="primary" loading {size}>Lagrer</Button>
      <Button disabled {size}>Deaktivert</Button>
      <Button href={here} iconEnd={ChevronRight} variant="ghost" {size}>Lenke som knapp</Button>
    </div>
    <div class="row-wrap">
      <IconButton icon={Pencil} label="Rediger" />
      <IconButton icon={Ellipsis} label="Flere valg" variant="secondary" />
      <IconButton icon={Bell} label="Varsler" badge />
      <IconButton icon={Bell} label="Varsler, 3 nye" badge={3} />
      <IconButton icon={Plus} label="Legg til" variant="primary" />
      <IconButton icon={Search} label="Søk" size="sm" />
    </div>
  </section>

  <section data-section="people" aria-labelledby="s-people">
    <h2 id="s-people">Avatarer, status og merkelapper</h2>
    <div class="row-wrap">
      <Avatar name="Kari Nordby" size="xxl" />
      <Avatar name="Jonas Berg" size="xl" />
      <Avatar name="Marte Lien" size="lg" />
      <Avatar name="Ola Hansen" />
      <Avatar name="Sofie Dahl" size="sm" />
      <Avatar name="Emil Strand" size="xs" />
      <Avatar name="Ingrid Moe" src="/broken.jpg" />
    </div>
    <div class="row-wrap">
      <AvatarStack {people} />
      <AvatarStack people={people.slice(0, 3)} size="md" />
      <AvatarStack people={people.slice(0, 2)} size="xs" />
    </div>
    <div class="row-wrap">
      <Status tone="ok">Kjøpt</Status>
      <Status tone="warn">Bestilt</Status>
      <Status tone="bad">Mangler</Status>
      <Status tone="idea">Idé</Status>
      <Status>Ikke startet</Status>
      <Status button tone="warn" onclick={() => toast('En meny med stegene')}>Bestilt</Status>
    </div>
    <div class="row-wrap">
      <Tag>3B</Tag>
      <Tag tone="primary" icon={Star}>Følger</Tag>
      <Tag tone="accent" icon={Cake}>Fyller 9 om 4 dager</Tag>
      <Chip label="Jonas Berg" avatar={{ name: 'Jonas Berg' }} href={here} />
      <Chip label="Marte Lien" avatar={{ name: 'Marte Lien' }} onremove={() => {}} />
      <Chip label="Bursdag" icon={Cake} />
      <Chip label="Uten ikon" />
    </div>
  </section>

  <section data-section="cards" aria-labelledby="s-cards">
    <h2 id="s-cards">Kort og lister</h2>
    <div class="grid-2">
      <Card title="Snart" icon={Cake} count={3}>
        {#snippet action()}<Button size="sm" variant="ghost" href={here}>Se alle</Button>{/snippet}
        <List>
          <Row title="Jonas Berg" sub="Fyller 9 · lørdag 6. des" href={here}>
            {#snippet start()}<Avatar name="Jonas Berg" />{/snippet}
            {#snippet end()}<Status tone="warn">Bestilt</Status>{/snippet}
          </Row>
          <Row title="Marte og Emil" sub="10 år som gift · 12. des" href={here}>
            {#snippet start()}<AvatarStack
                people={[{ name: 'Marte Lien' }, { name: 'Emil Strand' }]}
              />{/snippet}
            {#snippet end()}<ChevronRight />{/snippet}
          </Row>
          <Row
            title="Juleavslutning 3B med et navn som er altfor langt til å få plass"
            sub="Gymsalen kl. 18 · ta med kake og noe å drikke"
            onclick={() => toast('Trykket på raden')}
          >
            {#snippet start()}<span class="tile"><Gift /></span>{/snippet}
            {#snippet end()}18. des{/snippet}
          </Row>
        </List>
      </Card>

      <div class="stack">
        <Card tone="accent" pad>
          <strong>Kari har bursdag i morgen.</strong> Gaven er bestilt, men ikke kommet.
        </Card>
        <Card title="Kontakt" pad>
          {#snippet footer()}
            <Button size="sm" icon={Phone}>Ring</Button>
            <Button size="sm" icon={Mail} variant="ghost">E-post</Button>
          {/snippet}
          <p class="muted">Kortet med fritt innhold har innvendig luft (pad) og en bunnlinje.</p>
        </Card>
        <Card title="Om Jonas" pad>
          <div class="stack">
            <Fact icon={Cake} label="Bursdag">14. mars 2017</Fact>
            <Fact icon={School} label="Skole">
              <a href={resolve('/_ui')}>Lilleby skole</a> · 4A
            </Fact>
            <Fact icon={Heart} label="Liker">
              <span class="row-wrap"><Tag>Dinosaurer</Tag><Tag>Minecraft</Tag></span>
            </Fact>
          </div>
        </Card>
        <List inset label="Uten kort">
          <Row title="Frittstående liste" sub="List inset" compact>
            {#snippet start()}<Avatar name="Ola Hansen" size="sm" />{/snippet}
          </Row>
          <Row title="Gjeldende side" current href={here} compact>
            {#snippet start()}<Avatar name="Sofie Dahl" size="sm" />{/snippet}
          </Row>
          <Row title="Lenke med meny" sub="Row menu: ⋯ ved siden av lenken" href={here} compact>
            {#snippet start()}<Avatar name="Emil Strand" size="sm" />{/snippet}
            {#snippet menu()}
              <Menu
                label="Valg for raden"
                items={[{ label: 'Gjør noe', onselect: () => toast('Valgt') }]}
              >
                {#snippet trigger(props)}
                  <IconButton icon={Ellipsis} size="sm" label="Valg for raden" {...props} />
                {/snippet}
              </Menu>
            {/snippet}
          </Row>
        </List>
      </div>
    </div>
  </section>

  <section data-section="choices" aria-labelledby="s-choices">
    <h2 id="s-choices">Faner og valg</h2>
    <Tabs items={tabs} label="Faner på personsiden" />
    <ScopeSwitch
      options={[
        { value: 'close', label: 'Nære' },
        { value: 'all', label: 'Alle' }
      ]}
      bind:value={scope}
      label="Hva som vises"
    >
      {#if scope === 'close'}Familien og de 14 du følger.{:else}Alle 412 personer.{/if}
    </ScopeSwitch>
    <HiddenNote onclick={() => (scope = 'all')}>2 innlegg om andre denne uken</HiddenNote>
    <Toolbar>
      {#snippet search()}
        <Input
          label="Søk etter navn"
          hideLabel
          type="search"
          icon={Search}
          placeholder="Søk etter navn"
          bind:value={toolbarFind}
        />
      {/snippet}
      <Segmented
        label="Hvem"
        bind:value={toolbarShow}
        options={[
          { value: 'close', label: 'Nære' },
          { value: 'all', label: 'Alle' }
        ]}
      />
      <Button icon={UserPlus}>Legg til</Button>
      {#snippet end()}<IconButton icon={Ellipsis} label="Mer" />{/snippet}
    </Toolbar>
    <Segmented
      nav
      label="Undermeny"
      value="events"
      options={[
        { value: 'planning', label: 'Planlegging', href: here },
        { value: 'events', label: 'Hendelser', href: here },
        { value: 'wishlists', label: 'Ønskelister', href: here },
        { value: 'products', label: 'Produkter', href: here }
      ]}
    />
  </section>

  <section data-section="states" aria-labelledby="s-states">
    <h2 id="s-states">Fremdrift, tomt og lasting</h2>
    <div class="grid-2">
      <div class="stack">
        <div class="progress-row">
          <span>Julegaver</span><span class="muted">4 av 7</span>
        </div>
        <Progress value={4} max={7} label="Julegaver: 4 av 7" />
        <Progress value={7} max={7} label="Ferdig" tone="ok" />
        <div class="loading-row">
          <Skeleton shape="circle" />
          <div class="grow"><Skeleton lines={2} /></div>
        </div>
        <Skeleton shape="block" size="72px" />
      </div>
      <Card>
        <EmptyState
          icon={Images}
          title="Ingen bilder ennå"
          text="Bilder fra innlegg om Marte havner her."
          compact
        >
          {#snippet action()}<Button icon={Plus} size="sm">Legg til bilder</Button>{/snippet}
        </EmptyState>
      </Card>
    </div>
  </section>

  <section data-section="forms" aria-labelledby="s-forms">
    <h2 id="s-forms">Skjema</h2>
    <div class="grid-2">
      <div class="stack">
        <Input label="Fornavn" bind:value={name} autocomplete="off" />
        <Input
          label="E-post"
          type="email"
          bind:value={email}
          icon={Mail}
          error="Skriv hele adressen, med domene."
        />
        <Input label="Kallenavn" optional hint="Vises i parentes etter navnet." />
        <Textarea label="Notat" bind:value={note} />
      </div>
      <div class="stack">
        <Select
          label="Relasjon"
          bind:value={relation}
          options={[
            { value: 'mor', label: 'Mor' },
            { value: 'far', label: 'Far' },
            { value: 'barn', label: 'Barn' },
            { value: 'søsken', label: 'Søsken' }
          ]}
        />
        <DateInput label="Dato" bind:value={date} />
        <Combobox
          label="Personer i innlegget"
          hint="Standard søk-og-velg: piltaster, Enter, Esc, og «Legg til «tekst»» sist."
          bind:query={pickerQuery}
          items={matches}
          key={(p: Person) => p.name}
          text={(p: Person) => p.name}
          placeholder="Søk etter navn"
          onselect={(p: Person) => {
            picked = [...picked, p];
            pickerQuery = '';
          }}
          onadd={(name: string) => {
            picked = [...picked, { name }];
            pickerQuery = '';
          }}
        >
          {#snippet item(p: Person)}
            <Avatar name={p.name} size="sm" />
            {p.name}
          {/snippet}
        </Combobox>
        <div class="row-wrap">
          {#each picked as p (p.name)}
            <Chip
              label={p.name}
              avatar={p}
              onremove={() => (picked = picked.filter((x) => x !== p))}
            />
          {/each}
        </div>
        <!-- WhoPicker's field in a row of fields (Fått: «Fra» beside «Gave»): one line. -->
        <Combobox
          label="Fra (chips, oneLine)"
          hint="Brikkene står inne i feltet og kortes ned, med hele navnet i title."
          bind:query={oneLineQuery}
          items={[]}
          key={(p: Person) => p.name}
          text={(p: Person) => p.name}
          onselect={() => {}}
          chips={oneLinePicked.map((name) => ({ key: name, label: name, avatar: { name } }))}
          onremove={(name: string) => (oneLinePicked = oneLinePicked.filter((n) => n !== name))}
          oneLine
        />
        <Toggle label="Varsle meg" hint="Når noen skriver om familien." bind:checked={notify} />
        <Toggle label="Ukentlig sammendrag" bind:checked={digest} />
      </div>
    </div>
  </section>

  <section data-section="canvas" aria-labelledby="s-canvas">
    <h2 id="s-canvas">Slektstre</h2>
    <div class="row-wrap">
      <Button size="sm" icon={SlidersHorizontal} badge={2}>Filter</Button>
      <Chip label="Ingrid" avatar={{ name: 'Ingrid Nordby' }} onclick={() => toast('Ingrid')} />
    </div>
    <div class="tree-demo">
      <TreeCanvas
        items={demoNodes}
        links={demoLinks}
        width={424}
        height={512}
        nodeWidth={124}
        nodeHeight={96}
        label="Eksempeltre"
        resetKey="demo"
        accentKey="jonas"
        hints={demoHints}
        onmenu={selectDemo}
      >
        {#snippet node(n: DemoNode)}
          <TreeNode
            name={n.name}
            sub={n.sub}
            flag={n.flag}
            center={n.center}
            selected={n.selected}
            dead={n.dead}
            ghost={n.ghost}
            onclick={() => (n.ghost ? toast('Legg til forelder') : (treeSelected = n.key))}
            above={{ label: 'Legg til forelder', onclick: () => toast('Forelder') }}
            below={{ label: 'Legg til barn', onclick: () => toast('Barn') }}
          />
        {/snippet}
      </TreeCanvas>
    </div>
  </section>

  <section data-section="map" aria-labelledby="s-map">
    <h2 id="s-map">Kart og grupper</h2>
    <div class="row-wrap">
      <IconTile icon={School} size="xl" />
      <IconTile icon={Building2} />
      <IconTile icon={Trophy} size="sm" />
      <IconTile icon={School} tone="grey" />
      <DateBadge date={new Date(2026, 11, 17)} />
      <DateBadge date={new Date(2027, 0, 9)} />
    </div>
    <div class="grid-2">
      <Card pad tone="highlight">
        <b>Ella Nordby</b>
        <p class="muted">Din familie blant mange: «highlight»</p>
      </Card>
      <Card title="Bor">
        <div class="mini">
          <MapView
            markers={[
              {
                id: 'home',
                lat: 63.4305,
                lng: 10.3951,
                label: 'Fjordgata 12',
                text: '',
                shape: 'dot'
              }
            ]}
            label="Fjordgata 12 på kartet"
            interactive={false}
          />
        </div>
      </Card>
    </div>
    <div class="map-demo">
      <MapView
        markers={demoPins}
        selected={mapSelected}
        onselect={(id: string) => (mapSelected = id)}
        label="Eksempelkart"
        zoom={13}
      />
    </div>
  </section>

  <section data-section="tiles" aria-labelledby="s-tiles">
    <h2 id="s-tiles">Fliser og innstillinger</h2>
    <div class="row-wrap">
      {#each TILE_COLOURS as colour, i (colour)}
        <IconTile icon={tileIcons[i] ?? Bell} tone={colour} size="lg" />
      {/each}
      <IconTile icon={UserRound} size="lg" />
      <IconTile icon={UserRound} tone="grey" size="lg" />
    </div>
    <div class="tile-grid">
      <Tile
        href={here}
        icon={UserRound}
        tone="blue"
        title="Profil"
        sub="Navn, e-post, sensitivt innhold og utlogging"
      />
      <Tile href={here} icon={Bell} tone="orange" title="Varsler" sub="Hva du får varsel om" />
      <Tile
        href={here}
        icon={ShieldCheck}
        tone="green"
        title="Sikkerhet med en tittel som er lang nok til å bryte"
        sub="Passord, tofaktor, passnøkler og innloggede enheter, og teksten brytes også"
      />
      <Tile
        href={here}
        icon={Wrench}
        tone="teal"
        title="Administrasjon"
        sub="external: leder ut av appen"
        external
      />
    </div>
    <Card title="SettingRow">
      <SettingRow label="Språk" hint="Til høyre, eller under teksten når kortet er smalt">
        {#snippet control()}
          <Select
            label="Språk"
            hideLabel
            value="nb"
            options={[
              { value: 'nb', label: 'Norsk' },
              { value: 'en', label: 'English' }
            ]}
          />
        {/snippet}
      </SettingRow>
      <SettingRow label="Utseende" hint="Med Segmented">
        {#snippet control()}
          <Segmented
            options={THEMES}
            value={theme.choice}
            label={t('ui.theme.label')}
            onchange={setTheme}
          />
        {/snippet}
      </SettingRow>
      <SettingRow label="Bursdag" hint="Med ikon, og ToggleGroup under teksten" icon={Cake}>
        {#snippet control()}
          <Select
            label="Hvem du får varsel om"
            hideLabel
            bind:value={scopeDemo}
            options={[
              { value: 'none', label: 'Ingen' },
              { value: 'favorites', label: 'Nære' },
              { value: 'all', label: 'Alle' }
            ]}
          />
        {/snippet}
        <ToggleGroup
          label="Hvordan du får varsel"
          options={channelOptions}
          onchange={(value: 'app' | 'push' | 'email', on: boolean) => (channels[value] = on)}
        />
      </SettingRow>
      <SettingRow label="Bare tekst" hint="Uten kontroll" />
    </Card>
  </section>

  <section data-section="overlays" aria-labelledby="s-overlays">
    <h2 id="s-overlays">Ark, meny, bekreftelse og kvittering</h2>
    <div class="row-wrap">
      <Button icon={Pencil} onclick={() => (sheetOpen = true)}>Åpne ark</Button>
      <Menu items={menuItems} label="Valg for Jonas">
        {#snippet trigger(props)}
          <Button iconEnd={Ellipsis} {...props}>Meny</Button>
        {/snippet}
      </Menu>
      <Button variant="danger" icon={Trash2} onclick={askDelete}>Slett …</Button>
      <Button onclick={() => toast('Lagret', { tone: 'ok' })}>Kvittering</Button>
      <Button onclick={() => toast('Kunne ikke lagre: ingen nett', { tone: 'bad' })}>Feil</Button>
    </div>
    <div
      class="context-area"
      role="presentation"
      oncontextmenu={(event) => {
        event.preventDefault();
        at = { x: event.clientX, y: event.clientY };
      }}
    >
      Høyreklikk her for å åpne menyen der du klikket.
    </div>
    <Menu items={menuItems} label="Valg for Jonas" bind:at />
  </section>

  <section data-section="photos" aria-labelledby="s-photos">
    <h2 id="s-photos">Bilder</h2>
    <div class="grid-2">
      <div class="stack">
        <PhotoGrid photos={[{ src: snow }]} label={photoLabel} />
        <PhotoGrid photos={[{ src: forest }, { src: sunset }]} label={photoLabel} />
        <PhotoGrid
          photos={[{ src: snow }, { src: forest }, { src: fjord }, { src: sunset }, { src: snow }]}
          label={photoLabel}
        />
      </div>
      <div class="stack">
        <div class="photo-demo">
          <Photo src={snow} badge="For 4 år siden · 2022" count={8} />
        </div>
        <div class="tiles-demo">
          <Tile href={here} image={sunset} count={6}>
            <b>Pepperkakebaking hos Line</b>
            <span class="muted">Ingrid og Jonas</span>
          </Tile>
          <Tile href={here} image={null} hasImage>
            <b>Bildet lastes</b>
            <span class="muted">Plassen holdes</span>
          </Tile>
          <Tile href={here}>
            <q>Ola fant endelig julelysene. De lå i boksen merket «Sommerklær».</q>
            <span class="muted">Ola</span>
          </Tile>
        </div>
        <Tile href={here} roomy>
          <b>Tile med roomy, som kortene under «Snart»</b>
          <span class="muted">Mer luft rundt teksten</span>
        </Tile>
        <div class="row-wrap">
          <Thumb size="lg" src={sunset} alt="Produktbilde" />
          <Thumb src={forest} />
          <Thumb />
          <Thumb size="sm" src={snow} />
          <span class="muted"><Thumb size="xs" src={snow} /> Thumb i en tekstlinje</span>
          <span class="fill-demo"><Thumb size="fill" src={sunset} /></span>
        </div>
        <div class="row-wrap">
          <Secret key="demo" label="Skjult gave til Ailo">
            <Thumb size="xs" src={snow} />
            <span>Lego Technic 42143</span>
          </Secret>
          <Secret key="demo-2" label="Skjult gave til Ailo" compact>
            <span>7 990</span>
          </Secret>
          <!-- A short title: the blur is never narrower than «Vis». -->
          <Secret key="demo-3" label="Skjult gave til Ella">
            <span>Lue</span>
          </Secret>
        </div>
        <PhotoInput
          label="Bilder"
          hint="Velg flere på en gang, eller dra dem hit"
          bind:files={demoFiles}
        />
        <div>
          <Button icon={Images} onclick={() => (viewerOpen = true)}>PhotoViewer</Button>
        </div>
      </div>
    </div>
    <p class="muted">
      ImageCropper (i CropSheet ved opplasting): profilbilde med rund ramme, og logo som kan vises
      hel, med bakgrunn
    </p>
    <div class="grid-2">
      <ImageCropper src={portrait} round label="Profilbilde" />
      <ImageCropper src={wideLogo} fitWhole label="Logo" />
    </div>
  </section>

  <section data-section="table" aria-labelledby="s-table">
    <h2 id="s-table">Tabell</h2>
    <p class="muted">
      Sorter med et klikk på overskriften, filtrer fra trakten, og velg kolonner. Med «Rediger i
      tabellen» kan telefon, fødselsår og sted fylles inn rett i cellen.
    </p>
    <div class="table-demo">
      <DataTable
        label="Klasseliste"
        rows={pupils}
        columns={pupilColumns}
        rowKey={(p: Pupil) => p.id}
        bind:visible={pupilVisible}
        bind:sort={pupilSort}
        bind:picks={pupilPicks}
        bind:editing={pupilEditing}
        csvName="klasseliste"
      >
        {#snippet cell(p: Pupil, c: Column<Pupil>)}
          {#if c.key === 'parents'}
            {#each p.parents as parent (parent.name)}
              <span>{parent.name}: {parent.phone || '–'}</span>
            {:else}
              <span class="muted">–</span>
            {/each}
          {:else}
            {#each c.values?.(p) ?? [c.text(p)].filter(Boolean) as value, i (i)}
              <span>{value}</span>
            {:else}
              <span class="muted">–</span>
            {/each}
          {/if}
        {/snippet}
      </DataTable>
    </div>
  </section>
</div>

<PhotoViewer
  bind:open={viewerOpen}
  title="Bilder"
  photos={[
    { src: snow, caption: 'Første snøen' },
    { src: forest, caption: 'Bymarka' },
    { src: fjord },
    { src: sunset }
  ]}
/>

<Sheet
  bind:open={sheetOpen}
  title="Rediger Kari"
  description="Endringene vises for hele familien."
  remove={{ label: 'Slett Kari', onclick: () => toast('Spør først med confirmDialog') }}
>
  <div class="stack">
    <Input label="Fornavn" bind:value={name} />
    <Combobox
      label="Legg til forelder"
      bind:query={pickerQuery}
      items={matches}
      key={(p: Person) => p.name}
      text={(p: Person) => p.name}
      placeholder="Søk etter navn"
      onselect={(p: Person) => toast(`Valgte ${p.name}`)}
    />
    <Textarea label="Notat" bind:value={note} />
    <Toggle label="Følg" bind:checked={following} />
  </div>
  {#snippet footer()}
    <Button onclick={() => (sheetOpen = false)}>Avbryt</Button>
    <Button
      variant="primary"
      onclick={() => {
        sheetOpen = false;
        toast('Lagret', { tone: 'ok' });
      }}
    >
      Lagre
    </Button>
  {/snippet}
</Sheet>

<style>
  .guide {
    display: grid;
    gap: var(--s12);
  }

  section {
    display: grid;
    gap: var(--s4);
    align-content: start;
  }

  .fill-demo {
    display: block;
    width: 8rem;
  }

  h2 {
    font-size: var(--t-xl);
  }

  .row-wrap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--s3);
  }

  .grid-2 {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
    gap: var(--s4);
    align-items: start;
  }

  .stack {
    display: grid;
    gap: var(--s4);
  }

  .table-demo {
    display: flex;
    flex-direction: column;
    height: 26rem;
    overflow: hidden;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
  }

  .photo-demo {
    overflow: hidden;
    height: 12rem;
    border-radius: var(--radius-lg);
  }

  .tile-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
    gap: var(--s4);
  }

  .tiles-demo {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
    gap: var(--s3);
  }

  .tiles-demo q::before,
  .tiles-demo q::after {
    content: none;
  }

  .swatches {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
    gap: var(--s3);
  }

  .swatch {
    display: flex;
    align-items: center;
    gap: var(--s2);
    font-size: var(--t-xs);
  }

  .chip-colour {
    width: var(--s8);
    height: var(--s8);
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-md);
  }

  .type {
    display: grid;
    gap: var(--s2);
  }

  .display {
    font-size: var(--t-3xl);
    font-weight: var(--display-weight);
    letter-spacing: var(--display-tracking);
  }

  .lead {
    font-size: var(--t-xl);
  }

  .muted {
    color: var(--text-2);
  }

  .faint {
    color: var(--text-3);
  }

  .tile {
    display: grid;
    place-items: center;
    width: var(--s10);
    height: var(--s10);
    border-radius: var(--radius-md);
    background: var(--primary-subtle);
    color: var(--primary);
  }

  .progress-row {
    display: flex;
    justify-content: space-between;
    font-size: var(--t-sm);
  }

  .loading-row {
    display: flex;
    align-items: center;
    gap: var(--s3);
  }

  .grow {
    flex: 1;
  }

  .map-demo {
    display: grid;
    height: 22rem;
    overflow: hidden;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
  }

  .mini {
    padding: 0 var(--card-pad) var(--card-pad);
  }

  .tree-demo {
    display: grid;
    height: 26rem;
    overflow: hidden;
    border: var(--hairline) solid var(--border);
    border-radius: var(--radius-lg);
  }

  .context-area {
    padding: var(--s6);
    border: var(--hairline) dashed var(--border-strong);
    border-radius: var(--radius-lg);
    color: var(--text-2);
    font-size: var(--t-sm);
    text-align: center;
    user-select: none;
  }
</style>
