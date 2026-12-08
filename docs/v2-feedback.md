# v2: tilbakemeldinger fra eieren

Det eieren ser når v2 brukes med ekte data. Én linje per sak, med hvor den ble sett. Krysses av når den er rettet. Store ting flyttes til fasene i `v2-plan.md`.

## 8. desember

- [x] **Bilder fyller ikke innlegget:** ett bilde i et innlegg er smalere enn innlegget (sett i arket for et minne, «5 år siden · 2021»). Bildet skal fylle hele innholdsbredden i `PostCard`, med en makshøyde for høye bilder.
- [x] **Sidepaneler til høyre kan skjules:** alle høyre sidepaneler (kart, slektstre, gaver og andre) får en knapp som skjuler og viser dem. Valget huskes per side.
- [x] **Kartet står i fokus:** panelet med en lang liste over alle personer gir lite mening (tenk deg 1000 kontakter). Panelet er lukket som standard. Det åpnes når du trykker på en nål eller et sted (med detaljene), eller når du søker (med treffene). Søket øverst er måten å finne en kontakt på.
- [x] **Antall uleste varsler som merke:** tallet ved «Varsler» i sidemenyen (og bjella og bunnmenyen på telefon) vises som et fylt merke, en sirkel eller pille med hvit tekst. Rød (aksentfargen) for uleste, som varsler pleier å se ut. Andre tall i menyen forblir grå tekst.
- [x] **Hjem: «Last opp bilder» og «Nytt innlegg» er det samme:** begge åpner Composer. Fjern begge knappene øverst. Sett i stedet en liten «+» (ikonknapp, «Nytt innlegg») helt til høyre på raden med «Nære | Alle · Endre» over tidslinjen. Feltet «Hva skjedde?» blir der det er.
- [x] **Hjem: en tom grå boks** står helt til høyre på raden «Nære | Alle», trolig en knapp eller lasteplassholder som ikke tegnes. Finn ut hva det er, og fjern den eller gjør den ferdig (det er der «+» skal stå).
- [x] **Slektstreet: jevnere zoom:** zoom med hjulet eller styreflaten hopper for mye, så det er vanskelig å treffe riktig størrelse. Zoom etter hvor mye hjulet faktisk rulles (`deltaY`, med `deltaMode` og knip på styreflate via `ctrlKey`), ikke et fast steg per hendelse. Zoom rundt musepekeren, gjerne med en kort, myk overgang. «+»/«−»-knappene kan beholde faste steg.
- [x] **Innstillinger: ingen seksjonsmeny på undersidene.** Flisene på `/settings` er navigasjonen, så menyen til venstre på hver innstillingsside (fra 1100 px) fjernes. «‹ Innstillinger» øverst er veien tilbake. Dette erstatter §10-raden fra 5. desember om at seksjonsmenyen blir.
- [x] **Gaver: teksten i anledningsvelgeren står for høyt** («❄ Julen 2025 · 24 Dec ⌄», sett på `/gifts/events/<uuid>` på desktop). Teksten skal stå midt i knappen, på linje med ikonet og pila. Sjekk om det er `Select` (base-select) eller en menyknapp, og rett det i den felles komponenten.
- [x] **Personsiden: høyre kolonne kan skjules** som de andre sidepanelene (`SidePanel` med `hideKey`, eller samme bryter på kolonnen den bruker nå).
- [x] **Personsiden: plassholderen i hurtigfeltet kuttes** («Lim inn e-post, telefon eller lenk…»). Gjør den kortere, for eksempel «Lim inn e-post, telefon, lenke».
- [x] **Årlige påminnelser:** «Gjort» på en årlig påminnelse avslutter bare årets. Den kommer tilbake neste år, i stedet for å avsluttes for godt som i v1.
- [x] **Opprydding: å legge til side og hente tilbake skjer med en gang, med angre,** i stedet for et spørsmål først. Personer og adresser endres ikke av disse handlingene.
- [x] **Opprydding: v1-sidene for opprydding sender videre til `/v2/settings/cleanup`**, slik kontaktoversikten gjør.
- [x] **Etter en deploy viser en åpen fane «500 Internal Error»** når den navigerer, fordi kodefilene fra forrige versjon er borte. v2 skal oppdage en ny versjon (SvelteKit `version.pollInterval` / `updated`, eller `vite:preloadError`) og laste siden på nytt i stedet for å vise feil.
- [x] **Opprydding, Familie: «Ja» og «Nei» på hvert forslag,** siden mange er steforeldre og lignende. «Ja» legger til, «Nei» setter til side, begge med en gang og med angre. ⋯ har «Legg til som …» med en annen type. «Snu» under Relasjoner skjer også med en gang, med angre.
- [x] **Hurtigvisning av en person** (`PersonPeek`, `peek(uuid)`): et panel til høyre (et ark nedenfra på telefon) med bilde, navn, hvordan dere kjenner hverandre, bursdag, kontaktinfo, nærmeste familie, grupper og «Åpne siden». Brukes i Opprydding, i lista på kartet og fra ansiktet i Personer-lista. ⌘/Ctrl-klikk åpner siden.
- [x] **Hurtigvisning på gruppesider:** medlemmene under «Personer» og «Andre i gruppen», barn og foreldre i familiekortene og bursdagene under «Kommer» og «Hendelser» åpner hurtigvisningen (`peekLink`), og navnet er markert mens den er åpen. ⌘/Ctrl-klikk og «Åpne siden» går til personsiden.

## 9. desember

- [x] **Bilder vises stort:** bildevisningen (`PhotoViewer`) åpner i et lite ark, med bildet på maks 65 % av høyden. Den skal fylle hele skjermen på mørk bakgrunn, med piler, teller, bildestripe og handlingene («Roter»). Escape og × lukker. Sett fra et innlegg på Hjem.
- [x] **«Dagens minne» er uskarpt:** helten på `/memories` viser miniatyren (200×200 px, beskåret) for eldre bilder uten `medium_path` (fra før migrering 078). Store visninger skal bruke fullversjonen, eller `srcset` med mellomstørrelse og fullversjon.
- [ ] **Bursdag med alder:** «Gratulér Veronica med 35-årsdagen!» når fødselsåret er kjent, i varsler og påminnelser.
- [ ] **Gaver: ingen vei til «Ny anledning» fra en anledning:** `/gifts` åpner sist brukte anledning («Julen 2025»), og fanen «Anledninger» er markert, så det er ingen synlig knapp for å lage «Julen 2026». Fanen skal alltid gå til lista over anledninger, og velgeren ved navnet (⌄) skal ha «Ny anledning» nederst.
- [ ] **Gaver: sammendraget ser ut som et tekstfelt:** «77 gaver fra 24 givere ⓘ» mellom «Gitt | Fått» og «Per mottaker | Per giver» er en boks med ramme over hele bredden (sett på `/gifts/events/<uuid>`). Den skal være vanlig, rolig tekst uten ramme. Eieren har nevnt det før.
- [ ] **Gaver: produkter er ikke klikkbare:** i gaveplanen (idéer og gaver per mottaker) åpner et klikk på produktnavnet («Ryobi ONE+ RLL18-0 lanterne u/batteri · obsbygg.no») ingenting; i dag går det bare via ⋯. Navnet skal åpne produktet: flere lenker, pris, bilder, og historikk over hvem det er gitt til eller ønsket av. Bildet ble heller ikke hentet fra lenken (obsbygg.no) — sjekk hentingen.
- [ ] **Gaver: «Fra» blir hoppet over (forslag, avklares):** flyten for «Vi gir» fyller ikke inn giver, så historikken over hvem som har gitt hvem blir feil, og det finnes ingen oversikt over gaver som mangler giver. Forslag: «Fra» er hele husstanden som standard (lettere å fjerne enn å legge til), med hurtigvalg «Hele husstanden» og hvert medlem i «Rediger gave»; en markering eller et filter for gaver uten giver; og en samlet retting av eldre gaver uten giver.
- [ ] **Importerte bursdagspåminnelser:** 37 gjentakende påminnelser fra Monica («Gratuler X med dagen», «Wish happy birthday to X») ligger én dag etter bursdagen, og de dobler de innebygde bursdagsvarslene. Eieren avgjør om de skal fjernes.
