# WhoareYou v2: plan

> **Status:** fase 0–5 ferdige 5. desember 2026, og i fase 6 grupper, kart, varsler, profil, innstillinger, gruppedatoer, kretser og merkelapper, husstand og medlemmer, offentlig ønskeliste med delingslenke, gavebudsjett og egen innloggingsskjerm. Gjenstår fra fase 1: å se sanntid i nettleseren bak prodproxyen (`/v2/more` viser «Sanntid: Tilkoblet»). Gjenstår i fase 6: resten av admin og infoskjerm. Familieportal, fotobok og MomentGarden-import er flyttet til fase 8. Planen ble skrevet 3. desember 2026.
> **Design:** konsept A «Oversikt» med Klar-utseendet. Se [_design/a-oversikt/](../_design/a-oversikt/) og [_design/README.md](../_design/README.md).
> **Les hele dokumentet før du starter en oppgave.** Kryss av oppgaver og før beslutninger inn i loggen nederst etter hvert.

## 1. Mål

1. **Moderne SPA.** Navigering og endringer laster aldri hele siden på nytt. Data oppdaterer seg selv når noe endres på en annen enhet eller av en annen bruker, og når en ny versjon er deployet. Ingen skal måtte trykke refresh.
2. **Gjenkjennbart design.** Alle skjermer bygges av de samme komponentene, så knapper, rader, kort, ark og status ser ut og oppfører seg likt overalt.
3. **Én implementasjon per ting, både i frontend og backend.** Det finnes ett sted som lager innlegg, ett sted som avgjør hvem som får varsel, og én komponent per mønster. Ny kode bruker det som finnes og lager ikke en variant ved siden av.
4. **Robust.** Typer overalt, validering ved alle grenser, tester på det viktigste, og en bygging som stopper når noe er brutt.
5. **Mobil først.** De fleste bruker appen på telefonen.

## 2. Utgangspunkt (målt 3. desember 2026)

**Dette beholdes:**
- **Datamodellen og databasen:** MySQL med 91 migreringer.
- **Flere brukerkontoer (tenants)** med `tenant_id` på alle tabeller.
- **Innlogging:** JWT med 15 minutters tilgang og 30 dagers fornyelse, pluss tofaktor og passkeys.
- **Synlighet:** hjelperne for synlighet og sensitive data (`utils/visibility.js`, `utils/sensitive.js`).
- **Varselinnstillinger:** varsler opprettes allerede bare via `tryCreateNotification`.
- **AI-tilgang:** API-nøkler med tilgangsregler og logg.
- **Språkfiler:** 1 443 nøkler på norsk og engelsk.
- **Drift:** Én Docker-container med Nginx og Node, bildet bygges på Docker Hub og deployes via Pulse.

**Dette er problemet:**

| Område | Fakta | Følge |
|---|---|---|
| Backend-logikk | Forretningslogikken ligger i rutene (`auth.js` 1 559 linjer, `posts.js` 1 424, `gifts.js` 1 186, `contacts.js` 1 175). `services/` brukes bare til infrastruktur. | Samme regel skrives flere steder |
| Flere skrivesteder | `posts` opprettes fem steder (`posts.js`, `portal.js`, 3× `import.js`), `post_media` fem steder, og `contacts` tre steder (`auth.js` ×2, `contacts.js`). | Varsler sendes bare fra `posts.js` og `portal.js`. Et innlegg fra import gir ikke varsel, og ingen regel sier om det er riktig. Dette er nøyaktig feiltypen som må bort. |
| Frontend | 27 000 linjer JavaScript uten rammeverk og 8 000 linjer global CSS. 179 `style="…"` i JS og 372 Bootstrap-knappeklasser. | Hver side lager sine egne varianter, og retningslinjene i `design-guidelines.md` står på papiret uten at noe håndhever dem |
| Sanntid | Ingen. Det eneste tidsstyrte er fornyelsen av innloggingen hvert femte minutt. | Du må laste siden på nytt for å se endringer |
| Jobber | Varselsjobben kjører med `setInterval` i `index.js` | Vanskelig å se og teste |

## 3. Teknologivalg

| Del | Valg | Hvorfor |
|---|---|---|
| Språk | **TypeScript** 6.0 (strict) overalt. TypeScript 7 når svelte-check og typescript-eslint støtter det. | Én type for API-kontrakten på begge sider, og feil oppdages før kjøring |
| Frontend | **Svelte 5 + SvelteKit 3 i SPA-modus** (`adapter-static` med fallback til `200.html`), bygget med **Vite 8**. Kit-oppsettet ligger i `vite.config.ts`. | Komponenter med egen CSS, ruting med forhåndslasting, lite kode for skjemaer og lister, innebygde overganger og små filer for mobil |
| Data i frontend | **TanStack Query** for Svelte 6.x (cache, gjenhenting, optimistiske oppdateringer) | Ett sted for henting, cache og invalidering. Virker med Svelte 5 (sjekket i fase 0, se loggen). |
| Sanntid | **Server-Sent Events (SSE)** på `/api/events` | Enkelt, går gjennom vanlige proxyer, og nettleseren kobler til igjen automatisk. Meldingene sier bare *hva* som er endret, ikke innholdet (se 4.4). |
| Kontrakter | **Zod** i en delt pakke `shared/contracts` | Samme skjema validerer forespørsler i backend og skjemaer i frontend, og gir typene |
| Backend | **Node 24 + Express 5 + Knex/MySQL** (beholdes), flyttes gradvis over til TypeScript | Node 24 kjører `.ts` direkte (type stripping). Bruk bare TypeScript-syntaks som kan strippes: ingen `enum`, `namespace` eller parameter properties. Ingen omskriving av fungerende sikkerhetskode. |
| UI | Egne komponenter på tokens. **Ingen Bootstrap.** **Lucide**-ikoner, selvhostet **Inter** (`@fontsource-variable/inter`), og Leaflet for kart, pakket i én komponent. | Ett designsystem uten å kjempe mot et annet |
| Test | **Vitest** for tjenester og hjelpefunksjoner. **Playwright** for flyter og skjermbilder på mobil og desktop. API-tester mot egen testdatabase. | |
| Kvalitetsporter | `tsc`/`svelte-check`, ESLint med arkitekturregler, Stylelint (bare tokens), dependency-cruiser (lag) og jscpd (duplisert kode) | Reglene i kapittel 5 håndheves av verktøy, ikke av hukommelse |

**Avvist:**
- **Omskriving av backend til et annet språk:** cirka 19 000 linjer med passkeys, tofaktor, tenants og AI-tilgang ville gitt samme app med ny risiko.
- **React:** mer kode for samme resultat.
- **Videre uten rammeverk:** det er dette som har gitt dagens problemer.

## 4. Arkitektur

### 4.1 Mappestruktur (separate npm-pakker)

```
backend/                     dagens API, flyttes gradvis til TS
  src/http/routes/           tynne ruter: valider → kall tjeneste → svar
  src/http/middleware/       auth, tenant, ctx, feil
  src/domain/<område>/       service.ts (eneste som skriver), queries.ts, events.ts, access.ts
  src/events/                bus.ts + subscribers/ (notifications, push, email, realtime, audit)
  src/platform/              db, tx, ctx, errors, mail, media, geocoding, scheduler, config
  src/migrations/            som i dag
web/                         ny SvelteKit-app (v2)
  src/lib/ui/                designsystemet, bare tokens og generelle komponenter
  src/lib/domain/            PersonRow, GiftRow, PostCard … bygget av ui
  src/lib/api/               client.ts, queries/<område>.ts, realtime.ts
  src/lib/i18n/              t() med typede nøkler, nb/en
  src/routes/                sider, som bare setter sammen komponenter
shared/contracts/            zod-skjemaer og typer for hele API-et
frontend/                    v1, fryses og slettes etter byttet
package.json                 bare skript: setup, check, dev:web, build:web
tsconfig.base.json           felles strenghet (strict, erasableSyntaxOnly …)
```

**Ikke npm workspaces.** Workspaces lager symlenker, og de virker ikke på SMB-delingen `Z:` fra Windows. Derfor har `backend/`, `web/` og `shared/contracts/` hver sin `package.json` og lockfil. Kontraktene importeres som `#contracts`:
- I `web` skjer det via `paths` i `tsconfig.json` og `resolve.alias` i Vite.
- I `backend` blir det en relativ import av `.ts`-filene (fase 1).

Områder (`domain/`):
- `contacts`
- `relationships`
- `addresses`
- `companies` (grupper)
- `posts` (inkludert media, kommentarer og reaksjoner)
- `gifts`
- `reminders`
- `life-events`
- `labels`
- `notifications` (innstillinger og liste)
- `auth`
- `portal`
- `books`
- `signage`
- `import`
- `export`

### 4.2 Backend: lag og regler

- **`ctx` i stedet for `req`.** Middleware lager én gang `ctx = { tenantId, actor, userId, ... }`. `actor` er én av `user | apiToken | portalGuest | system`. Tjenester og synlighetsfiltre tar `ctx`. Da får AI-nøkler, portalgjester, import og vanlige brukere de samme reglene.
- **Ruter har ingen databasetilgang.** De parser med kontrakten (zod), kaller én tjenestefunksjon og svarer.
- **Bare eieren skriver.** Hver tabell eies av ett område, og bare `domain/<eier>/service.ts` skriver til den. Import, portal og AI går gjennom `posts.create(ctx, input)` på lik linje med skjermen. Eierskapet står i én fil (`backend/src/domain/ownership.ts`) og håndheves av en ESLint-regel.
- **Transaksjoner og hendelser.** `withTx(ctx, async (tx, emit) => …)` samler hendelsene og sender dem først **etter commit**, så ingen får varsel om noe som ble rullet tilbake.
- **Hendelser er typet**, for eksempel `post.created`, `post.updated`, `contact.updated`, `relationship.changed`, `gift.order.changed`, `reminder.due` og `app.version`. Hver hendelse har med `source`: `ui`, `import`, `portal`, `api-token` eller `system`.
- **Bivirkninger skjer bare i abonnenter** (`events/subscribers/`):
  - `notifications`: det **eneste** stedet som avgjør hvem som får varsel. Den bruker dagens innstillinger og bestemmer ut fra `source`. For eksempel: import varsler ikke, portal varsler. Det står ett sted, og det kan testes.
  - `push`
  - `email` (sammendrag)
  - `realtime` (SSE)
  - `audit` (logg)
- **Jobber.** `platform/scheduler.ts` er det ene stedet for tidsstyrte jobber (varselsjobben, sammendrag, opprydding), med logg og mulighet til å kjøre én jobb manuelt.
- **Feil.** Én `AppError`-familie (`platform/errors.ts`) og én feil-middleware (`http/middleware/error.ts`), med svarformatet `{ error: melding, code, fields? }`. `error` er fortsatt en tekst, fordi v1 viser den som melding. Kodene står i `shared/contracts/src/errors.ts`.
- **API-stiene beholdes** (`/api/...`), så v1 og v2 kan kjøre side om side. Endringer som brekker v1 kommer først når v1 er borte. AI-nøklene bruker de samme rutene og får tjenestene automatisk.

### 4.3 Frontend: lag og regler

- **Sider setter bare sammen komponenter.** De har ingen egne farger, px-verdier eller fonter, bare layout (grid/stack). Stylelint håndhever det.
- **`lib/ui`** er designsystemet (katalogen i 4.5).
  - Det finnes **ett** ark (`Sheet`): nedenfra på telefon, dialog på desktop, aldri ark oppå ark.
  - Det finnes én `ConfirmDialog`, én `Toast`, én `Field`-familie og én `Combobox` som alle velgere bygger på.
- **`lib/domain`** inneholder app-spesifikke biter bygget av `ui`: `PersonRow`, `PersonChip`, `GiftRow`, `PostCard`, `Composer`, `EventRow` og `GiftStatus`.
- **Data**
  - All lesing går via spørringer i `lib/api/queries/<område>.ts`.
  - All skriving går via mutasjoner samme sted. Hver mutasjon vet hvilke spørringer den gjør ugyldige.
  - **Ingen `fetch` utenfor `lib/api`.**
- **Alltid oppdatert**
  - SSE-klienten gjør spørringer ugyldige når serveren sier at noe er endret.
  - Data hentes på nytt når appen får fokus eller nettet kommer tilbake.
  - Små endringer (avkryssing, status) oppdateres optimistisk.
  - Forrige data vises mens nye lastes, med skjelett i stedet for spinnere.
- **Navigering**
  - Lenker forhåndslastes ved hover eller berøring.
  - Rulleposisjonen gjenopprettes.
  - Faner og filtre ligger i URL-en, så tilbakeknappen virker.
- **Ny versjon.** Serveren sender `app.version` over SSE. Appen bytter til ny versjon ved neste navigering, aldri midt i et skjema.
- **i18n.** Nøklene fra `frontend/locales/*.json` flyttes over. `t()` er typet og **escaper parametre**: i v1 gjør den ikke det, og hvert kall må huske det selv.
- **Tilgjengelighet**
  - Fokus styres i ark og menyer.
  - Trykkflater er minst 44 px.
  - Status vises alltid som prikk pluss tekst.

### 4.4 Sanntid i detalj

1. En tjeneste committer og sender en hendelse. Abonnenten `realtime` sender en kort melding til alle tilkoblede klienter i samme tenant, for eksempel `{ "type": "post.created", "keys": [["posts"], ["contact", "<uuid>", "posts"]] }`.
2. Meldingen inneholder **ingen data**. Klienten henter på nytt via vanlige API-kall, der synlighetsreglene gjelder. Da kan sanntid aldri lekke noe, og serialiseringen finnes bare ett sted.
3. **Nginx:** `/api/events` trenger `proxy_buffering off` og lang `proxy_read_timeout`. Serveren sender en livstegnlinje hvert 25. sekund. Sjekk også proxyen foran (Pulse/NPM).
4. Klienten kobler til på nytt med backoff, og henter alt synlig på nytt etter en ny tilkobling.
5. **Strømmen varer ikke lenger enn innloggingen.** Serveren avslutter den når tilgangstokenet går ut (høyst 15 minutter). Klienten fornyer tokenet og kobler til igjen med en gang, uten å hente alt på nytt. Det gjør den bare etter en feil, når meldinger kan ha gått tapt.
6. **Broen fra v1** (`events/v1-bridge.ts`): så lenge et område ikke har en tjeneste med egne hendelser, blir hver vellykket skriving gjennom en v1-rute til en grov hendelse `v1.changed` med området som nøkkel (`["contacts"]`). Da oppdaterer v2 seg også når noe endres i v1. Broen forsvinner med v1.
7. Vår Nginx sender `X-Accel-Buffering: no` videre (`proxy_pass_header`), så også proxyen foran containeren lar være å bufre.

### 4.5 Komponentkatalog (v2)

Fra konsept A i `_design/a-oversikt`. **Før du lager en ny komponent:** sjekk denne listen. Hvis noe nesten passer, utvid det i stedet for å lage en variant. Oppdater listen i samme commit.

| Komponent | Brukes til | Erstatter i v1 |
|---|---|---|
| `AppShell` | Sidemeny (desktop), ikonskinne (nettbrett), toppfelt og bunnmeny med + (telefon) | `navbar.js` og CSS per side |
| `PageHeader` | Tittel, overtittel og handlinger | Egne overskrifter per side |
| `Card`, `CardHeader` | Flate med kant og skygge | `glass-card` og varianter |
| `List`, `Row` | Rader med avatar, tittel, undertekst og ende | `list-row.js`, `contact-row.js` og CSS-varianter |
| `Avatar`, `AvatarStack` | Bilde eller initialer med farge fra navnet | Ulike avatar-varianter |
| `Button`, `IconButton` | Primær, tonet, sekundær, ghost og fare, i størrelsene sm og md | `btn btn-*` (372 steder) |
| `Tabs`, `Segmented` | Faner med teller, segmentvalg | Egne fane-implementasjoner |
| `Sheet` | Alle dialoger og ark | Bootstrap-modaler og stablingstriks |
| `ConfirmDialog` | Bekreftelse før sletting og lignende | `dialogs.js` |
| `Menu` | ⋯-meny og høyreklikkmeny. På telefon vises de samme handlingene i et `Sheet` (langt trykk). | Dropdowns |
| `ScopeSwitch`, `HiddenNote` | «Nære \| Alle» med én setning om hva som vises, og «2 innlegg om andre denne uken · Vis» til slutt. Samme komponent i tidslinje, minner og varsler. | Ingen |
| `FamilySummary` | De nærmeste som ansikter (maks 8), resten som grupper med antall som åpner Familie-fanen | Relasjonslisten på personsiden |
| `TreeCanvas` | Slektstreet: noder, linjer, panorering og zoom, høyreklikk, pluss-håndtak, tomme plasser og oversiktskart | Slektstre-modalen i `contact-detail.js` |
| `Toast` | Kvittering og angre | Diverse |
| `Field`, `Input`, `Textarea`, `Select`, `DateInput`, `Toggle` | Alle skjemaer, med etikett, hint og feil | Skjema-HTML per side |
| `Combobox` | Søkbar velger, grunnlaget for `PersonPicker`, `ProductPicker` og `GroupPicker` | `contact-search.js`, `product-picker.js`, `group-picker.js` |
| `PhotoInput` | Kamera eller filvalg, slipp filer, forhåndsvisning og fjerning (beskjæring kommer når et skjema trenger det) | `media-picker.js`, `image-cropper.js` og fotofeltet i `swap-product.js` |
| `Photo`, `PhotoGrid` | Ett bilde som fyller boksen, med merkelapp («For 4 år siden»), antall og «+5». Innleggsbilder som 1, 2 eller 3+ | Bildegalleriene i innlegg og minner |
| `Tile` | Kort som er én lenke: bilde over og tekst under, eller bare tekst. Minner og «Snart» (`roomy`). Med `icon` blir det en rad med farget `IconTile`, tittel, undertekst og pil: seksjonene i Innstillinger. | `memories.js`-kortene, listen på v1 sin innstillingsside |
| `Status`, `Tag`, `Chip` | Status med prikk og tekst, merkelapper og personbrikker | Badges |
| `Thumb` | Lite kvadratisk bilde av en ting (produkt, gave), eller et stille ikon når det mangler | `thumb`-CSS på gavesidene |
| `Progress`, `EmptyState`, `Skeleton` | Fremdrift, tom tilstand og lasting | Spinnere og ulike tomtekster |
| `MapView` | Leaflet-kart med nåler (ansikt eller initialer, antall, bilde), samling av nåler som ligger tett (en bunke bilder viser det første), zoomknapper, og et lite stillbilde (`interactive={false}`) | `map.js`, minikartene i `contact-detail.js` og `company-detail.js` |
| `IconTile` | Ikon på myk flate (gruppens type) eller logo, sm / md / lg / xl. Tonene `primary`, `grey` og seks farger (`blue`, `green`, `purple`, `orange`, `pink`, `teal`, tokenene `--tile-*`) som skiller seksjoner fra hverandre | `.icon-tile` |
| `DateBadge` | Dato som kalenderblad («17 DES») i lister | Ingen |
| `SettingRow`, `ToggleGroup` | Én innstilling i et kort: tekst til venstre og kontroll til høyre (under teksten når kortet er smalt). Av/på-valg side om side, der flere kan være på (hvordan du får varsel). | Skjemaradene på v1 sin innstillingsside |
| `SearchPalette` | Global søk (Ctrl K / søkeikonet) | Søket i navbaren |
| `Toaster` + `toast()`, `confirmDialog()` | Vertene for kvitteringer og bekreftelser, én gang i layouten | `alert`, `confirm` |
| `DataTable` | Tabell å jobbe i: sorter med klikk på overskriften, filter i overskriften med avkrysningsliste og «(Tom)», brikker med × og «Nullstill», «12 av 29», «N mangler» per kolonne, velg, flytt og gjør kolonner bredere (huskes i nettleseren), CSV og utskrift i ⋯-menyen. «Rediger i tabellen»: klikk, Enter eller F2 åpner en celle, å skrive starter, Enter og Tab lagrer, Esc avbryter og piltastene flytter. Låste celler er grå og sier hvorfor. En arbeidsflate: boksen ruller, med overskrift og første kolonne fast. Ett kort per rad på telefon. Logikken ligger i `data-table.ts`. | v1 sin tabell i `contact-overview.js` |
| `Popover` | En boks under en knapp som blir åpen mens du jobber i den (kolonnefilteret, kolonnevelgeren). Et `Sheet` på telefon. | Dropdowns med `auto-close="outside"` |
| `Skeleton`, tema (`theme.svelte.ts`) | Lasting uten blink (vises etter 300 ms), lys / mørk / auto | Ingen mørk modus i v1 |
| `Fact` | Én opplysning i et kort: stille ikon, liten etikett over («BOR», «SKOLE») og verdien under, som kan ha lenker, brikker eller et lite kart | Radene i sidekortene på v1 sin personside |
| `PhotoViewer` | Bilder store, ett om gangen, i `Sheet`: piler og piltaster, småbilder under, og knapper for bildet som vises | `photo-viewer.js` og lysboksen i v1 sitt galleri |

**Status (fase 6):** alt i tabellen finnes i `web/src/lib/ui` og vises på `/v2/_ui`. Fase 3 la til `TreeCanvas` med `TreeNode`, `SidePanel`, `ResizeHandle` og `FormError`; `FamilySummary`, `PersonPicker` og arkene for person, kontaktfelt, adresse og relasjon ligger i `lib/domain`. Fase 4 la til `Photo`, `PhotoGrid`, `PhotoInput` og `Tile` (seksjonen «Bilder»), og `PostCard`, `Timeline`, `Composer` og `ComposerPrompt` i `lib/domain` (8. desember også `LinkCard` og `DocumentRow`). Fase 5 la til `Thumb` og `nav` på `Segmented`; `GiftRow`, `GiftStatus`, `GiftHistory`, `ProductPicker`, `PersonGifts`, `WishlistCard`, `GiftsNav`, `GiftPlan` og arkene for gave, «Bytt produkt», anledning, ønske og produkt ligger i `lib/domain`. `Thumb` og `Segmented nav` vises på `/v2/_ui` (seksjonene «Bilder» og «Faner og valg»). Fase 6 la til `MapView`, `IconTile`, `DateBadge` og `Card tone="highlight"` (seksjonen «Kart og grupper»), med `GroupRow`, `FamilyCard`, `MemberRow`, `GroupSheet` og `MemberSheet` i `lib/domain`, og `SettingRow` og `ToggleGroup` for innstillingene. Seksjonen «Fliser og innstillinger» viser `Tile` med ikon, fargene på `IconTile`, `SettingRow` og `ToggleGroup`. Personsiden (8. desember) la til `Fact` og `PhotoViewer` (seksjonene «Kort og lister» og «Bilder»), med `PersonAbout`, `PersonHome`, `ContactInfo`, `LifeEventRow`, `ReminderLine`, `ProfilePhotos` og arkene for livshendelse, påminnelse og merkelapper i `lib/domain`. Kontaktoversikten la til `DataTable` og `Popover` (seksjonen «Tabell»), med `OverviewFilterSheet` og `overview.ts` i `lib/domain`.

### 4.6 Designsystem

- Tokens tas fra `_design/shared/klar.css` og legges i `web/src/lib/ui/tokens.css`, med lys, mørk og auto.
- En levende stilguide ligger på `/v2/_ui`: alle komponenter i alle tilstander, i lys og mørk. Playwright tar skjermbilder av den i mobil- og desktopbredde, så endringer synes.
- **Retningslinjene står i [v2-design.md](v2-design.md):** sideoppsett, navigasjon, knapper, velgere, bilder, tekst og sjekklisten før noe er ferdig. De holdes oppdatert underveis, i samme commit som endringen.
- `docs/design-guidelines.md` (v1) erstattes av stilguiden, `v2-design.md` og en kort `web/README.md` når v2 tar over.

## 5. Hindre dobbel logikk (viktigste kapittel)

### 5.1 Ett sted per ting

| Behov | Ett sted | Aldri |
|---|---|---|
| Lage, endre eller slette innlegg og media | `domain/posts/service.ts` | `db('posts')` i rute, import eller portal |
| Lage eller endre person | `domain/contacts/service.ts` | Innsetting i `auth.js` eller andre ruter |
| Bestemme hvem som får varsel | `events/subscribers/notifications.ts` | `tryCreateNotification` eller push fra ruter og tjenester |
| Hvem kan se hva | `domain/<område>/access.ts` med `ctx` | Egne `WHERE`-klausuler for synlighet |
| Hvem er «nær» (familie, de du følger, grupper du følger) | `domain/contacts/closeness.ts` | Egne familie- eller favorittsjekker i tidslinje, minner eller varsler |
| Hvilke seksjoner og faner en person har | `domain/contacts/profile.ts` (sier hva som finnes) | Sider som selv gjetter om gavekortet eller kontaktkortet skal vises |
| Bildebehandling | `platform/media` | `sharp` direkte |
| E-post | `platform/mail` via e-postabonnenten | `nodemailer` direkte |
| Tidsstyrte jobber | `platform/scheduler.ts` | `setInterval` |
| API-kall (frontend) | `lib/api` | `fetch` i komponenter og sider |
| Dato, tall, beløp og alder | `lib/ui/format.ts` | `toLocaleDateString` i sider |
| Bekreftelse og dialoger | `ConfirmDialog`, `Sheet` | `confirm()` eller egne modaler |
| Farger og avstander | tokens | Hex eller px i sider |

### 5.2 Håndhevet av verktøy

- **ESLint**
  - Tabelleierskap: ingen `db('<tabell>')` utenfor eierområdet.
  - Ingen `fetch` utenfor `web/src/lib/api`.
  - Ingen `confirm`/`alert`.
  - Ingen `setInterval` i backend utenfor `scheduler.ts`.
- **dependency-cruiser:** `http → domain → platform`, `routes (web) → lib/domain → lib/ui`, og ingen sykler.
- **Stylelint:** bare `var(--…)` for farge, avstand, radius og font i `web/src`.
- **jscpd:** stopper ved nye duplikater over en terskel.
- **Bygging:** `npm run check` (typer, lint, enhetstester) kjører i Docker-byggingen. Et brutt bygg når aldri Docker Hub og dermed aldri prod.

### 5.3 Ferdig betyr

En oppgave er ikke ferdig før:

1. Kontrakten finnes i `shared/contracts`.
2. Logikken ligger i tjenesten, og ruten er tynn.
3. Hendelsen sendes, og eventuelle bivirkninger ligger i en abonnent.
4. Det finnes en test for regelen. For varsler: en test som viser hvem som får varsel ved hver `source`.
5. Skjermen bruker eksisterende komponenter, og katalogen er oppdatert hvis noe nytt måtte til.
6. `npm run check` og Playwright for berørte sider (mobil og desktop) er grønne.
7. Dokumentasjonen er oppdatert i samme commit.

## 6. Overgang fra v1

**Prinsipp:** én container, ett domene og én database hele veien. v2 er bare en ny frontend og nye tjenester over samme tabeller. Det trengs ingen datamigrering.

**Ingen gradvis utrulling.** Eieren er den eneste som bruker v1. Det eneste som er delt med andre, er én ønskeliste, og den kan deles på nytt. Derfor blir det ingen «Prøv ny versjon»-lenke og ingen periode med v1 på `/v1`. v1 er dagligappen på `/` til v2 kan ta over, og så byttes det i én deploy. Tilbakerulling betyr å deploye forrige image i Pulse.

- **v2 på `/v2` i samme container og domene.** Den deler innloggingen med v1 (`localStorage.token` og `refreshToken`), så v2 trenger ikke egen innloggingsskjerm før byttet. SvelteKit bruker `paths.base = '/v2'` frem til byttet.
- **Samme stier som v1.** v2 bruker v1 sine stier under `/v2` (`/contacts/:uuid`, `/groups/:uuid`, `/gifts` …). Nye sider får nye stier (`/tree`, `/more`). Ved byttet fjernes bare `/v2`, så lenker i e-post, push og bokmerker virker videre. Frem til da lenker hver side som ikke finnes i v2 ennå, til samme side i v1.
- **v2 ligger i prodimaget underveis** på `/v2`, uten lenke fra v1. Eieren åpner den selv for å teste på telefonen.
- **v1 fryses for nye funksjoner.** Bare feilrettinger i v1 fra nå. Nye funksjoner bygges i v2, ellers blir alt gjort to ganger.
- **Bare additive databaseendringer** så lenge v1 er dagligappen: nye tabeller og kolonner, men ingen omdøping eller sletting før etter byttet.
- **Dev og prod.** Begge kjører på Krokenweb.
  - `whoareyou-app` (port 7600) er dev med hot reload via bind-mounts fra `/var/www/whoareyou`.
  - `whoareyou-prod` (port 7700) er prod, deployet via Pulse.
  - `whoareyou-web` (port 7650) er v2 med hot reload: tjenesten `web` i `docker-compose.yml` kjører Vite med proxy til `app`, så v1, API-et og v2 deler opphav. Den kan brukes fra telefonen på hjemmenettet. Se `web/README.md`.
- **Område for område.** Når en v2-skjerm trenger et område, trekkes tjenesten ut først, med tester av dagens oppførsel. Deretter kaller både v1-rutene og v2 den samme tjenesten, så v1 fortsetter å virke og får rettelsene gratis.
- **Byttet** skjer i én deploy, når v2 dekker det eieren bruker. v2 flytter fra `/v2` til `/` (`paths.base = ''`), og v1-filene for hovedappen slettes i samme commit.
  - **Ingen hensyn til gjester.** Portalen, signage, den offentlige ønskelisten og bokforhåndsvisningen trenger ikke virke uten opphold. Det eneste som er delt, er én ønskeliste, og den kan deles på nytt. Det som brukes, flyttes i fase 6. Resten tas bort.
  - PWA-ikonet på telefonen følger med automatisk (samme `start_url`).
  - v1 sin `sw.js` cacher ingenting, men v2 må overta stien `/sw.js` eller avregistrere den gamle.
- **Separate innganger flyttes sist eller tas bort:** portalen, signage, den offentlige ønskelisten og bokforhåndsvisningen.

## 7. Faser og oppgaver

Grovt anslag: 16–22 økter totalt. Hver fase gir noe som kan brukes eller sjekkes.

### Fase 0: Grunnmur (1 økt)
- [x] ~~npm workspaces~~ separate pakker (`web`, `shared/contracts`, se 4.1), rot-`package.json` med skript, felles `tsconfig.base.json`, og ESLint, Prettier og Stylelint i `web`
- [x] `web/`: SvelteKit (Svelte 5, TS) i SPA-modus med `paths.base='/v2'`. Inter, Lucide og tokens fra konsept A (Klar). Enkelt skall (`AppShell`, `PageHeader`), en plassholderside for Hjem, «Mer», og en side for alt som ikke er laget med lenke til v1.
- [x] Sjekk at TanStack Query virker med Svelte 5, og noter resultatet i beslutningsloggen
- [x] Nginx: `/v2/` serverer `/app/web/v2` med fallback til `/v2/200.html`, og `_app/immutable` caches i ett år
- [x] Dockerfile: flertrinns bygging, der `npm run check` kjøres før `web` bygges, og Node 24. Testet på dev-serveren: bygget, v1, v2-ruting og backend på Node 24.
- **Ferdig når:** en tom v2 med skall vises på `/v2` i dev og i prodbygget, `npm run check` er grønn, og v1 er urørt.

### Fase 1: Backend-fundament (1–2 økter)
- [x] `platform/ctx`, `platform/tx` (`withTx` med hendelser etter commit), `events/bus` med typede hendelser, `AppError` og felles svarformat
- [x] `platform/scheduler.ts`, og varselsjobben flyttes dit fra `index.js`. Jobbene står i `src/jobs.ts`, og én jobb kjøres for hånd med `node src/run-job.ts <navn>`.
- [x] `/api/events` (SSE) med autentisering og tenant-filter, abonnenten `realtime` og Nginx-oppsett. Klienten (`web/src/lib/api/realtime.svelte.ts`) og fornyelse av innloggingen (`auth.ts`) ble laget nå i stedet for i fase 2, siden SSE trenger dem.
- [x] `shared/contracts` med de første skjemaene (auth/me, contacts list, feilformatet, sanntidsmeldingen). `HealthResponse` finnes fra fase 0. API-testene sjekker skjemaene strengt mot de ekte svarene.
- [x] Testdatabase i Docker, og API-tester av dagens oppførsel for innlegg og varsler. **Skriv dem før noe flyttes.** Se `docs/testing.md`.
- [x] ESLint-regel for tabelleierskap, først i varselmodus. Eierne står i `backend/src/domain/ownership.ts`. 298 advarsler ved start, alle i v1-rutene. `--max-warnings` følger tallet nedover.
- [x] `npm run check` for backend (tsc, ESLint, enhetstester) kjører i Docker-byggingen
- **Ferdig når:** SSE-meldinger kommer frem i nettleseren i dev og bak prodproxyen, og testene av dagens oppførsel er grønne.

### Fase 2: Skall og komponenter (2 økter)
- [x] `AppShell` (sidemeny / skinne / bunnmeny + «Legg til»-ark), `PageHeader` og `SearchPalette`. Søket bruker v1 sitt globale søk, med kontrakt (`GlobalSearchResponse`) og API-test. «Legg til» åpner stedet i v1 til skjemaene finnes. Ctrl K og / åpner søket.
- [x] Komponentene i katalogen (4.5), unntatt `MapView` og `PhotoInput`. `TreeCanvas` og `FamilySummary` lages i fase 3, sammen med relasjonsdataene de viser.
- [x] Stilguiden på `/v2/_ui`, og Playwright-skjermbilder i 390 / 900 / 1440 px, lys og mørk. Playwright tester også tastatur og fokus i ark, meny, velger, bekreftelse og søk. Se `docs/testing.md`.
- [x] `lib/api`: mutasjoner (`apiSend`, `mutation()` med invalidering og optimistisk oppdatering) og hva som skjer når innloggingen er borte (melding i stedet for siden, og innlogging i en annen fane plukkes opp uten ny lasting). Klient med fornyelse av innlogging, query-oppsett og SSE-invalidering finnes fra fase 1.
- [x] `lib/i18n`: typet `t()` med nøklene fra `frontend/locales`. Strengene fra fase 0 flyttes dit. v1 og v2 deler språkfilene til byttet.
- **Ferdig når:** stilguiden viser alle komponentene og ser ut som `_design/a-oversikt`.

### Fase 3: Personer og slektstre (3–4 økter)
- [x] `domain/contacts` og `domain/relationships` (lesing): tjeneste, kontrakter og hendelser. v1-rutene kaller tjenesten.
- [x] `closeness.ts`: familie følges automatisk, v1 sin `is_favorite` blir «Følg», og grupper kan følges. Kontekstlinjen («Mor til Sofie i Ellas klasse») utledes av relasjoner og grupper.
- [x] Personlisten (utkast 06): søk, Alle / Familie / Følger, grupper og «mangler», med kontekstlinje på hver rad
- [x] Personsiden som tilpasser seg (utkast 02 og 02b): faner og kort vises bare når det finnes innhold. Bekjente får «Slik kjenner dere hverandre» (grupper og `how_we_met`) og kontaktknapper. Gavekortet vises bare for dem du gir gaver til, og bare når en anledning er under seks uker unna. Ingen mas om manglende bursdag for bekjente.
- [x] Slektstre-siden (utkast 05) med `TreeCanvas`: velg person i midten, visningene Familie / Aner / Etterkommere / Nettverk (fra v1-modusene), antall generasjoner, filter, finn, rediger og zoom. Høyreklikk eller langt trykk for å legge til relasjoner, og stiplede plasser for manglende foreldre. Panel for valgt person med relasjoner, «Legg til» og «Mangler».
- [x] Redigering av person, adresser og relasjoner med `Field`, `Sheet` og `PersonPicker`. Slektstreet og personsiden bruker de samme skjemaene.
- **Ferdig når:** du kan finne, åpne og redigere en person på telefonen i v2, legge til en forelder fra slektstreet, og endringen vises i v1 og på en annen enhet uten oppdatering.

### Fase 4: Hjem og tidslinje (2 økter)
- [x] `domain/posts`: de fem skrivestedene samles. Import, portal og skjerm kaller samme `create`. Varselreglene flyttes til abonnenten, med test per `source`.
- [x] Hjem (utkast 01): Snart (bursdager, jubileer, gruppehendelser og gavestatus), påminnelser, ett minne som høydepunkt, og tidslinjen med «Nære | Alle»
- [x] Minner (utkast 04): dagens høydepunkt (bilder, nære personer, spredt over år, ikke det samme som i går, «Ikke vis igjen»), resten gruppert per år, «Nære | Alle»
- [x] `Composer` med bilder (`PhotoInput`), personer (@) og sted
- **Ferdig når:** et nytt innlegg på telefonen dukker opp på en åpen desktop uten oppdatering, og varsler følger reglene i én test.

### Fase 5: Gaver (2 økter)
- [x] `domain/gifts`: tjeneste, kontrakter og hendelser
- [x] Planlegging med historikkpanel, hendelser, produkter (inkludert «Bytt produkt» med kamera) og ønskelister
- **Ferdig når:** julen kan planlegges i v2, og historikken svarer på «hva fikk han, og av hvem».

### Fase 6: Resten (3–5 økter)
- [x] Grupper som familier (utkast 07): barn med foreldre, kommende hendelser og notat. Gruppen kan følges. `domain/groups` skriver gruppetabellene, og v1-rutene kaller tjenesten.
- [x] Kart (`MapView`): hvor folk bor og hvor grupper holder til, med søk og «Nære», og et lite kart under «Bor» på personsiden
- [x] Personsiden etter eierens tilbakemelding 8. desember: tidslinjen er siden (som i v1), med «Om», Familie og Gaver i en kolonne ved siden av på desktop og fanene Tidslinje, Om og Bilder på telefon. Kontaktinfo legges inn i ett felt som kjenner igjen typen, «Bor» samler adresse, kart og husstand, grupper og merkelapper er linjer i «Om», livshendelser er milepæler i tidslinjen, en påminnelse vises bare mens den er aktiv, og profilbildet åpnes stort.
- [x] Varsler (samme «nær»-regel som tidslinjen), profil og innstillinger, inkludert AI-tilgang
  - [x] `domain/notifications`: regler, innstillinger, overstyringer per person og push i én tjeneste. «Nær» som i tidslinjen, og sanntid bare til den som fikk varselet.
  - [x] Varsler i v2: listen med «Nære | Alle», ulest og lest, og tallet på bjella
  - [x] Varselinnstillinger i v2: hva du får varsel om, hvordan, og unntak per person
  - [x] Profil: navn, e-post, språk, tema, sensitiv modus og husholdninger
  - [x] Sikkerhet: passord, tofaktor, passnøkler og økter
  - [x] AI-tilgang: nøkler med tilgang og varighet, logg og tilbakekalling
  - **Ferdig når (varsler, profil og innstillinger):** et varsel som lages hvor som helst, dukker opp i v2 uten oppdatering og kan åpnes og merkes som lest på telefonen. Innstillinger lagres og virker uten ny innlasting. En AI-nøkkel kan lages, avgrenses og trekkes tilbake i v2.
- [x] **Først:** husstand og medlemmer: navn, medlemmer, invitasjoner, roller, sikkerhet (klarerte nettverk) og papirkurv. Kjernen i systemet.
  - [x] `domain/auth` (`household.ts`, `members.ts`, `invitations.ts`, `registration.ts`), `domain/contacts/bin.ts` og papirkurven for innlegg, med kontrakter og hendelser; v1-rutene kaller de samme tjenestene. API-tester av dagens oppførsel først.
  - [x] Husstand og medlemmer i v2: navn, alle medlemmer (med og uten innlogging, inviterte, fra andre husstander), invitasjon med lenke, rolle, innlogging av og på, personside, ny lenke og tilbaketrekking
  - [x] Sikkerhet i husstanden: klarerte nettverk og hvem som er logget inn
  - [x] Papirkurv: gjenopprett, slett for godt og tøm, for personer og innlegg
  - **Ferdig når (husstand og medlemmer):** en administrator kan på telefonen endre navnet på husstanden, se alle medlemmene, invitere, endre rolle og slå av innloggingen til et medlem. Serveren sier nei til andre enn administratorer, og den siste administratoren kan ikke gå av. Det som er i papirkurven, kan gjenopprettes.
- [x] **Først:** offentlig ønskeliste: delingslenke laget i v2, og den offentlige siden i v2, så en ønskeliste kan sendes til besteforeldre
- [x] Opprydding: duplikate kontakter og adresser, manglende familiekoblinger og relasjonskonsistens: en flis under Innstillinger for administratorer (`/settings/cleanup`) med fire faner, og alt som endrer noe, sier først nøyaktig hva som endres
- [x] Eksport: sikkerhetskopi av alle data: en flis under Innstillinger for administratorer, og hver tabell i husstanden er med i sikkerhetskopien (eller står på en liste med grunnen)
- [x] Kretser og merkelapper: to sider under Innstillinger for administratorer, med det v1 kunne
- [x] Infoskjerm
- [x] Gavebudsjett per anledning: «Brukt 648 kr av 9 000 kr» som i utkast 03
- [x] Kontaktoversikt som tabell (`/contacts/overview`): filtre på gruppe med undergrupper, merkelapp, navn, bosted, fødselsår og -måned, følger, og har eller mangler relasjon eller opplysning. Kolonner med egne opplysninger eller relaterte personers (foreldrenes telefon), «N mangler», CSV og utskrift. Med «Rediger i tabellen» skrives det som mangler, rett i cellen. v1 sine lenker (`?v=<json>`) virker, og v1-siden sender videre hit. Inngang fra Personer («Tabell»), en gruppe og en merkelapp («Vis som tabell»).
- [x] Infoskjerm
- [x] Gavebudsjett per anledning: «Brukt 648 kr av 9 000 kr» som i utkast 03
- [x] Egne datoer på grupper («Juleavslutning», «Foreldremøte»): under «Kommer» og i fanen Hendelser
- [x] Egen innloggingsskjerm i v2, uten «Registrer deg»: bare de i husstanden logger inn, og invitasjon er eneste vei inn. Vurder fornyelsestoken i httpOnly-cookie i stedet for localStorage.
  - [x] Innloggingsskjermen vises på alle sider uten innlogging, og på `/v2/login`: e-post og passord, passnøkkel, kode fra appen eller på e-post, «Glemt passordet?» og nytt passord når det første kom på e-post
  - [x] Invitasjonslenken (`/v2/invite#…`): velg passord og kom inn
  - [x] Fornyelsestoken i httpOnly-cookie er vurdert, og flyttes ved byttet (§10)
- **Ferdig når (grupper og kart):** gruppesiden kan brukes på telefonen, Følg og Slutt å følge vises med en gang og på en annen enhet uten oppdatering, og kartet viser folk og åpner en person.

### Fase 7: Bytte og opprydding (1 økt)
- [ ] v2 på `/` i én deploy, og `frontend/` og døde ruter slettes i samme commit
- [ ] Fornyelsestokenet i en httpOnly-cookie, og tilgangstokenet bare i minnet (§10, 2026-12-08)
- [ ] Oppdater `docs/` (architecture, frontend, design-guidelines)

### Fase 8: Senere (ikke nå)
Brukeren vil ha disse, men ikke nå (5. desember). De kommer etter byttet i fase 7. v1-sidene for dem forsvinner ved byttet, men dataene og API-et blir stående til de er laget i v2.
- [ ] Familieportal: gjester (f.eks. besteforeldre) med innlogging eller delelenke ser en delt tidslinje
- [ ] Fotobok: trykkeklar bok (PDF) av innlegg fra tidslinjen
- [ ] Import fra MomentGarden (ZIP)

## 8. Slik jobber en økt

1. Les denne planen, `_design/README.md` og eventuelt dokumentasjonen for området (`docs/`).
2. Ta neste oppgave som ikke er krysset av, og marker den med `(pågår, dato)`.
3. Følg kapittel 4 og 5. Bruk det som finnes, og utvid katalogen eller tjenesten i stedet for å lage en variant.
4. Kjør `npm run check` og Playwright for berørte sider (mobil og desktop).
5. Commit per oppgave. Deploy bare når en fase er ferdig, og v1 skal aldri brekke underveis.
6. Kryss av, og skriv beslutninger og avvik i loggen under.

## 9. Risiko og åpne spørsmål

| Risiko | Tiltak |
|---|---|
| TanStack Query og Svelte 5 passer ikke sammen | Sjekkes i fase 0. Reserveløsning: en liten egen query-store. |
| SSE stoppes eller bufres av en proxy foran Nginx | Livstegn hvert 25. sekund, og `X-Accel-Buffering: no` sendes videre til proxyen foran. Testes bak prodproxyen ved deploy av fase 1. Fallback: hente data på nytt ved fokus. |
| Utvikling i v1 skjer samtidig (for eksempel innlogging med e-postkode, som ikke er committet ennå) | Tjenester trekkes ut med tester av dagens oppførsel, og v1 kaller samme tjeneste. Ingen parallell logikk. |
| Token i localStorage (XSS) | Vurdert i fase 6: fornyelsestokenet flyttes til en httpOnly-cookie ved byttet i fase 7, når v1 ikke lenger leser det (§10, 2026-12-08). |
| Planen blir for stor for én økt | Oppgavene er små og kan sjekkes hver for seg. Ta én om gangen. |
| Zod gjør pakkene store på telefon (Hjem-plassholderen er 27 kB gzip, mest zod) | Følg med på størrelsen i fase 2–4. Bytt til `zod/mini` i kontraktene hvis det blir et problem. |

## 10. Beslutningslogg

| Dato | Beslutning | Begrunnelse |
|---|---|---|
| 2026-12-03 | Konsept A «Oversikt» med Klar-utseendet | Valgt av eier etter tre konsepter (`_design/`) |
| 2026-12-03 | TypeScript, Svelte 5/SvelteKit SPA, Express/Knex beholdes, SSE, zod-kontrakter | Kapittel 3 |
| 2026-12-03 | Personsiden tilpasser seg relasjonen. Gaver er ikke hovedinnhold. | Rundt 90 % er bekjente (kolleger, foreldre i klassen). Gaver gjelder maks 10 %, én til to ganger i året. |
| 2026-12-03 | «Nære» (familie og de du følger) er standard i tidslinje og minner. Favoritt blir «Følg». | Innlegg om bekjente, som avislenker, er sjelden interessante i hverdagen |
| 2026-12-03 | Minner: ett høydepunkt på Hjem, og resten under Minner (bunnmenyen på telefon) | Det kan være 10–20 minner per dag |
| 2026-12-03 | Slektstre er et eget menyvalg og en arbeidsflate med verktøylinje og høyreklikk | Eiers ønske, se utkast 05 |
| 2026-12-03 | Meny: Hjem, Personer, Slektstre, Minner, Grupper, Kart, Gaver. Bunnmeny: Hjem, Personer, +, Minner, Mer. | Gaver brukes sjelden, og ligger under Mer på telefon |
| 2026-12-05 | Ikke npm workspaces, men separate pakker og `#contracts` via alias | Symlenker feiler på SMB-delingen fra Windows (`UNKNOWN: symlink`). Se 4.1. |
| 2026-12-05 | SvelteKit 3, Vite 8 og TypeScript 6.0 | Siste versjoner. svelte-check og typescript-eslint støtter ikke TypeScript 7 ennå. |
| 2026-12-05 | TanStack Query 6 brukes, uten egen query-store | `@tanstack/svelte-query` 6.4 virker med runes. `createQuery(() => options)` gir et reaktivt resultat, testet i nettleseren mot `/api/health` med zod-kontrakt. |
| 2026-12-05 | v2 bruker v1 sine stier under `/v2` | Byttet blir en ren Nginx-endring, og «Åpne i v1» virker uten tabell. Eier sa at gamle lenker ikke er viktige, men samme stier er også enklest. |
| 2026-12-05 | Runtime-imaget går fra Node 22 til 24 | Testet i imaget: alle 51 backend-moduler laster, og bcrypt og sharp virker |
| 2026-12-05 | Bunnmenyen har ikke + før fase 2 | «Legg til»-arket (`Sheet`) finnes ikke ennå. En knapp som ikke gjør noe, er verre enn ingen knapp. |
| 2026-12-05 | Norske strenger rett i koden i fase 0, `t()` i fase 2 | Få strenger ennå. Oppgaven er lagt inn i fase 2. |
| 2026-12-05 | Ingen gradvis utrulling: ingen «Prøv ny versjon» og ingen `/v1`-periode. Byttet skjer i én deploy, og tilbakerulling er forrige image. | Eieren er den eneste som bruker v1. Det eneste som er delt med andre, er én ønskeliste, og den kan deles på nytt. |
| 2026-12-05 | Feilformatet er `{ error: melding, code, fields? }`, ikke `{ error: { code, message } }` | v1 viser `error` som tekst. De 380 eksisterende `AppError`-kastene får `code` ut fra statusen, så v1 og v2 får samme format uten at v1 brekker. |
| 2026-12-05 | Broen `v1.changed`: vellykkede skrivinger i v1-rutene blir grove sanntidshendelser per område | Da oppdaterer v2 seg fra første dag, også ved endringer i v1. Erstattes område for område av hendelser fra tjenestene. |
| 2026-12-05 | SSE-strømmen avsluttes når tilgangstokenet går ut | Ingen tilkobling lever lenger enn innloggingen. Klienten fornyer og kobler til igjen. |
| 2026-12-05 | Backend bruker kontraktene bare som typer frem til fase 3 (`backend/src/contracts.ts`) | `import type` fjernes når Node stripper typene, så verken `shared/` eller zod trengs i imaget ennå |
| 2026-12-05 | Tabelleierskap håndheves som en sperrehake: `--max-warnings` i `backend/package.json` (298 til å begynne med) | Nye direkte skrivinger stopper bygget allerede nå, uten at de 298 gamle må fikses først. Tallet senkes hver gang en skriving flyttes til en tjeneste. |
| 2026-12-05 | v2 fornyer innloggingen selv, med v1 sine nøkler i `localStorage` | v1 roterer ikke fornyelsestokenet, så begge appene kan fornye samtidig uten å logge hverandre ut |
| 2026-12-05 | Migrering 089 legger til to unike indekser som manglet (060 og 075 hadde for lange navn) | Kjørt i dev 5. desember uten duplikater. Kjører i prod ved neste deploy, og hopper over en indeks med en advarsel hvis det finnes duplikater. |
| 2026-12-05 | Dev: etter endring i `nginx.conf` må `whoareyou-app` startes på nytt | Filen er montert alene, og redigering over SMB lager en ny fil, så containeren ser den gamle |
| 2026-12-05 | v1 og v2 deler språkfilene (`frontend/locales`, i v2 som `#locales`) til byttet | En tekst finnes ett sted. v1 ignorerer nøklene den ikke bruker. Filene flyttes til `web/` i fase 7, og ubrukte nøkler ryddes da. |
| 2026-12-05 | Nye tekster i v2 legges under `shell` (rammen) og `ui` (generelle komponenter), ellers under området de hører til | Lett å se hva som er v2 sitt, og v1 sine nøkler blir stående urørt |
| 2026-12-05 | `Sheet`, `ConfirmDialog` og søket bygger på `<dialog>`; `Menu`, `Combobox`-listen og toastene på `popover` | Nettleseren gir fokusfelle, Escape, inert bakgrunn og øverste lag. Ingen z-index-kamp, og lister klippes aldri inne i et ark. |
| 2026-12-05 | Bare ett `Sheet` om gangen: å åpne ett lukker det forrige. `confirmDialog()` kan åpnes over et ark. | Planen sier aldri ark oppå ark. Bekreftelse før sletting fra et redigeringsark trengs likevel. |
| 2026-12-05 | `Menu` viser de samme valgene i et `Sheet` på telefon | Små popover-menyer er vanskelige å treffe med tommelen. Langt trykk kommer med `TreeCanvas` i fase 3. |
| 2026-12-05 | Uten innlogging viser v2 en melding med lenke til v1 sin innlogging i stedet for siden. Stilguiden virker uten innlogging. | v2 har ingen innloggingsskjerm før fase 6. Innlogging og utlogging i en annen fane plukkes opp med `storage`-hendelsen. Utlogget der: alle data glemmes. |
| 2026-12-05 | Playwright kjører i Docker på dev-serveren (`web-e2e`) mot Vite-serveren, med API-et fakket i testen | Ingen database eller innlogging trengs, og bildene blir like hver gang. Kjøres for hånd før deploy, som API-testene. |
| 2026-12-05 | Skjermbilder per seksjon i stilguiden, ikke hele siden, og de committes (1,8 MB) | En endret komponent gir bare de bildene som faktisk endret seg i diffen |
| 2026-12-05 | `v2Path()` for lenker til sider v2 ikke har ennå | SvelteKit sin typede `resolve()` godtar bare ruter som finnes. `[...rest]` fanger stien og lenker til v1. |
| 2026-12-05 | Sanntidsklienten venter lenger for hver gang når strømmen slutter med en gang | En proxy som stenger strømmen straks, ville ellers gitt en tett løkke av nye tilkoblinger |
| 2026-12-05 | Familie = innen tre familierelasjoner fra din egen kontakt (ektefelle → svigerforelder → svigerforelders søsken) | Tar med svigerfamilien og søskenbarn, men ikke hele slekta til svigerfamilien. Tallet står i `closeness.ts` (`FAMILY_HOPS`). |
| 2026-12-05 | Kontekstlinjen velges i fast rekkefølge: relasjon til deg, relasjon til nærmeste familiemedlem, relasjon til en du følger, gruppe, annen relasjon, starten av «hvordan dere møttes» | Den mest personlige forklaringen vinner. Backend sender en strukturert linje (`ContextLine`), og appen setter ord på den, så den kan oversettes. |
| 2026-12-05 | Kontekstlinjen er kjønnsnøytral («Forelder til Line», ikke «Svigerfar») | Kontaktene har ikke kjønn. «X til Y» er presist og trenger ingen nye data. |
| 2026-12-05 | Grupper følges med `companies.is_followed`, felles for familien som `is_favorite` | Samme modell som for personer. Medlemmer av en fulgt gruppe regnes som nære. |
| 2026-12-05 | Personlisten henter alle på én gang (`GET /api/contacts/directory`) og filtrerer i appen | Omtrent 450 personer, 40 ms og 225 kB (lite etter gzip). Søk og filter blir umiddelbare, uten sideinndeling. |
| 2026-12-05 | Backend laster kontraktene ved kjøring fra fase 3: rutene leser input med zod (`http/parse.ts`). Imaget kopierer `shared/contracts/src` og installerer zod ved siden av, og dev monterer mappen. | Erstatter «bare som typer» fra fase 1. v1 sender tall og tomme felt litt ulikt, så skjemaene er romslige inn (tekst trimmes, tom tekst blir null, tall kan komme som tekst) og strenge ut. |
| 2026-12-05 | Personer, kontaktfelt, relasjoner og adresser skrives bare av `domain/contacts`, `domain/relationships` og `domain/addresses`. v1-rutene kaller tjenestene. | Samme regler og hendelser for v1, v2 og AI-nøkler. Sperrehaken for tabelleierskap gikk fra 297 til 280. Etiketter (`contact_labels`) skrives fortsatt av v1-ruten til det området flyttes. |
| 2026-12-05 | Strengere enn v1: begge personene må være synlige for den som skriver, og to personer har bare én relasjon (også motsatt vei gir 409) | Ingen kan endre eller koble til en privat eller sensitiv person de ikke ser. Det fantes ingen relasjoner begge veier i dev-dataene. |
| 2026-12-05 | Broen `v1.changed` er stille når en tjeneste allerede har sendt hendelser for forespørselen (én `ctx` per forespørsel) | Ellers ville hver skriving gjennom en flyttet v1-rute gitt to sanntidsmeldinger |
| 2026-12-05 | Synlighet «family» regnes som delt, som i v1 | `visibleContacts` godtok bare «shared», så slike personer manglet i v2 for andre enn den som laget dem. Ingen slike i dev nå, men verdien finnes i databasen. |
| 2026-12-05 | Endringer i relasjoner, grupper og innlegg gjennom v1 oppdaterer også personlisten (`ALSO_SHOWN_IN` i sanntidsabonnenten) | Listen viser kontekst fra relasjoner og grupper, og når noen sist ble nevnt |
| 2026-12-05 | Slektstreet henter hele grafen (`GET /api/relationships/graph`) og regner ut hvem som vises, hva de er for personen i midten og hvor de står i appen (`lib/domain/tree.ts`) | Visning, generasjoner, filter og «Rediger» blir umiddelbare uten nye kall, og reglene testes uten nettleser. Grafen er liten (personer og relasjoner, ingen detaljer). |
| 2026-12-05 | Ordene i treet er kjønnsnøytrale: «Besteforelder», «Onkel/Tante», «Oldeforelder», og «Partner til Ola» for inngifte | Kontaktene har ikke kjønn (som kontekstlinjen). Utkastets «Farmor» krever kjønn og side. Kortene er 124 px brede så ordet og alderen får plass. |
| 2026-12-05 | Filteret i treet skjuler døde og relasjonskategorier (Familie, Sosialt, Jobb). Minikart og «Skjul denne grenen» fra utkastet: minikartet er med, grenskjuling er utsatt. | Kategoriene gir Nettverk-visningen mening. Å skjule en gren krever lagring av valget, og ingen har bedt om det. |
| 2026-12-05 | Arbeidsflater fyller hele plassen ved menyen (`pageMeta.bleed`), og menyen og panelet ved siden av kan dras bredere (`ResizeHandle`, bredden huskes i `localStorage`) | Treet trenger hele skjermen. Lange ord som «Nevø/Niese» får plass, og raden med relasjoner stables når panelet er smalt og på telefon. |
| 2026-12-05 | Skjemaene for person, kontaktfelt, adresse og relasjon er ark i `lib/domain` som både personsiden og treet åpner. «Rediger» venter på personens detaljer før arket åpnes. | Ett sted per skjema, og arket åpner aldri tomt |
| 2026-12-05 | Typer som sider bruker, ligger i `.ts`-filer (`lib/ui/menu.ts`, `PickPerson` i `people.ts`, `EditRelation` i `relations.ts`), ikke i `<script module>` i en komponent | ESLint med typeinformasjon ser ikke typer som eksporteres fra `.svelte`, og gjør dem til `any` |
| 2026-12-05 | Personsiden: fanene Tidslinje og Bilder kommer med fase 4, gavekortet med fase 5 | De trenger `domain/posts` og `domain/gifts`. Personsiden viser de nyeste innleggene som et kort til da. |
| 2026-12-05 | Varsler, varselinnstillinger, unntak per person og push-abonnement skrives bare av `domain/notifications`. v1-ruten er flyttet til `http/routes/notifications.ts`, og `utils/notification-prefs.js` sender videre til tjenesten. | Ett sted avgjør hvem som får varsel (kapittel 5). Sperrehaken gikk fra 280 til 269. Hvordan innleggsvarsler lages, flyttes i fase 4 og er ikke endret her. |
| 2026-12-05 | «Kun favoritter» for bursdager og jubileer betyr nå «nær» (`closeness.ts`): familie, de du følger og medlemmer av grupper du følger. Teksten heter «Familie og de du følger». | Samme regel som tidslinjen. Strengere enn v1: en annens private person gir ikke lenger varsel med denne innstillingen. Med «Alle» er det som før. |
| 2026-12-05 | Sanntid om varsler og egen konto (`notification.changed`, `account.changed`) går bare til den brukerens tilkoblinger, på alle enhetene | Andre i familien trenger ikke hente noe på nytt, og ser ikke at du fikk et varsel. «Merk som lest» sender alltid hendelsen, så broen ikke sender til hele familien. |
| 2026-12-05 | v2 henter varsler fra `GET /api/notifications/feed`: hvert varsel er merket om det handler om andre enn de nære, og varsler om noe du ikke ser nå (sensitiv modus, private personer og innlegg) er utelatt. v1 sin liste er uendret. | Samme «Nære \| Alle» som tidslinjen, avgjort av backend med samme sirkel. Et varsel som ikke nevner noen (minner, påminnelser uten person), regnes som nært. |
| 2026-12-05 | Varsellisten har «Nære \| Alle» og «N varsler om andre · Vis» til slutt, som tidslinjen. Tallet på bjella teller uleste om de nære, og «Merk alle som lest» gjelder alle. | Bjella skal ikke lyse for noe du har valgt bort i listen. Å åpne et varsel merker det som lest og går dit lenken peker. |
| 2026-12-05 | Varsler grupperes i I dag, I går og Tidligere, med klokkeslett i dag og «for X siden» ellers. Setningen per type lages i appen (`lib/domain/notifications.ts`, vist av `NotificationRow`) fra v1 sitt format. | Backend lagrer navn og data, ikke ferdig tekst, så varselet kan vises på brukerens språk |
| 2026-12-05 | På telefon ligger «Merk alle som lest» og innstillinger som ikonknapper ved «Nære \| Alle», siden sideoverskriften er i topplinjen der | Handlingene må nås på telefon. På desktop står de i overskriften, over listen. |
| 2026-12-05 | Navn, e-post, språk, sensitiv modus og AI-nøkler skrives av `domain/auth` (`account.ts`, `api-tokens.ts`), som v1-rutene kaller. Innlogging, tofaktor, passnøkler og økter blir i `routes/auth.js` til v2 får egen innloggingsskjerm. | Det v2 sine innstillinger skriver, går gjennom én tjeneste med kontrakter og tester. Sikkerhetsflytene flyttes samlet, ikke bit for bit. Sperrehaken gikk fra 269 til 264. |
| 2026-12-05 | Strengere enn v1: fornavnet kan ikke lagres tomt | v1 godtok tom tekst og viste da et navnløst medlem. Ingen andre regler for profil eller AI-nøkler er endret. |
| 2026-12-05 | Endret navn, språk og AI-nøkler sendes som `account.changed` til brukerens andre skjermer. Sensitiv modus sender ingenting. | Språket byttes på telefonen når det endres på PCen. Sensitiv modus gjelder bare økten (enheten) den slås på i. |
| 2026-12-05 | Innstillinger i v2 er fire sider: Profil (`/profile`), Varsler, Sikkerhet og AI-tilgang (`/settings/…`). På telefon er `/settings` en oversikt med lenker. På PC står seksjonene som en meny ved siden av siden, og menyen kan dras bredere (`ResizeHandle`, `settings-menu`). | Én ting per side på telefon og rask veksling på PC, som resten av v2. `/profile` er der navnet nederst i menyen allerede peker. |
| 2026-12-05 | Administrasjon (medlemmer, invitasjoner, familieportal, sirkler, betrodde IP-er og verktøy) blir i v1 til «Admin» i fase 6. Oversikten og menyen i innstillinger lenker dit for administratorer. | Det er en egen oppgave i planen. Ingenting er tatt bort. |
| 2026-12-05 | `SettingRow` (etikett, hint og kontroll, stables når kortet er smalere enn 34rem) og `ToggleGroup` (flere av/på-knapper, brukt for app, push og e-post) ligger i `lib/ui` | Alle innstillingssidene bruker samme rad. De er ikke lagt inn i stilguiden `/_ui` ennå, for å unngå konflikter mens flere jobber i den. |
| 2026-12-05 | Varselinnstillingene har én rad per type med hvem (nedtrekk) og hvordan (app, push, e-post). Kanalene skjules når typen står på «Ingen». Unntak legges til med personvelgeren og redigeres i et ark med «Regel \| Alltid \| Aldri» per type. Alt lagres med en gang. | Tabellen fra v1 passer ikke på telefon. Uten «Lagre»-knapp kan ingen endring glemmes. |
| 2026-12-05 | Push på denne enheten registrerer v1 sin `/sw.js` (bare push) med scope `/` | Én service worker for begge versjonene, så et abonnement virker uansett hvilken versjon som er åpen. v2 får egen service worker først når den trenger å virke uten nett. |
| 2026-12-05 | Profil: språket lagres på brukeren og byttes med en gang, temaet gjelder enheten. Sensitivt innhold slås på for valgt tid (4 timer, til midnatt, en uke, til jeg slår av), som i v1. Bilde byttes på personsiden. Å bytte husholdning laster appen på nytt. | Alt fra kontosiden i v1 er med. Ny innlasting ved bytte gjør at ingenting fra den forrige familien blir liggende i hurtigbufferen. |
| 2026-12-05 | «Logg ut» i v2 avslutter økten på serveren (`POST /api/auth/logout`) og tømmer hurtigbufferen | Som i v1, og ingen data blir liggende i minnet etter utlogging |
| 2026-12-05 | Sikkerhet bruker v1 sine ruter uendret: passord (logger ut andre enheter), tofaktor med QR-kode og reservekoder, passnøkler (WebAuthn skrevet for hånd, kontrakten `PasskeyRegistrationOptions`, ingen ny avhengighet) og økter. Reservekoder og AI-nøkler vises én gang, og arket glemmer dem når det lukkes. | Ingen sikkerhetsregler er endret. Det som ser svakt ut i v1, står som åpne spørsmål i stedet for å endres stille. |
| 2026-12-05 | AI-tilgang vises bare for administratorer, som serveren krever. Loggen viser metode, sti og status per kall, og «Trekk tilbake» spør først. Medlemmer ser en forklaring. | Samme regler som v1 |
| 2026-12-05 | «Åpne i gamle versjonen» fra `/settings/security` går til v1 sin `/profile` (`V1_FALLBACK` sjekker hele stien først). Tid midt i en setning skrives med `formatAgoInline` («aktiv i dag», «brukt torsdag»). | Sikkerhet ligger under profilen i v1. `formatAgo` begynner med stor bokstav fordi den ofte står alene. |
| 2026-12-05 | Grupper, medlemskap og gruppebilder skrives bare av `domain/groups` (eier av `companies`, `contact_companies` og `company_photos`). v1-rutene for grupper kaller tjenesten, og hver skriving sender `group.changed`. | Samme regler og hendelser for v1 og v2. Sperrehaken gikk fra 280 til 265. Sletting og sammenslåing av personer i `routes/contacts.js` skriver fortsatt `contact_companies` (tre advarsler) til de flyttes til `domain/contacts`. |
| 2026-12-05 | Gruppesiden viser familier når gruppen er en klasse, skole, et lag eller en klubb, eller når en forelder til et medlem også er medlem. Et medlem er barn når det har foreldre, er under 18, eller (uten kjent alder) ikke har noen rolle. | Utkast 07 viser barn med foreldre. Regelen står ett sted (`domain/groups/families.ts`) og er testet. En arbeidsplass åpner på «Personer». |
| 2026-12-05 | «Kommer» på gruppesiden viser bursdager de neste 60 dagene (barna i en familiegruppe, ellers medlemmene), og fanen Hendelser viser hele året. Egne gruppehendelser som «Juleavslutning» er ikke laget. | Bursdager finnes i dataene. Egne hendelser trenger en ny tabell, og det avgjør eieren (åpent spørsmål). |
| 2026-12-05 | Gruppesiden: fanen Tidslinje og knappen «Innlegg» fra utkastet kommer med fase 4 | De trenger `domain/posts`, som personsiden |
| 2026-12-05 | Gruppesiden har nå fanen Tidslinje og knappen «Innlegg». Tidslinjen viser innleggene i gruppen og gruppene under den (som v1), og fanen vises bare når det finnes innlegg (`post_count` i `GroupPage`, telt med samme synlighet som tidslinjen). `GET /api/posts/timeline?group=` filtrerer i tjenesten. Et innlegg skrevet der hører til gruppen (`company_uuid`). `PostCard` lenker til gruppen, men ikke når man står i den. | Utkast 07. Samme regel som på personsiden: faner finnes bare når det er noe i dem. |
| 2026-12-05 | Du vises som «Deg» på egen rad i familiekortet, ikke «Deg og Ola» på én rad som i utkastet | Hver forelder får sin lenke, og det er ingen sammenslått tekst å oversette |
| 2026-12-05 | Kartet bruker Leaflet 1.9.4 (BSD-2-Clause) fra npm, lastet først når et kart vises, og kartfliser fra OpenStreetMap som i v1 (`tile.openstreetmap.org` med kreditering). Mørkt tema demper flisene med et filter. Nåler som ligger tett, samles av en liten funksjon i `lib/ui/map.ts`, ikke av et tillegg. | Samme bibliotek og fliser som v1 (som hentet Leaflet fra unpkg), men pakket inn og bare på sidene som har kart. Ingen nøkkel eller konto. Testene svarer med en tom flis i stedet for OpenStreetMap. |
| 2026-12-05 | `GET /api/addresses/map` viser bare personer den som spør kan se (`visibleContacts`) | Strengere enn v1, som viste alle adresser med koordinater. Samme regel som resten av v2. |
| 2026-12-05 | Kartet: søk, «Nære», skjulte lag og valgt sted ligger i adressen (`?q=&show=close&hide=&at=`), og utsnittet huskes i `localStorage` som i v1. v1 sitt fotolag (bilder med GPS) kommer med fase 4. | Lenken fra personsidens lille kart åpner riktig sted. Bildene hører til `domain/posts`. |
| 2026-12-05 | Ferdig når for grupper og kart: gruppesiden kan brukes på telefonen, Følg og Slutt å følge vises med en gang og på en annen enhet, og kartet viser folk og åpner en person | Testet i `web/e2e/groups.spec.ts` (bilder på telefon og desktop, `group.changed` over sanntid, trykk på nål og navn) |
| 2026-12-05 | Gaver: v1-rutene leser med `domain/gifts/queries.ts` og skriver gjennom `domain/gifts/service.ts`. Svarene er som før, og det ble testet i `test/api/gifts.test.ts` før koden ble flyttet. Skraperen for produktsider blir liggende i ruten. | v1 og v2 får de samme reglene. Skraperen leser en nettbutikk, ikke databasen. |
| 2026-12-05 | Gavehendelser: `gift.order.changed` (med personene på gaven før og etter), `gift.event.changed`, `gift.product.changed`, `gift.wishlist.changed` og `gift.share.changed`. I sanntid oppdateres alt under `['gifts']`, og personsidene til dem som står på en endret gave. | Om personsiden viser gavekortet, avhenger av gavene og anledningene |
| 2026-12-05 | Nye regler i gavetjenesten: bare gaver du kan se, kan endres eller slettes (en annens idé og en overraskelse til deg selv gir 404). Ukjente verdier for status, type og pris gir 400 i stedet for databasefeil. Butikklenker kan bare slettes i egen familie. | v1 sjekket bare familien (tenant), så en idé eller en overraskelse kunne endres av den som ikke skulle se den |
| 2026-12-05 | En idé som velges fra et ønske, peker tilbake via `gift_wishlist_items.fulfilled_by_order_id`. Kolonnen fantes fra før, men var ubrukt. «Oppfylt» settes fortsatt for hånd. | Planleggingen kan vise «fra ønskelisten» og historikken «Valgt som idé», uten migrering |
| 2026-12-05 | Gaveplanen (`GET /api/gifts/planning`) tar med dem anledningen gjelder, alle som har en gave fra familien ved den, og for anledninger som gjelder alle (jul, uten hedrede) alle som fikk noe ved forrige anledning av samme slag. Løse ideer uten anledning teller for dem som står på planen. «Klar» er kjøpt, pakket eller gitt, og «Brukt» summerer prisen på disse. | Julen er de samme menneskene år etter år, og planen må vise hvem som ennå mangler gave |
| 2026-12-05 | «Dere» er familiens medlemmer (`tenant_members`, også barn uten innlogging). En gave er «fra dere» når den er utgående, eller når et medlem står som giver. | Samme husstand som v1 bruker for «Legg til husstand» |
| 2026-12-05 | Gavekortet på personsiden (`sections.gifts`): «gir gaver til» betyr en gave fra familien de siste tre årene. Anledninger er jul (hvis de har fått julegave før), bursdag (hvis de har fått bursdagsgave før) og anledninger der de er hedret eller har en gave planlagt. Kortet vises når anledningen er under 42 dager unna. Innholdet hentes fra `GET /api/gifts/history/:uuid`. | Profilen sier bare om kortet skal vises, så personsiden henter ikke gavedata for de 90 % som ikke har kort |
| 2026-12-05 | Innsikten i gavehistorikken sendes som data, ikke tekst: et ord som går igjen i familiens gaver ved samme slags anledning flere ganger på rad («Lego», tre jular), og antall åpne ønsker. Ønsker som ligner noe personen alt har fått (felles langt ord, også inni sammensatte ord), merkes. Appen setter ord på det. | Reglene testes uten nettleser, og teksten følger språket |
| 2026-12-05 | Gavesiden i v2 viser planen for én anledning (`/gifts?event=`, ellers den neste), og valgt person står i adressen (`?person=`). Historikken står ved siden av planen fra 980 px og kan dras bredere (320–640 px). På mindre skjermer er den et ark. På bred skjerm vises den første på planen når ingen er valgt. | Lenker og tilbakeknappen virker, og panelet er aldri tomt på desktop (utkast 03) |
| 2026-12-05 | «Brukt» vises uten budsjett («av 9 000» i utkastet) | Det finnes ikke noe budsjett i datamodellen. Om det skal lages, er et åpent spørsmål. |
| 2026-12-05 | Nye gaver i v2 deles med familien: bryteren «Delt med familien» står på i arket («Skjules for mottakeren til den er gitt»), og «Velg» fra et ønske deler også. Mottakeren ser fortsatt ikke en gave til seg før den er gitt (`domain/gifts/access.ts`). «Snart» på Hjem teller nå gaver etter samme regel, så en overraskelse ikke telles for den som skal få den. Uten `visibility` lager backend en privat gave som før, så v1 og AI-nøkler er uendret. Gitte gaver deles alltid. | Eier: «gaver er jo en familieting», så begge foreldrene ser planen. Erstatter «private som i v1» fra fase 5. Overraskelsen er testet i `test/api/gifts.test.ts` i planen, historikken, hendelsen og «Snart». |
| 2026-12-05 | En gave dere gir, er fra familiens medlemmer til du endrer det. Bytter du til «Vi får», bytter sidene plass. Grupper (firma) som giver eller mottaker beholdes når en gave endres, men kan ikke legges til i v2 ennå. | Som regel gir hele familien. Firmagaver er sjeldne og finnes mest i importerte data. |
| 2026-12-05 | `ProductPicker` (lib/domain) finner et produkt på serveren, lager et produkt av en innlimt butikklenke (siden leses), eller bruker det som ble skrevet som tittel uten produkt. «Bytt produkt» bruker den samme, og kan lage et nytt produkt med bilde fra kameraet. | De samme tre veiene som v1s produktvelger, i én Combobox |
| 2026-12-05 | Kamera og bildevalg i «Bytt produkt» og produktarket er en enkel `<input type="file" capture>` | `PhotoInput` lages i fase 4 samtidig. Byttes til `PhotoInput` når fase 4 er slått sammen (gjort, se lenger ned). |
| 2026-12-05 | v1-adressen `/gifts/planning` sender videre til planen i v2 (`/gifts/events/:uuid` viser planen under Hendelser, se lenger ned). Deling av ønskelister med lenke gjøres fortsatt i v1 (lenke fra Ønskelister), og den offentlige ønskelistesiden er uendret. | Planen erstatter hendelsessiden og idélisten. Delingen flyttes sammen med den offentlige ønskelisten i fase 6. |
| 2026-12-05 | Statusnavnene fra v1 brukes («Pakket inn», ikke «Pakket» som i utkastet) | Samme ord i v1 og v2 frem til byttet |
| 2026-12-05 | `PageHeader` fikk `phoneTitle`, og `Segmented` fikk `nav`: piller som rulles sideveis på telefon, og vanlige lenker med `aria-current="page"`. Ny `Thumb` i `lib/ui` for små produktbilder. | Gavesidene har anledningen som tittel på desktop og «Gaver» i toppfeltet på telefon (utkast 03) |
| 2026-12-05 | Innlegg, media, kommentarer og reaksjoner skrives bare av `domain/posts/service.ts`. De fem stedene som laget innlegg (appen, portalen og tre i MomentGarden-importen) kaller `createPost`. «Skjerm» i planen er appen: signage leser bare. | Samme synlighet, hendelser og varsler uansett hvor innlegget kommer fra. Sperrehaken for tabelleierskap gikk fra 280 til 234. Sammenslåing og sletting av personer (`routes/contacts.js`) skriver fortsatt til innleggstabellene til det området flyttes. |
| 2026-12-05 | Hvem som varsles om innlegg og kommentarer, avgjøres av abonnenten `events/subscribers/notifications.ts` etter commit, med én regel per kilde (`RULES`): appen og AI-nøkler varsler som medlem, portalen som gjest, import og system varsler ingen | Reglene står ett sted og testes per kilde. Import av gamle bilder ga før ingen varsler, og skal fortsatt ikke gi det. Åpne skjermer får likevel sanntidsmeldingen. |
| 2026-12-05 | Varsler om innlegg fra portalen går til dem som kan se innlegget og har samme form som andre (`uuid\|bilde\|tekst`, med de første 120 tegnene) | v1 sendte til alle aktive medlemmer med tom tekst. Et portalinnlegg er alltid delt, så mottakerne er de samme. |
| 2026-12-05 | `asSource(ctx, 'import')` gir import sin egen kilde, og v1-broen er stille også for den opprinnelige `ctx` | Importen går gjennom de samme tjenestene, men varsler ingen, og én forespørsel gir fortsatt bare én sanntidsmelding |
| 2026-12-05 | «Nære» i tidslinjen avgjøres i backend (`GET /api/posts/timeline`): et innlegg er nært når det handler om eller nevner en nær person, gjelder en gruppe du følger, eller ikke handler om noen bestemt. Hvem som skrev det, teller ikke. | Kari sitt innlegg om en kollega handler om kollegaen. Sidene blir alltid fulle, og `others` sier hvor mange som ble utelatt mellom første og siste innlegg på siden, med de første navnene. Bla videre med markør (`post_date`, `id`), ikke sidetall. |
| 2026-12-05 | Minner: `GET /api/posts/memories/day` gir dagen eller uka rundt (tre dager hver vei) i tidligere år. Dagens høydepunkt velges i `domain/posts/memories.ts`: nære først, så bilder, en tekst, og et annet år enn gårsdagens. Aldri det samme som i går. | Reglene er rene funksjoner med enhetstester. Høydepunktet er det samme hele dagen og bytter neste dag. |
| 2026-12-05 | «Ikke vis igjen» lagres per bruker i den nye tabellen `memory_hidden` og gjelder hele Minner, ikke bare høydepunktet. Det kan angres. | Ingen data slettes. De andre i familien ser fortsatt minnet. |
| 2026-12-05 | «Snart» (`GET /api/calendar/upcoming`): bursdager for nære (ikke deg selv eller døde), livshendelser merket «påminn hvert år», og gaveanledninger som jul med «N av M gaver klare». Gavestatus for en bursdag er enkel: fra en bursdagshendelse i Gaver innen en uke fra dagen. | Gaver får egen tjeneste i fase 5 og kan gi bedre status da. Gruppehendelser kommer med grupper i fase 6. |
| 2026-12-05 | Tidslinjen i v2 viser innlegg med `PostCard`: overskriften sier hvem som skrev og hvem det handler om («Kari med Ella og Ola», «Ola om Leif», «Ola nevnte Marte Haugen»). Nære vises med fornavn, andre med fullt navn. Kommentarer leses og skrives i v1 til v2 har dem; ⋯ åpner innlegget i v1. | Utkastets overskrift med data som finnes. Kommentarer er en egen oppgave og ikke del av fase 4. |
| 2026-12-05 | `Composer` lagrer omtaler som v1 (`@[uuid:Navn]`) og laster opp bildene etter at innlegget er laget (v1s to steg). Feiler bare bildene, er innlegget delt og en melding sier det. | v1 viser innleggene likt, og teksten går ikke tapt |
| 2026-12-05 | `Composer` er tegnet om etter v1s «Nytt innlegg», med Klar-utseendet: forfatterlinje («Kari Nordby → Ella» eller gruppen), brikker for hvem som ser innlegget og for dagen, et stort tekstfelt uten ramme, bilder og personer som brikker, og en verktøylinje nederst (bilder, kamera på telefon, merk personer, sted) med «Del» til høyre. På desktop er det en dialog midt på skjermen, i den brede størrelsen (`lg`, 640 px; v1 var 500 px og 440 px ble trangt). På telefon fyller det skjermen, og «Del» står øverst, der tastaturet ikke dekker knappen. Tittelen er alltid «Nytt innlegg». | Eier syntes v1s skjema var finere. v2s så ut som et vanlig skjema. |
| 2026-12-05 | Hvem som ser innlegget bruker v1s valg (Alle, Familie og Bare meg, med v1s forklaring under) og brukerens kretser fra `GET /api/circles/mine` (kontrakten `MyCircles`). Valget er en meny også på telefon (`Menu inSheet`), fordi et nytt ark ville lukket skrivearket. | Samme valg som i v1, og ingen ny logikk i backend |
| 2026-12-05 | Dagen er «I dag» til man velger en annen (datovelgeren åpnes fra brikken). Har det første bildet en EXIF-dato og dagen ikke er valgt, får innlegget den datoen etter opplastingen (`suggestedDate`, som v1). Feiler bildene i et innlegg uten tekst, slettes det tomme innlegget igjen (som v1). Med tekst er innlegget delt, og en melding sier at bildene ikke kom med. | Som v1. Gjør unntak fra raden over for innlegg uten tekst. |
| 2026-12-05 | Personer kan merkes uten å nevnes i teksten («Merk personer», en `Combobox`). Den innlegget handler om står i forfatterlinjen og kan ikke fjernes i skjemaet. Lukker man med tekst, bilder eller sted, spør skjemaet før noe forkastes (`Sheet beforeClose` og `confirmDialog`). | v1 har merking og spør før forkasting. Hvem innlegget handler om er gitt av siden man skriver fra. |
| 2026-12-05 | Nye valg i `lib/ui` for skrivearket: `Sheet` med `full`, `beforeClose` og `action`; `Menu` med `inSheet` og `hint`; `Chip` med `iconEnd` og `active`; `Textarea bare`; `PhotoInput bare` med `pick()`, `shoot()` og `add()`; og trykket utseende på `IconButton` (`aria-pressed`). De vises ikke på `/v2/_ui` ennå. | Utvidet det som fantes i stedet for å lage nye komponenter. Ikke på `/_ui` ennå, for å unngå konflikter i stilguidebildene mens flere jobber samtidig. |
| 2026-12-05 | Sidene åpner skjemaet med `start` (`text`, `photos` eller `place`) i stedet for `photosFirst`. «Bilder» prøver å åpne filvelgeren med en gang. | Ett valg for hvor man begynner, fra knappene i `ComposerPrompt` |
| 2026-12-05 | Ikke med fra v1s skjema ennå: dokumenter, «sensitivt», lenkeforhåndsvisning mens man skriver, og «Tagg medlemmer» i en gruppe | Egne oppgaver. Eier må si om de trengs. |
| 2026-12-07 | Kretser og merkelapper ligger i v2 under Innstillinger, som to fliser for administratorer (`/settings/circles` og `/settings/labels`). I v1 lå de under Administrasjon. Sidene bruker v1-rutene med nye kontrakter (`circles.ts`, `labels.ts`) og API-tester. Ingen ny tabell eller ny logikk i backend. | Samme data og regler som v1. Tabellene skrives fortsatt av v1-rutene til `domain/circles` og `domain/labels` finnes, som før. |
| 2026-12-07 | Skriveskjemaet og Kretser leser de samme kretsene: begge spørringene ligger under `['circles']` (`queries/circles.ts`), og en endret krets gjør også `['posts']` utdatert, fordi den endrer hvem som ser innlegg. `MyCircles` er flyttet fra `posts.ts` til `circles.ts`. | En krets som lages eller endres i innstillingene, vises i «Hvem ser innlegget» med en gang |
| 2026-12-07 | Merkelapper: listen, så én merkelapp om gangen (`?label=`) med personene, der man kan legge til og fjerne. v1s to lister side om side med Flytt og Kopier er blitt arket «Flytt eller kopier» (til hvilken merkelapp, flytt eller kopier, og hvem). Fargen velges blant v1s åtte farger, og en annen farge fra v1 beholdes. «Konverter til gruppe» og Slett ligger i ⋯-menyen. Nye deler i `lib/domain`: `CircleSheet`, `LabelSheet`, `LabelTransferSheet` og `LabelGroupSheet`. | Én kolonne virker på telefon, og ingenting fra v1 er tatt bort |
| 2026-12-07 | Merkelapper vises ennå ikke på personsiden i v2, og personlisten kan ikke filtreres på dem | Var ikke del av oppgaven. Eier må si om det trengs. |
| 2026-12-08 | Eksport ligger i v2 under Innstillinger, som en flis for administratorer (`/settings/export`), med det v1 kunne: bare data med en gang, full sikkerhetskopi med bilder som lages i bakgrunnen og hentes én gang, kryptering med passord (som kan hoppes over per nedlasting) og eksportloggen. Passordet skrives to ganger. | Som v1. En sikkerhetskopi ingen kan åpne, er verre enn ingen. |
| 2026-12-08 | Sikkerhetskopien har hver tabell i husstanden, rad for rad med alle kolonner, i `tables/<tabell>.json` i ZIP-filen, ved siden av v1s lesbare filer. Listen står i `backend/src/domain/export/tables.ts`: en tabell er enten med, eller i `LEFT_OUT` med grunnen. `test/api/export.test.ts` feiler når en tabell i databasen mangler i begge, og når en kolonne som ser hemmelig ut, er med. Manifestet (versjon 2.0) har antall rader per tabell, siste migrering og hva som ikke er med. | v1s eksport manglet mye: `group_dates`, `posts.place`, `memory_hidden`, kretsene og medlemmene deres, flere hedersgjester på en gaveanledning, deling av ønskelister, husstanden og medlemmene, varselinnstillingene, portalgjester, fotobøker, infoskjermer, oppgaver, papirkurven og mange kolonner (sensitiv, forfatter, sted, bildedata). Med én fil per tabell kommer nye kolonner med av seg selv. |
| 2026-12-08 | Ikke med i sikkerhetskopien: økter og portaløkter, passnøkler, AI-nøkler, push-abonnementer, varsellisten, serverens innstillinger (`system_settings`), IP-bufferen og migreringstabellene. Fra tabellene som er med, tas bare hemmeligheter ut: passord-hasher, tofaktor, koder og tokenene i delingslenker. | Innlogginger, nøkler og lenker lages på nytt etter en gjenoppretting. Serverens innstillinger deles av alle husstander og har hemmeligheter. Varslene peker på data som er med. Grunnene står også i manifestet. |
| 2026-12-08 | Eksportpassordet gjelder én husstand (`export_encryption_password:<tenant>` i `system_settings`). Det gamle, felles passordet gjelder fortsatt for en husstand som ikke har satt sitt eget. Status for krypteringen og eksportloggen er nå bare for administratorer, som resten av eksporten. | I v1 kunne en administrator i én husstand endre eller slå av krypteringen for alle. Loggen har IP-adresser. v1 viste siden bare til administratorer, så v1 merker ingen forskjell. |
| 2026-12-08 | Den fulle sikkerhetskopien tar med bildene til alt i papirkurven også | Papirkurven kan gjenopprettes i appen, så den hører med i en sikkerhetskopi |
| 2026-12-08 | Det finnes ingen gjenoppretting fra sikkerhetskopien i appen, heller ikke i v1 | Ikke del av oppgaven. Filene har id-er, siste migrering og en rekkefølge der det en rad peker på, kommer først, så en gjenoppretting kan lages. |
| 2026-12-05 | `PhotoInput` har ikke beskjæring ennå | Innlegg trenger det ikke. Profilbilde og «Bytt produkt» kan legge det til når de flyttes. |
| 2026-12-05 | «Snart» ligger under spørringsnøkkelen `['contacts', 'upcoming']`. Sanntidsabonnenten nevner den også når gaver eller livshendelser endres (`ALSO_SHOWN_IN`). | Endringer i personer, gaver og hendelser oppdaterer kortene uten egen kode. Fase 5 må beholde koblingen når gaver får egne hendelser. |
| 2026-12-05 | Hjem: lenken «Kalender», «Del med Line» i Minner og «Søk i tidslinjen» fra utkastene er ikke laget | Det finnes ingen kalender- eller delingsside i v2 ennå, og søket finnes i `SearchPalette` |
| 2026-12-05 | Plusset og knappene på Hjem åpner `Composer` i v2 (`/?compose=post` og `/?compose=photos`). Et minne åpnes i et ark med `PostCard`; i ny fane åpnes det i v1. | Bilder og innlegg er det som oftest registreres på telefonen, og nå finnes skjemaet her |
| 2026-12-05 | Statusen for innlogging og sanntid som var Hjem fram til fase 4, ligger nederst på «Mer» (`ConnectionStatus`) | Den trengs fortsatt for å sjekke sanntid bak prodproxyen |
| 2026-12-05 | Fanene Tidslinje og Bilder på personsiden vises bare når de har innhold (`?tab=timeline`, `?tab=photos`). Tidslinjen der viser alt om personen, uten «Nære \| Alle». Bilder er bildene fra innlegg (v1s galleri). | Som utkast 02 og 02b: faner finnes bare når det er noe i dem |
| 2026-12-05 | Bilder over tekst bruker tokenene `--photo-scrim` og `--on-photo` | Fargene står i `tokens.css` som alle andre farger |
| 2026-12-05 | Ingenting tas bort: alt i admin (husstand og medlemmer, opprydding, import og eksport, kretser og merkelapper) og alle fire egne sider (familieportal, infoskjerm, offentlig ønskeliste og fotobok) flyttes til v2 | Brukeren bruker alt (svar 5. desember). Planens «ta bort resten» gjelder ikke noe her. |
| 2026-12-05 | Gaver får budsjett per anledning, og planen viser brukt og hva som er igjen | Brukeren vil ha det. Budsjettet lagres i en ny kolonne eller tabell (bare tillegg). |
| 2026-12-05 | Grupper får egne datoer (for eksempel «Juleavslutning»), vist under «Kommer» og i fanen Hendelser | Brukeren vil ha det. Datoene lagres i en ny tabell (bare tillegg). |
| 2026-12-05 | Rekkefølgen i resten av fase 6: husstand og medlemmer først, så offentlig ønskeliste med delingslenke. Familieportal, fotobok og MomentGarden-import flyttes til fase 8 (etter byttet). | Brukeren: husstand og medlemmer er kjernen, og ønskelisten skal kunne sendes til besteforeldre nå. Portal, bok og import haster ikke. Dataene og API-et deres slettes ikke ved byttet. |
| 2026-12-05 | Bare de i husstanden logger inn. Invitasjon fra en administrator er eneste vei inn, og åpen registrering er av som standard (`registration_enabled` er `false` når innstillingen mangler). Bare de offentlige sidene som deles ut (som ønskelisten) virker uten innlogging. | Brukeren: «det er jo en familie-applikasjon». Prod har allerede registrering av, men en ny installasjon ville vært åpen. |
| 2026-12-05 | Ingen scrolling inni scrolling: på vanlige sider følger sidepaneler (som gavehistorikken) siden når den scrolles, uten egen scrollbar. Bare arbeidsflater der siden selv ikke scroller (slektstreet, kartet) har panel som scroller. Ark og dialoger kan scrolle innholdet sitt. | Brukeren liker ikke at man scroller i en boks inni en side som også scroller. |
| 2026-12-05 | Kartet holder på utsnittet. Det tilpasses nålene bare første gang (når ingen utsnitt er lagret), med «Tilpass»-knappen, når et sted velges fra listen eller en lenke (`?at=`) og ligger utenfor, og når et nytt søk bare finner noe utenfor utsnittet. Lag, «Nære» og et søk som finner noe innenfor flytter det aldri, og et trykk på en nål flytter det ikke. Et nytt søk fjerner valgt sted, så panelet viser treffene. Lagene i menyen er knapper med avkrysning. | Eier: «Kartet nullstiller seg om jeg velger grupper eller people». Et søk etter noe utenfor utsnittet ville ellers vist et tomt kart. Menyen viser avkrysning bare på knapper, så lagene viste ikke hva som var på. |
| 2026-12-05 | Kartet har et fotolag: bilder med GPS-posisjon fra filen, på innlegg du kan se (`GET /api/posts/map` i `domain/posts/queries.ts`, med samme synlighet og sensitive modus som tidslinjen). «Nære» følger tidslinjens regel. Laget er på som standard, som i v1, og kan skrus av under «Vis på kartet». Et bilde åpnes i panelet med tekst og personer, og «Åpne innlegget» viser innlegget med `PostCard` i et ark (`GET /api/posts/:uuid/view`). v1 sin `GET /api/posts/geo` bruker samme spørring. | Fotolaget ventet på `domain/posts` (fase 4). Ett sted avgjør hvilke bilder som vises. Strengere enn v1: personen et bilde handler om, vises bare når du kan se personen. `original_name` er borte fra v1-svaret, siden v1 sitt kart ikke brukte det. |
| 2026-12-05 | Nåler samles også på nærmeste zoom. En samling som zoom ikke kan skille (bilder tatt på samme sted), åpnes som en liste i panelet («3 på samme sted») i stedet for å zoome. En samling av bare bilder vises som en bunke med det første bildet. | Bilder tatt hjemme har nesten samme posisjon, og uten dette lå de oppå hverandre, så bare det øverste kunne trykkes på. |
| 2026-12-05 | «Bytt produkt» og produktarket bruker `PhotoInput` med `max={1}`: ett bilde, og et nytt erstatter det forrige («Velg bilde», «eller slipp det her»). Produktarket viser bildet produktet har ved siden av navnet til et nytt er valgt. Filer som ikke er bilder, avvises med en melding. | Samme bildefelt overalt, også slipp av filer på desktop. Ingen ny komponent. |
| 2026-12-05 | «Gave» i +-arket åpner gavearket i v2 (`/gifts?add=gift`): planen for neste anledning med arket åpent, og anledningen er valgt i arket | Som «Innlegg» og «Bilder», som åpner `Composer` på Hjem. Arket venter til planen er hentet, så anledningen er riktig. |
| 2026-12-05 | En anledning åpnet fra Hendelser har egen adresse, `/gifts/events/<uuid>` (samme som i v1), med samme plan, «Hendelser» som valgt pille og lenke tilbake til listen. Bytter du anledning der, blir du under Hendelser. Planlegging (`/gifts`) viser fortsatt den neste anledningen, eller `?event=`. Planen er `GiftPlan` i `lib/domain`, som begge sidene bruker. | Eier: «Når jeg går på en event, så hopper toggle tilbake til planning.» Adressen sier hvor du kom fra, og tilbakeknappen virker. |
| 2026-12-05 | I november og desember har bunnmenyen på telefon Gaver i stedet for Minner: Hjem, Personer, +, Gaver, Mer. Minner ligger da under Mer, og «Mer» lyser på Minner-siden. Datoen leses når appen lastes (`inBottomBar` i `lib/domain/nav.ts`). | Eier vil ha Gaver i bunnmenyen før jul. Personer brukes hele året, mens Minner er noe man blar i, og Hjem viser fortsatt dagens minne. Testet med frosset klokke i desember og juni. Stilguidens bilder er tatt 15. juni, sidebildene 5. desember. |
| 2026-12-05 | Når et innlegg får et annet publikum, sletter `removePostNotifications` i `domain/notifications/service.ts` varslene om det for dem som ikke lenger kan se det, og sender `notification.changed` til hver av dem. Abonnenten `events/subscribers/notifications.ts` skriver ikke lenger selv. | Bare eieren skriver til `notifications`. Bjella oppdateres nå med en gang for dem som mistet et varsel. Sperrehaken for tabelleierskap gikk fra 175 til 174, og regelen fikk en test. |
| 2026-12-05 | Innstillinger (`/settings`) viser seksjonene som fliser i to kolonner (én på telefon), også på desktop: farget ikon, tittel, én linje om seksjonen og pil, etter eksempelet fra Infoplakat. Administrasjon er en egen flis for administratorer og åpner v1. Under flisene ligger «Hurtiginnstillinger» med språk og tema. | Eieren ville ha finere fliser. Huben er nå den samme på alle skjermer, og sidene under har fortsatt tilbakelenke til den. |
| 2026-12-05 | Flisen er `Tile` med `icon`, ikke en ny komponent, og fargene er `IconTile` med nye toner. Fargene står som par i `tokens.css` (`--tile-blue` og `--tile-blue-subtle` osv., lys og mørk): myk flate med farget ikon, som de andre ikonflatene i appen. | Katalogen sier utvid det som nesten passer. Vil eieren ha helfargede flater med hvitt ikon, er det bare tokenene som endres. |
| 2026-12-05 | Språk og tema ligger både under «Hurtiginnstillinger» og på Profil, i den samme komponenten (`lib/domain/AppearanceSettings.svelte`) | Ett sted for logikken. Begge virker med en gang, uten ny innlasting. Profilflisen sier nå «Navn, e-post, sensitivt innhold og utlogging». |
| 2026-12-05 | Seksjonsmenyen ved siden av innstillingssidene på desktop (fra 1100 px) blir. Den har ikke eget rullefelt, og står fast bare når vinduet er høyt nok til hele menyen. | Raskt å bytte mellom seksjoner. Eieren vil ikke ha rullefelt inni rullefelt. |
| 2026-12-05 | «Logg ut» finnes bare på Profil, til høyre for «Rediger profil» i kortet øverst, og ikke lenger på Innstillinger eller nederst på Profil | Eieren ville ha den på profilen. Øverst ses den uten å rulle, både på telefon og desktop, og profilen nås fra avataren i toppfeltet og sidemenyen. |
| 2026-12-07 | En gruppes egne datoer («Juleavslutning», «Foreldremøte») lagres i en ny tabell, `group_dates`: gruppe, tittel, dato, og valgfritt klokkeslett og notat («I gymsalen, ta med kake»). Bare `domain/groups` skriver den, hver endring sender `group.changed`, og datoene slettes sammen med gruppen. | Bare tillegg (migrering 092). Gruppesiden oppdateres allerede i sanntid av `group.changed`. |
| 2026-12-07 | «Kommer» på gruppesiden viser bursdager og gruppens egne datoer de neste 60 dagene, de fire første. Samme dag kommer gruppens datoer først, etter klokkeslett. Fanen Hendelser viser det neste året, og «Tidligere» viser datoer som har vært, nyeste først. En dato legges til fra kalenderikonet på «Kommer», fra Hendelser eller fra ⋯-menyen, og åpnes for å endres eller slettes. | Som i utkast 07. Datoer som har vært, kan fortsatt rettes eller slettes. |
| 2026-12-07 | En dato hører til én gruppe og vises bare på dens side, ikke på over- eller undergruppenes. Den gjentas ikke hvert år, og den vises ikke i «Snart» på Hjem ennå. | Det enkleste som dekker ønsket. En dato for hele skolen kan legges på skolen. Gjentakelse og «Snart» (utkast 01 viser juleavslutningen der) er åpne spørsmål til eieren. |
| 2026-12-07 | `Card` fikk `flush` for kort med rader: ingen luft under siste rad, og kortet klipper innholdet ved de runde hjørnene, så bakgrunnen på en valgt rad eller en rad under musen fyller helt ut. Brukt i gaveplanen, Hendelser, ønskelistekortene og «Delte lenker». Menyer og velgere åpnes i toppskiktet og klippes ikke. Uten `flush` er kortene som før. | Eier så en hvit stripe under den valgte raden nederst i «Mangler gave». |
| 2026-12-07 | Gavehistorikken ved siden av planen har ikke egen scroll lenger. Den scrolles med siden: får den plass på skjermen, står den fast øverst mens planen scrolles; er den høyere, scrolles den med til slutten er synlig og står så fast der (negativ `top`, regnet ut fra høyden). Ark og dialoger kan fortsatt scrolle innholdet sitt. | Regelen om ingen scrolling inni scrolling (5. desember). Med bare «fast når den får plass» ville en lang historikk forsvunnet opp mens man scroller ned i en lang plan. |
| 2026-12-07 | «Del» på Ønskelister (øverst) og på hver liste lager en lenke som viser listene uten innlogging (`WishlistShareSheet` i `lib/domain`): velg hvem sine lister, «Lag lenke», «Kopier lenken» med ett trykk, «Send» åpner telefonens delingsark (`navigator.share`), og «Slutt å dele» gjør at lenken slutter å virke. «Endre» bytter hvem lenken viser, med samme adresse. Lenkene står under «Delte lenker» nederst på siden med «Delt siden …» og kopiknapp, og kortet til en delt liste sier «delt med lenke». Skrivingen går gjennom `domain/gifts/service.ts` som før. | Eier vil sende ønskelisten til besteforeldre. v1 hadde de samme valgene, så ingenting går tapt ved byttet. |
| 2026-12-07 | Den offentlige siden ligger i v2 under `routes/(public)/w/[token]` med egen layout: ingen meny, søk, bjelle, innlogging eller sanntid (rotlayouten hopper over dem når `isPublicPath` i `lib/domain/nav.ts` sier ja). Den leser med `publicGet` i `lib/api/client.ts`, uten innlogging, og svaret sjekkes mot kontrakten `PublicWishlist`. Siden viser bare, som i v1: ingen reservering, og oppfylte ønsker vises ikke. `noindex` og `no-referrer`, så adressen ikke sendes videre til butikkene. | Besteforeldre har ikke innlogging. Lenken er hemmeligheten, så den skal ikke lekke til butikker eller søkemotorer. |
| 2026-12-07 | Lenkene har samme form som i v1, `/w/<token>` på roten, så lenker som alt er sendt fortsetter å virke. Til v2 flytter til `/`, sender nginx `/w/` videre til `/v2/w/<token>` (302). Den blokken i `nginx.conf` fjernes i fase 7, da svarer appen på `/w/` selv. v1-sidene `wishlist.html` og `wishlist-public.js` nås ikke lenger og slettes i fase 7. | Samme adresse før og etter byttet. |
| 2026-12-08 | En anledning kan ha budsjett: ny kolonne `gift_events.budget` (DECIMAL, tom = uten budsjett, migrering 094 legger bare til). Budsjettet settes i arket for anledningen («Budsjett», i kroner), og planen viser «Brukt 648 kr av 9 000 kr» med hvor mye som er igjen, eller hvor mye det er over (rødt). Uten budsjett står «Sett budsjett» under «Brukt». v1 sender ikke budsjett, og da står det urørt. | Brukeren vil ha budsjett per anledning (5. desember), som i utkast 03. Nummer 094 fordi både main (gruppedatoer) og husstandsgrenen (invitasjoner) har en 092; 093 står ledig til den av dem som flytter. |
| 2026-12-08 | Husstand og medlemmer, Sikkerhet i husstanden og Papirkurv er i v2 under Innstillinger (`/settings/household`, `/settings/household/security`, `/settings/trash`), som fliser bare for administratorer. v1 sine `/admin/tenant` og `/admin/trash` sender til dem. Administrasjon-flisen i v1 gjelder nå kretser, familieportal og verktøy. | Skrivingene gikk inn i `domain/auth` (`household.ts`, `members.ts`, `invitations.ts`), `domain/contacts/bin.ts` og `domain/posts`, med kontrakter i `shared/contracts/src/household.ts`, og v1-rutene kaller de samme tjenestene. Det ble skrevet API-tester av dagens oppførsel før flyttingen. Sperrehaken for tabelleierskap gikk fra 174 til 148. |
| 2026-12-08 | Åpen registrering leses gjennom én hjelper (`domain/auth/registration.ts`): mangler innstillingen, er den av. Den første brukeren på en ny installasjon kan alltid registrere seg, og systemadministratoren kan fortsatt slå registrering på. API-testenes `createFamily` slår den på for testbasen, og en test sjekker at registrering avvises når innstillingen mangler. | Gjennomfører «bare de i husstanden logger inn» over. Uten unntaket for første bruker kunne ingen ha laget den første husstanden. |
| 2026-12-08 | Hver husstand har sin egen rolle for et medlem. Hjemme er rollen `users.role` (som v1 leser), i andre husstander `tenant_members.role`. Middleware, `requireAdmin`, `/me` og husstandsbytteren bruker rollen i husstanden man er i. En administrator der kan endre rollen og personsiden til et medlem som hører hjemme et annet sted, men ikke navn, e-post, passord eller innlogging. Den siste administratoren telles per husstand. | Brukerens svar: en person kan ha ulik rolle i hver husstand, fordi en offentlig instans med mange husstander kan komme. Før brukte v1 hjemmerollen i alle husstander. Å flytte hjemmerollen til `tenant_members` ville skrevet om data, så det er ikke gjort. Ingen får mer tilgang enn før: rader fra migrering 058 har hjemmerollen. |
| 2026-12-08 | Invitasjon med lenke: den som inviterer, velger hvor lenge lenken virker (7 dager, 30 dager eller til den er brukt), og kan sende en ny lenke eller trekke invitasjonen tilbake. Medlemmet åpner lenken, velger passord selv og er logget inn. Tokenet lagres bare som hash og står etter `#` i lenken. Lenken vises én gang for administratoren, til å dele på annen måte om e-posten ikke gikk. Tabellen `invitations` (migrering 095) er bare et tillegg. v1 sin invitasjon med passord virker som før. | Brukerens svar om utløp: «kommer an på hvilke invitasjoner … burde kanskje vært et valg». Uten passord i e-posten slipper medlemmet å bytte passord ved første innlogging, og en lenke som utløper eller trekkes tilbake, er tryggere enn et passord som varer. |
| 2026-12-08 | Papirkurven er bare for administratorer, som i v1. Den viser bare det den som ser kunne se før det ble slettet: private personer bare for den som laget dem, og sensitive personer og innlegg bare i sensitiv modus. «Slett for godt» og «Tøm» spør først (ConfirmDialog, rød). Sletting for godt går gjennom eiernes egne tjenester i én transaksjon, og innlegg og adresser blir værende. | Brukerens svar. Før viste v1 hele husstandens papirkurv, også private og sensitive personer, til alle med tilgang til ruten. |
| 2026-12-08 | v2 har egen innloggingsskjerm. Uten innlogging viser hver side den i stedet for innholdet, uten menyene, og siden kommer tilbake når noen logger inn, her eller i en annen fane. `/v2/login` er samme skjerm på egen adresse. Der er e-post og passord, passnøkkel (først når nettleseren har brukt en før), kode fra appen eller på e-post, «Glemt passordet?» når det er slått på, og nytt passord når det første kom på e-post. Det finnes ingen «Registrer deg» i v2, heller ikke når registrering er slått på. Tilbudet om passnøkkel rett etter innlogging (v1) er ikke med; passnøkkel legges til under Innstillinger → Sikkerhet. | Erstatter meldingen som sendte til v1 sin innlogging (2026-12-05). Bare de i husstanden logger inn, og invitasjon er eneste vei inn. Innloggingsrutene er v1 sine og uendret. En API-test låser svarene deres til kontraktene (`SignedIn`, `LoginStep`), så de kan flyttes til `domain/auth` senere uten at skjermen merker det. |
| 2026-12-08 | Lenken i invitasjonen (`/v2/invite#…`) åpner en side der den inviterte ser husstanden og e-posten sin, velger passord og er logget inn. Utløpt, trukket tilbake, brukt og ukjent lenke sier hva man gjør. | Invitasjon er eneste vei inn, så den må virke i v2. Tokenet sendes i en POST-kropp, aldri i en adresse. |
| 2026-12-08 | Fornyelsestokenet blir i localStorage til byttet i fase 7. Da flyttes det til en httpOnly-cookie (`Path=/api/auth`, `Secure`, `SameSite=Strict`) som alle innloggingsrutene setter og `/refresh` og `/logout` leser, og tilgangstokenet holdes bare i minnet. | Vurdert nå. v1 og v2 deler innloggingen gjennom localStorage, så en cookie nå krever at v1 sin klient, alle innloggingsrutene og v2 endres samtidig, og at innlogging i en annen fane merkes på en ny måte (i dag `storage`-hendelsen). Det er ikke lav risiko midt i overgangen. Ved byttet forsvinner v1 sin klient, og flyttingen blir én avgrenset endring med tester. |
| 2026-12-08 | Strammere enn v1 etter flyttingen: klarerte nettverk sjekkes (et IPv6-nettverk avvises, fordi det ville klarert alle IPv6-adresser), en person som kobles til et medlem må være synlig og ikke allerede koblet (404, 409), e-post sjekkes, navn kan ikke tømmes, velkomst-e-posten escaper HTML, og «logg ut en enhet» i husstanden virker (den ga alltid 500). | Feil og hull som ble funnet da testene av dagens oppførsel ble skrevet. |
| 2026-12-08 | En overordnet gruppes datoer vises også på undergruppenes sider, merket med gruppens navn («Juleavslutning · Haukås skole»), både under «Kommer» og i Hendelser. Ikke motsatt vei. Raden åpner Hendelser på gruppen datoen hører til, og der endres den. Datoer gjentas ikke hvert år. | Eierens svar 8. desember. Datoen endres der den hører hjemme, så en dato for hele skolen ikke slettes ved et uhell fra en klasseside. |
| 2026-12-08 | «Snart» på Hjem viser datoene til grupper du eller familien din er med i (også gjennom en undergruppe: Ella i 3B gir skolens datoer) og grupper du følger, sammen med datoene til gruppene over dem. Kortet har gruppens ikon, «Ellas klasse, 3B · kl. 17:00» og notatet, og åpner gruppen. | Som i utkast 01. Gruppene er de samme som gir «Ella går her» på gruppesiden. |
| 2026-12-08 | Infoskjerm i v2: skjermene lages og endres under Innstillinger → Infoskjerm (`/v2/settings/signage`, for alle i familien som i v1), og skjermen selv er en egen side på `/v2/signage/<token>`, utenfor appens ramme og uten innlogging, meny eller sanntid (rotlayoutens `isPublicPath`, som den delte ønskelisten, men uten spalten i `routes/(public)`). Den viser det samme som v1: bildekarusell eller innleggsfeed med 1–6 kort, de samme valgene, tidene, overgangene og tekstene over bildet. | Eierens oppgave 8. desember. Det finnes ikke noe utkast for infoskjermen i `_design`, så v1 er fasiten. v1-sidene `/signage/<token>` og `/admin/signage` står til byttet. |
| 2026-12-08 | Lenken som kopieres til TV-en er fortsatt `/signage/<token>`, mens «Åpne skjerm» åpner v2-visningen. | TV-er som står med v1-lenken virker videre, og ved byttet i fase 7 svarer v2 på samme sti. |
| 2026-12-08 | `signage_screens` skrives bare av `domain/signage/service.ts`. v1-rutene kaller tjenesten, og hver skriving sender `signage.changed`, som oppdaterer `['signage']` i sanntid. «Sist vist» sender ingenting. | Område for område (§4.2), og samme regler for v1 og v2. Sperrehaken for tabelleierskap gikk fra 174 til 169. |
| 2026-12-08 | Tre små forskjeller fra v1 på skjermen: en omtale vises som navnet (ikke som `@[…]`), en skjerm som slås av, slettes eller får ny lenke slutter å vise bildene ved neste henting (v1 viste de gamle til siden ble lastet på nytt), og en tom skjerm prøver igjen hvert minutt (v1 ga opp). Tekstene følger nettleserens språk. | Dette er feil i v1, ikke noe den viser med vilje. Familiens bilder skal ikke bli stående på en TV etter at skjermen er slått av. |
| 2026-12-08 | Kontaktoversikten er en tabell å jobbe i, som registrene i service_catalog: filter i kolonneoverskriften med «(Tom)», brikker med × og «Nullstill», «12 av 29», klikk på overskriften sorterer (stigende, synkende, av), og kolonnene velges, flyttes og gjøres bredere. CSV og utskrift ligger i ⋯-menyen. Tabellen er `DataTable` i `lib/ui`, så neste tabell får det samme. | Eiers ønske. Oppførselen er hentet fra `register-tabell.js`, `kolonne-velger.js`, `tabell-filter.js` og `grid-editor.js`, ikke koden. |
| 2026-12-08 | Kontaktoversikten er en arbeidsflate (`bleed`): siden ruller ikke, men tabellboksen gjør, med fast overskrift og første kolonne. På telefon blir hver rad et kort med de valgte kolonnene, navnet som tittel. Kolonnefilteret og kolonnevelgeren åpnes i et ark, og sortering ligger i ⋯-menyen. | Eieren vil ikke ha rulling inni rulling, men arbeidsflater er unntaket. En bred tabell er ubrukelig på 390 px, mens kort kan leses og fylles ut. |
| 2026-12-08 | Visningen ligger i URL-en som `?v=<json>` i v1 sitt format (`filters`, `columns`, `sort`). v2 skriver én kolonne per tabellkolonne, så rekkefølgen blir med, og `sort` som v1 sine ord når de passer (`first`, `last`, `birthday`, `age`), ellers `{key, dir}`. Kolonnefiltrene ligger i `picks`. En lenke uten `columns` (fra en gruppe, en merkelapp eller Personer) bruker kolonnene du sist brukte i denne nettleseren, ellers fødselsdato, alder, telefon og e-post. Bredder huskes per nettleser. | v1 sine lenker og bokmerker virker videre. Inngangene trenger bare si hvem, ikke hva som skal vises. |
| 2026-12-08 | I tabellen kan fødselsdato (skrevet som 17.05.2012, 17.05, 2012 eller «17. mai 2012»), etternavn, egne kontaktfelt og relaterte personers kontaktfelt endres. En relasjonskolonne endrer den relaterte personen, med én rad per person og verdi i cellen. En tømt verdi fjernes, og en ny legges til. Navn, alder, adresse, grupper, merkelapper og hvem som er relatert, er låst, med grunnen i hover. Lagring går gjennom `savePerson`, `saveField` og `removeField`, som personarket. | Samme tjeneste og rettigheter som ellers, og sanntid oppdaterer tabellen. Adressen deles av alle som bor der, og grupper og relasjoner trenger en velger, ikke en tekstcelle. |
| 2026-12-08 | v1 sin `/contacts/overview` sender videre til `/v2/contacts/overview` med samme spørring, og v1-siden (`contact-overview.js`) er slettet. Ved utskrift skjuler `AppShell` menyene. | Én oversikt, ikke to. Bare v1-ruteren er endret, så lenker fra v1 sin kontaktliste og gamle bokmerker virker. |
| 2026-12-08 | Husstander er vanntette: rollen er per medlemskap, og å være administrator, eller systemadministrator, i én husstand gir ingenting i en annen. `requireAdmin` og v1-rutene (AI-tilgang, import, familieportal, forfatter på innlegg) godtar ikke lenger `is_system_admin`, og v2 sin `isAdmin` leser bare rollen. Systemadministrasjon (`/api/system`) står for seg selv. | Eierens svar 8. desember. Før kunne en systemadministrator som var vanlig medlem i en husstand, administrere den. |
| 2026-12-08 | Tre roller per husstand: Administrator (`admin`), Medlem (`member`) og Begrenset (`limited`, for eksempel for barn). Rollen ligger der den lå (`users.role` hjemme, `tenant_members.role` ellers); migrering 096 legger bare til verdien `limited` i de to ENUM-ene. Den eneste administratoren kan ikke gjøre seg selv til medlem eller begrenset. | De to rollene som fantes, beholdes uendret. Ingen rader skrives om. |
| 2026-12-08 | Tilganger er en fast liste handlinger med omfang «Alle», «Egne» eller «Ingen» (`shared/contracts/src/permissions.ts`): legge til, endre og slette personer, slette innlegg, slette gaver (gaver, anledninger og produkter), slette grupper, merkelapper, kretser, eksport og opprydding (papirkurven, duplikater og sammenslåing). Medlemmer og husstandens innstillinger (invitasjoner, roller, klarerte nettverk, økter, AI-tilgang, import, familieportal) er alltid bare for administratorer og står ikke i listen. | Eierens ønske: hele familien forvalter kontaktene, men en tenåring skal ikke kunne slette unødig. En liten fast liste er lett å forstå og teste. |
| 2026-12-08 | «Egne» er radens `created_by`. Bare handlinger der radene har den, kan få «Egne»: personer, innlegg og gaver (`gift_orders`, `gift_events`, `gift_products`). Grupper (`companies`), merkelapper og kretser har ingen `created_by`, så der er valget bare «Alle» eller «Ingen». Ønsker i en ønskeliste og lenker til produkter er ikke med i «slette gaver». | Ingen data er funnet på. En kolonne `created_by` på grupper kan legges til senere, men eksisterende grupper ville ikke hatt noen eier. |
| 2026-12-08 | Standard når husstanden ikke har endret noe: Medlem kan det medlemmer kunne før (personer, innlegg, gaver, grupper og merkelapper), men ikke kretser, eksport og opprydding, som var for administratorer. Begrenset kan legge til og endre personer, slette egne personer, innlegg og gaver, og ingenting av resten. Tabellen `household_permissions` (migrering 096) har bare det en husstand har endret; et valg lik standard fjerner raden, og «Tilbakestill» fjerner alle. | Ingen medlem mister noe de kunne i v1, bortsett fra papirkurven og duplikatverktøyene, som v1 og v2 bare viste administratorer, men som serveren ikke sjekket. |
| 2026-12-08 | Alt sjekkes i backend med én hjelper, `can(ctx, handling, rad)` i `domain/auth/permissions.ts`, som tjenestene (`domain/contacts`, `posts`, `gifts`, `groups`) og rutevaktene for v1-rutene uten tjeneste (sletting av person, bilder av personer, merkelapper, kretser, eksport, verktøyene og sammenslåing av adresser) kaller. Avslag er 403 med koden `forbidden`. v1 får de samme reglene. | Samme regel for v1, v2 og AI-nøkler (de har rollen til den som laget dem). |
| 2026-12-08 | v2 får brukerens tilganger i `/auth/me` (`permissions`), og radene sier om brukeren la dem inn (`mine` på innlegg, personsiden og radene i kontaktoversikten). Det man ikke kan, er grått med «Du har ikke tilgang»: slett innlegg, slett gruppe, slett gave, anledning og produkt, rediger person og celler i kontaktoversikten. Flisene for kretser, merkelapper, papirkurv og eksport vises for dem rollen gir det. En 403 fra serveren vises som «Du har ikke tilgang». | Gaver har ikke `mine` ennå: med «Egne» viser v2 knappen, og serveren avgjør. |
| 2026-12-08 | Roller og tilgang er en egen side under Husstand og medlemmer (`/settings/household/roles`): rollene forklart, og én rad per handling med en velger for Medlem og en for Begrenset, som lagres med en gang (`PUT /api/auth/permissions`, logget som `household.permission`). Rader som er endret fra standard, sier det. Rollen til et medlem endres i ⋯-menyen og i arket, med Begrenset som tredje valg. | Som Sikkerhet i husstanden: en side per ting, og det samme på telefon og PC. |
| 2026-12-08 | Personsiden: tidslinjen er standard, som i v1, og fanen Oversikt er borte. Hovedkolonnen har «Skriv noe om <navn> …» og tidslinjen. Fra 980 px står «Om», Familie og Gaver i en kolonne til høyre som følger siden uten egen scroll (fast øverst når den får plass, ellers til slutten er synlig, som gavehistorikken) og kan dras bredere (`ResizeHandle`, nøkkel `person-side`). Under 980 px er det én kolonne med fanene Tidslinje, Om og Bilder (`?tab=about`, `?tab=photos`). Bilder vises bare når innleggene har bilder. Erstatter fanene fra 2026-12-05. | Eierens tilbakemelding 8. desember. Kolonnen er side-kolonnemønsteret fra gavehistorikken, ikke `SidePanel`: det panelet er for arbeidsflater med egen scroll og blir et ark på telefon. Skjul/vis-knappen som lages for `SidePanel` og gavehistorikken i en annen gren, kan legges på kolonnen når den er flettet inn. |
| 2026-12-08 | Kontaktinfo i «Om» har et hurtigfelt: lim inn eller skriv, typen gjettes (`lib/domain/contact-info.ts`: e-post, telefon, og lenker etter vert: Facebook, Instagram, LinkedIn, X, Snapchat, YouTube, TikTok, ellers Nettside), og Enter lagrer gjennom `POST /api/contacts/:uuid/fields`. Gjetningen kan endres før lagring (brikken i feltet) og etterpå (⋯ på raden, «Type»). Hver rad kan åpnes (ring, e-post, profilen i ny fane) og kopieres. Lenker lagres med https://. Kan typen ikke gjettes, må den velges. | Eieren limer inn Facebook-lenker, e-post og telefonnumre ofte og vil gjøre det raskt. |
| 2026-12-08 | «Bor» slår sammen Husstand og Adresser: adressen nå med det lille kartet, og ansiktene til dem som bor der. «Vis husstand og adresser» folder ut husstanden med navn, andre og tidligere adresser (de åpner adressearket) og «Legg til adresse». | Eierens ønske. Utfolding i kortet i stedet for et ark, så det er ett trykk og ingen ark oppå ark. |
| 2026-12-08 | Grupper er linjer i «Om», navngitt etter hva gruppen er: bedrift blir «Jobb», skole og klasse blir «Skole» («Lilleby skole · 4A»), og alle andre står på én «Grupper»-linje. En gruppe som er avsluttet får «til <år>». Merkelapper og interesser («Liker») er små brikker i «Om», og endres i et ark (blyanten eller ⋯ → Merkelapper) der en ny lages med Enter. Ingen av dem har eget kort. Erstatter 2026-12-07-beslutningen om at merkelapper ikke vises på personsiden. | Grupper var ment for arbeidsplasser, men brukes til mye annet. |
| 2026-12-08 | Livshendelser har ikke kort. De er milepæler i tidslinjen etter dato (`placeMilestones` i `lib/domain/life.ts`): over det første innlegget som er eldre, samme dag over innleggene, og de som er eldre enn alle innlegg først når hele tidslinjen er lastet. De legges til fra ⋯ og endres eller slettes ved å trykke på milepælen (`LifeEventSheet`). Dataene og v1-rutene er som før, uten migrering; profilen sender dem (`life_events`), med personene de også gjelder når de er synlige. | Eierens ønske. Senere mulighet (eierens idé): en livshendelse kan bli et innlegg merket som livshendelse, og da få bilder, kommentarer og synlighet som andre innlegg. Det krever migrering av `life_events` og er ikke gjort. |
| 2026-12-08 | Påminnelser er ikke alltid synlige. Mens en er aktiv, står den som én linje under navnet («Kjøp skøyter · om 2 dager», «+1» når flere), med en hake som markerer den som gjort. Aktiv betyr fra 7 dager før datoen til 30 dager etter, så lenge den ikke er gjort (`activeReminders`). Bursdagspåminnelser vises ikke, siden bursdagen allerede står der. De legges til fra ⋯ og endres i `ReminderSheet`. | Eierens ønske. v1 skjulte påminnelser med passert dato; 30 dager gir tid til å se en som ble glemt, uten at gamle påminnelser blir liggende. |
| 2026-12-08 | Et trykk på profilbildet åpner `PhotoViewer` (ny i `lib/ui`, bygd på `Sheet`) med alle personens profilbilder (`contact_photos`, som v1 har), piler, piltaster og småbilder, «Sett som profilbilde», «Last opp nytt» og sletting. Fanen Bilder åpner bildene fra tidslinjen i den samme visningen. Profilsvaret har nå `photos`, `labels`, `life_events` og `reminders`. | Eierens ønske. v1 sine ruter for bilder (`/api/contacts/:uuid/photos`) brukes som de er. |
| 2026-12-08 | Gavekortet på personsiden vises når personen har gaver eller ønsker, eller når familien gir dem gaver og en anledning er under seks uker unna (før bare det siste). | Eieren: gaver gjelder få, men for dem skal kortet være der. |
| 2026-12-08 | Det v1 viste på personsiden, er med: kallenavn i linjen under navnet, «Bare meg» og «Sensitiv» som merker, andre relasjoner enn familie som «Kjenner»-linje i «Om», «Slik møttes dere», notatet, varsler om personen (⋯ → Varsler, samme ark som under Innstillinger), og «Slett personen» (til papirkurven) for alle unntatt deg selv. | Eieren beholder alt fra v1. |
| 2026-12-08 | Opprydding i v2 (`/v2/settings/cleanup`, administratorer): v1 sine fire verktøy som fanene Personer, Adresser, Familie og Relasjoner. Alt som endrer noe, spør først og sier nøyaktig hva som endres. Å slå sammen to personer skjer i et ark der du velger hvem som beholdes, og arket sier hva som flyttes, hva som finnes fra før og slettes, hva som fylles inn, hva som er ulikt, og at den andre legges i papirkurven («Slå sammen Kari Nordby (5 innlegg, 2 felt, 3 relasjoner) inn i Kari N. Nordby?»). Adresser, familieforslag og relasjoner spør i en bekreftelse med de samme opplysningene. Også «Ikke samme person» og «Ikke riktig» spør, selv om de bare setter et forslag til side som kan hentes fram igjen. | Eierens krav: ingenting endres uten et steg som sier nøyaktig hva som endres. |
| 2026-12-08 | Forhåndsvisningen av en sammenslåing er selve sammenslåingen, kjørt i en transaksjon som rulles tilbake (`domain/contacts/merge.ts`), så den sier rad for rad det sammenslåingen gjør. Hver kolonne som peker på en person, står i `CONTACT_REFERENCES`, og en API-test sjekker listen mot alle fremmednøkler til `contacts` i databasen. | Én kode for begge, så de ikke kan skille lag. v1 flyttet bare noen av tabellene og lot gaver, påminnelser, familieportalen og brukerkoblingen bli igjen på den som gikk. |
| 2026-12-08 | Strammere enn v1 i oppryddingen: å slå sammen personer og adresser er bare for administratorer (i v1 kunne alle i familien), listene viser bare personer du kan se (v1 viste alle i husstanden, også private og sensitive), og familieforslagene bygger bare på relasjoner mellom personer du kan se. Har den som blir, allerede en relasjon til samme person som den som går, også i motsatt retning, beholdes den ene (v1 kunne gi to rader for samme par). To personer som er koblet til hver sin brukerkonto, kan ikke slås sammen (409). | En sammenslåing kan ikke angres, og en skjult person skal ikke kunne leses ut av en forslagsliste. |
| 2026-12-08 | v1 sine ruter for opprydding beholder stiene og svarene sine (også den flate formen på det som er satt til side) og kaller de nye tjenestene i `domain/contacts`, `domain/addresses` og `domain/relationships`, så v1-sidene virker til byttet. Nytt er `GET /api/contacts/tools/merge-preview`, og at `POST /api/contacts/tools/merge` og `/api/addresses/merge` svarer med hva de gjorde. Nye hendelser: `contact.merged` oppdaterer personer, relasjoner, grupper, innlegg, adresser, gaver, merkelapper, påminnelser, husstanden og `me`, og `cleanup.dismissed` bare listene (`['contacts', 'cleanup']`). Sperrehaken for tabelleierskap gikk fra 143 til 118. | Område for område (§4.2), med kontrakter i `shared/contracts/src/cleanup.ts`. |
| 2026-12-08 | Sammenslåing av personer og adresser, duplikatlistene og papirkurven i Opprydding (`/settings/cleanup`) følger tilgangen «Opprydding» (`cleanup`), ikke rollen: administratorer har den alltid, medlemmer ikke som standard, og tjenestene i `domain/contacts` og `domain/addresses` kaller `requirePermission`. | Samme regel som papirkurven; erstatter «bare for administratorer» i raden over. Fliken Opprydding vises for dem som har tilgangen. |
| 2026-12-08 | «Egne» for grupper, merkelapper og kretser: `companies`, `labels` og `visibility_circles` fikk `created_by` (migrering 097, bare tillegg), som settes når de lages. Grupper, merkelapper og kretser fra før har ingen eier og er ikke «egne» for noen. Med «Egne» på kretser viser listen bare ens egne kretser. Erstatter «der er valget bare Alle eller Ingen» over. | Eierens oppgave 8. desember. Ingen eier er funnet på for gamle rader. |
| 2026-12-08 | Ønsker og lenker til produkter hører under «Slette gaver» (`gift_wishlist_items` og `gift_product_links` fikk `created_by` i 097). Adresser og relasjoner hører under «Endre personer», sjekket i `domain/addresses` og `domain/relationships`: en endring må være lov for hver person den endrer, altså begge i en relasjon, og alle som bor på adressen når selve adressen endres. Merkelapper som settes på eller tas av en person gjennom personen, eller fjernes ved «Konverter til gruppe», sjekkes også. | Hullene i tilgangene. «Begge» er strengest og enklest å forklare: med «Egne» kan et barn knytte sine egne personer sammen, men ikke endre familien til andre. |
| 2026-12-08 | v1 viser administrasjonssidene og flisene etter rollen i husstanden man er i. En systemadministrator som ikke er administrator der, ser bare flisen for systemadministrasjon. | Følger «husstander er vanntette» over; serveren avviste dem allerede. |
| 2026-12-08 | v2 tilbyr passnøkkel etter innlogging med passord (også med kode), som v1: «Logg inn raskere på denne enheten?» med «Lag passnøkkel» og «Ikke nå», bare på en enhet som låses opp med ansikt, finger eller PIN, og som ikke har en passnøkkel for brukeren. «Ikke nå» huskes i 30 dager på enheten, med v1 sine nøkler i localStorage. Passnøkkelen får navn etter nettleser og enhet («Chrome på Windows»), også fra Sikkerhet, og Sikkerhet forklarer i to setninger at nøkkelen hører til enheten eller passordbehandleren, at passordet fortsatt virker, og at telefonens nøkkel logger inn på en PC med QR-koden nettleseren viser. Erstatter «Tilbudet om passnøkkel … er ikke med» over. | Eierens ønske, med hans innvending: en passnøkkel laget på telefonen gir ikke innlogging på PC-en. Derfor spørres hver enhet for seg, navnet sier hvor nøkkelen bor, og passordet tas aldri bort. |
| 2026-12-08 | `Composer` har nå det som manglet fra v1s skjema (erstatter 2026-12-05-linjen om at det ikke var med): «Sensitivt», «Merk medlemmer» i en gruppe, dokumenter og lenkekort. Backend er som før: `createPost` tok alt fra v1s skjema allerede (`is_sensitive`, `link_preview`, og dokumenter gjennom `/posts/:uuid/media`). | v1s valg i v2, uten ny logikk i backend |
| 2026-12-08 | «Sensitivt» er en bryter i verktøylinjen (øye med strek), og en brikke ved hvem som ser innlegget mens den er på. `PostCard` sier «Sensitivt» ved tiden. Deles et sensitivt innlegg mens sensitivt innhold er av, sier kvitteringen at det vises når sensitivt innhold er på (`sensitiveModeOn` i `settings.ts`). | Ellers ser det ut som innlegget forsvant |
| 2026-12-08 | «Merk medlemmer» finnes bare i en gruppe. Den viser gruppens nåværende medlemmer, også i undergruppene (fra `groupPageQuery`, som gruppesiden alt har hentet), som brikker å trykke på, med «Merk alle (N)» og «Fjern alle», og et søkefelt over 12 medlemmer. Du er ikke med. «Merk alle» hopper over sensitive personer, som v1, og de som er døde; de kan merkes én og én. `GroupPerson` fikk `sensitive` for det (sant bare i sensitiv modus, da de vises). | v1 sin «Tagg medlemmer» merket alle; nå kan man også velge. Å merke en sensitiv person gjør hele innlegget sensitivt. |
| 2026-12-08 | Dokumenter legges ved med binderset (PDF, Word, Excel, tekst og CSV, som v1) og lastes opp sammen med bildene. Slippes filer på skjemaet, går bilder og video til bildene og dokumenter til listen, og andre eller tomme filer avvises med navn (`sortFiles`). `PostCard` viser dokumentene som rader (`DocumentRow`) som åpner filen i en ny fane (`Row external`). v1s forhåndsvisning av PDF i en dialog er ikke med. | Nettleseren viser PDF selv |
| 2026-12-08 | Lenkekortet bruker v1s `GET /api/posts/link-preview` (kontrakten `LinkPreviewFound`) for den første lenken i teksten, 600 ms etter at skrivingen stopper (`firstUrl`, uten tegnsetting etter lenken). Kortet (`LinkCard`, som `PostCard` også bruker) viser bilde, nettsted og tittel, og kan fjernes; en fjernet lenke kommer ikke tilbake, men en ny lenke får kort. Uten tittel vises ikke kort, som i v1. Spørringen ligger under `['link-preview', url]`, ikke `['posts']`. | Som v1, og samme kort før og etter deling |
| 2026-12-08 | Samme øyeblikk lagret flere ganger (MomentGarden-importen skrev ett innlegg per barn): samme husstand, samme `post_date` på sekundet og samme tekst (trimmet, tegn for tegn), som ikke er tom. Listene (tidslinjen, personens og gruppens tidslinje, Minner og kartet) viser ett kort: det eldste innlegget, om alle barna, med hvert bilde én gang (kopier har samme type og størrelse; mål lagres ikke). Det gjøres i spørringene i `domain/posts` (`duplicates.ts`: `notHiddenTwin`, `twinsOf`), så sidestørrelsene stemmer. Kommentarer og reaksjoner på kortet er det eldste innleggets egne til de slås sammen. Opprydding fikk fanen «Like innlegg» (`cleanup`): «Slå sammen» gir det eldste innlegget de andres personer (som merkede), kommentarer og reaksjoner (det samme fra samme person to ganger blir ikke med) og bildene som ikke er like, og legger de andre i papirkurven med de like bildene, som når et innlegg slettes. Hendelsen er `post.merged`. | Eierens oppgave 8. desember. Visningen er trygg med en gang; sammenslåingen gjør eieren selv. |
| 2026-12-08 | Gaveplanen (utkast 03c, C): mottakere per anledning i `gift_event_recipients` (+ `_members`; migrering 100). En mottaker er én person, eller et par/en gruppe som én, med eget budsjett. v1s gaver uten rad vises som mottakere ut fra hvem gaven er til, og får rad når noe endres. «Brukt» er valgte gaver fra Bestilt og videre; anledningens budsjett er et felles tak som bare varsler. | Utkastet, og v1 virker videre på de samme tabellene |
| 2026-12-08 | «Fått» er gaver inn (`gift_orders`, status gitt) der produktet er valgfritt og et bilde holder. Giveren slås opp blant personer og grupper; ukjent navn lagres som skrevet (`giver_name`) og kan kobles senere, og navnet huskes da som kallenavn. Ingen «takk sendt». Notatet om en mottaker er personens/gruppens eget notat (gjelder alle anledninger). En mottaker med noe bestilt kan ikke fjernes (409). | Eierens tilbakemelding 8. desember |
| 2026-12-08 | Gaver er seksjonen; underfanene er Anledninger, Ønskelister og Produkter. `/gifts` går til neste anledning (`/gifts/events/<uuid>`), der anledningen er overskriften med ⌄ for å bytte. Gamle lenker (`?event=`, `/gifts/planning`) videresendes. | Ønskelister og produkter gjelder ikke én anledning |
| 2026-12-08 | Grupper kan merkes på innlegg som gruppe (`post_groups`, migrering 111), skrevet av `domain/posts` ved opprettelse og endring (`group_uuids`). «@fosen» i skriveren gir «FOSEN UTVIKLING AS» (gruppen) eller «Velg medlemmer …» (de vanlige avkrysningene, med «Merk alle»). Medlemmene merkes aldri automatisk. `posts.company_id` er fortsatt gruppen innlegget er skrevet i, og v1 leser ikke `post_groups`. | Det er gruppen som betyr noe («Fosen Utvikling var på julebord»), og folkene skifter over årene. En kommune med hundrevis av ansatte skal aldri bli hundrevis av merkinger. |
| 2026-12-08 | Et gruppemerket innlegg vises på gruppens tidslinje (og overgruppenes), ikke på medlemmenes personsider. «Medlemmer på den tiden» regnes ut ved forespørsel fra medlemskapenes start- og sluttdato på innleggets dag (`GET /api/posts/:uuid/groups/:groupUuid/members`, også undergrupper), og lagres ikke. Medlemskap uten datoer regnes som gyldig. | Personsiden viser bare det personen er merket i ved navn. Datoene finnes allerede, og en liste regnet ut ved behov blir aldri utdatert. |
