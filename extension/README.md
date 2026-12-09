# «Legg til i WhoareYou» (Chrome-utvidelse)

Legger produktet på siden du ser på inn som gave eller idé i WhoareYou, også fra butikker som
stenger serveren ute (elkjop.no, multicom.no og andre). Utvidelsen leser siden i din egen
nettleser, der butikken allerede har sluppet deg inn. Den henter navn, bilder og pris fra sidens
produktdata (JSON-LD, mikrodata, og-tagger), og åpner «Legg til fra nettbutikk» i WhoareYou i en
ny fane, ferdig utfylt. Der velger du bilde, retter navn og pris, og legger produktet til som idé
eller gave.

## Installere

1. Åpne `chrome://extensions` i Chrome (eller Edge: `edge://extensions`).
2. Slå på **Utviklermodus** øverst til høyre.
3. Trykk **Last inn upakket** og velg mappen `Z:\whoareyou\extension`.
4. Fest utvidelsen: puslespillbrikken i verktøylinja → nålen ved «WhoareYou – legg til gave».

Etter en endring i mappen: trykk ↻ på utvidelsen i `chrome://extensions`.

## Bruke

Åpne en produktside og trykk på WhoareYou-ikonet, eller **Alt+Shift+W**. Snarveien kan endres
i `chrome://extensions/shortcuts`.

## Dev eller prod

Utvidelsen åpner https://whoareyou.krokenlab.no. For å prøve mot dev: høyreklikk ikonet →
**Alternativer**, skriv `http://192.168.1.210:7600` og lagre.

## Hva den har tilgang til

- `activeTab` og `scripting`: leser bare fanen du trykker på, og bare når du trykker. Den ser
  ikke på andre faner eller sider.
- `storage`: husker adressen til WhoareYou.

Produktet sendes i adressens `#`-del, så det havner ikke i noen serverlogg, og det overlever
innloggingen hvis WhoareYou ber deg logge inn først.

## Teste

```sh
CHROME_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe" node --test extension/test/extract.test.mjs
```

Testen bruker `playwright-core` fra `web/node_modules`, og kjører `extractProduct()` på
butikklignende sider (JSON-LD, ProductGroup, mikrodata, bare og-tagger, bare `<h1>`, og norske
prisformater).

## Senere

Uttrekket har en `kind` (i dag bare `product`). Det gir plass til flere typer, for eksempel å
fylle ut kontaktinformasjon fra en profilside eller en jobbhistorikk (se docs/v2-feedback.md).
