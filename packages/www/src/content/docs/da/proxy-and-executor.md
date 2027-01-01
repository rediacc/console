---
title: "Proxy og executor"
description: "Sådan kører kommandoer fra browseren og tynde klienter gennem en kommandotjeneste, der beviser sin identitet, før noget sendes til den"
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: da
sourceHash: "fdd407b762b26c62"
---

# Proxy og executor

Som standard kører `rdc` på operatørens maskine med dennes konfiguration og SSH-nøgler og opretter direkte forbindelse til serverne. Proxymodellen deler det i to: en tynd klient og en **kommandotjeneste** (executoren), der udfører arbejdet. Knappen Kør i [webkonsollen](/da/docs/web-console) og CLI'ens flag `--proxy` er begge tynde klienter og taler den samme protokol.

## Kommandoens hensigt

En tynd klient sender kommandoens identifikator (dens sti i CLI-kontrakten, for eksempel `repo up`) og dens parametre. Kommandotjenesten slår kommandoen op i den samme kontrakt og kører den over sin egen SSH-forbindelse. Outputtet streames tilbage til klienten.

Kommandotjenesten er CLI'en startet som server med `rdc serve`, i en af to placeringer:

- **`--mode daemon`** kører på en vært, organisationen selv styrer, og tilmelder sig som enhver anden CLI (se [Tilmelding og synkronisering](/da/docs/config-storage-sync)). SSH forlader aldrig organisationens netværk, og intet Rediacc-system ser en hemmelighed. Den kræver, at `REDIACC_TOKEN` er sat til et kontotoken med rettighederne `proxy:exec` og `audit:write`, oprettet af en ejer eller administrator, og den lytter på `127.0.0.1`, medmindre `--host` angiver andet. En adresse, der ikke er loopback, afvises, medmindre `--tls-cert` og `--tls-key` angives. I så fald leverer daemonen HTTPS, så bearer-tokens aldrig sendes ukrypteret over et netværk.
- **`--mode container`** kører i en container, som Rediacc hoster i hver region, med en separat container for hver organisation. Den opbevarer ingen konfigurationsnøgle. Den åbner dele af konfigurationen i sin arbejdshukommelse, mens den arbejder: [hvad den åbner, og hvor længe](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Hostede sessioner

Den hostede kommandotjeneste modtager aldrig organisationsnøglen.

1. **Bevist identitet.** Tjenesten signerer sit sessionstilbud, og browseren eller CLI'en kontrollerer signaturen mod nøgler, der er indbygget i klienten. Et ændret tilbud består ikke kontrollen, og der sendes intet til det.
2. **Bundet session.** Materiale, der sendes til én session, én organisation og ét mål, kan ikke åbnes i en anden.
3. **Nøgler til dele af konfigurationen.** Til hver kommando sender klienten kommandoen, dens godkendelse og nøglerne til de dele af konfigurationen, som tjenesten åbner til den. Tjenesten holder disse dele, indtil kommandoen er afsluttet. AI-chatten, planlagte kørsler og ekstern MCP har [deres egne regler](/da/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Forseglet output.** Outputtet returneres krypteret, så kontoserveren og edge-laget kun transporterer krypteret tekst.
5. **Grænser.** En session slutter efter 30 minutters inaktivitet, efter højst 8 timer, og når konfigurationen låses i browseren.

En session hører til én tilladelse og ét team. En bruger i to teams får to sessioner med to konfigurationer, og det ene teams konfiguration leveres aldrig til det andet. En tilladelse varer 30 minutter fra sidste brug. Når executoren ikke længere kender en session (`EXECUTOR_SESSION_UNKNOWN`, for eksempel efter en genstart), åbner CLI'en en ny og gentager kommandoen én gang.

Farlige kommandoer har en godkendelse, der er signeret med medlemmets godkendelsesnøgle for præcis den kommando, og tjenesten udfører hver godkendelse én gang. Uovervåget arbejde, for eksempel planlagte rutiner og agenttilladelser, modtager de maskiner og repositories, der er godkendt til det, med konfigurationens SSH-nøgle, indstillinger og tilstandsdel.

## Ændringer af konfigurationen

En kommando, der tilføjer et repository til konfigurationen, for eksempel `repo create` eller `repo fork`, gemmer ændringen i konfigurationslageret, før den rører en maskine. `repo delete` arbejder først på maskinen og ændrer konfigurationen bagefter. Hvis den ændring ikke kan gemmes, bliver posten stående, og en ny `rdc repo delete` uden `--proxy` bringer det i orden. Den hostede tjeneste har ingen nøgle, der kan gemme en konfiguration. Den returnerer ændringen, og browseren eller `rdc` kontrollerer og gemmer den, inden for det, medlemmets team må ændre. En samtidig ændring fra en anden enhed flettes og forsøges igen. En ændring via ekstern MCP venter forseglet, indtil en person godkender den i browseren. Når et nyt repository ikke kan gemmes, stopper kommandoen før noget arbejde på maskinen og melder `CONFIG_WRITE_UNAVAILABLE` eller `CONFIG_WRITE_FAILED`, så der aldrig findes et volumen eller en fork uden en post i konfigurationen. En timeout eller en afbrudt datastrøm fjerner aldrig en repository-post, hvis job måske stadig kører. En kommando, der ændrer noget, mislykkes også med `AUDIT_UNAVAILABLE`, når dens revisionshændelse ikke kan leveres.

## Hvad der kan køre gennem en proxy

Hver kommando i kontrakten har et flag `proxyCapable`, og kommandotjenesten håndhæver det, uanset hvad klienten sender.

| Type kommando | Kan køre via proxy |
|---|:---:|
| Maskinplan, ikke interaktiv (udrulning, sikkerhedskopi, status, logfiler) | Ja |
| Konfigurationsplan, markeret til ekstern brug i kontrakten (for eksempel `config show`, `config set`, `machine add`) | Ja |
| Konfigurationsplan, ikke markeret (for eksempel `config edit`; webkonsollen sender disse til sin konfigurationseditor) | Nej |
| Interaktiv (terminaler, VS Code-sessioner) | Nej, der er ingen TTY |
| Overførsler på klientsiden, for eksempel `rdc repo sync` | Nej, executoren har ikke adgang til klientens filer |

Webkonsollen læser det samme flag for at afgøre, om en kommando får knappen Kør.

## Godkendelse med adgangsnøgle via `--proxy`

Når en kommando kræver en adgangsnøgle, for eksempel en ændring af en original app, udskriver `rdc --proxy` linket til godkendelsessiden, en QR-kode og en matchkode og venter. Siden viser den samme matchkode, og de to sammenlignes, før der bekræftes. Godkendelsen gælder netop denne kommando, som derefter kører én gang. En kommando, der stiller et spørgsmål, slutter, uden at noget er ændret. Et ja starter en ny kørsel med sin egen godkendelse. Nogle kommandoer kan ikke godkendes på denne måde og afvises, blandt andet dem, der ikke nævner en server, såsom kommandoer for en klynge eller et datastore, og `rdc repo migrate`. En AI-agent eller et script uden terminal bliver ikke spurgt.

## Kendte maskiner og adgang

Kommandotjenesten afviser en maskine uden en registreret værtsidentitet (`SSH_HOST_KEY_UNPINNED`). Registrer den én gang med `rdc machine scan-keys <machine>`, eller bekræft fingeraftrykket i webkonsollen. Maskinpas, begrænsninger på kildeadresser og de tilhørende fejl er beskrevet i [Executorens adgang og maskinpas](/da/docs/proxy-and-executor-access).

## Jobs

Hver kommando på maskinplanet kører som et job på maskinen, så en tabt forbindelse aldrig stopper arbejdet. Korte jobs returnerer deres resultat i samme forespørgsel, og længere jobs returnerer et job-id, som du kan bruge til at spørge om status eller vente på resultatet. Se [Jobs, tickets og polling](/da/docs/proxy-and-executor-jobs).

## Relateret

- [Webkonsol](/da/docs/web-console)
- [Konfigurationslager](/da/docs/config-storage)
- [Sikkerhedsmodel](/da/docs/security-model)
