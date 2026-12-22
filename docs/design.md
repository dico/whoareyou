# Designretningslinjer

Reglene for hvordan appen (`web/`) ser ut og oppfører seg. Komponentene står i katalogen i [web/README.md](../web/README.md#catalogue-libui), og den levende stilguiden er på `/_ui`. Kodereglene står i [conventions.md](conventions.md). Hvordan koden er delt opp, og hva bygget håndhever, står i [web/README.md](../web/README.md). Utkastene i [`_design/a-oversikt/`](../_design/a-oversikt/) er fasiten for utseendet.

**Les dette før du lager eller endrer en side. Når du lærer en ny regel, eller eieren gir en tilbakemelding som gjelder mer enn én side, skriver du den inn her i samme commit.**

## 1. Prinsipper

1. **Mindre er mer.** Vis det man trenger nå. Sjeldne handlinger går i ⋯, og forklaringer går bak et (i).
2. **Ett designsystem.** Alt bygges av komponentene i `web/src/lib/ui`. Hvis noe nesten passer, utvider du det i stedet for å lage en variant. Ingen egne knapper, rader eller lister per side.
3. **Like ting ser like ut.** To lister av samme slag på samme side har samme form. «Gitt» og «Fått» har begge en rad eller et kort per person, med avatar.
4. **Ferdig, ikke minimalt.** En tilbakemelding fra eieren er et eksempel på en kvalitetsgrense, ikke hele listen. Se på hele siden og hele flyten, og rett det du ser.

## 2. Sideoppsett

- **Sidene bruker hele bredden** i innholdsflaten. En liste eller et kort som stopper midt på siden, ser uferdig ut. Smal tekst er greit; smale lister er det ikke.
- **To kolonner på datamaskin:** innhold til venstre, og en høyrekolonne med kort som hører til.
  - Høyrekolonnen er **fast** når man ruller (`position: sticky`, som på personsiden og Hjem). Er den høyere enn vinduet, ruller den med til bunnen vises, og blir så stående.
  - Høyrekolonnen **kan skjules**, og valget huskes (`PanelHidden`).
  - Panelene kan **gjøres bredere** ved å dra (`ResizeHandle`).
  - **Det første kortet i hver kolonne står på samme linje øverst.** En overskrift som bare står over den ene kolonnen, skyver kortene ned og gjør siden skjev; legg den i kortet, eller dropp den.
- **Vis ikke det som sjelden trengs.** Delte lenker, historikk og innstillinger hører hjemme bak en knapp eller et ark (gjerne med et tall på knappen), ikke i et kort som alltid står der.
- **Ingen rulling inni rulling** på vanlige sider. Unntaket er arbeidsflatene: slektstreet, kartet og tabellen.
- **En arbeidsflate som hører til en side** (rutenettet på gavesiden) er en **dokk festet nederst i vinduet**. Den er lukket som standard, kan dras høyere, og har fullskjerm som dekker hele vinduet. Den ligger aldri midt på siden.
- **Telefon:** én kolonne. Høyrekolonnen blir en fane eller et ark, og arbeidsflater som ikke virker på telefon, skjules.

## 3. Navigasjon

- **En seksjons navigasjon står øverst, over sidetittelen** (Gaver: Anledninger | Ønskelister | Produkter). Det som står under tittelen, hører til det tittelen handler om. En fane er understreket bare på sin egen liste; på en side under den (en anledning, et produkt) er den bare mørkere, så den leser som veien til lista og ikke som «her er du».
- **Valg under tittelen endrer innholdet, ikke siden.** Et `Segmented` eller faner under «Jul 2026» skal aldri ta deg ut av julen.
- **Alt som ser ut som en fane eller lenke, er klikkbart.** En seksjonsetikett som ikke er en lenke, skal ikke se ut som en fane.
- **Tilbake-lenke** («‹ Anledninger») over tittelen når siden ligger under en liste.
- **Filter og åpning er to ting.** Å klikke en gruppe i et filterkort filtrerer listen. Det finnes alltid en synlig vei til selve gruppen («Åpne gruppen →»).
- **Hurtigvisning (`PersonPeek`)** brukes der man vil se en person uten å forlate siden: Opprydding, kartet, gruppesidene og listene. Lenken går fortsatt til personsiden, men et vanlig klikk (eller Enter) åpner hurtigvisningen (`peekLink`); ⌘/Ctrl-klikk og «Åpne siden» i panelet åpner hele siden. Navnet man kom fra, er markert så lenge panelet er åpent (`peeking`), og Escape lukker og gir fokus tilbake. Hovedlisten i Personer beholder klikk på raden til personsiden; der åpner ansiktet hurtigvisningen.
- **Et produktnavn åpner produktpanelet** (`ProductPeek`, `peekProduct(uuid)`, `productPeekLink`), på samme måte: under «Tidligere år», på kortene i Produkter, i Forslag og på et ønske med produkt i Ønskelister (en blyant ved siden av åpner selve ønsket; et ønske som bare er tekst, åpner ønsket). Panelet har bildet, prisen, «Endre», «Åpne produkt» og ⋯ «Slå sammen med et annet produkt» (`ProductHead`), og så delene butikklenker, historikk, ønsket av og lignende produkter (`ProductParts`). Man forlater aldri planen for å se på et produkt.
- **En gave åpner gavepanelet: gaven og produktet på ett sted** (`peekGift`, `giftPeekLink`, samme panel). Navnet på en gave i planen (i den åpne raden, og i den lukkede raden når den har én gave, på datamaskin), i «Fått», i produktets historikk og på personsiden åpner det, og det gjør «Endre gaven» i ⋯ også. Øverst står produktet (bilde, pris, «Brukt i N gaver», «Endre produkt», «Åpne produkt», ⋯ med «Bytt produkt», «Slå sammen …» og «Dupliser gaven»); en gave uten produkt har tittelen og «Koble til produkt». Under står «Gaven» med gavens egne felt, som lagres når de endres (et valg med en gang, en tekst når feltet forlates eller ved Enter), med en stille «Lagret» og en vennlig toast ved feil. Panelet vet hvor det ble åpnet: fra en anledning (Gitt, Fått) hører gaven til anledningen og siden er kjent, så «Vi gir | Vi får» og «Anledning» står bare der det ikke er noen slik sammenheng (personsiden, et produkts historikk). Status er planens steg (Idé → Skal kjøpes → Bestilt → Kjøpt → Pakket → Gitt) som `Segmented` i full bredde (`full`), der et langt ord brytes på to linjer. Deling settes ikke for hånd; bare en gave som er holdt privat sier «Bare synlig for deg», med «Del med familien». «Slett gaven» er en `danger`-knapp nederst i «Gaven» og spør først. En overraskelse til noen i husstanden er uskarp med «Vis», som i planen. Gavearket (`GiftSheet`) er bare for nye gaver og «Dupliser».
- **Delene i et panel kan foldes** (`Fold`): en overskriftsrad med tittel, antall («Historikk (4)») og pil, samme stil for alle, med en hårstrek mellom. Med en gave åpen er «Gaven» åpen og resten lukket; produktpanelet åpner butikklenker, historikk og «Ønsket av». Åpen eller lukket huskes per panel på enheten. Et forslag (en gave uten mottaker) er ikke en gave: det telles ikke i «Brukt i …» og står ikke i historikken, bare som én stille linje («Forslag til Jul 2026»).

## 4. Verktøylinjer

- Bruk `Toolbar`: søkefelt som vokser, og knapper og `Segmented` ved siden av. **Alle har samme høyde** (`--control-h`), og raden brytes på telefon.
- Søketeksten passer til stedet: «Søk etter navn», ikke en generell tekst som ikke passer i en firmagruppe.
- Sjeldne handlinger (CSV, eksport, utskrift, «Ta med fra …») går i ⋯. En utskrift er en egen, enkel tabell (`GiftPrint`: bare lista, uten meny og knapper, svart på hvitt også i mørk modus), og CSV og utskrift har det samme innholdet (`gift-export.ts`). «Skriv ut» tegner lista før nettleserens utskrift åpnes (`bind:printing`); Ctrl+P tegner den ved `beforeprint`. Lista har sin egen `svelte:boundary`, så en feil i den gir en linje på arket, ikke en 500 på siden bak.

## 5. Knapper og handlinger

- **Én primærknapp per visning.** Den viktigste handlingen er `primary`; resten er `secondary` (med kant) eller `tinted`.
- **En knapp med bare tekst skal se ut som en knapp.** `ghost` brukes til ikonknapper (`IconButton`) og knapper med ikon i verktøylinjer, aldri til en tekst som ellers ser ut som vanlig tekst (WCAG: det må synes at noe er klikkbart). «Endre» ved en lenke er `secondary` eller en `IconButton` med blyant. `Button` passer på dette selv: en `ghost` uten ikon får en tynn kant («quiet»), så «Avbryt» og lignende alltid ser klikkbare ut.
- **Små valg i en rad** («+ budsjett») er en stiplet pille, ikke grå tekst.
- **«Legg til» er alltid synlig** der det gir mening: «+ Mottaker», «+ Gave», «+ Legg til». Et tomt-felt i en tom tilstand er ikke nok når listen har innhold.
- **Felt som ikke trengs hele tiden** ligger bak en liten «+ Legg til» og åpnes ved behov, som kontaktinfo på personsiden.
- **Sletting** spør først (`confirmDialog`), eller skjer med en gang med «Angre» i en toast. Alt som er raskt å gjøre om, gjøres med en gang med «Angre».
- **Farlige innstillinger** (hvem som slipper inn i appen) spør først og sier med ord hva som skjer («Bare 10.0.0.0/8 kommer inn i appen»). Serveren nekter det som ville stengt ute den som lagrer, og siden viser det ved feltet.
- **Ja/Nei** på forslag (Opprydding), med ⋯ for alternativer («Legg til som …»).
- **Felt i et panel lagres der de står**, uten «Lagre»: et valg med en gang, en tekst når feltet forlates. En stille «Lagret» bekrefter, og en feil setter feltet tilbake og sier fra i en toast. Felt i et panel bruker hele bredden, og delene har god luft mellom seg (gavepanelet, §3).
- **Ark med skjema:** «Slett …» er en rød `danger`-knapp **til venstre i bunnlinjen**, og «Avbryt» og «Lagre» står til høyre. Den står aldri som en grå knapp inne i skjemaet. Det er én løsning i `Sheet`, brukt i alle redigeringsark: `remove={{ label, onclick, loading }}` (og `icon` for «Slutt å dele» eller «Fjern relasjonen»). På telefon står den på en egen linje under.
- **Et ark som åpnes fra et kort som også kan stå i et ark** (et innlegg i Minner eller på kartet), åpnes av en vert i layouten (`PostSheets`), ikke inne i kortet. Det er bare ett ark om gangen. Unntaket er et ark som står inne i det åpne arket (bildeviseren til et innlegg i et ark): det legger seg oppå, og det under kommer tilbake når det lukkes. Et ark som skal erstatte kortets ark (Endre, Flytt), hører derfor hjemme i verten.
- **Et ark som starter med et søk eller et navn, har markøren der** når det åpnes («Ny mottaker», «Legg til ønske», «Ny liste», en ny gave, et nytt produkt, «Endre navn»), så man kan skrive med en gang. Feltet får `autofocus` (`Combobox`, `WhoPicker`, `PersonPicker`, `ProductPicker` og `Input` tar den), og `Sheet` gir fokus til et `[autofocus]`-felt. Et ark som endrer noe som finnes, åpner uten markør, så tastaturet ikke dekker telefonen.
- **Et redigeringsark inneholder bare det som redigeres.** Historikk og bruk (hvem fikk produktet) hører hjemme i visningen av tingen, ikke i «Endre».
- **En ting som brukes mange steder har en egen side** (et produkt: `/gifts/products/<uuid>`), med bilde, fakta, «Endre» (`secondary`) og historikken. Et klikk på kortet i lista åpner panelet (§3), ikke redigeringsarket; ⌘/Ctrl-klikk og «Åpne siden» åpner siden.
- **«Slå sammen med et annet produkt»** står i ⋯ på hver gave og idé med et produkt (Gitt og Fått) og i produktpanelet.
- **En lenke som ikke kan leses** (bot-beskyttelse, tidsavbrudd, ingen produktdata) lagrer ingenting av seg selv. Produktskjemaet åpnes med lenken og et navn fra adressen (`nameFromUrl`), og en kort toast sier hvorfor. En lenke som leses, legges til i ett steg.
- **Et felt som er tomt, men som vi vet noe om, fylles ut og sier hvorfra** (prisen fra siste gave: «Sist betalt 7 990 (Jul 2026)»).
- **«Dupliser»** står i tingens ⋯ og i redigeringsarket. Det åpner det samme arket som en kopi («Kopi av gaven», med en linje om at originalen blir som den er). «Til» er tom med markøren der, for en kopi er den samme gaven til noen andre; produkt, pris og anledning blir med. Det som hører til originalen (notatet, at den er kjøpt), blir ikke med.
- **En lenke til en ting på en side** (`/gifts?person=<uuid>`) åpner tingen der den står, ruller fram til den og markerer den et øyeblikk. Står den ikke der, åpnes det som finnes om den (historikken), med «Legg til på listen».

- **Et felt og en knapp på samme linje er like høye** (`--control-h`): `Input`, `Combobox`, `Select` og `Button` i standardstørrelse. `size="sm"` på en knapp brukes bare der ingen felt står ved siden av (i en rad, i en liste, ved en overskrift). Det gjelder overalt, ikke bare i `Toolbar`: «Legg til» ved et lenkefelt, «Hent» ved en adresse, «Send» ved en kommentar. En `IconButton` ved et felt har samme høyde som feltet.

## 6. Lister, rader og kort

- Bruk `List`/`Row`. **Personer vises alltid med avatar**, og grupper med logo eller `IconTile`.
- **Lange navn** brytes på to linjer, eller kortes ned med det fulle navnet i `title`. Et navn kuttes aldri midt i uten videre.
- **Grupper av ting** (tanter og onkler) foldes ut der de står, i stedet for å lenke ingen steder.
- **Antall** står stille til høyre (`.n`), ikke som egen tekst.
- **En ting med folk knyttet til seg over tid** (en adresse, en gruppe) har en egen side med «nå» og «før» som to kort med samme rader (`MemberRow`), datoene under navnet («Siden mars 2020», «Mars 2015 – juni 2019»), og ⋯ for å endre datoene.
- **Tomme tilstander** (`EmptyState`) sier hva som mangler, og har handlingen som fyller det.
- **Status hører til tingen, ikke raden.** Har en mottaker to gaver, har hver gave sin egen status (en `Status button` med meny i den åpne raden). Raden viser den laveste og «1 av 2 bestilt», og et klikk åpner raden i stedet for å endre alle i stillhet.
- **Kort med bilde** (produkter) har samme form: et kvadratisk bilde like bredt som kortet (`Thumb size="fill"`, hele bildet på lys bunn), navnet på to linjer, og tall nederst.
- **Fliser i et rutenett er like høye** (innstillingene: `Tile` med `icon`). Tittel og beskrivelse står på én linje hver, med ellipse og hele teksten i `title`. Beskrivelsen er kort, om lag 30 tegn, så den får plass på en telefon også: hva du finner der («Passord, tofaktor og enheter»), ikke en forklaring.
- **Et av/på-valg per rad** som er viktig å se (et ønske som bare er for husstanden), er en liten knapp ved siden av raden: et stille ikon når det er av, og en farget pille med ord («Bare hjemme») når det er på. På telefon står ordene under tittelen, så tittelen får plassen. Det samme valget står også i arket, med en forklaring.
- **Over budsjett** er gult (`--warn`), synlig men ikke alarm. Rødt er for feil og sletting.
- **En oppsummeringslinje** («9 gaver fra 5 givere», budsjettlinjen) har tall og valg, aldri en forklaring i setninger. Tomt er «Ingen gaver ennå»; hvordan man gjør det, står i (i). **Ingenting ser ut som et felt uten å være et:** linja er vanlig, rolig tekst uten ramme eller boks.
- **Gaver til noen i husstanden er skjult** (`Secret`): navnet, bildet og prisen er uskarpe, med en liten «Vis» (øye). «Vis» gjelder den mottakeren til man forlater siden; «Vis alle gavene» står i anledningens ⋯. Alt skjules igjen når fanen skjules eller skjermen står urørt noen minutter. Antall, budsjett og steg kan stå synlige. Innholdet er skjult for skjermlesere også (`aria-hidden` og `inert`, og «Skjult gave til Ailo. Vis» på knappen). «Vis» står midt i det uskarpe, og i en liste midt i kolonnen, så den står likt på hver rad. Én hemmelighet har én «Vis»: en åpen rad har knappen i raden, ikke i hvert felt under. Det uskarpe er aldri smalere enn «Vis»-knappen, så en kort tittel ikke blir en tynn stripe under pillen. Det som er skjult på skjermen, er også skjult i CSV og utskrift («Skjult gave»), til man har trykket «Vis».

## 7. Velgere og skjema

| Behov | Komponent |
|---|---|
| Velg person, gruppe eller produkt med søk | `Combobox` / `PersonPicker` (stylet liste, piltaster, «Legg til "…"»). **Aldri** en `<datalist>` fra nettleseren. |
| Mottakere og givere (én eller flere) | `WhoPicker`: `Combobox` med `chips`. De valgte står som brikker inne i feltet, som har samme høyde og ramme, og feltet står åpent for én til. Backspace tar bort den siste. «Ailo og Veronica» er én mottaker; «Ailo og Teo» ga den sammen. Står feltet i en rad med andre felt (Fått: «Fra» ved siden av «Gave»), brukes `oneLine`: brikkene kortes ned med hele navnet i `title`, så feltet aldri blir høyere enn naboen. **«Fra» i «Vi gir» er hele husstanden** (unntatt den gaven er til) når en gave lages, også fra feltet i raden og «Gi til» i Forslag (`giftValuesFor`, `householdGivers`): det er lettere å ta bort enn å legge til. Under feltet står «Hele husstanden» og hver av dem som `Chip`, som setter «Fra» med ett trykk. En gave uten giver har «fra?» (gult), og «N uten giver» i oppsummeringslinjen viser bare de radene. |
| Gave eller forslag | `ProductPicker` med `onpick` (hurtigfeltet): det som er skrevet kommer først («Ny: «ull»», så Enter lagrer fritekst), så produktene med bilde og pris, og en lenke gir «Hent produktet fra lenken». Gjelder «Gave» i Fått, «Legg til produkt (søk eller lim inn lenke)» i en mottakers rad i Gitt og «Nytt forslag eller lenke» i Forslag; gavearket bruker samme `ProductPicker`, med det valgte vist under. |
| To eller tre gjensidig utelukkende valg | `Segmented` |
| Mange faste valg | `Select` |
| Velg type blant ikoner (livshendelse) | Rutenett av `IconTile`-ruter |
| Av/på i en innstilling | `Toggle` |
| Av/på i en matrise (Roller og tilgang) | `Checkbox`, med en liten underavkrysning («Bare egne») der det finnes |
| Flere av/på side om side | `ToggleGroup` |

- **En bryter i et skjema har feltenes tekststørrelser** (`Toggle`: ledetekst som `Field`, forklaring som feltets note), så den ikke blir større enn feltene rundt. Flere brytere som hører sammen («Hva kan gjesten gjøre») står i en `fieldset` med en overskrift som er tydelig større enn ledetekstene.
- **En nedtrekksliste med ett meningsfullt valg** er feil komponent.
- **«Ingen treff» er aldri en blindvei.** En velger som kan finne folk, tilbyr alltid «Legg til "…"» for det som er skrevet (en ny person, eller et navn som kobles senere), og skjuler ingen bare fordi de allerede står et annet sted (Ailo alene og Ailo i «Ailo og Veronica» er to mottakere).
- **Et ark som gjelder en person, men åpnes uten en** («Legg til» → Påminnelse), spør om personen øverst i samme ark (`PersonPicker`), ikke i et eget steg. Står du på en personside, er den personen valgt fra før.
- **Søk i det som finnes før du lager nytt** der kopier ville blitt et problem: en ny adresse viser først adressene som passer («Leif og Aud bor her»), og valget kobler til den samme i stedet for å lage en kopi. En ny person viser «Finnes allerede?» med dem som har navnet.
- **Lim inn hele** («Karl Johans vei 49, 7100 Rissa») i det første feltet fyller resten av feltene.
- **Enter lagrer og Esc avbryter** i hurtigfelt. Rask registrering («Mormor: ullgenser» + Enter) er en snarvei i tillegg til tydelige felt, ikke i stedet for dem.

## 8. Bilder og media

- **Alle bilder åpnes i `PhotoViewer`**, aldri i en ny fane. Det gjelder innlegg, kart, profilbilder og logoer.
- **Profilbilder og logoer er klikkbare** og kan **beskjæres og zoomes** (`ImageCropper` / `CropSheet`). Logoer har «Vis hele» med bakgrunn.
- **Dra og slipp** et bilde på visningen for å bytte det (`PhotoViewer ondropfile`).
- **Video** vises som et stillbilde med avspillingsknapp og spilles i `PhotoViewer`. Det blir aldri en tom grå boks.
- **Ett bilde fyller innleggets bredde.**
- **Et bilde i et innlegg roteres i `PhotoViewer`** («Roter» i bunnlinjen), og lagres med en gang.
- **Når noe som er lagret endres**, står de lagrede bildene først i samme liste som de nye, med samme × (`PhotoInput kept`), og tas bort først når man lagrer.

## 9. Tekst

- Kort og konkret, på stedets premisser. Ingen interne begreper eller plassholdere som «Giver: gift, gift».
- Forklaringer går i en (i)-tooltip, ikke i brødteksten.
- Tall med tusenskille etter språket (`8 746`). Et tall uten budsjett er nøytralt («Brukt 8 746»), ikke rødt «over».
- Aldri rå feiltekst fra nettleser, utvidelse eller server. En feil sier på vanlig norsk hva som skjedde og hva brukeren kan gjøre («Logg inn med e-post og passord»); selve feilen går til `console.warn` eller serverloggen. Ingen `{message}` fra et unntak i en tekstnøkkel.

## 10. Tilgjengelighet

- Det synes hva som kan klikkes (se §5). Fokusringen er synlig (`:focus-visible`).
- Ikonknapper har `label`. Grupper av valg har `role="group"` og en etikett.
- Kontrast i lys og mørk modus. Farge er aldri eneste bærer av mening; status har prikk og tekst.
- Trykkflater på telefon er minst `--tap`.

## 11. Før noe er ferdig

1. **Se på siden selv.** Ta skjermbilder (headless Chrome eller e2e) av hver tilstand du har endret, på desktop og telefon, i lys og mørk. Sjekk særlig at felt og knapper på samme linje er like høye (§5).
2. **Sammenlign** med utkastet i `_design/` og med lignende sider i appen. Rett avvik i bredde, høyde, avstand, knappetyper og avatarer.
3. **Gå gjennom flyten** som en bruker: kommer man inn, legger til, retter og kommer seg ut uten å lete?
4. Er komponenten ny, vises den på `/_ui` og står i katalogen (`web/README.md`).
5. Har du lært en ny regel, står den her.
