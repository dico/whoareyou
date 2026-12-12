# WhoareYou v2: designutkast

Klikkbare utkast for hvordan whoareyou kan se ut og oppføre seg i en v2. Utkastene viser retning og prinsipper, ikke ferdige skjermer. Alle navn og data er oppdiktet.

**Se utkastene:** åpne [index.html](index.html) i nettleseren. Linjen øverst på hver side bytter konsept, side og lys/mørk modus. Gjør vinduet smalt for å se mobilvisningen, eller åpne det på telefonen. Ferdige skjermbilder ligger i [skjermbilder/](skjermbilder/).

**Utseende:** alle konseptene bruker *Klar*: Inter, kjølig grått (`#f5f6f8`), indigo (`#4f46e5`) og rosa aksent fra logoen. Verdiene ligger i [shared/klar.css](shared/klar.css). Konsept A har fortsatt bryteren til den varme *Album*-varianten, til sammenligning.

## Tre konsepter

Konseptene skiller seg i oppbygning, navigasjon og hvordan innholdet presenteres, ikke i farger og font.

| | A Oversikt | B Journal | C Krets |
|---|---|---|---|
| Navigasjon, desktop | Sidemeny med tekst | Toppmeny med tekst | Ikonskinne og personkolonne som alltid er synlig |
| Navigasjon, mobil | Bunnmeny med + | Tekstfaner nederst, «Skriv»-knapp | Flytende bunnmeny med + |
| Forsiden | Dashbord med kort: Snart, påminnelser, minne, tidslinje | Dagen som et avsnitt, liste over det som kommer, dagbok | Ringer rundt ansikter, fliser (jul, påminnelser, minne) |
| Personsiden | Faner og kort: fakta, gaver, familie | Biografi: livet i rekkefølge med gaver og minner | Profil med relasjonskart, gavediagram og fliser |
| Passer best til | Alt mulig, minst læring | Å lese og huske | Å finne og hoppe mellom personer |
| Sider | Se «Runde 2» under | [Hjem](b-journal/hjem.html) · [Person](b-journal/person.html) | [Hjem](c-krets/hjem.html) · [Person](c-krets/person.html) |

**Valgt: A «Oversikt»** (3. desember). B og C ligger her til sammenligning, men videre arbeid skjer i A.

## Runde 2: konsept A etter tilbakemelding

Første versjon av A la for mye vekt på gaver og familie. Rundt 90 % av personene i appen er bekjente: kolleger, foreldre i barnas klasse, naboer. Gaver gjelder maks 10 %, én til to ganger i året. Runde 2 bygger A om rundt det, og legger til flere sider, så helheten kan vurderes.

| Side | Hva den viser |
|---|---|
| [Hjem](a-oversikt/01-hjem.html) | Snart, påminnelser, ett minne og tidslinjen med «Nære \| Alle» |
| [Personer](a-oversikt/06-personer.html) | Hvem hver person er for deg, grupper, sist nevnt, Følg |
| [Jonas (familie)](a-oversikt/02-person.html) | Tidslinje, fakta med kart, familien kompakt, gavekort bare før jul |
| [Marte (bekjent)](a-oversikt/02b-person-bekjent.html) | Slik kjenner dere hverandre, kontakt, nevnt i. Ingen gaver og ingen tomme felt. |
| [Gruppe: 3B](a-oversikt/07-gruppe.html) | Klassen som familier: barn med foreldre, hendelser og notat |
| [Slektstre](a-oversikt/05-slektstre.html) | Arbeidsflate med verktøylinje, høyreklikk, panel og oversiktskart |
| [Minner](a-oversikt/04-minner.html) | Dagens høydepunkt og resten per år |
| [Gaver](a-oversikt/03-gaver.html) | Uendret fra runde 1, men flyttet ned i menyen |
| [Gaveplan](a-oversikt/03c-gaveplan.html) | Gaver per anledning i tre varianter: [A side + rutenett](a-oversikt/03c-gaveplan-a.html), [B tabell](a-oversikt/03c-gaveplan-b.html), [C mottakerliste](a-oversikt/03c-gaveplan-c.html). Budsjett per mottaker, flere idéer, «Fått» på julaften. Sammenligningen har anbefaling, dataendringer og spørsmål. |

1. **Personsiden tilpasser seg.** Alle personer har samme oppsett: innhold til venstre og «hvem er dette» til høyre, med kartet.
   - Faner og kort vises bare når det finnes noe i dem. Marte har ingen Gaver- eller Bilder-fane.
   - Bekjente får «Slik kjenner dere hverandre» (grupper og hvordan dere møttes) og knappene Ring og SMS øverst.
   - Familie får tidslinjen først.
   - Gavekortet vises bare for dem du gir gaver til, og bare når en anledning er under seks uker unna. Resten av året ligger gavene i Gaver-fanen.
   - Det blir ingen mas om manglende bursdag for bekjente, bare for familien.
2. **Familien på én linje per gruppe.** De nærmeste (foreldre, partner, barn, søsken, maks åtte) vises som ansikter. Resten blir rader med antall: «Besteforeldre 4», «Søskenbarn 4». En rad åpner Familie-fanen eller slektstreet. Kortet er like kort enten det gjelder 3 eller 40 slektninger.
3. **«Nære» og Følg.** Nære betyr familien, som følges automatisk, pluss personer og grupper du følger. Favoritt i v1 blir «Følg».
   - Tidslinjen og minnene viser Nære som standard.
   - Innlegg om andre samles i én linje til slutt: «2 innlegg om andre denne uken · Vis».
   - Bryteren «Alle» viser alt.
4. **Minner som høydepunkt.** Hjem viser ett minne og «11 til». Hele dagen ligger under Minner i menyen, og i bunnmenyen på telefon, gruppert per år. Høydepunktet velges etter bilder, nære personer og spredning over år. Det skal ikke være det samme som i går, og kan skjules med «Ikke vis igjen».
5. **Slektstre som arbeidsflate.** Slektstreet er et eget menyvalg.
   - **Verktøylinje:** person i midten, visningene Familie / Aner / Etterkommere / Nettverk (de samme som i v1), antall generasjoner, filter, finn, rediger og zoom.
   - **Legge til relasjoner:** høyreklikk (langt trykk på telefon) gir en meny med Forelder, Partner, Barn, Søsken og «Koble til en som finnes». I redigeringsmodus har valgt person pluss-håndtak, og manglende foreldre vises som stiplede plasser.
   - **Panelet til høyre** viser relasjonene, knapper for å legge til, og hva som mangler (bursdag, bilde).
   - **Navigering:** linjen fra valgt person til midten er fremhevet. Oversiktskartet nederst viser hvor du er. Du drar for å flytte og bruker Ctrl og rullehjulet for å zoome.
   - **Filter (ikke tegnet ennå):** blodslekt, inngiftede, steforhold, tidligere partnere og avdøde. I tillegg kan du fremheve personer som mangler bursdag eller bilde.
6. **Grupper som familier.** En skoleklasse vises som barn med foreldrene sine. Det er der du finner ut hvem som er hvems mor. Gruppen har egne hendelser (juleavslutning) og et notat (bursdagsregler, allergier), og kan følges.
7. **Menyen.** Desktop: Hjem, Personer, Slektstre, Minner, Grupper, Kart, Gaver. Telefon: Hjem, Personer, +, Minner, Mer. Gaver ligger under Mer, siden det brukes sjelden. Det kan vurderes å vise Gaver i bunnmenyen i november og desember.

Ikke tegnet ennå: Kart, egen tidslinjeside med søk, skjemaene (nytt innlegg, ny person, ny relasjon), varsler og innstillinger.

## Innlogging: fire utkast

[login/index.html](login/index.html) sammenligner fire varianter av innloggingssiden, med anbefaling og spørsmål. Alle har de samme stegene (logg inn, feil passord, kode, glemt passord, passnøkkel), og linjen øverst bytter variant, steg og lys/mørk.

| Variant | Hva den er |
|---|---|
| [A Rolig](login/a-rolig.html) | Dagens oppsett, gjort ferdig: logo, ett kort, regelen om invitasjon under |
| [B Delt](login/b-delt.html) | Delt skjerm med logofargene og en collage til venstre, skjemaet til høyre |
| [C Kjent enhet](login/c-kjent.html) | «Hei igjen, Ingrid» med passnøkkel som hovedknapp, og andre på samme enhet under |
| [D Ark](login/d-ark.html) | Logofargene over hele skjermen med ringer av ansikter, skjemaet som et ark nedenfra |

## Hvorfor v1 føles gammel

Dette er målt i koden, ikke gjettet:

1. **Ingen egen identitet.** Fargene er kopiert fra iOS (`#007AFF` på `#F2F2F7`), med glass- og blur-effekter, og knappene er standard Bootstrap (372 `btn btn-*` i JS). Appen ser ut som «en Bootstrap-app», ikke som et familiearkiv.
2. **Mobilnavigasjonen.** Seks ikoner uten tekst ligger øverst, det er ingen bunnmeny, og ingen felles «legg til». Det du gjør oftest på telefonen, altså å skrive et innlegg, legge inn en gave eller sjekke en person, er flere trykk unna.
3. **Forsiden er en feed.** Bursdager og «nylig sett» ligger i en sidekolonne. På mobil havner den under feeden, så det nyttigste kommer sist.
4. **Ingen mørk modus.**
5. **Inkonsistens.** Det finnes 8 000 linjer global CSS, 713 hardkodede px-verdier og 179 `style="…"` i JS. Hver side lager sine egne varianter av kort og rader. Overlappingen i hendelseslisten 3. desember er et typisk eksempel: én side hadde sitt eget kort som ingen andre brukte.
6. **Flat typografi.** Appen bruker én systemfont til alt, så navn og overskrifter har lite egen karakter.

## Prinsipper for v2

Disse gjelder uansett hvilket konsept som velges.

1. **Personer først.** Overalt vises ansikt, navn og relasjon til deg («Nevø · 9 år · Trondheim»), ikke bare navnet.
2. **Tid er hovedaksen.** Appen går fra *Snart*, via *nå*, til *minner*. Forsiden svarer på «hva skjer snart, og hva må jeg gjøre?», og har tidslinjen under.
3. **Rask registrering på mobil.** Én **+** i bunnmenyen åpner Innlegg, Bilder, Gave, Person, Påminnelse og Hendelse.
4. **Svar, ikke bare data.**
   - «Dere har gitt Lego de tre siste julene.»
   - «Ligner noe han fikk i fjor.»
   - «9 personer mangler bursdag.»
   Gavehistorikken svarer på «hva fikk han, og av hvem» uten at du må lete.
5. **Rolig.**
   - Ekte bilder får plass.
   - Status vises alltid som prikk pluss ord, aldri med farge alene.
   - Ingen glass-effekter.
   - Feiringer (bursdag, jubileum) har sin egen aksentfarge.
6. **Alt fra tokens.** Farger, avstander, radier og typografi kommer fra én fil ([shared/klar.css](shared/klar.css)). Mørk modus er bare et annet sett tokens, og komponentene er de samme.
7. **Én oppførsel per skjermstørrelse.** Telefon har bunnmeny (maks fem) og ark nedenfra i stedet for modaler. Nettbrett og desktop får mer plass til navigasjon, slik hvert konsept viser.

## Anbefalt teknologi for v2

**Behold backend og API.** Express, MySQL/Knex, 88 migreringer, flere brukerkontoer (tenants), AI-tilgang og logg fungerer. Det er frontenden som gjør at appen føles gammel. Å skrive om backenden i et annet språk gir lite for brukeropplevelsen, men koster mye. Backenden kan heller flyttes gradvis over til TypeScript: Node 24 kjører `.ts` direkte.

**Ny frontend: TypeScript + Svelte 5 + Vite.** Det passer denne appen fordi:

- Appen består stort sett av skjemaer, lister og ark med lokal tilstand, og det krever minst kode i Svelte.
- CSS-en ligger i hver komponent. Det avslutter problemet med 8 000 linjer global CSS.
- Svelte har innebygde overganger for ark, lister og sletting. Det er mye av «følelsen».
- Små bunter gir rask oppstart på telefon, der appen brukes mest.

I tillegg:

- **Ingen Bootstrap.** Lag egne små komponenter på tokens: Button, Card, Row, Avatar, Status, Tabs, Segmented, Sheet, Toast og Combobox.
- **Lucide-ikoner og selvhostede fonter.**
- **PWA med delingsmål**, så du kan dele bilder rett fra kamerarullen til WhoareYou.

## Mulig fremgangsmåte

Reglene mot dobbel logikk står i [docs/conventions.md](../docs/conventions.md), og UI-reglene i [docs/v2-design.md](../docs/v2-design.md).

1. Velg konsept, eller en blanding, og juster det her i utkastene til det sitter.
2. Lag tokens og de cirka ti kjernekomponentene i v2-frontenden.
3. Bygg Hjem, Person og Gaver først mot dagens API. Server v2 på `/v2` i samme container, så den kan testes på telefonen med samme innlogging.
4. Bygg deretter personlisten, tidslinjen, kartet og gruppene. Admin og innstillinger kan bli i v1 lengst.
5. Bytt standard når v2 dekker det du bruker til daglig.

Hvis v2 er et stykke unna, gir tre ting i v1 mye for lite arbeid: bunnmeny på mobil, «Snart» øverst på forsiden, og mørk modus via variablene i `variables.css`.

## Filer

- `shared/klar.css`: felles tokens (Klar, lys og mørk) og plassholdere for bilder, brukt av B og C
- `shared/conceptbar.js`: linjen øverst i B og C (bytter konsept, side og tema)
- `a-oversikt/`: konsept A, med egne tokens (Album og Klar), komponenter og skall i `assets/`. `assets/person.css` deles av personsidene og gruppesiden. Sidene er nummerert 01–07, og linjen øverst lenker til alle. Gaveplan-variantene deler data og visninger i `assets/gaveplan.js` og stil i `assets/gaveplan.css`.
- `b-journal/`, `c-krets/`: konsept B og C, hver med `style.css` og sidene sine (C har også `shell.js` for skinne, personkolonne og bunnmeny)
- `login/`: fire utkast til innloggingssiden, med felles stil og steg i `login/assets/` og egne skjermbilder i `login/skjermbilder/`
- `skjermbilder/`: mobil (390 px), nettbrett (900 px) og desktop (1440 px), lys og mørk

Fonter og ikoner hentes fra Google Fonts og unpkg, så utkastene trenger nett.
