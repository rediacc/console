---
title: "DORA-oplysningsark om leverandøren"
description: "Leverandøroplysninger, som en finansiel enhed skriver ind i sit DORA-register over oplysninger: juridisk identitet, tjenester, dataplaceringer, underleverandører, varsler og lovvalg."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: da
sourceHash: "2e99d5a345f79c07"
---

Dette ark opregner det, en finansiel enhed efter [forordning (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) typisk skriver ind i sit register over oplysninger om en tredjepartsudbyder af IKT-tjenester (gennemførelsesforordning (EU) 2024/2956, skemaerne B_02.02, B_05.01 og B_05.02). Det angiver, hvad Rediacc leverer i dag. Punkter, der er planlagt og ikke leveret, er markeret som planlagte. Klassificeringen af tjenesten, vurderingen af kritikalitet og selve registeret er fortsat den finansielle enheds ansvar. Se [NIS2 og DORA](/da/docs/legal-nis2-dora) for sammenhængen med reglerne.

## Leverandørens identitet

<!-- proof: provider-entity -->

| Felt | Værdi |
|---|---|
| Juridisk navn | {{legalName}} |
| Registreringsland | Estland |
| Register | {{registerName}} |
| Registreringsnummer | {{registryCode}} |
| EUID | Skal bekræftes mod udskriften fra det estiske virksomhedsregister; oplyses på anmodning |
| Momsregistreringsnummer | {{vatNumber}} |
| Registreret adresse | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estland |
| LEI | Ingen |

## Tjenester og dataplaceringer

<!-- proof: region-hosts -->

### Tjenester og registertyper

| Tjeneste | Hvad det er | Tjenestetype i registeret |
|---|---|---|
| Hostet kontotjeneste | Kontoportalen og API'et på `<region>.rediacc.cloud`: login, organisationer, abonnementer, udstedelse af licenser, krypteret lagring af konfigurationer, hostet backuplager, hændelsesposter, den hostede kommandotjeneste og AI-Assistenten. | S19, hostet tjeneste |
| Software på egne servere | CLI'en `rdc` og Rediacc-agenten på serveren, som den finansielle enhed kører på egne maskiner. Repository-data bliver på disse maskiner. | S13 (softwarelicens) sammen med S03 (IKT-projektstyring og support), hvor der købes support |

Hvilke rækker der gælder, afhænger af, hvad den finansielle enhed bruger. Registertyperne er et forslag til tilknytning. Enheden træffer det endelige valg efter sine egne registerregler.

### Mulighed for drift på egne servere

Repositories, deres Docker-daemoner og deres data kører på maskiner, som den finansielle enhed selv driver, og `rdc` når dem over SSH. Rediacc behandler kun data i kørende repositories, når enheden bruger [den hostede kommandotjeneste](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) eller AI-Assistenten. Hostede sikkerhedskopier opbevares, når de bruges, af Rediacc krypteret med nøgler, som kunden har. Brug af den hostede kontotjeneste er fortsat valgfri for funktionerne til licenser, konfiguration og sikkerhedskopiering. Se [Arkitektur](/da/docs/architecture) og [Datasuverænitet](/da/docs/legal-data-sovereignty).

### Dataplaceringer

En konto ligger i én region og bliver der. Regionen vælges ved tilmeldingen og kan ikke ændres bagefter.

| Region | Domæne | Placering | Garanti for placering |
|---|---|---|---|
| Europa | `eu.rediacc.cloud` | Den Europæiske Union | Lagring af konfiguration, hostede sikkerhedskopier og revisionsfiler under EU-jurisdiktion, håndhævet af Cloudflare. Databasens placering er et lokationshint. |
| USA | `us.rediacc.cloud` | Det østlige Nordamerika | Lokationshint, efter bedste evne |
| Asien og Stillehavsområdet | `asia.rediacc.cloud` | Asien og Stillehavsområdet | Lokationshint, efter bedste evne |

Placeringerne er Cloudflare-regioner, ikke navngivne datacentre. Transaktionsmail for regionen Asien og Stillehavsområdet sendes fra EU-endepunktet. Detaljerne står under [Dataregioner](/da/docs/data-regions).

## Underleverandører og varsler

<!-- proof: dpa-subprocessors -->

### Underleverandører

Listen svarer til afsnit 7 i [databehandleraftalen](/da/data-processing-agreement). Alle poster er direkte underleverandører til Rediacc (rang 1 i kæden). Databehandleraftalen nævner ingen dybere rang.

| Underleverandør | Land | Rang | Funktion |
|---|---|---|---|
| Cloudflare, Inc. | USA; globalt netværk | 1 | Hosting af kontoportalen og API'et (Workers), kontodatabasen (D1), backuplager hostet af Rediacc og objektlager (R2), indholdslevering, DNS, botbeskyttelse på formularer (Turnstile), containerne til den hostede kommandotjeneste og AI-Assistenten samt lagring af aktivitetsrapporter (Analytics Engine). Kun hvis kunden har accepteret teksten om Rediacc AI: videresendelse af chatten til Anthropic (AI Gateway) og loggen over disse kald, uden spørgsmål og svar |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | Den AWS-region, der betjener kontoens region | 1 | Levering af transaktionsmail som loginlinks, meddelelser og fakturaer |
| Hostinger | Den Europæiske Union (virtuelle servere) | 1 | Endepunkt for telemetri og observability, der modtager telemetridata og tjenestelogfiler |
| Anthropic Ireland, Limited | Irland; behandling i USA, Europa, Asien og Australien, lagring i USA; til sikkerhedskontrol, support og sikkerhedshændelser også i andre lande, hvor Anthropic eller dens koncern arbejder | 1 | Kun hvis kunden har accepteret teksten om Rediacc AI: besvarelse af chatten med en AI-model |

En modeludbyder, som en kunde forbinder til AI-Assistenten eller til sin egen AI-agent, er ikke en underleverandør, fordi kunden selv vælger den og har aftalen med den. Udbyderne af Rediacc AI er underleverandører, fordi Rediacc vælger dem og har aftalen med dem.

### Varsler

| Begivenhed | Frist |
|---|---|
| Tilføjelse eller udskiftning af en underleverandør | Mindst 30 dage før ændringen, ved opdatering af databehandleraftalen og besked til kontoens e-mail. En rimelig indsigelse inden for fristen kan føre til opsigelse af de berørte tjenester med tilbagebetaling af forudbetalte beløb. For Rediacc AI godkender en ejer eller administrator de to virksomheder, der er nævnt i teksten om Rediacc AI, ved at acceptere den, og de kan arbejde fra det øjeblik. |
| Væsentlig ændring af servicevilkårene | Mindst 30 dage før den træder i kraft |
| Prisændring | Mindst 30 dage (månedlig) eller 60 dage (årlig) før den faktureringsperiode, hvor den gælder |
| Afhjælpning af en væsentlig misligholdelse før opsigelse | 30 dage efter en meddelelse i tekstform |
| Eksport af kontodata efter ophør | Inden for 30 dage, derefter sletning fra aktive systemer |
| Sikkerhedshændelse hos Rediacc | Tidlig varsling inden for 24 timer og underretning inden for 72 timer, begge regnet fra det tidspunkt, hvor Rediacc bliver bekendt med hændelsen, og en endelig rapport inden for en måned efter underretningen. Se [Håndtering af sikkerhedshændelser](/da/docs/security-incident-response). |

En første besked efter bedste evne inden for 4 timer efter at Rediacc bliver bekendt med hændelsen, til organisationer med en DORA-profil er planlagt og ikke leveret. Beskeden gives efter bedste evne og er ikke en garanti, før der findes en navngiven stedfortræder og en anden tilkaldevej. Indtil den leveres, gælder den tidlige varsling inden for 24 timer for alle organisationer.

## Lovvalg

<!-- proof: terms-governing-law -->

Servicevilkårene er underlagt lovgivningen i Republikken Estland. Med forbehold for vilkårenes bestemmelser om tvister har Harju amtsret (Harju Maakohus) i Tallinn enekompetence. Afsnittet om voldgift gælder kun for kunder, hvis hovedforretningssted er i USA.

## Meddelelser om hændelser og kontakt

<!-- proof: stage-deadlines -->

### Kontakt ved hændelser

| Formål | Kontakt |
|---|---|
| Sikkerhedshændelser og indberetning af sårbarheder | [security@rediacc.com](mailto:security@rediacc.com) |
| Spørgsmål om aftale, databeskyttelse og underleverandører | [contact@rediacc.com](mailto:contact@rediacc.com) |

Meddelelser om hændelser fra Rediacc når ejere, administratorer og sikkerhedskontakten i en berørt organisation i portalen og pr. e-mail. En særskilt DORA-kontaktadresse pr. organisation er planlagt og ikke leveret.

### Planlagt og ikke leveret

- En første besked efter bedste evne inden for 4 timer efter kendskab til hændelsen, til organisationer med en DORA-profil.
- En DORA-kontaktadresse pr. organisation som modtager af meddelelser om hændelser.
- Udkast til DORA-hændelsesrapporter i Kommissionens skemaer til den finansielle enheds egen indberetning.
- Rediaccs identifikationsblok (juridisk navn, registreringsnummer, EUID, LEI, hvis der er en) trykt på hver meddelelse om en hændelse.

### Hvad der bliver hos den finansielle enhed

- Registeret over oplysninger og vurderingen af kritikalitet.
- Klassificeringen af hændelser og valget af, hvad der indberettes til den kompetente myndighed.
- Aftalevilkår ud over dette ark, testprogrammet og oplysninger til ledelsesorganet.
