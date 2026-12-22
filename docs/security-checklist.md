# Sikkerhetssjekklisten for denne appen

<!-- Copied from app-standard/templates/security-checklist.md. One line per item in the master checklist
     (Z:\homelab\app-standard\security\checklist.md). Keep the item ids; add new items when the master grows. -->

**Sjekket mot sjekklisten av:** 2026-12-22 (datoen øverst i masterens `checklist.md`).
**Hendelsesrutinen:** `app-standard/security/incident-runbook.md` i homelab. Hvor knappene og loggene er i denne
appen: [security-model.md](security-model.md#incidents).

Gjelder for WhoareYou: `alle`, `innlogging`, `flere kunder` (husstander), `nøkler` (AI-tokens), `opplasting` og
`utgående kall`. Ingen SSO. Det som mangler, får en linje under «Security checklist» i [todo.md](todo.md); ingenting mangler per 2026-12-22.

| Punkt | Status | Merknad eller oppgave |
|---|---|---|
| S-01 Innloggingssvar sjekkes av et bibliotek | gjelder ikke | Ingen SSO. Passord, TOTP, e-postkode og passnøkler (WebAuthn via bibliotek) |
| S-02 To-faktor for lokale kontoer | ok | Kreves utenfor betrodde nett, også for administratorer. Hjemme og e-postkode som reserve er godtatte unntak ([security-model.md](security-model.md#accepted-risks)) |
| S-03 Grense på innloggingsforsøk | ok | 20 / 15 min per IP; 10 feil passord låser adressen i 15 min fra alle IP-er, også adresser uten konto; TOTP-lås per konto ([security-network.md](security-network.md#rate-limits)) |
| S-04 Økter kan ses og trekkes tilbake | ok | Egne økter med enhet og IP, logg ut andre; admin kan avslutte en medlems økt; «Logg ut alle» for husstanden (med portalgjester) og for installasjonen, egen økt blir stående. Test: en avsluttet økt får 401 på neste kall (`sign-out-all.test.ts`) ([security-auth.md](security-auth.md#sessions)) |
| S-05 Hver rute krever innlogging og sjekker objektet | ok | `route-sweep.test.ts` går gjennom alle ruter uten innlogging og som begrenset medlem uten rettigheter, og låser de tre listene (åpne, bare innlogget, AI-nøkler) med en grunn per rute. Objekt og rolle testes per område (`permissions`, `uploads-access`, `portal-*`) ([testing.md](testing.md#route-lists-and-households)) |
| S-06 Kundene er skilt i databasen | ok | Hver spørring filtrerer på `tenant_id`; ingen RLS. `cross-household.test.ts` ber som administrator i husstand A om husstand Bs rader på alle id-ruter, skriver til dem, peker på dem fra A, og leter etter dem i alle lister og velgere med Bs id-er i spørringen ([testing.md](testing.md#route-lists-and-households)) |
| S-07 Nøkler er hashet, begrenset og kan utløpe | ok | `way_`-prefiks, SHA-256, vises én gang, 1 t–7 d, sju områder, aldri DELETE, kan låses til IP-adresser og -nett ([security-auth.md](security-auth.md#api-tokens-ai-agents)) |
| S-08 Nye nøkler, webhooks og integrasjoner varsles | ok | Ny AI-nøkkel, ny administrator, nytt medlem invitert og endrede roller varsles til husstandens administratorer; endrede IP- og landslister til systemadministratorene. I appen og på e-post, og til Pulse, høyst én gang i timen per hendelse. Ingen webhooks. Test: `security-alerts.test.ts` ([security-auth.md](security-auth.md#security-alerts)) |
| S-09 Endringslogg | gjelder ikke | `audit_log` har sikkerhetshendelser (også passnøkler, eksport, klarerte nett, portalgjester og infoskjermer) og hver skriving (metode, sti, status). Radene blir liggende når husstand eller konto slettes (FK `SET NULL`, e-post og navn i `details`). Før og etter for innholdsendringer er en godtatt risiko ([security-model.md](security-model.md#accepted-risks)) |
| S-10 Tilgangslogg | ok | `access_log`: én rad per kall med innlogging, AI-nøkkel eller portalgjest (tid, hvem, husstand, metode, rutemønster, ID-er, status, antall rader, IP, land, nettleser), aldri innholdet; skrives i bunter, beholdes 12 måneder. Systemadmin og husstandens admin laster ned per konto, nøkkel eller gjest og periode som CSV. Test: `access-log.test.ts` ([security.md](security.md#access-log)) |
| S-11 Innloggingslogg | ok | `login.success` / `login.fail` i `audit_log` med måte, IP, land og nettleser; systemadmin ser alt, hver person sine egne under Innstillinger → Sikkerhet → Innlogginger ([security-auth.md](security-auth.md#login-history)) |
| S-12 Varsler på det som ser galt ut | ok | Administratorene og Pulse varsles om innlogging fra et nytt land, nedlasting av hele husstanden, en konto, AI-nøkkel eller portalgjest med over 1000 oppslag i timen (telt i tilgangsloggen), 10 feilede innlogginger mot én konto, 20 fra én IP, og når innloggingsgrensen slår inn. Høyst én gang i timen per hendelse; aldri passord, nøkler eller lenker i varselet. Test: `security-alerts.test.ts` ([security-auth.md](security-auth.md#security-alerts)) |
| S-13 Administrasjon er stengt for omverdenen | ok | Databasen har ingen publisert port i `docker-compose.prod.yml`; bare appens port 80, bak proxyen. Systemadmin krever to-faktor utenfor hjemmenettet (S-02). Portskann utenfra hører til Pulse, ikke appen |
| S-14 Kunden kan begrense hvor det logges inn fra | ok | IP- og landsliste for installasjonen, sjekket på hvert kall, kan ikke stenge seg selv ute; lokalt nett slipper alltid inn. Land slås opp i DB-IP Lite på serveren (hentes hver måned), så ingen adresse sendes ut. Test: adresser utenfor listen avvises (`system-admin.test.ts`, `geoip.test.ts`) ([security-network.md](security-network.md#country-lookups)) |
| S-15 Sikkerhetshoder | ok | HSTS nøyaktig én gang på sider og API, CSP uten `unsafe-eval`, `frame-ancestors 'none'` (unntatt infoskjermen, med vilje), `nosniff`. Cookies `HttpOnly`, `SameSite=Strict`, `Secure` over https |
| S-16 Hemmeligheter kan byttes | ok | Ingen hemmeligheter i git. Fremgangsmåte per hemmelighet i [security-model.md](security-model.md#changing-a-secret); `JWT_SECRET` byttet på dev 2026-12-22 uten at innloggede ble kastet ut |
| S-17 Backup, og gjenoppretting som er prøvd | gjelder ikke | Backup og prøvd gjenoppretting hører til Pulse, ikke appen. Appen har full backup med filer for husstandens egne data ([export.md](export.md)) |
| S-18 Avhengigheter følges med | ok | Dependabot-varsler på i GitHub, og [.github/dependabot.yml](../.github/dependabot.yml) for npm (backend, web, contracts) og Docker. PR-ene tas inn lokalt på `main` og prøves på dev, ikke flettes på GitHub; Dependabot lukker dem selv etter push. Siste runde 2026-12-22 (Node 26, helmet 9, web-push 4, @simplewebauthn/server 14, uuid 14 og minor-gruppen); Svelte holdes på 5.61 → todo |
| S-19 Sikkerhetssjekk før hver versjon | ok | `/security-review` før en push til `main` (appen har ikke versjonstagger), se [CLAUDE.md](../CLAUDE.md) |
| S-20 Hendelsesrutinen er kjent | ok | [security-model.md](security-model.md#incidents) |
| S-21 Utgående kall går gjennom en sperre | ok | Bare offentlige adresser, sjekket på hver tilkobling, med tester (`scrape-ssrf.test.ts`, `remote-image.test.ts`) |
| S-22 Opplastede filer kan ikke kjøre | ok | Lagres under filtypen til en tillatt type, aldri klientens navn; bilder går gjennom `sharp`; `nosniff`; Word, Excel, CSV og ukjent som nedlasting ([security-network.md](security-network.md)) |
| S-23 E-post fra SSO stoles bare på når den er bekreftet | gjelder ikke | Ingen SSO |
| S-24 Videresendte IP-adresser stoles bare på fra proxyen | ok | Bare adressen den ytre proxyen så teller; klientens egen `X-Forwarded-For` leses aldri (`http/client-ip.ts`, `TRUSTED_PROXIES`, [security-network.md](security-network.md#client-ip)) |
| S-25 Innloggingsmegleren sier hvordan brukeren logget inn | gjelder ikke | Ingen megler |
| S-26 Tjenestekontoer og API-er kan ikke ta over brukerkontoer | ok | AI-tokens når bare sju dataområder, aldri `/api/auth`, medlemmer eller invitasjoner ([security-auth.md](security-auth.md#api-tokens-ai-agents)) |
| S-27 Endringer gjort med en nøkkel logges med nøkkelen som aktør | ok | Hvert kall med et AI-token står i `audit_log` som `api_token.read`/`write`/`denied` med tokenet |
| S-28 To-faktor settes ikke opp med bare passordet | ok | Svaret etter bare passord (`2fa_setup_required`) slipper ikke inn på noen rute; oppsettet krever en ekte økt (`middleware/auth.js`) |
| S-29 Kode som kjøres på andre maskiner, er signert utenfor serveren | gjelder ikke | Chrome-utvidelsen lastes ned som zip fra appen og installeres for hånd; ingen automatisk oppdatering. At zip-en ikke er signert, er en godtatt risiko ([security-model.md](security-model.md#accepted-risks)) |
| S-30 Apper bak en innloggingsmegler kobler på fast ID | gjelder ikke | Ingen megler |

Status: `ok`, `delvis`, `mangler` (med oppgave i [todo.md](todo.md)) eller `gjelder ikke` (med grunnen, eller
lenke til «Accepted risks» i security-model.md).
