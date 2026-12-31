---
title: "Sikkerhedsmodel: konsol, maskiner og browser"
description: "Hvordan kommandotjenesten, maskinpas og browseren beskytter hemmeligheder, og hvad intet design kan stoppe."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: da
sourceHash: "3381238e70d0e311"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# Sikkerhedsmodel: konsol, maskiner og browser

Denne side handler om, hvad der beskytter en kommando, der køres fra webkonsollen, hvordan personer får adgang til maskiner, og hvad browseren beskytter. Den overordnede model er beskrevet i [Sikkerhedsmodel](/da/docs/security-model).

## Kommandotjenesten

Kommandotjenesten kører kommandoer for [webkonsollen](/da/docs/web-console) ([Proxy og executor](/da/docs/proxy-and-executor)).

- Browseren verificerer tjenestens signerede nøgle, som er fastlåst i webappen og CLI'en, før den forsegler noget til den.
- Det, browseren forsegler, er bundet til sessionen, organisationen og målet.
- Sessioner slutter efter 30 minutter uden aktivitet og senest efter 8 timer.
- Hver kommando og dens output sendes forseglet mellem browseren og kommandotjenesten, så kontoserveren imellem dem kun bærer krypteret tekst.
- [Det næste afsnit](#what-the-hosted-command-service-opens-and-for-how-long) siger, hvad den hostede kommandotjeneste åbner.
- En maskine uden en registreret værtsidentitet afvises, indtil en administrator har registreret den én gang: scan, og bekræft derefter.

## Hvad den hostede kommandotjeneste åbner, og hvor længe

En konfiguration opbevares krypteret, i særskilte dele. Browseren eller `rdc` giver den hostede kommandotjeneste nøglerne til de dele, som et stykke arbejde åbner, forseglet til den tjeneste. Tjenesten åbner disse dele i sin arbejdshukommelse. Mens de er åbne, kan de læses inde i tjenesten. Den hostede kommandotjeneste modtager aldrig organisationsnøglen.

| Arbejde | Hvad tjenesten åbner | Indtil hvornår |
|---|---|---|
| Kommando på en maskine eller et repository | Den pågældende maskine eller det pågældende repository og det, som den eller det afhænger af, med adgangsoplysningerne og hemmelighederne for de repositories, der er iblandt. Altid også basisdelene: kontoposten, standardindstillingerne, konfigurationens SSH-nøgle, infrastrukturindstillingerne og tilstandsdelen (netværks-id'er, og den kan indeholde certifikatdata) og listen over kopier, som rdc har efterladt på maskiner | Kommandoen er afsluttet, og det samme er ethvert job, hvis forløb den følger |
| Kommando, der ikke nævner nogen maskine eller noget repository, for eksempel `repo list` over alle maskiner | Alle maskiner, alle repositories med deres hemmeligheder, datastores, klynger, sikkerhedskopieringsplaner, tokens til cloududbydere og basisdelene. Ikke Cloudflare DNS-tokenet og ikke nøglerne til AI-udbydere | Det samme |
| Kommando på selve konfigurationen, for eksempel `config show` eller `config set` | Hele konfigurationen, inklusive nøglerne til alle AI-udbydere. Nogle få af disse kommandoer åbner mindre. `backup store key set` og `backup store key remove` åbner kun nøglen til det backuplager, som de nævner | Det samme |
| AI-chat | Hele den konfiguration, som chatten kører på: SSH-nøgler, adgangsoplysninger og hemmeligheder for alle repositories, tokens til cloududbydere og Cloudflare DNS-tokenet. Fortegnelsen over slettede repositories bliver i browseren. Det gør også de nøgler, der kan slette i kundens egne backuplagre. Af nøglerne til AI-udbydere kun den, der er i brug, og ingen ved en model, som Rediacc stiller til rådighed | Svaret er afsluttet, og alle job og baggrundsopgaver, som det har startet, er afsluttet |
| Test, modelliste og taleinput for en AI-udbyder | Kun denne udbyder: dens nøgle, adresse og indstillinger | Svaret er afsluttet |
| Planlagt kørsel, uovervåget tidsrum eller maskinnøgle | De godkendte maskiner og repositories og basisdelene. Ingen tokens til cloududbydere og ingen nøgler til AI-udbydere | Kørslen er afsluttet. En igangværende opgave kan fortsætte efter et tidsrum, hvis den person, der åbnede tidsrummet, vælger det, men aldrig efter at godkendelsen er udløbet |
| AI, der er forbundet via ekstern MCP | Tilladelsens maskiner og repositories med deres hemmeligheder (dem alle, hvis tilladelsen ikke sætter nogen grænse) og basisdelene. Ingen tokens til cloududbydere og ingen nøgler til AI-udbydere | Tilladelsen er ophørt, en nyere version har erstattet den, eller tjenesten er gået i dvale. Delene forbliver åbne mellem kald |
| Selvhostet kommandotjeneste eller `rdc` uden `--proxy` | Den hostede kommandotjeneste bruges ikke og åbner intet. Rediacc modtager ingen læsbare nøgler eller hemmeligheder fra konfigurationen | Ikke relevant |

- Nogle kommandoer åbner mere end den maskine, det datastore eller den klynge, de nævner, fordi de sammenligner den med resten af konfigurationen:
  - Alle repositories med deres hemmeligheder: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Slettede repositories, der stadig opbevares: `machine prune`, `repo deleted list`, `repo delete --purge-backups`, og `repo undelete`, som henter et af dem tilbage
  - Alle maskiner: `cluster create`, `cluster scale`, `cluster destroy`
  - Alle datastores: `datastore delete`, `config reconcile`, `cluster destroy`
  - Cloudflare DNS-tokenet: `cluster create`, `cluster destroy`, `machine infra push`
- Tjenesten modtager også nøgler, der åbner konfigurationens og organisationens politik, og en, der kontrollerer, hvilket trin der blev godkendt. Ingen af dem åbner en anden del af konfigurationen.
- Tjenesten har ingen nøgle, der kan gemme en konfiguration. Den returnerer hver ændring, og browseren eller `rdc` kontrollerer og gemmer den. En ændring via ekstern MCP venter forseglet, indtil en person godkender den i browseren.
- Et repository, der oprettes via den hostede kommandotjeneste, får sin nøgle dér; tjenesten returnerer den forseglet og gemmer ingen kopi.
- En AI-chat, der venter på en godkendelse, holder intet, medmindre et job, som den har startet, stadig kører. En baggrundsopgave, der venter, holder konfigurationen, indtil den er afsluttet.
- Et teams chat åbner ikke den delte organisationskonfiguration, bortset fra den ene AI-udbyder derfra, som chatten bruger.
- Efter det tidspunkt, der står i tabellen, bruger intet længere de åbnede dele. Hukommelsen overskrives ikke i det øjeblik.
- Nogle kommandoer skriver én SSH-nøgle til en midlertidig fil, mens de opretter forbindelse, og sletter filen bagefter.
- Ingen container betjener to organisationer.
- Godkendelsen af en planlagt kørsel ligger forseglet på kontoserveren, indtil den udløber.
- Med `--proxy` arbejder `rdc` gennem den kommandotjeneste, den er peget på, hostet eller selvhostet.

Dette afsnit handler om konfigurationen. [Privatlivspolitikken](/da/privacy-policy) siger, hvilke chats, kommandoresultater og aktivitetsrapporter Rediacc behandler.

## Adgang til maskiner

Personer får adgang til maskiner med kortlivede maskinpas: SSH-certifikater, der gælder i omkring 8 timer, udstedt af en certifikatmyndighed, som administratorerne råder over. Et fjernet medlem mister adgangen til maskinerne, når passet udløber, eller med det samme gennem nødafbrydelsen.

## I browseren

- Organisationsnøglen bliver inde i én baggrundsworker og kan ikke eksporteres.
- Siderne viser hemmeligheder maskeret og viser én værdi ad gangen i 2 minutter.
- En streng content security policy tillader kun scripts fra webappens egen oprindelse.

## Hvad intet design kan stoppe

- Udviklerværktøjer i en persons egen oplåste browser.
- Et script, der kører på siden, mens den er låst op.
- En ondsindet webapp, der leveres af en upålidelig server.
- Browserudvidelser med adgang til siden.

## Relateret

- [Sikkerhedsmodel](/da/docs/security-model)
- [Webkonsol](/da/docs/web-console)
- [Proxy og executor](/da/docs/proxy-and-executor)
