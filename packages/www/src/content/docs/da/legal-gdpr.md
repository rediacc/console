---
title: "Overholdelse af GDPR"
description: "Hvordan Rediaccs selvhostede arkitektur forholder sig til GDPR's krav til databeskyttelse og privatliv."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: da
sourceHash: "4e6639f4d91efa43"
---

Databeskyttelsesforordningen (GDPR) regulerer, hvordan personoplysninger om personer i EU indsamles, behandles og opbevares. Fuld tekst: [Regulation (EU) 2016/679](https://gdpr-info.eu/).

Rediacc er selvhostet, så repositoryernes data bliver på kundens egne maskiner, og kunden bestemmer, hvad de indeholder. Denne side knytter de relevante artikler til produktets virkemåde. Det juridiske ansvar ligger fortsat hos den dataansvarlige.

## Oversigt over artikler

| Artikel | Krav | Mulighed i Rediacc |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), principper | Dataminimering, integritet, fortrolighed | Forks oprettes på den samme maskine uden netværksoverførsel. Hvert repository er krypteret i hvile med sin egen nøgle. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), sletning | Sletning af personoplysninger på anmodning | `rdc repo delete` fjerner et repository og dets data fra maskinen. Se Sletning nedenfor om sikkerhedskopier. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), gennem design | Databeskyttelse gennem standardindstillinger | Kryptering er altid slået til. Repositories er isoleret fra hinanden. Konfigurationslageret krypteres på klienten. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), databehandler | Behandling hos tredjepart | Forks og kloner bliver på kundens maskiner. Sikkerhedskopier sendes til de destinationer, kunden vælger. Rediaccs hostede lager kører hos Cloudflare, et amerikansk selskab, og modtager dem krypteret. Rediacc er databehandler for det, som den hostede kommandotjeneste og AI-chatten læser. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), fortegnelser | Fortegnelse over behandlingsaktiviteter | Revisionsloggen dækker godkendelse, API-tokens, handlinger i konfigurationslageret, licensering og maskinhandlinger, med JSON-eksport fra portalens aktivitetsside. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), sikkerhed | Passende tekniske foranstaltninger | Kryptering i hvile, isolation pr. repository, maskinadgang kun via SSH, API-tokens med begrænsede rettigheder og valgfri tofaktorgodkendelse. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), anmeldelse af brud | Anmeldelse inden for 72 timer | Urene for en hændelse tæller 72 timer fra det tidspunkt, hvor den bliver kendt, og trinvise rapporter knytter deres felter til art. 33, stk. 3. |

## Sletning

`rdc repo delete` fjerner repositoryets volumen på maskinen. To ting består efter sletningen, medmindre de håndteres:

- **Sikkerhedskopier i skyen** udløber efter deres egen tidsplan. Tilføj `--purge-backups` for at få dem slettet tidligere: sletningen begynder, når den [ventetid før sletning](/da/docs/backup-restore-retention#delayed-destruction), der gælder for kontoen, udløber, som standard efter 7 dage. Med en ventetid på 0 begynder sletningen med det samme.
- **Arkiverede konfigurationsposter.** En slettet forks konfigurationspost kan gendannes, indtil den fjernes permanent med `rdc repo admin archive purge <name>`, som også sletter dens disknøgle.

Kopier på andre maskiner, sikkerhedskopier på andre destinationer og eksporter skal kunden selv fjerne.

## Anmeldelse af brud

På betalte planer starter Hændelseshåndtering urene på 24 timer og 72 timer, når en hændelse erklæres. Måneden for den endelige rapport regnes fra underretningen. Data om netværksflows for valgte repositories er planlagt og ikke tilgængelige endnu på de konti, som Rediacc hoster. De viser mængde og destination, ikke indhold. Om et brud skal anmeldes, og hvad der indberettes, afgør den dataansvarlige. Se [Hændelsesrapporter](/da/docs/incident-reports).

## Kopier uden for produktion

En fork af produktionen indeholder produktionsdata. Hooket `up()` i Rediaccfile kan køre scripts til rensning efter en fork, for eksempel til at fjerne personoplysninger fra databaser og tokens fra sessioner, så udviklingskopier har strukturen uden identiteterne. Rediacc kører ikke sådanne scripts automatisk. De er kundens egne.

## Dataansvarlig og databehandler

For repositoryernes data er kunden både dataansvarlig og databehandler. For det, som [den hostede kommandotjeneste](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) og AI-chatten læser fra repositories, er Rediacc databehandler. Hvis organisationen har accepteret teksten om Rediacc AI, besvarer Anthropic Ireland, Limited chatten som underdatabehandler for Rediacc, og Cloudflare, Inc. sender den videre. Rediacc driver kontotjenesten, som behandler kontodata som medlemmernes e-mailadresser, licensoplysninger og revisionshændelser, og opbevarer konfigurationer og hostede sikkerhedskopier, der er krypteret med nøgler, kunden har. Tjenesten kører hos Cloudflare, et amerikansk selskab, medmindre kunden kører den på sin egen server. Valget af region er permanent: se [Dataregioner](/da/docs/data-regions).

## Relateret

- [Hvad compliance reelt kræver](/da/docs/legal-overview)
- [Datasuverænitet](/da/docs/legal-data-sovereignty)
- [Konfigurationslager](/da/docs/config-storage)
