# «Legg til i WhoareYou» (Chrome-utvidelse)

To ting, med samme knapp: henter en person fra en profil på LinkedIn eller Facebook inn i
WhoareYou (se [Hent fra profil](#hent-fra-profil-linkedin-og-facebook)), og legger produktet på
siden du ser på inn som gave eller idé i WhoareYou, også fra butikker som
stenger serveren ute (elkjop.no, multicom.no og andre). Utvidelsen leser siden i din egen
nettleser, der butikken allerede har sluppet deg inn. Den henter navn, bilder og pris fra sidens
produktdata (JSON-LD, mikrodata, og-tagger), og åpner «Legg til fra nettbutikk» i WhoareYou i en
ny fane, ferdig utfylt. Der velger du bilde, retter navn og pris, og legger produktet til som idé
eller gave.

Utvidelsen hjelper også WhoareYou direkte. Når du limer inn en butikklenke i WhoareYou («Ny idé
eller lenke», eller «Hent» i produktskjemaet) og butikken stopper serveren, spør WhoareYou
utvidelsen i stedet. Den åpner produktsiden i en fane i bakgrunnen, leser navn, bilder og pris,
og lukker fanen igjen (etter høyst 20 sekunder). Under feltet står det «Henter med utvidelsen …»
så lenge. Du trenger altså ikke åpne butikken og trykke på knappen selv.

## Installere

1. Åpne `chrome://extensions` i Chrome (eller Edge: `edge://extensions`).
2. Slå på **Utviklermodus** øverst til høyre.
3. Trykk **Last inn upakket** og velg mappen `Z:\whoareyou\extension`.
4. Fest utvidelsen: puslespillbrikken i verktøylinja → nålen ved «WhoareYou – legg til».

Etter en endring i mappen: trykk ↻ (**Last inn på nytt**) på utvidelsen i `chrome://extensions`.
Åpne WhoareYou-faner får den nye utgaven av seg selv. Virker ikke hentingen likevel, last inn
WhoareYou-siden på nytt.

## Bruke

Åpne en produktside og trykk på WhoareYou-ikonet, eller **Alt+Shift+W**. Snarveien kan endres
i `chrome://extensions/shortcuts`.

## Hent fra profil (LinkedIn og Facebook)

Står du på en persons profil på LinkedIn (`linkedin.com/in/…`) eller Facebook
(`facebook.com/navn` eller `profile.php?id=…`), åpner den samme knappen **Hent fra profil** i
WhoareYou i stedet. Der foreslår WhoareYou hvem det gjelder (først på profillenken, så på
navnet), du kan velge en annen eller lage en ny person, og du krysser av for det du vil ta med.

Utvidelsen leser bare det som står på skjermen når du trykker. Den klikker ikke, blar ikke og
åpner ingen andre sider på LinkedIn eller Facebook. Vil du ha med mer, åpner du det selv og
trykker på knappen igjen.

**LinkedIn** (profilen, eller listene under «Vis alle», `/details/experience/` og
`/details/education/`):

- navn, overskrift, profilbilde, sted og lenken til profilen
- jobber: firma, tittel, fra og til (måned og år), og om den er nåværende. En bedrift med flere
  roller gir én jobb per rolle.
- utdanning: skole, grad og fag, årene
- telefon, e-post og bursdag: åpne **Kontaktinformasjon** (under navnet) og klikk på utvidelsen
  mens vinduet er åpent

LinkedIn har byttet utseende på profilene. Finner ikke utvidelsen det den kjenner igjen, leser den
teksten slik den står på skjermen: overskriften «Erfaring» eller «Utdanning», og hver linje med
datoer («mar. 2022 – Nåtid»).

På selve profilen viser LinkedIn bare de første jobbene. Trykk **Vis alle … opplevelser** og
klikk på utvidelsen der, så kommer hele lista med.

**Facebook** (så godt det går, Facebook endrer sidene sine ofte):

- navn, profilbilde og lenken til profilen
- fra «Personlig informasjon» og «Om»: «Bor her/Bor i», «Fra», bursdagen (ofte uten år), jobb
  («Jobber hos …», eller under «Jobb» med datoene, «10. jan. 2015 til dags dato») og skole
  («Gikk på …», med kullet, «1996-kullet»)
- «Gift med …» under «Personlig informasjon» blir med som familie
- familien: åpne **«11 familiemedlemmer»** (vinduet «Familiemedlemmer») på profilen og klikk
  på utvidelsen mens vinduet er åpent. Da kommer navn, lenke og slektskap («Datter», «Bror»,
  «Fetter» …) med, også de som ikke har egen profil (barnebarn med bare fornavn). Uten vinduet får WhoareYou bare vite hvor mange det er. Siden
  `…/about_family` virker også.

Innlegg på profilen leses aldri.

**1881, Gule Sider, 180 og 1850** (finn adresse og telefon): søk på navnet på siden (eller
velg **Finn adresse og telefon** i ⋯ på personen i WhoareYou, som åpner søket på 1881), og
trykk på utvidelsen når treffene vises. Den leser navn, adresse og telefonnumre som står fullt
ut i treffene; et nummer siden skjuler («Vis telefon», «46 66 02 …») kommer ikke med. På
WhoareYou velger du riktig treff: det som har samme telefon eller adresse som noen du har, er
valgt. Adressen legges inn som adresse, telefonen som telefon.

## Dev eller prod

Knappen åpner https://whoareyou.krokenlab.no. For å prøve mot dev: høyreklikk ikonet →
**Alternativer**, skriv `http://192.168.1.210:7600` og lagre.

Hentingen for WhoareYou virker på https://whoareyou.krokenlab.no og
https://whoareyou.dev.krokenlab.no. Lastes utvidelsen fra denne mappen («Last inn upakket»),
virker den også på dev uten https (http://192.168.1.210:7600 og :7650) og http://localhost. De
adressene tas ut av zip-filen fra appen, så ikke en annen side på din egen maskin kan bruke
utvidelsen. En annen adresse må legges til under `content_scripts` → `matches` i `manifest.json`.

## Hva den har tilgang til

- `activeTab` og `scripting`: knappen leser bare fanen du trykker på, og bare når du trykker.
  På LinkedIn og Facebook leser den bare det du ser; den åpner eller laster ingen sider der.
- Tilgang til alle nettsider (`host_permissions`): bare for hentingen WhoareYou ber om. Den
  leser bare fanen den selv åpnet for produktet, og lukker den etterpå. Andre faner og sider ser
  den ikke på.
- Et lite skript (`bridge.js`) på WhoareYous egne sider, så WhoareYou kan be om et produkt. Det
  tar bare imot meldinger fra den samme siden, og bare nettadresser (http og https).
- `storage`: husker adressen til WhoareYou, og hvilke faner den har åpnet (så en fane som blir
  hengende igjen, lukkes neste gang).

Produktet eller profilen sendes i adressens `#`-del, så det havner ikke i noen serverlogg, og det overlever
innloggingen hvis WhoareYou ber deg logge inn først.

## Teste

```sh
CHROME_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe" node --test extension/test/extract.test.mjs
```

Testen bruker `playwright-core` fra `web/node_modules`, og kjører `extractProduct()` på
butikklignende sider (JSON-LD, ProductGroup, mikrodata, bare og-tagger, bare `<h1>`, og norske
prisformater).

`test/extract-profile.test.mjs` kjører `extractLinkedIn()` og `extractFacebook()` på sider i
`test/fixtures/`. De er skrevet for hånd etter hvordan LinkedIn og Facebook ser ut (norsk og
engelsk), ikke hentet fra nettstedene, og testen sender ingenting ut.

`test/bridge.test.mjs` laster hele utvidelsen i Chromium og ber om et produkt slik WhoareYou
gjør: svaret kommer, og fanen i bakgrunnen er lukket etterpå. Den trenger Playwrights egen
Chromium (vanlig Chrome laster ikke upakkede utvidelser fra kommandolinjen lenger), så den
kjøres i Playwright-bildet på dev-serveren (etter en `e2e`-kjøring med navnet `ext`):

```sh
docker run --rm -v $PWD/web:/src/web:ro -v $PWD/extension:/src/extension:ro   -v way-ext-e2e-nm:/src/web/node_modules:ro -w /src mcr.microsoft.com/playwright:v1.66.1-noble   node --test extension/test/extract.test.mjs extension/test/extract-profile.test.mjs extension/test/bridge.test.mjs
```

## Senere

Uttrekket har en `kind`: `product` (butikker) og `profile` (LinkedIn og Facebook). Andre
nettsteder med profiler kan få sin egen funksjon i `extract-profile.js`, med samme form.
